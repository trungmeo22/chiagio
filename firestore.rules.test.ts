/**
 * MedSlot Firestore Security Rules Verification Specification
 * Covers all 12 adversarial "Dirty Dozen" payloads from security_spec.md.
 * Run with @firebase/rules-unit-testing against a local Firestore emulator.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated workspace read',
    operation: 'get',
    path: '/medslot_workspaces/userA',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email workspace create',
    operation: 'create',
    path: '/medslot_workspaces/userA',
    auth: { uid: 'userA', emailVerified: false },
    payload: { ownerId: 'userA', name: 'Khoa A', openProcedureTabIds: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant workspace spoofing',
    operation: 'create',
    path: '/medslot_workspaces/userA',
    auth: { uid: 'userB', emailVerified: true },
    payload: { ownerId: 'userA', name: 'Hijack', openProcedureTabIds: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Orphan staff write without parent workspace',
    operation: 'create',
    path: '/medslot_workspaces/ghostWs/staff/st_1',
    auth: { uid: 'ghostWs', emailVerified: true },
    payload: {
      ownerId: 'ghostWs',
      code: 'BS01',
      name: 'BS A',
      role: 'bac_si',
      active: true,
      defaultWindows: [{ id: 'w1', start: '07:30', end: '11:30' }],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection on update',
    operation: 'update',
    path: '/medslot_workspaces/userA',
    auth: { uid: 'userA', emailVerified: true },
    payload: { name: 'Khoa A', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Immutable ownerId modification',
    operation: 'update',
    path: '/medslot_workspaces/userA',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Client-forged updatedAt timestamp',
    operation: 'create',
    path: '/medslot_workspaces/userA/machines/mc_1',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      ownerId: 'userA',
      code: 'M1',
      name: 'Machine 1',
      room: 'P101',
      maxCapacity: 4,
      capacityWindowMinutes: 60,
      active: true,
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID poisoning with oversized doc ID',
    operation: 'create',
    path: `/medslot_workspaces/userA/staff/${'a'.repeat(160)}`,
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', code: 'BS01', name: 'BS A', role: 'bac_si', active: true, defaultWindows: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Invalid staff role enum value poisoning',
    operation: 'create',
    path: '/medslot_workspaces/userA/staff/st_bad',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      ownerId: 'userA',
      code: 'BS01',
      name: 'BS A',
      role: 'superadmin',
      active: true,
      defaultWindows: [{ id: 'w1', start: '07:30', end: '11:30' }],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Array exhaustion exceeding max bounds',
    operation: 'update',
    path: '/medslot_workspaces/userA',
    auth: { uid: 'userA', emailVerified: true },
    payload: {
      openProcedureTabIds: Array.from({ length: 60 }, (_, i) => `proc_${i}`),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Malformed dateId on dailySlots',
    operation: 'create',
    path: '/medslot_workspaces/userA/dailySlots/invalid-date',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', date: 'invalid-date', slots: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Cross-user list scraping on staff subcollection',
    operation: 'list',
    path: '/medslot_workspaces/userA/staff',
    auth: { uid: 'userB', emailVerified: true },
    expected: 'PERMISSION_DENIED',
  },
];
