# Security Specification: Adm Guru Pesantren Trubus Iman

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` workspace, `/users/{userId}/private/{docId}`, and `/users/{userId}/modules/{moduleId}` belongs exclusively to `userId == request.auth.uid`. One teacher can NEVER read, list, create, update, or delete another teacher's records.
2. **Email Verification Mandate**: All authenticated reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Parent Existence**: Subcollection writes to `private` and `modules` require `exists(/databases/$(database)/documents/users/$(userId))`.
4. **PII Isolation**: Teacher email and NIP/NIY are stored strictly in `/users/{userId}/private/account`, never on the root workspace doc.
5. **Immutable Ownership & Creation Timestamps**: `uid` and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
6. **Strict Keys & Boundary Limits**: Every document validates `keys().hasAll(...)` and `keys().hasOnly(...)` with explicit `.size()` bounds on all strings and valid module key enums matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/teacher1` with `auth = null`.
2. **Cross-Teacher Workspace Read**: `GET /users/teacher1` with `auth.uid = "teacher2"`.
3. **Cross-Teacher Module List**: `LIST /users/teacher1/modules` with `auth.uid = "teacher2"`.
4. **Unverified Email Spoofing**: `CREATE /users/teacher1` with `email_verified = false`.
5. **Identity Spoofing on Create**: `CREATE /users/teacher1` with `auth.uid = "teacher2"` or `data.uid = "teacher2"`.
6. **Shadow / Ghost Field Injection**: `CREATE /users/teacher1` including `isAdmin: true` or `role: "superadmin"`.
7. **ID Poisoning**: `CREATE /users/teacher1/modules/bad$id!` or ID > 128 chars.
8. **Orphaned Subcollection Write**: `CREATE /users/teacher1/modules/profile_config` when `/users/teacher1` parent doc does not exist.
9. **Client Timestamp Forgery**: `CREATE /users/teacher1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Immortal Field Tampering on Update**: `UPDATE /users/teacher1/modules/grades_remedial` changing `uid` or `createdAt`.
11. **Invalid Module Key Enum**: `CREATE /users/teacher1/modules/unknown_module` with `moduleKey: "unknown_module"`.
12. **Boundary String Overflow (Denial of Wallet)**: `CREATE /users/teacher1` with `displayName` string length > 160 characters.
