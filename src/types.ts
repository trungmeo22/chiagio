export type StaffRole = 'bac_si' | 'dieu_duong' | 'ky_thuat_vien';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  bac_si: 'Bác sĩ',
  dieu_duong: 'Điều dưỡng',
  ky_thuat_vien: 'Kỹ thuật viên',
};

export const STAFF_ROLE_SHORT: Record<StaffRole, string> = {
  bac_si: 'BS',
  dieu_duong: 'ĐD',
  ky_thuat_vien: 'KTV',
};

export interface TimeWindow {
  id: string;
  start: string; // "HH:MM" e.g. "07:30"
  end: string;   // "HH:MM" e.g. "11:30"
  /** Tùy chọn giới hạn khung giờ này chỉ áp dụng cho 1 kỹ thuật riêng */
  procedureId?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  code: string;
  defaultWindows: TimeWindow[];
  active: boolean;
}

export interface DailyStaffEntry {
  staffId: string;
  windows: TimeWindow[];
}

export interface Machine {
  id: string;
  name: string;
  code: string;
  room: string;
  maxCapacity: number;          // e.g. 4 procedures
  capacityWindowMinutes: number; // e.g. per 60 minutes
  active: boolean;
}

export interface ProcedureStaffRequirement {
  id: string;
  role: StaffRole;
  count: number;
  durationMinutes: number;
  /**
   * Danh sách ID nhân sự cụ thể được phép thực hiện vai trò này cho kỹ thuật.
   * Nếu bỏ trống hoặc không có, mọi nhân sự thuộc đúng chức danh đều có thể thực hiện.
   */
  allowedStaffIds?: string[];
}

export interface Procedure {
  id: string;
  code: string;
  name: string;
  staffRequirements: ProcedureStaffRequirement[];
  machineIds: string[];      // empty if no machine required
  machineDurationMinutes: number;
  bufferMinutes: number;     // gap between consecutive runs
}

export interface AssignedStaffSlot {
  staffId: string;
  staffName: string;
  role: StaffRole;
  startMin: number;
  endMin: number;
}

export interface AllocatedSlot {
  id: string;
  date: string; // "YYYY-MM-DD"
  procedureId: string;
  procedureName: string;
  procedureCode: string;
  startMin: number;
  endMin: number; // max of staff durations and machine duration
  bufferMinutes: number;
  machineId: string | null;
  machineName: string | null;
  machineStartMin: number | null;
  machineEndMin: number | null;
  assignedStaff: AssignedStaffSlot[];
  checked: boolean;
  checkedAt?: string;
  note?: string;
}

export interface ConflictItem {
  slotId: string;
  reason: string;
}

export interface AllocationBatchResult {
  addedSlots: AllocatedSlot[];
  requestedCount: number;
  failureReason?: string;
}

export interface AppState {
  staff: StaffMember[];
  machines: Machine[];
  procedures: Procedure[];
  // Keyed by "YYYY-MM-DD"
  dailyRosters: Record<string, DailyStaffEntry[]>;
  // Keyed by "YYYY-MM-DD"
  dailySlots: Record<string, AllocatedSlot[]>;
  // Ordered list of procedure IDs currently opened as browser-like tabs
  openProcedureTabIds?: string[];
}

export type ActiveTab = 'slots' | 'calendar' | 'settings' | 'timeline';
