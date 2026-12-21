# Security Specification: Adm Guru Pesantren Trubus Iman

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` workspace, `/users/{userId}/private/{docId}`, and `/users/{userId}/modules/{moduleId}` belongs exclusively to `userId == request.auth.uid`. One teacher can NEVER read, list, create, update, or delete another teacher's records.
2. **Email Verification Mandate**: All authenticated reads and writes require `request.auth != null && request.auth.token.email_verified == true`. Admin checks ALSO strictly require `email_verified == true`.
3. **Master Gate Parent Existence**: Subcollection writes to `private` and `modules` require `exists(/databases/$(database)/documents/users/$(userId))`.
4. **PII Isolation**: Teacher email and NIP/NIY are stored strictly in `/users/{userId}/private/account`. Student master roster (`/global_config/master_roster`) requires a verified authenticated user to read (`get`), never unauthenticated access.
5. **Central Admin Control**: `/global_config/master` (non-PII branding, Kop Surat, announcements, version history, sync metadata) is readable via direct `get` by all devices (no `list`) so even the login screen displays live Admin branding. Only the verified Admin (`kaizura01@gmail.com`) may create or update `/global_config/*`. Deletes are denied.
6. **Immutable Ownership & Creation Timestamps**: `uid`, `configKey`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on update.
7. **Strict Keys, Array Bounds & Size Limits**: Every document validates `keys().hasAll(...)` and `keys().hasOnly(...)`, explicit `.size()` bounds on strings and bounded arrays (`announcements <= 50`, `versionHistory <= 50`, `classes <= 200`, `students <= 2500`), and valid enum/regex guards matching `firebase-blueprint.json`.

## 2. Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated User Read**: `GET /users/teacher1` with `auth = null`.
2. **Cross-Teacher Workspace Read**: `GET /users/teacher1` with `auth.uid = "teacher2"`.
3. **Cross-Teacher Module List**: `LIST /users/teacher1/modules` with `auth.uid = "teacher2"`.
4. **Unverified Email Spoofing**: `CREATE /users/teacher1` with `email_verified = false`.
5. **Admin Email Spoofing**: `UPDATE /global_config/master` with `email = "kaizura01@gmail.com"` and `email_verified = false`.
6. **Non-Admin Global Config Write**: `UPDATE /global_config/master` with verified non-admin email `"guru@example.com"`.
7. **Unauthenticated Master Roster Read (Student PII)**: `GET /global_config/master_roster` with `auth = null`.
8. **Global Config Collection Listing**: `LIST /global_config` by any user (including admin).
9. **Identity Spoofing on Create**: `CREATE /users/teacher1` with `auth.uid = "teacher2"` or `data.uid = "teacher2"`.
10. **Shadow / Ghost Field Injection**: `CREATE /global_config/master` including `isAdmin: true` or `CREATE /users/teacher1` including `role: "superadmin"`.
11. **ID Poisoning & Unbounded Array**: `CREATE /users/teacher1/modules/bad$id!` or `UPDATE /global_config/master` with `announcements.size() > 50`.
12. **Immortal Field Tampering & Forged Timestamps**: `UPDATE /global_config/master` changing `configKey` or `createdAt`, or `CREATE` with client timestamp instead of `request.time`.
