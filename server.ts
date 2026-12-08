import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const API_ONLY = process.env.API_ONLY === 'true';
const API_TOKEN = process.env.API_TOKEN?.trim() || '';
const BASE_DATA_DIR = path.resolve(__dirname, process.env.DATA_DIR || 'data');
const DB_FILE_PATH = path.resolve(BASE_DATA_DIR, 'medslot-db.json');

// Confinement check: DB file must always remain inside BASE_DATA_DIR
if (!DB_FILE_PATH.startsWith(BASE_DATA_DIR + path.sep)) {
  throw new Error('Invalid database path configuration');
}

function hasValidApiToken(req: express.Request): boolean {
  if (!API_TOKEN) return true;
  const provided = req.header('x-api-token') ?? '';
  const expectedBuf = Buffer.from(API_TOKEN, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

interface StoredEnvelope {
  updatedAt: string;
  state: unknown;
}

// Serialize disk writes to prevent race conditions or partial files
let writeChain: Promise<void> = Promise.resolve();

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(BASE_DATA_DIR, { recursive: true });
}

async function readDbFile(): Promise<StoredEnvelope | null> {
  try {
    const raw = await fs.readFile(DB_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoredEnvelope;
    if (parsed && typeof parsed === 'object' && 'state' in parsed) {
      return parsed;
    }
    return null;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return null;
    throw err;
  }
}

function writeDbFileAtomic(state: unknown): Promise<string> {
  const updatedAt = new Date().toISOString();
  const payload: StoredEnvelope = { updatedAt, state };
  const serialized = JSON.stringify(payload, null, 2);

  const task = writeChain.then(async () => {
    await ensureDataDir();
    const tmpPath = path.resolve(
      BASE_DATA_DIR,
      `medslot-db.${process.pid}.${Date.now()}.tmp`
    );
    if (!tmpPath.startsWith(BASE_DATA_DIR + path.sep)) {
      throw new Error('Invalid temp file path');
    }
    await fs.writeFile(tmpPath, serialized, 'utf8');
    await fs.rename(tmpPath, DB_FILE_PATH);
  });

  writeChain = task.catch(() => {});
  return task.then(() => updatedAt);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateAppState(body: unknown): { ok: true; state: Record<string, unknown> } | { ok: false; error: string } {
  if (!isPlainObject(body)) {
    return { ok: false, error: 'Dữ liệu phải là một đối tượng JSON hợp lệ.' };
  }

  const {
    staff,
    machines,
    procedures,
    dailyRosters,
    dailySlots,
    openProcedureTabIds,
  } = body;

  if (!Array.isArray(staff) || staff.length > 500) {
    return { ok: false, error: 'Danh sách nhân sự không hợp lệ (tối đa 500).' };
  }
  if (!Array.isArray(machines) || machines.length > 500) {
    return { ok: false, error: 'Danh sách máy móc không hợp lệ (tối đa 500).' };
  }
  if (!Array.isArray(procedures) || procedures.length > 500) {
    return { ok: false, error: 'Danh sách kỹ thuật không hợp lệ (tối đa 500).' };
  }
  if (!isPlainObject(dailyRosters) || Object.keys(dailyRosters).length > 1000) {
    return { ok: false, error: 'Lịch trực nhân sự không hợp lệ.' };
  }
  if (!isPlainObject(dailySlots) || Object.keys(dailySlots).length > 1000) {
    return { ok: false, error: 'Danh sách chia giờ hàng ngày không hợp lệ.' };
  }
  if (
    openProcedureTabIds !== undefined &&
    (!Array.isArray(openProcedureTabIds) ||
      openProcedureTabIds.length > 500 ||
      !openProcedureTabIds.every((id) => typeof id === 'string' && id.length <= 100))
  ) {
    return { ok: false, error: 'Danh sách tab kỹ thuật không hợp lệ.' };
  }

  // Validate basic required fields on items
  for (const s of staff) {
    if (!isPlainObject(s) || typeof s.id !== 'string' || typeof s.name !== 'string' || s.name.length > 200) {
      return { ok: false, error: 'Thông tin nhân sự sai định dạng.' };
    }
  }
  for (const m of machines) {
    if (!isPlainObject(m) || typeof m.id !== 'string' || typeof m.name !== 'string' || m.name.length > 200) {
      return { ok: false, error: 'Thông tin máy móc sai định dạng.' };
    }
  }
  for (const p of procedures) {
    if (!isPlainObject(p) || typeof p.id !== 'string' || typeof p.name !== 'string' || p.name.length > 200) {
      return { ok: false, error: 'Thông tin kỹ thuật sai định dạng.' };
    }
  }

  return {
    ok: true,
    state: {
      staff,
      machines,
      procedures,
      dailyRosters,
      dailySlots,
      ...(openProcedureTabIds !== undefined ? { openProcedureTabIds } : {}),
    },
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Read persisted state from VPS disk
  app.get('/api/state', async (req, res) => {
    if (!hasValidApiToken(req)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    try {
      const stored = await readDbFile();
      if (!stored) {
        res.json({ exists: false });
        return;
      }
      res.json({
        exists: true,
        updatedAt: stored.updatedAt,
        state: stored.state,
      });
    } catch (err) {
      console.error('Failed to read VPS database file:', err);
      res.status(500).json({ error: 'Không thể đọc tệp cơ sở dữ liệu trên máy chủ.' });
    }
  });

  // Persist validated state atomically to VPS disk
  app.put('/api/state', async (req, res) => {
    if (!hasValidApiToken(req)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const validated = validateAppState(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    try {
      const updatedAt = await writeDbFileAtomic(validated.state);
      res.json({ ok: true, updatedAt });
    } catch (err) {
      console.error('Failed to write VPS database file:', err);
      res.status(500).json({ error: 'Không thể lưu dữ liệu lên máy chủ.' });
    }
  });

  if (API_ONLY) {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`MedSlot VPS database API running on http://0.0.0.0:${PORT} (api-only)`);
    });
    return;
  }

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  let hasDistBuild = false;
  try {
    await fs.access(distIndex);
    hasDistBuild = true;
  } catch {
    hasDistBuild = false;
  }

  const useViteDev = process.env.NODE_ENV === 'development' || !hasDistBuild;

  if (useViteDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `MedSlot server running on http://0.0.0.0:${PORT} (${useViteDev ? 'development' : 'production'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
