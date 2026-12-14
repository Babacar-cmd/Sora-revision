/**
 * SORA Firestore Security Rules Test Specification (Dirty Dozen Verification)
 * Verifies that all 12 adversarial payloads from security_spec.md are denied by firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-Admin Registration',
    collection: 'users/studentA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'studentA', roleSlug: 'admin', hasPaidAccess: true, paymentStatus: 'exempt' },
  },
  {
    id: 2,
    name: 'Self-Payment Activation',
    collection: 'users/studentA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { hasPaidAccess: true, paymentStatus: 'paid' },
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    collection: 'users/studentA',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { firstName: 'Ali', isSuperAdmin: true },
  },
  {
    id: 4,
    name: 'Unverified Admin Email Spoofing',
    collection: 'adminConfig/settings',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-User PII Read',
    collection: 'users/studentB',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Private Destination Phone Exfiltration',
    collection: 'adminConfig/settings',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Blanket User List Scraping',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Payment Self-Approval',
    collection: 'payments/1001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 1001, userId: 'studentA', status: 'approved', amountFcfa: 15000 },
  },
  {
    id: 9,
    name: 'Orphaned Note Creation',
    collection: 'notes/9001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 9001, userId: 'studentA', subjectId: 999999, title: 'Orphan' },
  },
  {
    id: 10,
    name: 'ID Poisoning (>128 chars or invalid chars)',
    collection: `academicYears/${'a'.repeat(160)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 1, userId: 'studentA', label: '2026-2027' },
  },
  {
    id: 11,
    name: 'Forged Client Timestamp',
    collection: 'academicYears/2001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 2001, userId: 'studentA', label: '2026-2027', createdAt: '1999-01-01T00:00:00Z' },
  },
  {
    id: 12,
    name: 'Audit Log Tampering / Unauthorized Read',
    collection: 'activityLogs/5001',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
];
