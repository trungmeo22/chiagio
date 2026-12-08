import { AppState, DailyStaffEntry, StaffMember } from '../types';

export function buildDefaultRoster(staff: StaffMember[]): DailyStaffEntry[] {
  return staff
    .filter((s) => s.active)
    .map((s) => ({
      staffId: s.id,
      windows: s.defaultWindows.map((w) => ({ ...w })),
    }));
}

export function createInitialState(): AppState {
  return {
    staff: [],
    machines: [],
    procedures: [],
    dailyRosters: {},
    dailySlots: {},
    openProcedureTabIds: [],
  };
}
