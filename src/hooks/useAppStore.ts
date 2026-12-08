import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useCallback, useEffect, useState } from 'react';
import { buildDefaultRoster, createInitialState } from '../utils/defaults';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AllocatedSlot,
  AllocationBatchResult,
  AppState,
  DailyStaffEntry,
  Machine,
  Procedure,
  StaffMember,
  TimeWindow,
} from '../types';
import { allocateSlotsForProcedure } from '../utils/scheduler';
import { shiftDateStr } from '../utils/time';

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

function buildStaffPayload(uid: string, member: StaffMember) {
  const safeWindows =
    member.defaultWindows.length > 0
      ? member.defaultWindows.slice(0, 10).map((w) => stripUndefined(w))
      : [{ id: `w_${Date.now()}`, start: '07:30', end: '11:30' }];

  return {
    ownerId: uid,
    code: (member.code.trim() || 'NS').slice(0, 32),
    name: member.name.trim().slice(0, 120),
    role: member.role,
    active: Boolean(member.active),
    defaultWindows: safeWindows,
    updatedAt: serverTimestamp(),
  };
}

function buildMachinePayload(uid: string, machine: Machine) {
  return {
    ownerId: uid,
    code: (machine.code.trim() || 'M1').slice(0, 32),
    name: machine.name.trim().slice(0, 120),
    room: (machine.room.trim() || 'Chưa gán phòng').slice(0, 80),
    maxCapacity: Math.max(1, Math.min(500, Math.round(machine.maxCapacity))),
    capacityWindowMinutes: Math.max(
      1,
      Math.min(1440, Math.round(machine.capacityWindowMinutes))
    ),
    active: Boolean(machine.active),
    updatedAt: serverTimestamp(),
  };
}

function buildProcedurePayload(uid: string, proc: Procedure) {
  const safeReqs = proc.staffRequirements
    .slice(0, 10)
    .map((r) => stripUndefined(r));
  return {
    ownerId: uid,
    code: (proc.code.trim() || 'KT').slice(0, 32),
    name: proc.name.trim().slice(0, 160),
    staffRequirements: safeReqs,
    machineIds: proc.machineIds.slice(0, 30),
    machineDurationMinutes: Math.max(
      0,
      Math.min(480, Math.round(proc.machineDurationMinutes))
    ),
    bufferMinutes: Math.max(0, Math.min(240, Math.round(proc.bufferMinutes))),
    updatedAt: serverTimestamp(),
  };
}

function buildDailyRosterPayload(
  uid: string,
  date: string,
  entries: DailyStaffEntry[]
) {
  return {
    ownerId: uid,
    date,
    entries: entries.slice(0, 100).map((e) => stripUndefined(e)),
    updatedAt: serverTimestamp(),
  };
}

function buildDailySlotsPayload(
  uid: string,
  date: string,
  slots: AllocatedSlot[]
) {
  return {
    ownerId: uid,
    date,
    slots: slots.slice(0, 200).map((s) => stripUndefined(s)),
    updatedAt: serverTimestamp(),
  };
}

const SHARED_WORKSPACE_ID = 'clinic_main';

export function useAppStore() {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const [loading, setLoading] = useState<boolean>(true);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const uid = SHARED_WORKSPACE_ID;

  if (fatalError) {
    throw fatalError;
  }

  const reportError = useCallback(
    (err: unknown, op: OperationType, path: string | null) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        const errorObj = wrapped instanceof Error ? wrapped : new Error(String(wrapped));
        if (
          errorObj.message.includes('Missing or insufficient permissions') ||
          errorObj.message.includes('Quota exceeded') ||
          errorObj.message.includes('resource-exhausted')
        ) {
          setFatalError(errorObj);
        } else {
          setSyncError('Lỗi đồng bộ dữ liệu lên Firebase. Vui lòng kiểm tra kết nối mạng.');
        }
      }
    },
    []
  );

  // Bootstrap shared clinic workspace document and attach scoped live Firestore listeners
  useEffect(() => {
    const activeUid = SHARED_WORKSPACE_ID;
    let cancelled = false;
    const unsubs: Array<() => void> = [];
    setLoading(true);
    setSyncError(null);

    const wsPath = `medslot_workspaces/${activeUid}`;
    const wsRef = doc(db, 'medslot_workspaces', activeUid);

    async function initWorkspaceAndSubscribe() {
      try {
        const wsSnap = await getDoc(wsRef);
        if (cancelled) return;

        if (!wsSnap.exists()) {
          try {
            await setDoc(wsRef, {
              ownerId: activeUid,
              name: 'Phòng thủ thuật',
              openProcedureTabIds: [],
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (err) {
            if (!cancelled) reportError(err, OperationType.CREATE, wsPath);
            return;
          }
        }
      } catch (err) {
        if (!cancelled) reportError(err, OperationType.GET, wsPath);
        return;
      }

      if (cancelled) return;

      // 1. Workspace doc listener (open tabs)
      unsubs.push(
        onSnapshot(
          wsRef,
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            const tabs = Array.isArray(data.openProcedureTabIds)
              ? (data.openProcedureTabIds as string[])
              : [];
            setState((prev) => ({ ...prev, openProcedureTabIds: tabs }));
          },
          (err) => reportError(err, OperationType.GET, wsPath)
        )
      );

      // 2. Staff subcollection
      const staffPath = `${wsPath}/staff`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'medslot_workspaces', activeUid, 'staff'),
            where('ownerId', '==', activeUid),
            limit(200)
          ),
          (snap) => {
            const list: StaffMember[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                code: String(data.code ?? ''),
                name: String(data.name ?? ''),
                role: data.role as StaffMember['role'],
                active: Boolean(data.active),
                defaultWindows: Array.isArray(data.defaultWindows)
                  ? (data.defaultWindows as TimeWindow[])
                  : [],
              };
            });
            list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
            setState((prev) => ({ ...prev, staff: list }));
          },
          (err) => reportError(err, OperationType.LIST, staffPath)
        )
      );

      // 3. Machines subcollection
      const machinesPath = `${wsPath}/machines`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'medslot_workspaces', activeUid, 'machines'),
            where('ownerId', '==', activeUid),
            limit(200)
          ),
          (snap) => {
            const list: Machine[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                code: String(data.code ?? ''),
                name: String(data.name ?? ''),
                room: String(data.room ?? ''),
                maxCapacity: Number(data.maxCapacity ?? 1),
                capacityWindowMinutes: Number(data.capacityWindowMinutes ?? 60),
                active: Boolean(data.active),
              };
            });
            list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
            setState((prev) => ({ ...prev, machines: list }));
          },
          (err) => reportError(err, OperationType.LIST, machinesPath)
        )
      );

      // 4. Procedures subcollection
      const procsPath = `${wsPath}/procedures`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'medslot_workspaces', activeUid, 'procedures'),
            where('ownerId', '==', activeUid),
            limit(200)
          ),
          (snap) => {
            const list: Procedure[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                id: d.id,
                code: String(data.code ?? ''),
                name: String(data.name ?? ''),
                staffRequirements: Array.isArray(data.staffRequirements)
                  ? (data.staffRequirements as Procedure['staffRequirements'])
                  : [],
                machineIds: Array.isArray(data.machineIds)
                  ? (data.machineIds as string[])
                  : [],
                machineDurationMinutes: Number(data.machineDurationMinutes ?? 0),
                bufferMinutes: Number(data.bufferMinutes ?? 0),
              };
            });
            list.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
            setState((prev) => ({ ...prev, procedures: list }));
          },
          (err) => reportError(err, OperationType.LIST, procsPath)
        )
      );

      // 5. Daily rosters subcollection
      const rostersPath = `${wsPath}/dailyRosters`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'medslot_workspaces', activeUid, 'dailyRosters'),
            where('ownerId', '==', activeUid),
            limit(400)
          ),
          (snap) => {
            const map: Record<string, DailyStaffEntry[]> = {};
            for (const d of snap.docs) {
              const data = d.data();
              map[d.id] = Array.isArray(data.entries)
                ? (data.entries as DailyStaffEntry[])
                : [];
            }
            setState((prev) => ({ ...prev, dailyRosters: map }));
          },
          (err) => reportError(err, OperationType.LIST, rostersPath)
        )
      );

      // 6. Daily slots subcollection
      const slotsPath = `${wsPath}/dailySlots`;
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'medslot_workspaces', activeUid, 'dailySlots'),
            where('ownerId', '==', activeUid),
            limit(400)
          ),
          (snap) => {
            const map: Record<string, AllocatedSlot[]> = {};
            for (const d of snap.docs) {
              const data = d.data();
              map[d.id] = Array.isArray(data.slots)
                ? (data.slots as AllocatedSlot[])
                : [];
            }
            setState((prev) => ({ ...prev, dailySlots: map }));
            setLoading(false);
          },
          (err) => reportError(err, OperationType.LIST, slotsPath)
        )
      );
    }

    void initWorkspaceAndSubscribe();

    return () => {
      cancelled = true;
      for (const unsub of unsubs) unsub();
    };
  }, [reportError]);

  const persistWorkspaceTabs = useCallback(
    (nextTabs: string[]) => {
      if (!uid) return;
      const bounded = nextTabs.slice(0, 50);
      const wsPath = `medslot_workspaces/${uid}`;
      void updateDoc(doc(db, 'medslot_workspaces', uid), {
        openProcedureTabIds: bounded,
        updatedAt: serverTimestamp(),
      }).catch((err) => reportError(err, OperationType.UPDATE, wsPath));
    },
    [uid, reportError]
  );

  const persistDailySlots = useCallback(
    (date: string, nextSlots: AllocatedSlot[]) => {
      if (!uid) return;
      const path = `medslot_workspaces/${uid}/dailySlots/${date}`;
      const ref = doc(db, 'medslot_workspaces', uid, 'dailySlots', date);
      if (nextSlots.length === 0) {
        void deleteDoc(ref).catch((err) =>
          reportError(err, OperationType.DELETE, path)
        );
      } else {
        void setDoc(ref, buildDailySlotsPayload(uid, date, nextSlots)).catch((err) =>
          reportError(err, OperationType.WRITE, path)
        );
      }
    },
    [uid, reportError]
  );

  const persistDailyRoster = useCallback(
    (date: string, entries: DailyStaffEntry[]) => {
      if (!uid) return;
      const path = `medslot_workspaces/${uid}/dailyRosters/${date}`;
      const ref = doc(db, 'medslot_workspaces', uid, 'dailyRosters', date);
      void setDoc(ref, buildDailyRosterPayload(uid, date, entries)).catch((err) =>
        reportError(err, OperationType.WRITE, path)
      );
    },
    [uid, reportError]
  );

  const getRosterForDate = useCallback(
    (date: string): DailyStaffEntry[] => {
      if (state.dailyRosters[date]) {
        return state.dailyRosters[date];
      }
      return buildDefaultRoster(state.staff);
    },
    [state.dailyRosters, state.staff]
  );

  const isCustomRoster = useCallback(
    (date: string): boolean => Boolean(state.dailyRosters[date]),
    [state.dailyRosters]
  );

  const getSlotsForDate = useCallback(
    (date: string): AllocatedSlot[] => {
      const list = state.dailySlots[date] ?? [];
      return [...list].sort(
        (a, b) =>
          a.startMin - b.startMin ||
          a.endMin - b.endMin ||
          a.procedureName.localeCompare(b.procedureName)
      );
    },
    [state.dailySlots]
  );

  // ---- Slot actions ----
  const allocateProcedure = useCallback(
    (params: {
      date: string;
      procedureId: string;
      quantity: number;
      startFromMin?: number;
      endBeforeMin?: number;
      preferredMachineId?: string;
    }): AllocationBatchResult => {
      const procedure = state.procedures.find((p) => p.id === params.procedureId);
      if (!procedure) {
        return {
          addedSlots: [],
          requestedCount: params.quantity,
          failureReason: 'Không tìm thấy kỹ thuật đã chọn.',
        };
      }
      const existingSlots = state.dailySlots[params.date] ?? [];
      const hasCustom = Boolean(state.dailyRosters[params.date]);
      const roster = state.dailyRosters[params.date] ?? buildDefaultRoster(state.staff);

      const result = allocateSlotsForProcedure({
        date: params.date,
        procedure,
        quantity: params.quantity,
        existingSlots,
        roster,
        staffList: state.staff,
        machines: state.machines,
        startFromMin: params.startFromMin,
        endBeforeMin: params.endBeforeMin,
        preferredMachineId: params.preferredMachineId,
      });

      if (result.addedSlots.length > 0) {
        const nextSlots = [...existingSlots, ...result.addedSlots];
        setState((prev) => ({
          ...prev,
          dailyRosters: prev.dailyRosters[params.date]
            ? prev.dailyRosters
            : { ...prev.dailyRosters, [params.date]: roster },
          dailySlots: {
            ...prev.dailySlots,
            [params.date]: nextSlots,
          },
        }));
        if (!hasCustom) {
          persistDailyRoster(params.date, roster);
        }
        persistDailySlots(params.date, nextSlots);
      }

      return result;
    },
    [
      state.procedures,
      state.dailySlots,
      state.dailyRosters,
      state.staff,
      state.machines,
      persistDailyRoster,
      persistDailySlots,
    ]
  );

  const toggleSlotChecked = useCallback(
    (date: string, slotId: string) => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const list = state.dailySlots[date] ?? [];
      const nextSlots = list.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              checked: !slot.checked,
              checkedAt: !slot.checked ? hhmm : undefined,
            }
          : slot
      );
      setState((prev) => ({
        ...prev,
        dailySlots: { ...prev.dailySlots, [date]: nextSlots },
      }));
      persistDailySlots(date, nextSlots);
    },
    [state.dailySlots, persistDailySlots]
  );

  const checkUpToSlot = useCallback(
    (date: string, slotId: string, procedureId?: string) => {
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;
      const list = state.dailySlots[date] ?? [];
      const scoped = [...list]
        .filter((s) => !procedureId || s.procedureId === procedureId)
        .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
      const idx = scoped.findIndex((s) => s.id === slotId);
      if (idx === -1) return;
      const idsToCheck = new Set(scoped.slice(0, idx + 1).map((s) => s.id));
      const nextSlots = list.map((s) =>
        idsToCheck.has(s.id)
          ? { ...s, checked: true, checkedAt: s.checkedAt ?? hhmm }
          : s
      );
      setState((prev) => ({
        ...prev,
        dailySlots: { ...prev.dailySlots, [date]: nextSlots },
      }));
      persistDailySlots(date, nextSlots);
    },
    [state.dailySlots, persistDailySlots]
  );

  const deleteSlot = useCallback(
    (date: string, slotId: string) => {
      const nextSlots = (state.dailySlots[date] ?? []).filter((s) => s.id !== slotId);
      setState((prev) => ({
        ...prev,
        dailySlots: { ...prev.dailySlots, [date]: nextSlots },
      }));
      persistDailySlots(date, nextSlots);
    },
    [state.dailySlots, persistDailySlots]
  );

  const clearUncheckedSlots = useCallback(
    (date: string, procedureId?: string) => {
      const nextSlots = (state.dailySlots[date] ?? []).filter(
        (s) => s.checked || (procedureId !== undefined && s.procedureId !== procedureId)
      );
      setState((prev) => ({
        ...prev,
        dailySlots: { ...prev.dailySlots, [date]: nextSlots },
      }));
      persistDailySlots(date, nextSlots);
    },
    [state.dailySlots, persistDailySlots]
  );

  const clearAllSlotsForDate = useCallback(
    (date: string, procedureId?: string) => {
      const nextSlots = procedureId
        ? (state.dailySlots[date] ?? []).filter((s) => s.procedureId !== procedureId)
        : [];
      setState((prev) => ({
        ...prev,
        dailySlots: { ...prev.dailySlots, [date]: nextSlots },
      }));
      persistDailySlots(date, nextSlots);
    },
    [state.dailySlots, persistDailySlots]
  );

  const resetCheckedForDate = useCallback(
    (date: string, procedureId?: string) => {
      const nextSlots = (state.dailySlots[date] ?? []).map((s) =>
        !procedureId || s.procedureId === procedureId
          ? { ...s, checked: false, checkedAt: undefined }
          : s
      );
      setState((prev) => ({
        ...prev,
        dailySlots: { ...prev.dailySlots, [date]: nextSlots },
      }));
      persistDailySlots(date, nextSlots);
    },
    [state.dailySlots, persistDailySlots]
  );

  // ---- Procedure Chrome Tabs ----
  const openProcedureTab = useCallback(
    (procedureId: string) => {
      const current = state.openProcedureTabIds ?? state.procedures.map((p) => p.id);
      if (current.includes(procedureId)) return;
      const nextTabs = [...current, procedureId].slice(0, 50);
      setState((prev) => ({ ...prev, openProcedureTabIds: nextTabs }));
      persistWorkspaceTabs(nextTabs);
    },
    [state.openProcedureTabIds, state.procedures, persistWorkspaceTabs]
  );

  const closeProcedureTab = useCallback(
    (procedureId: string) => {
      const current = state.openProcedureTabIds ?? state.procedures.map((p) => p.id);
      const nextTabs = current.filter((id) => id !== procedureId);
      setState((prev) => ({ ...prev, openProcedureTabIds: nextTabs }));
      persistWorkspaceTabs(nextTabs);
    },
    [state.openProcedureTabIds, state.procedures, persistWorkspaceTabs]
  );

  const openAllProcedureTabs = useCallback(() => {
    const nextTabs = state.procedures.map((p) => p.id).slice(0, 50);
    setState((prev) => ({ ...prev, openProcedureTabIds: nextTabs }));
    persistWorkspaceTabs(nextTabs);
  }, [state.procedures, persistWorkspaceTabs]);

  // ---- Daily Roster actions ----
  const toggleStaffInDayRoster = useCallback(
    (date: string, staffMember: StaffMember) => {
      const current = state.dailyRosters[date] ?? buildDefaultRoster(state.staff);
      const exists = current.some((e) => e.staffId === staffMember.id);
      const next = exists
        ? current.filter((e) => e.staffId !== staffMember.id)
        : [
            ...current,
            {
              staffId: staffMember.id,
              windows: staffMember.defaultWindows.map((w) => ({ ...w })),
            },
          ];
      setState((prev) => ({
        ...prev,
        dailyRosters: { ...prev.dailyRosters, [date]: next },
      }));
      persistDailyRoster(date, next);
    },
    [state.dailyRosters, state.staff, persistDailyRoster]
  );

  const updateStaffWindowsForDate = useCallback(
    (date: string, staffId: string, windows: TimeWindow[]) => {
      const current = state.dailyRosters[date] ?? buildDefaultRoster(state.staff);
      const next = current.map((e) =>
        e.staffId === staffId ? { ...e, windows } : e
      );
      setState((prev) => ({
        ...prev,
        dailyRosters: { ...prev.dailyRosters, [date]: next },
      }));
      persistDailyRoster(date, next);
    },
    [state.dailyRosters, state.staff, persistDailyRoster]
  );

  const copyRosterToNextDays = useCallback(
    (date: string, days: number) => {
      const count = Math.max(1, Math.min(90, Math.round(days)));
      const source = state.dailyRosters[date] ?? buildDefaultRoster(state.staff);
      const nextRosters = { ...state.dailyRosters };
      const targets: Array<{ date: string; entries: DailyStaffEntry[] }> = [];

      for (let i = 1; i <= count; i++) {
        const targetDate = shiftDateStr(date, i);
        const cloned = source.map((e) => ({
          staffId: e.staffId,
          windows: e.windows.map((w) => ({ ...w })),
        }));
        nextRosters[targetDate] = cloned;
        targets.push({ date: targetDate, entries: cloned });
      }

      setState((prev) => ({ ...prev, dailyRosters: nextRosters }));

      if (!uid) return;
      const batch = writeBatch(db);
      for (const item of targets) {
        const ref = doc(db, 'medslot_workspaces', uid, 'dailyRosters', item.date);
        batch.set(ref, buildDailyRosterPayload(uid, item.date, item.entries));
      }
      void batch
        .commit()
        .catch((err) =>
          reportError(err, OperationType.WRITE, `medslot_workspaces/${uid}/dailyRosters`)
        );
    },
    [state.dailyRosters, state.staff, uid, reportError]
  );

  const resetDayRosterToDefault = useCallback(
    (date: string) => {
      setState((prev) => {
        const nextRosters = { ...prev.dailyRosters };
        delete nextRosters[date];
        return { ...prev, dailyRosters: nextRosters };
      });
      if (!uid) return;
      const path = `medslot_workspaces/${uid}/dailyRosters/${date}`;
      void deleteDoc(doc(db, 'medslot_workspaces', uid, 'dailyRosters', date)).catch(
        (err) => reportError(err, OperationType.DELETE, path)
      );
    },
    [uid, reportError]
  );

  // ---- Master Staff CRUD ----
  const saveStaffMember = useCallback(
    (member: StaffMember) => {
      const safeId = sanitizeId(member.id, 'st');
      const normalized = { ...member, id: safeId };
      setState((prev) => {
        const exists = prev.staff.some((s) => s.id === safeId);
        return {
          ...prev,
          staff: exists
            ? prev.staff.map((s) => (s.id === safeId ? normalized : s))
            : [...prev.staff, normalized],
        };
      });
      if (!uid) return;
      const path = `medslot_workspaces/${uid}/staff/${safeId}`;
      void setDoc(
        doc(db, 'medslot_workspaces', uid, 'staff', safeId),
        buildStaffPayload(uid, normalized)
      ).catch((err) => reportError(err, OperationType.WRITE, path));
    },
    [uid, reportError]
  );

  const deleteStaffMember = useCallback(
    (staffId: string) => {
      const affectedRosters: Array<{ date: string; entries: DailyStaffEntry[] }> = [];
      const nextRosters: Record<string, DailyStaffEntry[]> = {};
      for (const [d, entries] of Object.entries(state.dailyRosters)) {
        const filtered = entries.filter((e) => e.staffId !== staffId);
        nextRosters[d] = filtered;
        if (filtered.length !== entries.length) {
          affectedRosters.push({ date: d, entries: filtered });
        }
      }

      const affectedProcs: Procedure[] = [];
      const nextProcedures = state.procedures.map((proc) => {
        let changed = false;
        const reqs = proc.staffRequirements.map((req) => {
          if (req.allowedStaffIds && req.allowedStaffIds.includes(staffId)) {
            changed = true;
            return {
              ...req,
              allowedStaffIds: req.allowedStaffIds.filter((id) => id !== staffId),
            };
          }
          return req;
        });
        const nextProc = changed ? { ...proc, staffRequirements: reqs } : proc;
        if (changed) affectedProcs.push(nextProc);
        return nextProc;
      });

      setState((prev) => ({
        ...prev,
        staff: prev.staff.filter((s) => s.id !== staffId),
        dailyRosters: nextRosters,
        procedures: nextProcedures,
      }));

      if (!uid) return;
      const batch = writeBatch(db);
      batch.delete(doc(db, 'medslot_workspaces', uid, 'staff', staffId));
      for (const r of affectedRosters) {
        batch.set(
          doc(db, 'medslot_workspaces', uid, 'dailyRosters', r.date),
          buildDailyRosterPayload(uid, r.date, r.entries)
        );
      }
      for (const p of affectedProcs) {
        batch.set(
          doc(db, 'medslot_workspaces', uid, 'procedures', p.id),
          buildProcedurePayload(uid, p)
        );
      }
      void batch
        .commit()
        .catch((err) =>
          reportError(err, OperationType.DELETE, `medslot_workspaces/${uid}/staff/${staffId}`)
        );
    },
    [state.dailyRosters, state.procedures, uid, reportError]
  );

  // ---- Machine CRUD ----
  const saveMachine = useCallback(
    (machine: Machine) => {
      const safeId = sanitizeId(machine.id, 'mc');
      const normalized = { ...machine, id: safeId };
      setState((prev) => {
        const exists = prev.machines.some((m) => m.id === safeId);
        return {
          ...prev,
          machines: exists
            ? prev.machines.map((m) => (m.id === safeId ? normalized : m))
            : [...prev.machines, normalized],
        };
      });
      if (!uid) return;
      const path = `medslot_workspaces/${uid}/machines/${safeId}`;
      void setDoc(
        doc(db, 'medslot_workspaces', uid, 'machines', safeId),
        buildMachinePayload(uid, normalized)
      ).catch((err) => reportError(err, OperationType.WRITE, path));
    },
    [uid, reportError]
  );

  const deleteMachine = useCallback(
    (machineId: string) => {
      const affectedProcs: Procedure[] = [];
      const nextProcedures = state.procedures.map((p) => {
        if (!p.machineIds.includes(machineId)) return p;
        const updated = {
          ...p,
          machineIds: p.machineIds.filter((id) => id !== machineId),
        };
        affectedProcs.push(updated);
        return updated;
      });

      setState((prev) => ({
        ...prev,
        machines: prev.machines.filter((m) => m.id !== machineId),
        procedures: nextProcedures,
      }));

      if (!uid) return;
      const batch = writeBatch(db);
      batch.delete(doc(db, 'medslot_workspaces', uid, 'machines', machineId));
      for (const p of affectedProcs) {
        batch.set(
          doc(db, 'medslot_workspaces', uid, 'procedures', p.id),
          buildProcedurePayload(uid, p)
        );
      }
      void batch
        .commit()
        .catch((err) =>
          reportError(
            err,
            OperationType.DELETE,
            `medslot_workspaces/${uid}/machines/${machineId}`
          )
        );
    },
    [state.procedures, uid, reportError]
  );

  // ---- Procedure CRUD ----
  const saveProcedure = useCallback(
    (procedure: Procedure) => {
      const safeId = sanitizeId(procedure.id, 'proc');
      const normalized = { ...procedure, id: safeId };
      const exists = state.procedures.some((p) => p.id === safeId);
      const currentTabs = state.openProcedureTabIds ?? state.procedures.map((p) => p.id);
      const nextTabs =
        !exists && !currentTabs.includes(safeId)
          ? [...currentTabs, safeId].slice(0, 50)
          : currentTabs;

      setState((prev) => ({
        ...prev,
        procedures: exists
          ? prev.procedures.map((p) => (p.id === safeId ? normalized : p))
          : [...prev.procedures, normalized],
        openProcedureTabIds: nextTabs,
      }));

      if (!uid) return;
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'medslot_workspaces', uid, 'procedures', safeId),
        buildProcedurePayload(uid, normalized)
      );
      if (nextTabs !== currentTabs) {
        batch.update(doc(db, 'medslot_workspaces', uid), {
          openProcedureTabIds: nextTabs,
          updatedAt: serverTimestamp(),
        });
      }
      void batch
        .commit()
        .catch((err) =>
          reportError(
            err,
            OperationType.WRITE,
            `medslot_workspaces/${uid}/procedures/${safeId}`
          )
        );
    },
    [state.procedures, state.openProcedureTabIds, uid, reportError]
  );

  const deleteProcedure = useCallback(
    (procedureId: string) => {
      const currentTabs = state.openProcedureTabIds ?? state.procedures.map((p) => p.id);
      const nextTabs = currentTabs.filter((id) => id !== procedureId);

      const affectedStaff: StaffMember[] = [];
      const nextStaff = state.staff.map((m) => {
        if (!m.defaultWindows.some((w) => w.procedureId === procedureId)) return m;
        const updated: StaffMember = {
          ...m,
          defaultWindows: m.defaultWindows.map((w) =>
            w.procedureId === procedureId ? { ...w, procedureId: undefined } : w
          ),
        };
        affectedStaff.push(updated);
        return updated;
      });

      const affectedRosters: Array<{ date: string; entries: DailyStaffEntry[] }> = [];
      const nextRosters: Record<string, DailyStaffEntry[]> = {};
      for (const [d, entries] of Object.entries(state.dailyRosters)) {
        let changed = false;
        const updatedEntries = entries.map((entry) => {
          if (!entry.windows.some((w) => w.procedureId === procedureId)) return entry;
          changed = true;
          return {
            ...entry,
            windows: entry.windows.map((w) =>
              w.procedureId === procedureId ? { ...w, procedureId: undefined } : w
            ),
          };
        });
        nextRosters[d] = updatedEntries;
        if (changed) {
          affectedRosters.push({ date: d, entries: updatedEntries });
        }
      }

      setState((prev) => ({
        ...prev,
        staff: nextStaff,
        dailyRosters: nextRosters,
        procedures: prev.procedures.filter((p) => p.id !== procedureId),
        openProcedureTabIds: nextTabs,
      }));

      if (!uid) return;
      const batch = writeBatch(db);
      batch.delete(doc(db, 'medslot_workspaces', uid, 'procedures', procedureId));
      batch.update(doc(db, 'medslot_workspaces', uid), {
        openProcedureTabIds: nextTabs,
        updatedAt: serverTimestamp(),
      });
      for (const m of affectedStaff) {
        batch.set(
          doc(db, 'medslot_workspaces', uid, 'staff', m.id),
          buildStaffPayload(uid, m)
        );
      }
      for (const r of affectedRosters) {
        batch.set(
          doc(db, 'medslot_workspaces', uid, 'dailyRosters', r.date),
          buildDailyRosterPayload(uid, r.date, r.entries)
        );
      }
      void batch
        .commit()
        .catch((err) =>
          reportError(
            err,
            OperationType.DELETE,
            `medslot_workspaces/${uid}/procedures/${procedureId}`
          )
        );
    },
    [state.openProcedureTabIds, state.procedures, state.staff, state.dailyRosters, uid, reportError]
  );

  // ---- Import / Export / Reset ----
  const exportJson = useCallback(() => {
    return JSON.stringify(state, null, 2);
  }, [state]);

  const importJson = useCallback(
    (raw: string): boolean => {
      try {
        const parsed = JSON.parse(raw) as Partial<AppState>;
        if (
          !Array.isArray(parsed.staff) ||
          !Array.isArray(parsed.machines) ||
          !Array.isArray(parsed.procedures)
        ) {
          return false;
        }
        const nextState: AppState = {
          staff: parsed.staff,
          machines: parsed.machines,
          procedures: parsed.procedures,
          dailyRosters: parsed.dailyRosters ?? {},
          dailySlots: parsed.dailySlots ?? {},
          openProcedureTabIds: Array.isArray(parsed.openProcedureTabIds)
            ? parsed.openProcedureTabIds.slice(0, 50)
            : parsed.procedures.map((p) => p.id).slice(0, 50),
        };
        setState(nextState);

        if (uid) {
          const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [];
          for (const s of nextState.staff) {
            const safeId = sanitizeId(s.id, 'st');
            ops.push((b) =>
              b.set(
                doc(db, 'medslot_workspaces', uid, 'staff', safeId),
                buildStaffPayload(uid, { ...s, id: safeId })
              )
            );
          }
          for (const m of nextState.machines) {
            const safeId = sanitizeId(m.id, 'mc');
            ops.push((b) =>
              b.set(
                doc(db, 'medslot_workspaces', uid, 'machines', safeId),
                buildMachinePayload(uid, { ...m, id: safeId })
              )
            );
          }
          for (const p of nextState.procedures) {
            const safeId = sanitizeId(p.id, 'proc');
            ops.push((b) =>
              b.set(
                doc(db, 'medslot_workspaces', uid, 'procedures', safeId),
                buildProcedurePayload(uid, { ...p, id: safeId })
              )
            );
          }
          for (const [d, entries] of Object.entries(nextState.dailyRosters)) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
              ops.push((b) =>
                b.set(
                  doc(db, 'medslot_workspaces', uid, 'dailyRosters', d),
                  buildDailyRosterPayload(uid, d, entries)
                )
              );
            }
          }
          for (const [d, slots] of Object.entries(nextState.dailySlots)) {
            if (/^\d{4}-\d{2}-\d{2}$/.test(d) && slots.length > 0) {
              ops.push((b) =>
                b.set(
                  doc(db, 'medslot_workspaces', uid, 'dailySlots', d),
                  buildDailySlotsPayload(uid, d, slots)
                )
              );
            }
          }
          ops.push((b) =>
            b.update(doc(db, 'medslot_workspaces', uid), {
              openProcedureTabIds: nextState.openProcedureTabIds ?? [],
              updatedAt: serverTimestamp(),
            })
          );

          void (async () => {
            try {
              for (let i = 0; i < ops.length; i += 400) {
                const batch = writeBatch(db);
                for (const fn of ops.slice(i, i + 400)) fn(batch);
                await batch.commit();
              }
            } catch (err) {
              reportError(err, OperationType.WRITE, `medslot_workspaces/${uid}`);
            }
          })();
        }
        return true;
      } catch {
        return false;
      }
    },
    [uid, reportError]
  );

  const resetAllData = useCallback(() => {
    const prevStaff = state.staff;
    const prevMachines = state.machines;
    const prevProcedures = state.procedures;
    const prevRosterDates = Object.keys(state.dailyRosters);
    const prevSlotDates = Object.keys(state.dailySlots);

    setState(createInitialState());

    if (!uid) return;
    const ops: Array<(b: ReturnType<typeof writeBatch>) => void> = [
      ...prevStaff.map((s) => (b: ReturnType<typeof writeBatch>) =>
        b.delete(doc(db, 'medslot_workspaces', uid, 'staff', s.id))
      ),
      ...prevMachines.map((m) => (b: ReturnType<typeof writeBatch>) =>
        b.delete(doc(db, 'medslot_workspaces', uid, 'machines', m.id))
      ),
      ...prevProcedures.map((p) => (b: ReturnType<typeof writeBatch>) =>
        b.delete(doc(db, 'medslot_workspaces', uid, 'procedures', p.id))
      ),
      ...prevRosterDates.map((d) => (b: ReturnType<typeof writeBatch>) =>
        b.delete(doc(db, 'medslot_workspaces', uid, 'dailyRosters', d))
      ),
      ...prevSlotDates.map((d) => (b: ReturnType<typeof writeBatch>) =>
        b.delete(doc(db, 'medslot_workspaces', uid, 'dailySlots', d))
      ),
      (b: ReturnType<typeof writeBatch>) =>
        b.update(doc(db, 'medslot_workspaces', uid), {
          openProcedureTabIds: [],
          updatedAt: serverTimestamp(),
        }),
    ];

    void (async () => {
      try {
        for (let i = 0; i < ops.length; i += 400) {
          const batch = writeBatch(db);
          for (const fn of ops.slice(i, i + 400)) fn(batch);
          await batch.commit();
        }
      } catch (err) {
        reportError(err, OperationType.DELETE, `medslot_workspaces/${uid}`);
      }
    })();
  }, [state.staff, state.machines, state.procedures, state.dailyRosters, state.dailySlots, uid, reportError]);

  const openProcedureTabIds = (
    state.openProcedureTabIds ?? state.procedures.map((p) => p.id)
  ).filter((id) => state.procedures.some((p) => p.id === id));

  return {
    state,
    loading,
    syncError,
    openProcedureTabIds,
    openProcedureTab,
    closeProcedureTab,
    openAllProcedureTabs,
    getRosterForDate,
    isCustomRoster,
    getSlotsForDate,
    allocateProcedure,
    toggleSlotChecked,
    checkUpToSlot,
    deleteSlot,
    clearUncheckedSlots,
    clearAllSlotsForDate,
    resetCheckedForDate,
    toggleStaffInDayRoster,
    updateStaffWindowsForDate,
    copyRosterToNextDays,
    resetDayRosterToDefault,
    saveStaffMember,
    deleteStaffMember,
    saveMachine,
    deleteMachine,
    saveProcedure,
    deleteProcedure,
    exportJson,
    importJson,
    resetAllData,
  };
}
