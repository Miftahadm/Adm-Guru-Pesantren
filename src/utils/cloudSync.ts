import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AdminBranding,
  AppDatabase,
  CentralAnnouncement,
  ClassRoom,
  Student,
  StudentBsiInfo,
  VersionRecord,
} from '../types';
import { createInitialDatabase } from '../data/defaultData';
import { firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import { refreshLabuCountsFromStudentsAndAttendance } from './labuUtils';
import {
  normalizeAndReconcileDatabase,
  readRawDatabaseForScope,
  saveDatabase,
} from './storage';

export const ADMIN_EMAIL = 'kaizura01@gmail.com';

export function isAdminAccount(user: User | null | undefined): boolean {
  if (!user || !user.email || !user.emailVerified) return false;
  return user.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export const MODULE_KEYS = [
  'profile_config',
  'classes_students',
  'schedules_attendance',
  'grades_remedial',
  'journals_labu',
  'curriculum_bank',
  'kaldik_counseling',
  'archives_supervision',
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

const MAX_MODULE_BYTES = 720_000;
const PENDING_CLOUD_PREFIX = 'agti_pending_cloud_uid_';

export type CloudSyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

const moduleHashCache = new Map<string, Partial<Record<ModuleKey, string>>>();

function serializeModuleMap(
  modules: Record<ModuleKey, Record<string, unknown>>
): Record<ModuleKey, string> {
  const serialized = {} as Record<ModuleKey, string>;
  for (const key of MODULE_KEYS) {
    serialized[key] = JSON.stringify(modules[key]) || '{}';
  }
  return serialized;
}

export function seedCloudModuleHashes(uid: string, db: AppDatabase): void {
  const modules = extractModulesFromDb(db);
  moduleHashCache.set(uid, serializeModuleMap(modules));
}

export function clearCloudModuleHashes(uid?: string): void {
  if (uid) {
    moduleHashCache.delete(uid);
  } else {
    moduleHashCache.clear();
  }
}

export function hasPendingCloudSync(uid: string): boolean {
  try {
    return localStorage.getItem(`${PENDING_CLOUD_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function setPendingCloudSync(uid: string, pending: boolean): void {
  try {
    const key = `${PENDING_CLOUD_PREFIX}${uid}`;
    if (pending) {
      localStorage.setItem(key, '1');
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Recursively strips `undefined` values from objects/arrays so Firestore never throws
 * on unsupported `undefined` properties.
 */
export function sanitizeFirestoreValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeFirestoreValue(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeFirestoreValue(v);
      }
    }
    return out as T;
  }
  return value;
}

function utf8ByteLength(obj: unknown): number {
  const str = JSON.stringify(obj) || '';
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length * 2;
}

function stripLargeDataUrls(value: unknown, minLenToStrip: number): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.length >= minLenToStrip) {
      return null;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripLargeDataUrls(item, minLenToStrip));
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = stripLargeDataUrls(v, minLenToStrip);
    }
    return out;
  }
  return value;
}

function fitModulePayloadWithinLimit(rawData: Record<string, unknown>): Record<string, unknown> {
  const sanitized = sanitizeFirestoreValue(rawData);
  if (utf8ByteLength(sanitized) <= MAX_MODULE_BYTES) {
    return sanitized;
  }

  // Progressively trim large base64 attachments (keep small photos intact where possible)
  const thresholds = [150_000, 40_000, 1_000];
  let current = sanitized;
  for (const threshold of thresholds) {
    current = stripLargeDataUrls(current, threshold) as Record<string, unknown>;
    if (utf8ByteLength(current) <= MAX_MODULE_BYTES) {
      return current;
    }
  }
  return current;
}

export function extractModulesFromDb(db: AppDatabase): Record<ModuleKey, Record<string, unknown>> {
  const safeSyncConfig = {
    ...db.syncConfig,
    githubToken: '',
  };

  return {
    profile_config: fitModulePayloadWithinLimit({
      schemaVersion: db.schemaVersion,
      installedAppVersion: db.installedAppVersion,
      lastBackupAt: db.lastBackupAt,
      profile: db.profile,
      branding: db.branding,
      syncConfig: safeSyncConfig,
      announcements: db.announcements,
      versionHistory: db.versionHistory,
      dynamicGuideChapters: db.dynamicGuideChapters || [],
    }),
    classes_students: fitModulePayloadWithinLimit({
      classes: db.classes,
      students: db.students,
      subjects: db.subjects || [],
      bsiInfo: db.bsiInfo || null,
      extracurriculars: db.extracurriculars,
      reminders: db.reminders,
    }),
    schedules_attendance: fitModulePayloadWithinLimit({
      schedules: db.schedules,
      attendances: db.attendances,
    }),
    grades_remedial: fitModulePayloadWithinLimit({
      gradeSheets: db.gradeSheets,
      remedialRecords: db.remedialRecords || [],
    }),
    journals_labu: fitModulePayloadWithinLimit({
      journals: db.journals,
      journalReportMeta: db.journalReportMeta,
      journalSettings: db.journalSettings,
      labuEntries: db.labuEntries || [],
      labuMonthlyExtras: db.labuMonthlyExtras || {},
      labuSettings: db.labuSettings,
      nonClassTypes: db.nonClassTypes,
    }),
    curriculum_bank: fitModulePayloadWithinLimit({
      perangkatAjar: db.perangkatAjar || [],
      questionBank: db.questionBank || [],
    }),
    kaldik_counseling: fitModulePayloadWithinLimit({
      academicCalendar: db.academicCalendar || [],
      counselingRecords: db.counselingRecords || [],
    }),
    archives_supervision: fitModulePayloadWithinLimit({
      teacherArchives: db.teacherArchives || [],
      supervisionNotes: db.supervisionNotes || {},
    }),
  };
}

export function applyModulesToDb(
  baseDb: Partial<AppDatabase>,
  moduleDocs: Partial<Record<ModuleKey, Record<string, unknown>>>,
  localFallbackDb?: AppDatabase | null
): AppDatabase {
  const merged: Partial<AppDatabase> = {
    ...baseDb,
  };

  for (const key of MODULE_KEYS) {
    const mod = moduleDocs[key];
    if (mod && typeof mod === 'object') {
      Object.assign(merged, mod);
    }
  }

  // Preserve device-only GitHub PAT & any oversized media attachments that only live locally
  if (localFallbackDb) {
    if (localFallbackDb.syncConfig?.githubToken && merged.syncConfig) {
      merged.syncConfig = {
        ...merged.syncConfig,
        githubToken: localFallbackDb.syncConfig.githubToken,
      };
    }
    if (!merged.profile?.photoDataUrl && localFallbackDb.profile?.photoDataUrl && merged.profile) {
      merged.profile = {
        ...merged.profile,
        photoDataUrl: localFallbackDb.profile.photoDataUrl,
      };
    }
    if (!merged.branding?.logoDataUrl && localFallbackDb.branding?.logoDataUrl && merged.branding) {
      merged.branding = {
        ...merged.branding,
        logoDataUrl: localFallbackDb.branding.logoDataUrl,
      };
    }
    if (
      !merged.branding?.thumbnailDataUrl &&
      localFallbackDb.branding?.thumbnailDataUrl &&
      merged.branding
    ) {
      merged.branding = {
        ...merged.branding,
        thumbnailDataUrl: localFallbackDb.branding.thumbnailDataUrl,
      };
    }
  }

  return normalizeAndReconcileDatabase(merged).database;
}

function deriveWorkspaceMeta(user: User, db: AppDatabase, syncRevision: number) {
  const displayName = (db.profile.fullName || user.displayName || user.email || 'Guru Trubus')
    .trim()
    .slice(0, 160);
  const nickName = (db.profile.nickName || user.displayName || displayName.split(' ')[0] || 'Ustadz/ah')
    .trim()
    .slice(0, 80);
  const schoolName = (db.profile.schoolName || 'Pesantren Trubus Iman').trim().slice(0, 160);
  const appVersion = (db.installedAppVersion || '2.2.0').trim().slice(0, 32);
  const rawPhoto = user.photoURL && /^https?:\/\//i.test(user.photoURL) ? user.photoURL.trim() : '';

  const payload: Record<string, unknown> = {
    uid: user.uid,
    displayName: displayName || 'Guru Trubus',
    nickName: nickName || 'Guru',
    schoolName: schoolName || 'Pesantren Trubus Iman',
    appVersion,
    syncRevision: Math.max(0, Math.floor(syncRevision)),
  };

  if (rawPhoto && rawPhoto.length <= 1024) {
    payload.photoURL = rawPhoto;
  }

  return payload;
}

function derivePrivateAccountMeta(user: User, db: AppDatabase) {
  const email = (user.email || 'guru@trubusiman.sch.id').trim().slice(0, 200);
  const fullName = (db.profile.fullName || user.displayName || email)
    .trim()
    .slice(0, 160);
  const nipNiy = (db.profile.nipNiy || '').trim().slice(0, 64);

  const payload: Record<string, unknown> = {
    uid: user.uid,
    email,
    fullName: fullName || 'Guru Trubus Iman',
  };

  if (nipNiy) {
    payload.nipNiy = nipNiy;
  }

  return payload;
}

async function ensureWorkspaceAndPrivateDocs(
  user: User,
  db: AppDatabase,
  syncRevision: number,
  workspaceExists: boolean,
  privateExists: boolean
): Promise<void> {
  const workspaceRef = doc(firestoreDb, 'users', user.uid);
  const privateRef = doc(firestoreDb, 'users', user.uid, 'private', 'account');

  const workspaceMeta = deriveWorkspaceMeta(user, db, syncRevision);
  if (!workspaceExists) {
    try {
      await setDoc(workspaceRef, {
        ...workspaceMeta,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
    }
  } else {
    const updatePayload: Record<string, unknown> = {
      displayName: workspaceMeta.displayName,
      nickName: workspaceMeta.nickName,
      schoolName: workspaceMeta.schoolName,
      appVersion: workspaceMeta.appVersion,
      syncRevision: workspaceMeta.syncRevision,
      updatedAt: serverTimestamp(),
    };
    if (workspaceMeta.photoURL) {
      updatePayload.photoURL = workspaceMeta.photoURL;
    }
    try {
      await updateDoc(workspaceRef, updatePayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  }

  const privateMeta = derivePrivateAccountMeta(user, db);
  if (!privateExists) {
    try {
      await setDoc(privateRef, {
        ...privateMeta,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/private/account`);
    }
  } else {
    const privateUpdate: Record<string, unknown> = {
      email: privateMeta.email,
      fullName: privateMeta.fullName,
      updatedAt: serverTimestamp(),
    };
    if (privateMeta.nipNiy) {
      privateUpdate.nipNiy = privateMeta.nipNiy;
    }
    try {
      await updateDoc(privateRef, privateUpdate);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/account`);
    }
  }
}

function buildPersonalizedDatabaseForNewTeacher(
  user: User,
  legacyDb: AppDatabase | null
): AppDatabase {
  const base = legacyDb ? normalizeAndReconcileDatabase(legacyDb).database : createInitialDatabase();
  const googleName = (user.displayName || '').trim();
  const defaultFullName = 'Miftahur Rosyidin, S.Sy, S.H.I';

  // If signing up fresh (no legacy device edits) or name is still blank/default template, adapt to Google user
  const shouldAdaptName =
    !legacyDb ||
    (!base.profile.fullName.trim() && Boolean(googleName)) ||
    (base.profile.fullName === defaultFullName && Boolean(googleName) && !googleName.toLowerCase().includes('miftah'));

  if (!shouldAdaptName) {
    return base;
  }

  const firstName = googleName ? googleName.split(/\s+/)[0] : base.profile.nickName;
  return {
    ...base,
    profile: {
      ...base.profile,
      fullName: googleName || base.profile.fullName,
      nickName: firstName || base.profile.nickName,
      nipNiy: !legacyDb ? '' : base.profile.nipNiy,
    },
    journalReportMeta: base.journalReportMeta
      ? {
          ...base.journalReportMeta,
          namaGuru: googleName || base.journalReportMeta.namaGuru,
          pegIdGuru: !legacyDb ? '' : base.journalReportMeta.pegIdGuru,
        }
      : base.journalReportMeta,
  };
}

export async function pullAllModulesFromCloud(
  uid: string
): Promise<Partial<Record<ModuleKey, Record<string, unknown>>>> {
  const path = `users/${uid}/modules`;
  try {
    const q = query(
      collection(firestoreDb, 'users', uid, 'modules'),
      where('uid', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    const result: Partial<Record<ModuleKey, Record<string, unknown>>> = {};
    snap.forEach((docSnap) => {
      const payload = docSnap.data();
      const key = docSnap.id as ModuleKey;
      if (MODULE_KEYS.includes(key) && payload && typeof payload.data === 'object') {
        result[key] = payload.data as Record<string, unknown>;
      }
    });
    return result;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function loadOrRegisterTeacherWorkspace(user: User): Promise<{
  database: AppDatabase;
  syncRevision: number;
  isNewUser: boolean;
  upgradedFrom: string | null;
}> {
  const uid = user.uid;
  const workspaceRef = doc(firestoreDb, 'users', uid);
  const privateRef = doc(firestoreDb, 'users', uid, 'private', 'account');

  let workspaceSnap;
  try {
    workspaceSnap = await getDoc(workspaceRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  let privateSnap;
  try {
    privateSnap = await getDoc(privateRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/private/account`);
  }

  const uidScopedLocal = await readRawDatabaseForScope(uid);
  const legacyDeviceLocal = uidScopedLocal ? null : await readRawDatabaseForScope(undefined);

  // Returning teacher with an existing cloud workspace
  if (workspaceSnap.exists()) {
    const wsData = workspaceSnap.data();
    const remoteRevision = typeof wsData.syncRevision === 'number' ? wsData.syncRevision : 1;
    const remoteModules = await pullAllModulesFromCloud(uid);
    const hasRemoteModules = Object.keys(remoteModules).length > 0;

    if (hasRemoteModules) {
      // If local device has unsynced edits made while offline, push them up instead of overwriting
      if (uidScopedLocal && hasPendingCloudSync(uid)) {
        const localNormalized = normalizeAndReconcileDatabase(uidScopedLocal);
        const nextRevision = remoteRevision + 1;
        await ensureWorkspaceAndPrivateDocs(
          user,
          localNormalized.database,
          nextRevision,
          true,
          privateSnap.exists()
        );
        const extracted = extractModulesFromDb(localNormalized.database);
        const nowIso = new Date().toISOString();
        for (const moduleKey of MODULE_KEYS) {
          const modRef = doc(firestoreDb, 'users', uid, 'modules', moduleKey);
          const existsInCloud = Boolean(remoteModules[moduleKey]);
          if (existsInCloud) {
            try {
              await updateDoc(modRef, {
                schemaVersion: localNormalized.database.schemaVersion,
                clientUpdatedAt: nowIso,
                data: extracted[moduleKey],
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/modules/${moduleKey}`);
            }
          } else {
            try {
              await setDoc(modRef, {
                uid,
                moduleKey,
                schemaVersion: localNormalized.database.schemaVersion,
                clientUpdatedAt: nowIso,
                data: extracted[moduleKey],
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, `users/${uid}/modules/${moduleKey}`);
            }
          }
        }
        setPendingCloudSync(uid, false);
        await saveDatabase(localNormalized.database, uid);
        moduleHashCache.set(uid, serializeModuleMap(extracted));
        return {
          database: localNormalized.database,
          syncRevision: nextRevision,
          isNewUser: false,
          upgradedFrom: localNormalized.upgradedFrom,
        };
      }

      const mergedDb = applyModulesToDb(
        uidScopedLocal || {},
        remoteModules,
        uidScopedLocal
      );
      await saveDatabase(mergedDb, uid);
      // Seed cache using canonical extracted module structure so key order always matches
      seedCloudModuleHashes(uid, mergedDb);
      // Keep Google email/photoURL metadata fresh in background
      void ensureWorkspaceAndPrivateDocs(
        user,
        mergedDb,
        remoteRevision,
        true,
        privateSnap.exists()
      ).catch(() => undefined);

      return {
        database: mergedDb,
        syncRevision: remoteRevision,
        isNewUser: false,
        upgradedFrom: null,
      };
    }
  }

  // First-time Google registration (or workspace exists without modules yet)
  const seedRaw = uidScopedLocal || legacyDeviceLocal;
  const initialDb = buildPersonalizedDatabaseForNewTeacher(user, seedRaw);
  const initialRevision = 1;

  await ensureWorkspaceAndPrivateDocs(
    user,
    initialDb,
    initialRevision,
    workspaceSnap.exists(),
    privateSnap.exists()
  );

  const extracted = extractModulesFromDb(initialDb);
  const nowIso = new Date().toISOString();

  for (const moduleKey of MODULE_KEYS) {
    const modRef = doc(firestoreDb, 'users', uid, 'modules', moduleKey);
    try {
      await setDoc(modRef, {
        uid,
        moduleKey,
        schemaVersion: initialDb.schemaVersion,
        clientUpdatedAt: nowIso,
        data: extracted[moduleKey],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/modules/${moduleKey}`);
    }
  }

  setPendingCloudSync(uid, false);
  await saveDatabase(initialDb, uid);
  moduleHashCache.set(uid, serializeModuleMap(extracted));

  return {
    database: initialDb,
    syncRevision: initialRevision,
    isNewUser: !workspaceSnap.exists(),
    upgradedFrom: null,
  };
}

export async function pushChangedModulesToCloud(params: {
  user: User;
  prevDb: AppDatabase | null;
  nextDb: AppDatabase;
  currentRevision: number;
  forceAll?: boolean;
}): Promise<number> {
  const { user, prevDb, nextDb, currentRevision, forceAll } = params;
  const uid = user.uid;

  const nextModules = extractModulesFromDb(nextDb);
  const nextHashes = serializeModuleMap(nextModules);
  const cachedHashes = moduleHashCache.get(uid);
  const prevHashes = cachedHashes
    ? cachedHashes
    : prevDb
      ? serializeModuleMap(extractModulesFromDb(prevDb))
      : null;

  const changedKeys: ModuleKey[] = [];
  for (const key of MODULE_KEYS) {
    if (forceAll || !prevHashes || prevHashes[key] !== nextHashes[key]) {
      changedKeys.push(key);
    }
  }

  if (changedKeys.length === 0) {
    setPendingCloudSync(uid, false);
    return currentRevision;
  }

  const nowIso = new Date().toISOString();
  const nextRevision = Math.max(1, Math.floor(currentRevision) + 1);

  for (const key of changedKeys) {
    const modRef = doc(firestoreDb, 'users', uid, 'modules', key);
    const updatePayload = {
      schemaVersion: nextDb.schemaVersion,
      clientUpdatedAt: nowIso,
      data: nextModules[key],
      updatedAt: serverTimestamp(),
    };
    try {
      await updateDoc(modRef, updatePayload);
    } catch (updateErr) {
      const code =
        updateErr && typeof updateErr === 'object' && 'code' in updateErr
          ? String((updateErr as { code: string }).code)
          : '';
      if (code === 'not-found' || code === 'NOT_FOUND') {
        try {
          await setDoc(modRef, {
            uid,
            moduleKey: key,
            schemaVersion: nextDb.schemaVersion,
            clientUpdatedAt: nowIso,
            data: nextModules[key],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${uid}/modules/${key}`);
        }
      } else {
        handleFirestoreError(updateErr, OperationType.UPDATE, `users/${uid}/modules/${key}`);
      }
    }
  }

  const wsRef = doc(firestoreDb, 'users', uid);
  const wsMeta = deriveWorkspaceMeta(user, nextDb, nextRevision);
  const wsUpdate: Record<string, unknown> = {
    displayName: wsMeta.displayName,
    nickName: wsMeta.nickName,
    schoolName: wsMeta.schoolName,
    appVersion: wsMeta.appVersion,
    syncRevision: wsMeta.syncRevision,
    updatedAt: serverTimestamp(),
  };
  if (wsMeta.photoURL) {
    wsUpdate.photoURL = wsMeta.photoURL;
  }

  try {
    await updateDoc(wsRef, wsUpdate);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }

  if (changedKeys.includes('profile_config')) {
    const privateRef = doc(firestoreDb, 'users', uid, 'private', 'account');
    const privMeta = derivePrivateAccountMeta(user, nextDb);
    const privUpdate: Record<string, unknown> = {
      email: privMeta.email,
      fullName: privMeta.fullName,
      updatedAt: serverTimestamp(),
    };
    if (privMeta.nipNiy) {
      privUpdate.nipNiy = privMeta.nipNiy;
    }
    try {
      await updateDoc(privateRef, privUpdate);
    } catch {
      // Ignore if private doc hasn't changed or is already synced
    }
  }

  moduleHashCache.set(uid, nextHashes);
  setPendingCloudSync(uid, false);
  return nextRevision;
}

export function subscribeToWorkspaceRevision(
  uid: string,
  onRemoteRevision: (remoteRevision: number) => void,
  onError?: (error: Error) => void
): () => void {
  const path = `users/${uid}`;
  const wsRef = doc(firestoreDb, 'users', uid);
  return onSnapshot(
    wsRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (typeof data.syncRevision === 'number') {
        onRemoteRevision(data.syncRevision);
      }
    },
    (error) => {
      console.error('Firestore listener error:', path, error);
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

// ============================================================================
// Central Admin-Controlled Global Cloud Config (/global_config/*)
// Synced live across ALL devices (branding/announcements/versions & roster).
// ============================================================================

export interface GlobalMasterConfigDoc {
  configKey: 'master';
  revision: number;
  appName: string;
  branding: Partial<AdminBranding>;
  announcements?: CentralAnnouncement[];
  versionHistory?: VersionRecord[];
  syncMeta?: {
    repoOwner?: string;
    repoName?: string;
    branch?: string;
    manifestPath?: string;
    customSyncUrl?: string | null;
    subjects?: string[];
  };
  updatedBy: string;
  updatedAtIso?: string;
}

export interface GlobalMasterRosterDoc {
  configKey: 'master_roster';
  revision: number;
  autoApply: boolean;
  classes: ClassRoom[];
  students: Student[];
  bsiInfo?: StudentBsiInfo | null;
  updatedBy: string;
  updatedAtIso?: string;
}

const GLOBAL_MASTER_REV_KEY = 'agti_global_master_rev';
const GLOBAL_ROSTER_REV_KEY = 'agti_global_roster_rev';

export function getLastAppliedGlobalMasterRev(): number {
  try {
    return Number(localStorage.getItem(GLOBAL_MASTER_REV_KEY) || '0') || 0;
  } catch {
    return 0;
  }
}

export function setLastAppliedGlobalMasterRev(rev: number): void {
  try {
    localStorage.setItem(GLOBAL_MASTER_REV_KEY, String(Math.max(0, Math.floor(rev))));
  } catch {
    // ignore
  }
}

export function getLastAppliedGlobalRosterRev(uid?: string): number {
  try {
    const key = uid ? `${GLOBAL_ROSTER_REV_KEY}_${uid}` : GLOBAL_ROSTER_REV_KEY;
    return Number(localStorage.getItem(key) || '0') || 0;
  } catch {
    return 0;
  }
}

export function setLastAppliedGlobalRosterRev(rev: number, uid?: string): void {
  try {
    const key = uid ? `${GLOBAL_ROSTER_REV_KEY}_${uid}` : GLOBAL_ROSTER_REV_KEY;
    localStorage.setItem(key, String(Math.max(0, Math.floor(rev))));
  } catch {
    // ignore
  }
}

function timestampToIso(ts: unknown): string | undefined {
  if (!ts) return undefined;
  if (typeof ts === 'string') return ts;
  if (typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    try {
      return (ts as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function subscribeToGlobalMasterConfig(
  onData: (docData: GlobalMasterConfigDoc) => void,
  onError?: (error: Error) => void
): () => void {
  const ref = doc(firestoreDb, 'global_config', 'master');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data();
      if (!raw || typeof raw !== 'object' || typeof raw.revision !== 'number') return;
      onData({
        configKey: 'master',
        revision: raw.revision,
        appName: typeof raw.appName === 'string' ? raw.appName : 'Adm. Ngajar',
        branding: raw.branding && typeof raw.branding === 'object' ? (raw.branding as Partial<AdminBranding>) : {},
        announcements: Array.isArray(raw.announcements) ? (raw.announcements as CentralAnnouncement[]) : undefined,
        versionHistory: Array.isArray(raw.versionHistory) ? (raw.versionHistory as VersionRecord[]) : undefined,
        syncMeta: raw.syncMeta && typeof raw.syncMeta === 'object' ? (raw.syncMeta as GlobalMasterConfigDoc['syncMeta']) : undefined,
        updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : 'admin',
        updatedAtIso: timestampToIso(raw.updatedAt),
      });
    },
    (err) => {
      console.error('Global master config listener error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export function subscribeToGlobalMasterRoster(
  onData: (docData: GlobalMasterRosterDoc) => void,
  onError?: (error: Error) => void
): () => void {
  const ref = doc(firestoreDb, 'global_config', 'master_roster');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data();
      if (!raw || typeof raw !== 'object' || typeof raw.revision !== 'number') return;
      onData({
        configKey: 'master_roster',
        revision: raw.revision,
        autoApply: Boolean(raw.autoApply),
        classes: Array.isArray(raw.classes) ? (raw.classes as ClassRoom[]) : [],
        students: Array.isArray(raw.students) ? (raw.students as Student[]) : [],
        bsiInfo: raw.bsiInfo && typeof raw.bsiInfo === 'object' ? (raw.bsiInfo as StudentBsiInfo) : null,
        updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : 'admin',
        updatedAtIso: timestampToIso(raw.updatedAt),
      });
    },
    (err) => {
      console.error('Global master roster listener error:', err);
      onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  );
}

export async function publishGlobalMasterConfig(params: {
  user: User;
  db: AppDatabase;
  currentRevision?: number;
}): Promise<{ revision: number; updatedAtIso: string }> {
  const { user, db, currentRevision = 0 } = params;
  if (!isAdminAccount(user)) {
    throw new Error(`Hanya akun Admin resmi (${ADMIN_EMAIL}) yang dapat menerbitkan konfigurasi pusat ke semua perangkat.`);
  }

  const ref = doc(firestoreDb, 'global_config', 'master');
  let exists = false;
  let remoteRev = currentRevision;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      exists = true;
      const rawRev = snap.data()?.revision;
      if (typeof rawRev === 'number' && rawRev > remoteRev) {
        remoteRev = rawRev;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'global_config/master');
  }

  const nextRevision = Math.max(1, Math.floor(remoteRev) + 1);
  const appName = (db.branding.appName || 'Adm. Ngajar').trim().slice(0, 160) || 'Adm. Ngajar';
  const safeSyncMeta = {
    repoOwner: (db.syncConfig.repoOwner || '').trim(),
    repoName: (db.syncConfig.repoName || '').trim(),
    branch: (db.syncConfig.branch || 'main').trim() || 'main',
    manifestPath: (db.syncConfig.manifestPath || 'public/sync/central-data.json').trim(),
    customSyncUrl: db.syncConfig.customSyncUrl || null,
    subjects: Array.isArray(db.subjects) ? db.subjects.slice(0, 300) : undefined,
  };

  // Strip oversized inline data URLs if payload exceeds Firestore document limit
  const safeBody = fitModulePayloadWithinLimit({
    branding: {
      ...db.branding,
      appName,
    },
    announcements: (db.announcements || []).slice(0, 50),
    versionHistory: (db.versionHistory || []).slice(0, 50),
    syncMeta: safeSyncMeta,
  });

  const updatedBy = (user.email || ADMIN_EMAIL).trim().slice(0, 200);

  try {
    if (!exists) {
      await setDoc(ref, {
        configKey: 'master',
        revision: nextRevision,
        appName,
        branding: safeBody.branding,
        announcements: safeBody.announcements,
        versionHistory: safeBody.versionHistory,
        syncMeta: safeBody.syncMeta,
        updatedBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        revision: nextRevision,
        appName,
        branding: safeBody.branding,
        announcements: safeBody.announcements,
        versionHistory: safeBody.versionHistory,
        syncMeta: safeBody.syncMeta,
        updatedBy,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, 'global_config/master');
  }

  const updatedAtIso = new Date().toISOString();
  setLastAppliedGlobalMasterRev(nextRevision);
  return { revision: nextRevision, updatedAtIso };
}

export async function publishGlobalMasterRoster(params: {
  user: User;
  classes: ClassRoom[];
  students: Student[];
  bsiInfo?: StudentBsiInfo | null;
  autoApply: boolean;
  currentRevision?: number;
}): Promise<{ revision: number; updatedAtIso: string; studentCount: number; classCount: number }> {
  const { user, classes, students, bsiInfo, autoApply, currentRevision = 0 } = params;
  if (!isAdminAccount(user)) {
    throw new Error(`Hanya akun Admin resmi (${ADMIN_EMAIL}) yang dapat menerbitkan Data Siswa, Kelas & BSI ke semua perangkat.`);
  }

  const ref = doc(firestoreDb, 'global_config', 'master_roster');
  let exists = false;
  let remoteRev = currentRevision;
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      exists = true;
      const rawRev = snap.data()?.revision;
      if (typeof rawRev === 'number' && rawRev > remoteRev) {
        remoteRev = rawRev;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'global_config/master_roster');
  }

  const nextRevision = Math.max(1, Math.floor(remoteRev) + 1);
  const boundedClasses = classes.slice(0, 200);
  const boundedStudents = students.slice(0, 2500);
  const safeData = fitModulePayloadWithinLimit({
    classes: boundedClasses,
    students: boundedStudents,
    ...(bsiInfo && typeof bsiInfo === 'object' ? { bsiInfo } : {}),
  });

  const updatedBy = (user.email || ADMIN_EMAIL).trim().slice(0, 200);

  const payload: Record<string, unknown> = {
    revision: nextRevision,
    autoApply: Boolean(autoApply),
    classes: safeData.classes,
    students: safeData.students,
    updatedBy,
    updatedAt: serverTimestamp(),
  };
  if (safeData.bsiInfo && typeof safeData.bsiInfo === 'object') {
    payload.bsiInfo = safeData.bsiInfo;
  }

  try {
    if (!exists) {
      await setDoc(ref, {
        configKey: 'master_roster',
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, payload);
    }
  } catch (err) {
    handleFirestoreError(
      err,
      exists ? OperationType.UPDATE : OperationType.CREATE,
      'global_config/master_roster'
    );
  }

  const updatedAtIso = new Date().toISOString();
  setLastAppliedGlobalRosterRev(nextRevision, user.uid);
  return {
    revision: nextRevision,
    updatedAtIso,
    studentCount: boundedStudents.length,
    classCount: boundedClasses.length,
  };
}

export function applyGlobalMasterToDb(
  prev: AppDatabase,
  master: GlobalMasterConfigDoc
): AppDatabase {
  const nextBranding: AdminBranding = {
    ...prev.branding,
    ...master.branding,
    appName: master.appName || master.branding.appName || prev.branding.appName,
  };

  // Merge announcements cleanly (Admin announcements keep newest priority)
  const annMap = new Map<string, CentralAnnouncement>();
  if (Array.isArray(master.announcements)) {
    for (const a of master.announcements) {
      if (a?.id) annMap.set(a.id, a);
    }
  } else {
    for (const a of prev.announcements) {
      if (a?.id) annMap.set(a.id, a);
    }
  }

  const nextSyncConfig = {
    ...prev.syncConfig,
    ...(master.syncMeta
      ? {
          repoOwner: master.syncMeta.repoOwner ?? prev.syncConfig.repoOwner,
          repoName: master.syncMeta.repoName ?? prev.syncConfig.repoName,
          branch: master.syncMeta.branch ?? prev.syncConfig.branch,
          manifestPath: master.syncMeta.manifestPath ?? prev.syncConfig.manifestPath,
          customSyncUrl:
            master.syncMeta.customSyncUrl !== undefined
              ? master.syncMeta.customSyncUrl
              : prev.syncConfig.customSyncUrl,
        }
      : {}),
  };

  const nextSubjects = Array.isArray(master.syncMeta?.subjects)
    ? master.syncMeta.subjects.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : prev.subjects;

  return {
    ...prev,
    branding: nextBranding,
    subjects: nextSubjects,
    announcements: Array.from(annMap.values()).sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    versionHistory:
      Array.isArray(master.versionHistory) && master.versionHistory.length > 0
        ? master.versionHistory
        : prev.versionHistory,
    syncConfig: nextSyncConfig,
  };
}

export function applyGlobalMasterRosterToDb(
  prev: AppDatabase,
  roster: GlobalMasterRosterDoc
): AppDatabase {
  const nextClasses = roster.classes;
  const nextStudents = roster.students;
  const nextBsiInfo = roster.bsiInfo !== undefined ? roster.bsiInfo : prev.bsiInfo;
  return {
    ...prev,
    classes: nextClasses,
    students: nextStudents,
    bsiInfo: nextBsiInfo,
    labuEntries: refreshLabuCountsFromStudentsAndAttendance({
      labuEntries: prev.labuEntries || [],
      classes: nextClasses,
      students: nextStudents,
      attendances: prev.attendances,
    }),
  };
}
