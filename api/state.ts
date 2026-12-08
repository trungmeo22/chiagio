interface VercelRequestLike {
  method?: string;
  body?: unknown;
}

interface VercelResponseLike {
  status: (code: number) => VercelResponseLike;
  json: (data: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function getValidatedBaseUrl(): string | null {
  const raw = process.env.VPS_API_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
) {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const baseUrl = getValidatedBaseUrl();
  if (!baseUrl) {
    res.status(500).json({
      error: 'Chưa cấu hình biến môi trường VPS_API_URL trên Vercel.',
    });
    return;
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (method === 'PUT') {
    headers['Content-Type'] = 'application/json';
  }
  const token = process.env.VPS_API_TOKEN?.trim();
  if (token) {
    headers['x-api-token'] = token;
  }

  try {
    const upstream = await fetch(`${baseUrl}/api/state`, {
      method,
      headers,
      body:
        method === 'PUT'
          ? typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body ?? {})
          : undefined,
    });

    const text = await upstream.text();
    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = { error: 'Phản hồi từ máy chủ VPS không phải JSON hợp lệ.' };
    }

    res.status(upstream.status).json(payload);
  } catch (err) {
    console.error('Vercel -> VPS proxy error:', err);
    res.status(502).json({
      error: 'Không thể kết nối tới máy chủ database trên VPS.',
    });
  }
}
