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
import { AppDatabase } from '../types';
import { createInitialDatabase } from '../data/defaultData';
import { firestoreDb, handleFirestoreError, OperationType } from '../firebase';
import {
  normalizeAndReconcileDatabase,
  readRawDatabaseForScope,
  saveDatabase,
} from './storage';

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

  // If signing up fresh (no legacy device edits) or name is still default template, adapt to Google user
  const shouldAdaptName =
    !legacyDb || (base.profile.fullName === defaultFullName && googleName && !googleName.toLowerCase().includes('miftah'));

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
    } catch {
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
  onRemoteRevision: (remoteRevision: number) => void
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
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}
