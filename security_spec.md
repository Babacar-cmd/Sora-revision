# SORA Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are explicitly denied (`allow read, write: if false`).
2. **Verified Identity**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **No Self-Privilege Escalation**: Non-admin users can only create `users/{uid}` with `roleSlug == 'student'`, `status == 'active'`, `paymentStatus == 'unpaid'`, and `hasPaidAccess == false`. They can never update `roleSlug`, `hasPaidAccess`, `status`, `storageQuotaMb`, or `paidAt`.
4. **PII Isolation**: `users/{uid}`, `academicProfiles/{uid}`, `payments/{id}`, and `adminConfig/settings` (which holds the private destination phone number) are strictly isolated to the owner or verified administrators (`isAdmin()`).
5. **Relational Integrity (Master Gate)**:
   - A `semester` requires an existing `academicYear` owned by `request.auth.uid`.
   - A `teachingUnit` requires an existing `semester` owned by `request.auth.uid`.
   - A `subject` requires an existing `teachingUnit` owned by `request.auth.uid`.
   - A `note`, `folder`, `document`, `video`, or `link` requires an existing `subject` owned by `request.auth.uid`.
6. **Payment State Integrity**:
   - Students can create `payments/{id}` ONLY with `status == 'pending'`, `amountFcfa == 15000`, and empty review fields.
   - Students cannot approve, reject, or delete payment records.
   - Only `isAdmin()` can transition a payment to `approved` or `rejected`.
7. **Temporal & Immutability Integrity**:
   - `createdAt == request.time` on every create and immutable on update.
   - `updatedAt == request.time` on every update.
   - `userId` / `uid` / `id` are immutable after creation.
8. **Secure List Queries**: Every `allow list` rule evaluates `resource.data.userId == request.auth.uid || isAdmin()` (never blanket `isSignedIn()`).
9. **Append-Only Audit Logs**: `activityLogs` are append-only for verified users (strictly bound to `userId == request.auth.uid`) and readable solely by `isAdmin()`.

## 2. The "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. **Self-Admin Registration**: Student creates `users/{uid}` with `{ roleSlug: "admin", hasPaidAccess: true }`.
2. **Self-Payment Activation**: Student updates own `users/{uid}` with `{ hasPaidAccess: true, paymentStatus: "paid" }`.
3. **Shadow Field Injection**: Student updates own `users/{uid}` with `{ firstName: "Ali", isSuperAdmin: true }`.
4. **Email Spoofing (Unverified Admin Email)**: Unverified token with `email == "babacarousseynou.mbow@gmail.com"` and `email_verified == false` attempts to read `adminConfig/settings`.
5. **Cross-User PII Read**: Student A attempts `get` on `users/{studentB_uid}`.
6. **Destination Phone Exfiltration**: Student attempts `get` on `adminConfig/settings`.
7. **Blanket User List Scraping**: Student attempts `list` on `/users` without admin privileges.
8. **Payment Self-Approval**: Student creates `payments/{id}` with `{ status: "approved" }` or updates an existing payment to `status: "approved"`.
9. **Orphaned Academic Resource**: Student creates `notes/{id}` referencing a non-existent or foreign `subjectId`.
10. **ID Poisoning**: Attacker creates a document with a 200-character or invalid-character ID (`../admin` or `a`.repeat(200)).
11. **Client Timestamp Forgery**: Student creates `academicYears/{id}` with a backdated client timestamp instead of `serverTimestamp()`.
12. **Audit Log Tampering / Reading**: Student attempts to `list`, `update`, or `delete` documents in `activityLogs`.
