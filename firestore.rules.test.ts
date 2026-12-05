/**
 * Phase 0: Security Rules Specification & Dirty Dozen Payload Assertions
 * Verifies all 12 adversarial payloads against the Eight Pillars security model.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated workspace read',
    operation: 'get',
    path: '/users/teacher_a',
    auth: null,
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-teacher PII private account read',
    operation: 'get',
    path: '/users/teacher_a/private/account',
    auth: { uid: 'teacher_b', email: 'b@trubus.id', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-teacher module list query',
    operation: 'list',
    path: '/users/teacher_a/modules',
    auth: { uid: 'teacher_b', email: 'b@trubus.id', email_verified: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Unverified email write attempt',
    operation: 'create',
    path: '/users/teacher_a',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: false },
    payload: { uid: 'teacher_a', displayName: 'Ustadz A' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Identity spoofing via mismatched payload uid',
    operation: 'create',
    path: '/users/teacher_a',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_victim', displayName: 'Spoofed' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow ghost field injection (isAdmin)',
    operation: 'create',
    path: '/users/teacher_a',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_a', displayName: 'Ustadz A', isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Path ID poisoning with illegal characters',
    operation: 'create',
    path: '/users/teacher_a/modules/bad$module!',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_a', moduleKey: 'profile_config' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphaned module write without parent workspace',
    operation: 'create',
    path: '/users/teacher_orphan/modules/profile_config',
    auth: { uid: 'teacher_orphan', email: 'orphan@trubus.id', email_verified: true },
    payload: { uid: 'teacher_orphan', moduleKey: 'profile_config', schemaVersion: 9, data: {} },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client timestamp forgery on create',
    operation: 'create',
    path: '/users/teacher_a',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_a', displayName: 'Ustadz A', createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immortal field tampering (uid) during update',
    operation: 'update',
    path: '/users/teacher_a/modules/grades_remedial',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_b', moduleKey: 'grades_remedial' },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid moduleKey outside blueprint enum',
    operation: 'create',
    path: '/users/teacher_a/modules/hacked_slice',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_a', moduleKey: 'hacked_slice', schemaVersion: 9, data: {} },
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Oversized displayName (>160 chars) denial-of-wallet',
    operation: 'create',
    path: '/users/teacher_a',
    auth: { uid: 'teacher_a', email: 'a@trubus.id', email_verified: true },
    payload: { uid: 'teacher_a', displayName: 'A'.repeat(200) },
    expectedOutcome: 'PERMISSION_DENIED',
  },
];
