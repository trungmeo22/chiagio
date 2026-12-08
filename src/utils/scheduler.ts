import {
  AllocatedSlot,
  AllocationBatchResult,
  AssignedStaffSlot,
  ConflictItem,
  DailyStaffEntry,
  Machine,
  Procedure,
  ProcedureStaffRequirement,
  StaffMember,
  STAFF_ROLE_LABELS,
} from '../types';
import { createId, isValidWindow, minToTime, parseTimeToMin } from './time';

interface ParsedWindow {
  start: number;
  end: number;
  procedureId?: string;
}

export function isStaffQualifiedForRequirement(
  member: StaffMember,
  req: ProcedureStaffRequirement
): boolean {
  if (member.role !== req.role) return false;
  if (req.allowedStaffIds && req.allowedStaffIds.length > 0) {
    return req.allowedStaffIds.includes(member.id);
  }
  return true;
}

export function getQualifiedStaffForProcedure(
  procedure: Procedure,
  staffList: StaffMember[]
): StaffMember[] {
  const matched = new Map<string, StaffMember>();
  for (const req of procedure.staffRequirements) {
    for (const member of staffList) {
      if (member.active && isStaffQualifiedForRequirement(member, req)) {
        matched.set(member.id, member);
      }
    }
  }
  return Array.from(matched.values());
}

export function getProceduresForStaff(
  staffMember: StaffMember,
  procedures: Procedure[]
): Procedure[] {
  return procedures.filter((proc) =>
    proc.staffRequirements.some((req) => isStaffQualifiedForRequirement(staffMember, req))
  );
}

function getParsedWindows(entry: DailyStaffEntry): ParsedWindow[] {
  return entry.windows
    .filter(isValidWindow)
    .map((w) => ({
      start: parseTimeToMin(w.start),
      end: parseTimeToMin(w.end),
      procedureId: w.procedureId || undefined,
    }))
    .sort((a, b) => a.start - b.start);
}

function fitsInsideAnyWindow(
  start: number,
  end: number,
  windows: ParsedWindow[],
  procedureId?: string
): boolean {
  return windows.some(
    (w) =>
      start >= w.start &&
      end <= w.end &&
      (!w.procedureId || !procedureId || w.procedureId === procedureId)
  );
}

function intervalsOverlap(
  startA: number,
  endA: number,
  bufferA: number,
  startB: number,
  endB: number,
  bufferB: number
): boolean {
  return startA < endB + bufferB && startB < endA + bufferA;
}

function satisfiesMachineCapacity(
  existingStarts: number[],
  candidateStart: number,
  maxCapacity: number,
  windowMinutes: number
): boolean {
  if (maxCapacity <= 0) return false;
  if (windowMinutes <= 0) return true;
  const allStarts = [...existingStarts, candidateStart].sort((a, b) => a - b);
  let left = 0;
  for (let right = 0; right < allStarts.length; right++) {
    while (allStarts[right] - allStarts[left] >= windowMinutes) {
      left++;
    }
    if (right - left + 1 > maxCapacity) {
      return false;
    }
  }
  return true;
}

export interface AllocateOptions {
  date: string;
  procedure: Procedure;
  quantity: number;
  existingSlots: AllocatedSlot[];
  roster: DailyStaffEntry[];
  staffList: StaffMember[];
  machines: Machine[];
  startFromMin?: number;
  endBeforeMin?: number;
  preferredMachineId?: string;
}

/**
 * Finds and allocates up to `quantity` conflict-free slots for a procedure on a given date.
 * Enforces:
 *  - Every participating staff member is authorized for that specific procedure & role (`allowedStaffIds`)
 *  - Every participating staff member works on `date` and `[t, t + roleDuration]` fits inside their fixed daily windows
 *  - Zero overlapping intervals (including buffer) for every staff member across all procedures
 *  - Zero overlapping intervals (including buffer) for the selected machine
 *  - Strict sliding-window machine capacity (`maxCapacity` per `capacityWindowMinutes`)
 */
export function allocateSlotsForProcedure(options: AllocateOptions): AllocationBatchResult {
  const {
    date,
    procedure,
    quantity,
    existingSlots,
    roster,
    staffList,
    machines,
    startFromMin = 0,
    endBeforeMin = 24 * 60,
    preferredMachineId,
  } = options;

  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const rosterWindowsMap = new Map<string, ParsedWindow[]>();
  for (const entry of roster) {
    const member = staffMap.get(entry.staffId);
    if (!member || !member.active) continue;
    const wins = getParsedWindows(entry);
    if (wins.length > 0) {
      rosterWindowsMap.set(entry.staffId, wins);
    }
  }

  // Validate per-requirement qualified staff availability upfront for clear error messages
  for (const req of procedure.staffRequirements) {
    const qualifiedOnDuty = Array.from(rosterWindowsMap.entries()).filter(([id, wins]) => {
      const m = staffMap.get(id);
      if (!m || !isStaffQualifiedForRequirement(m, req)) return false;
      return wins.some((w) => !w.procedureId || w.procedureId === procedure.id);
    });
    if (qualifiedOnDuty.length < req.count) {
      const label = STAFF_ROLE_LABELS[req.role];
      return {
        addedSlots: [],
        requestedCount: quantity,
        failureReason: `Ngày này chỉ có ${qualifiedOnDuty.length} ${label} có khung giờ phù hợp cho "${procedure.name}" đang trực (cần ${req.count}). Vui lòng kiểm tra lịch trực, khung giờ kỹ thuật hoặc danh sách nhân sự của kỹ thuật này.`,
      };
    }
  }

  const requiresMachine = procedure.machineIds.length > 0;
  let candidateMachines: Machine[] = [];
  if (requiresMachine) {
    const allowedSet = new Set(procedure.machineIds);
    candidateMachines = machines.filter(
      (m) =>
        m.active &&
        allowedSet.has(m.id) &&
        (!preferredMachineId || m.id === preferredMachineId)
    );
    if (candidateMachines.length === 0) {
      return {
        addedSlots: [],
        requestedCount: quantity,
        failureReason: `Không có máy tương thích đang hoạt động cho kỹ thuật "${procedure.name}".`,
      };
    }
  }

  // Determine search bounds from all active roster windows
  let minPossibleStart = 24 * 60;
  let maxPossibleEnd = 0;
  for (const wins of rosterWindowsMap.values()) {
    for (const w of wins) {
      if (w.start < minPossibleStart) minPossibleStart = w.start;
      if (w.end > maxPossibleEnd) maxPossibleEnd = w.end;
    }
  }
  if (minPossibleStart >= maxPossibleEnd) {
    return {
      addedSlots: [],
      requestedCount: quantity,
      failureReason: 'Chưa có nhân sự nào được xếp khung giờ làm việc cho ngày này.',
    };
  }

  const searchStart = Math.max(minPossibleStart, startFromMin);
  const searchEnd = Math.min(maxPossibleEnd, endBeforeMin);

  const workingSlots: AllocatedSlot[] = [...existingSlots];
  const addedSlots: AllocatedSlot[] = [];

  const maxRoleDuration = procedure.staffRequirements.reduce(
    (max, r) => Math.max(max, r.durationMinutes),
    0
  );
  const totalDuration = Math.max(
    maxRoleDuration,
    requiresMachine ? procedure.machineDurationMinutes : 0,
    1
  );

  let hitCapacityLimit = false;
  let hitStaffOverlap = false;

  for (let n = 0; n < quantity; n++) {
    let foundSlot: AllocatedSlot | null = null;

    const staffBusy = new Map<string, Array<{ start: number; end: number; buffer: number }>>();
    const staffLoad = new Map<string, number>();
    const machineBusy = new Map<string, Array<{ start: number; end: number; buffer: number }>>();
    const machineStarts = new Map<string, number[]>();
    const machineLoad = new Map<string, number>();

    for (const slot of workingSlots) {
      for (const st of slot.assignedStaff) {
        const list = staffBusy.get(st.staffId) ?? [];
        list.push({ start: st.startMin, end: st.endMin, buffer: slot.bufferMinutes });
        staffBusy.set(st.staffId, list);
        staffLoad.set(st.staffId, (staffLoad.get(st.staffId) ?? 0) + (st.endMin - st.startMin));
      }
      if (slot.machineId && slot.machineStartMin !== null && slot.machineEndMin !== null) {
        const mList = machineBusy.get(slot.machineId) ?? [];
        mList.push({
          start: slot.machineStartMin,
          end: slot.machineEndMin,
          buffer: slot.bufferMinutes,
        });
        machineBusy.set(slot.machineId, mList);
        const starts = machineStarts.get(slot.machineId) ?? [];
        starts.push(slot.machineStartMin);
        machineStarts.set(slot.machineId, starts);
        machineLoad.set(slot.machineId, (machineLoad.get(slot.machineId) ?? 0) + 1);
      }
    }

    // Sort requirements: more restricted (smaller allowedStaffIds pool) & longer duration first
    const sortedReqs = [...procedure.staffRequirements].sort((a, b) => {
      const aRestricted = a.allowedStaffIds && a.allowedStaffIds.length > 0 ? a.allowedStaffIds.length : 9999;
      const bRestricted = b.allowedStaffIds && b.allowedStaffIds.length > 0 ? b.allowedStaffIds.length : 9999;
      if (aRestricted !== bRestricted) return aRestricted - bRestricted;
      return b.durationMinutes - a.durationMinutes;
    });

    // Scan minute by minute for earliest valid conflict-free start time
    for (let t = searchStart; t + totalDuration <= searchEnd; t++) {
      // 1. Check machine availability & capacity
      let chosenMachine: Machine | null = null;
      if (requiresMachine) {
        const mEnd = t + procedure.machineDurationMinutes;
        const availableMachines = candidateMachines.filter((m) => {
          const busyList = machineBusy.get(m.id) ?? [];
          const hasOverlap = busyList.some((b) =>
            intervalsOverlap(t, mEnd, procedure.bufferMinutes, b.start, b.end, b.buffer)
          );
          if (hasOverlap) return false;
          const starts = machineStarts.get(m.id) ?? [];
          const okCap = satisfiesMachineCapacity(
            starts,
            t,
            m.maxCapacity,
            m.capacityWindowMinutes
          );
          if (!okCap) {
            hitCapacityLimit = true;
            return false;
          }
          return true;
        });

        if (availableMachines.length === 0) continue;

        availableMachines.sort(
          (a, b) => (machineLoad.get(a.id) ?? 0) - (machineLoad.get(b.id) ?? 0)
        );
        chosenMachine = availableMachines[0];
      }

      // 2. Check qualified staff availability for every requirement
      const pickedIds = new Set<string>();
      const assignedStaff: AssignedStaffSlot[] = [];
      let allRolesSatisfied = true;

      for (const req of sortedReqs) {
        const sEnd = t + req.durationMinutes;
        const eligible: StaffMember[] = [];

        for (const [staffId, wins] of rosterWindowsMap.entries()) {
          if (pickedIds.has(staffId)) continue;
          const member = staffMap.get(staffId);
          if (!member || !isStaffQualifiedForRequirement(member, req)) continue;
          if (!fitsInsideAnyWindow(t, sEnd, wins, procedure.id)) continue;

          const busyList = staffBusy.get(staffId) ?? [];
          const hasOverlap = busyList.some((b) =>
            intervalsOverlap(t, sEnd, procedure.bufferMinutes, b.start, b.end, b.buffer)
          );
          if (hasOverlap) {
            hitStaffOverlap = true;
            continue;
          }
          eligible.push(member);
        }

        if (eligible.length < req.count) {
          allRolesSatisfied = false;
          break;
        }

        eligible.sort((a, b) => (staffLoad.get(a.id) ?? 0) - (staffLoad.get(b.id) ?? 0));

        for (let i = 0; i < req.count; i++) {
          const picked = eligible[i];
          pickedIds.add(picked.id);
          assignedStaff.push({
            staffId: picked.id,
            staffName: picked.name,
            role: picked.role,
            startMin: t,
            endMin: sEnd,
          });
        }
      }

      if (!allRolesSatisfied) continue;

      const roleOrder = { bac_si: 0, dieu_duong: 1, ky_thuat_vien: 2 };
      assignedStaff.sort((a, b) => roleOrder[a.role] - roleOrder[b.role]);

      foundSlot = {
        id: createId('slot'),
        date,
        procedureId: procedure.id,
        procedureName: procedure.name,
        procedureCode: procedure.code,
        startMin: t,
        endMin: t + totalDuration,
        bufferMinutes: procedure.bufferMinutes,
        machineId: chosenMachine ? chosenMachine.id : null,
        machineName: chosenMachine ? chosenMachine.name : null,
        machineStartMin: chosenMachine ? t : null,
        machineEndMin: chosenMachine ? t + procedure.machineDurationMinutes : null,
        assignedStaff,
        checked: false,
      };
      break;
    }

    if (!foundSlot) {
      break;
    }

    workingSlots.push(foundSlot);
    addedSlots.push(foundSlot);
  }

  let failureReason: string | undefined;
  if (addedSlots.length < quantity) {
    if (hitCapacityLimit && addedSlots.length === 0) {
      failureReason = `Máy đã đạt công suất tối đa trong khung giờ cho phép. Không thể chia thêm mốc giờ cho "${procedure.name}".`;
    } else if (hitCapacityLimit) {
      failureReason = `Chỉ chia được ${addedSlots.length}/${quantity} mốc do hết khung giờ nhân sự phù hợp hoặc đạt công suất tối đa của máy.`;
    } else if (hitStaffOverlap) {
      failureReason = `Chỉ chia được ${addedSlots.length}/${quantity} mốc vì nhân sự phụ trách kỹ thuật này đã kín lịch trong khung giờ làm việc.`;
    } else {
      failureReason = `Chỉ chia được ${addedSlots.length}/${quantity} mốc trong khung giờ làm việc của nhân sự phụ trách kỹ thuật này.`;
    }
  }

  return {
    addedSlots,
    requestedCount: quantity,
    failureReason,
  };
}

/**
 * Audits all allocated slots on a date for any conflict (staff overlap, machine overlap,
 * machine window capacity exceeded, staff working outside their daily roster windows,
 * or staff no longer authorized for that procedure).
 */
export function auditDayConflicts(
  slots: AllocatedSlot[],
  roster: DailyStaffEntry[],
  machines: Machine[],
  procedures: Procedure[] = []
): ConflictItem[] {
  const conflicts: ConflictItem[] = [];
  const rosterMap = new Map<string, ParsedWindow[]>();
  for (const entry of roster) {
    rosterMap.set(entry.staffId, getParsedWindows(entry));
  }
  const machineMap = new Map(machines.map((m) => [m.id, m]));
  const procedureMap = new Map(procedures.map((p) => [p.id, p]));

  for (let i = 0; i < slots.length; i++) {
    const a = slots[i];
    const proc = procedureMap.get(a.procedureId);

    for (const st of a.assignedStaff) {
      const wins = rosterMap.get(st.staffId);
      if (!wins || wins.length === 0) {
        conflicts.push({
          slotId: a.id,
          reason: `${st.staffName} không có trong lịch trực ngày này.`,
        });
      } else if (!fitsInsideAnyWindow(st.startMin, st.endMin, wins, a.procedureId)) {
        conflicts.push({
          slotId: a.id,
          reason: `${st.staffName} (${minToTime(st.startMin)}–${minToTime(st.endMin)}) nằm ngoài khung giờ cố định hoặc khung giờ kỹ thuật được phép.`,
        });
      }

      // Verify staff is still authorized for this procedure
      if (proc) {
        const matchingRoleReqs = proc.staffRequirements.filter((r) => r.role === st.role);
        const allowed = matchingRoleReqs.some(
          (r) =>
            !r.allowedStaffIds ||
            r.allowedStaffIds.length === 0 ||
            r.allowedStaffIds.includes(st.staffId)
        );
        if (matchingRoleReqs.length > 0 && !allowed) {
          conflicts.push({
            slotId: a.id,
            reason: `${st.staffName} không nằm trong danh sách nhân sự thực hiện "${proc.name}".`,
          });
        }
      }
    }

    for (let j = i + 1; j < slots.length; j++) {
      const b = slots[j];

      for (const stA of a.assignedStaff) {
        for (const stB of b.assignedStaff) {
          if (
            stA.staffId === stB.staffId &&
            intervalsOverlap(
              stA.startMin,
              stA.endMin,
              a.bufferMinutes,
              stB.startMin,
              stB.endMin,
              b.bufferMinutes
            )
          ) {
            conflicts.push({
              slotId: a.id,
              reason: `Trùng giờ nhân sự ${stA.staffName} với mốc ${minToTime(b.startMin)}.`,
            });
            conflicts.push({
              slotId: b.id,
              reason: `Trùng giờ nhân sự ${stB.staffName} với mốc ${minToTime(a.startMin)}.`,
            });
          }
        }
      }

      if (
        a.machineId &&
        b.machineId &&
        a.machineId === b.machineId &&
        a.machineStartMin !== null &&
        a.machineEndMin !== null &&
        b.machineStartMin !== null &&
        b.machineEndMin !== null &&
        intervalsOverlap(
          a.machineStartMin,
          a.machineEndMin,
          a.bufferMinutes,
          b.machineStartMin,
          b.machineEndMin,
          b.bufferMinutes
        )
      ) {
        conflicts.push({
          slotId: a.id,
          reason: `Trùng máy ${a.machineName} với mốc ${minToTime(b.startMin)}.`,
        });
        conflicts.push({
          slotId: b.id,
          reason: `Trùng máy ${b.machineName} với mốc ${minToTime(a.startMin)}.`,
        });
      }
    }
  }

  const slotsByMachine = new Map<string, AllocatedSlot[]>();
  for (const s of slots) {
    if (s.machineId && s.machineStartMin !== null) {
      const list = slotsByMachine.get(s.machineId) ?? [];
      list.push(s);
      slotsByMachine.set(s.machineId, list);
    }
  }

  for (const [mId, mSlots] of slotsByMachine.entries()) {
    const machine = machineMap.get(mId);
    if (!machine) continue;
    const sorted = [...mSlots].sort((a, b) => (a.machineStartMin ?? 0) - (b.machineStartMin ?? 0));
    let left = 0;
    for (let right = 0; right < sorted.length; right++) {
      while (
        (sorted[right].machineStartMin ?? 0) - (sorted[left].machineStartMin ?? 0) >=
        machine.capacityWindowMinutes
      ) {
        left++;
      }
      if (right - left + 1 > machine.maxCapacity) {
        conflicts.push({
          slotId: sorted[right].id,
          reason: `Máy ${machine.name} vượt công suất ${machine.maxCapacity} lượt / ${machine.capacityWindowMinutes} phút.`,
        });
      }
    }
  }

  const seen = new Set<string>();
  return conflicts.filter((c) => {
    const key = `${c.slotId}|${c.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Formats a single slot into a concise copyable clinical log string.
 */
export function formatSlotForCopy(slot: AllocatedSlot): string {
  const timeRange = `${minToTime(slot.startMin)} - ${minToTime(slot.endMin)}`;
  const staffPart = slot.assignedStaff
    .map((s) => `${s.staffName} (${minToTime(s.startMin)}-${minToTime(s.endMin)})`)
    .join(', ');
  const machinePart = slot.machineName ? ` | ${slot.machineName}` : '';
  return `${timeRange} | ${slot.procedureName} | ${staffPart}${machinePart}`;
}
