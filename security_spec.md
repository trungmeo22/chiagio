# MedSlot Security Specification (Dedicated `medslot-db`)

## 1. Data Invariants
1. **Strict Multi-App & User Isolation**: All MedSlot data resides in the dedicated Firestore database `medslot-db` under `/medslot_workspaces/{workspaceId}` where `workspaceId == request.auth.uid` and `ownerId == request.auth.uid`.
2. **Master Gate Enforcement**: No subcollection document (`staff`, `machines`, `procedures`, `dailyRosters`, `dailySlots`) may be read or written unless the parent `/medslot_workspaces/{workspaceId}` exists and its `ownerId == request.auth.uid`.
3. **Verified Identity**: All read/write operations require an authenticated, email-verified user (`request.auth != null && request.auth.token.email_verified == true`).
4. **Immutable Ownership & Timestamps**: `ownerId`, `createdAt` (workspace), and `date` (dailyRosters/dailySlots) are strictly immutable after creation. All `createdAt`/`updatedAt` timestamps must strictly equal `request.time`.
5. **Bounded Arrays & Strings**: Every string enforces explicit `.size()` bounds; every array enforces explicit `.size() <= MAX` and validates its first element type when non-empty.
6. **Zero Shadow Fields**: Every create checks `keys().hasAll(...) && keys().hasOnly(...)`; every update validates via `isValid[Entity](incoming())` and `incoming().diff(existing()).affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read/Write**: Reading `/medslot_workspaces/userA` with `auth == null`.
2. **Unverified Email Write**: Creating `/medslot_workspaces/userA` with `email_verified: false`.
3. **Cross-Tenant Workspace Spoofing**: User B creating `/medslot_workspaces/userA` or setting `ownerId: "userA"`.
4. **Orphan Subcollection Write**: Creating `/medslot_workspaces/nonexistent/staff/st_1` when parent workspace doc does not exist.
5. **Shadow Field Injection on Workspace**: Updating `/medslot_workspaces/userA` with an unexpected `isAdmin: true` ghost field.
6. **Immutable Field Tampering**: Updating `createdAt` or `ownerId` on `/medslot_workspaces/userA`.
7. **Forged Client Timestamp**: Creating a `staff` doc with a client-supplied `updatedAt` != `request.time`.
8. **ID Poisoning Attack**: Creating a `staff` doc with a 200-character or invalid-character ID (`../evil`).
9. **Value Poisoning on Role Enum**: Writing `role: "superadmin"` instead of `bac_si | dieu_duong | ky_thuat_vien`.
10. **Array Exhaustion Attack**: Writing `openProcedureTabIds` with 51+ entries or `defaultWindows` with 0 or 11+ entries.
11. **Malformed Date Key**: Creating `/medslot_workspaces/userA/dailySlots/not-a-date` where `dateId != incoming().date` or regex fails.
12. **Blanket Collection Scraping**: Listing `/medslot_workspaces/userA/staff` as User B without ownership.
