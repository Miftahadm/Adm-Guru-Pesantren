import { AppDatabase } from '../types';
import { createInitialDatabase } from '../data/defaultData';
import { reconcileAppVersion } from './versioning';
import {
  reconcileJournalsWithLabu,
  reconcileLabuWithJournals,
  refreshLabuCountsFromStudentsAndAttendance,
} from './labuUtils';
import { isSafeImageSource } from './security';

const LS_KEY = 'adm_guru_trubus_iman_db_v2';
const LEGACY_LS_KEYS = [
  'adm_guru_trubus_iman_db_v2',
  'adm_guru_trubus_iman_db_v1',
  'adm_guru_trubus_iman_db',
];
const PRE_SYNC_SNAPSHOT_KEY = 'pre_sync_safety_snapshot';
const IDB_NAME = 'AdmGuruTrubusImanDB';
const IDB_STORE = 'app_state';
const IDB_APK_STORE = 'apk_assets';
const IDB_RECORD_KEY = 'primary_database';
const IDB_APK_KEY = 'official_android_apk';

/**
 * Opens IndexedDB for high-capacity offline storage (supports large uploaded
 * Admin logo/thumbnail data URLs and official signed Android APK binaries).
 */
function openIDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, 2);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
        if (!db.objectStoreNames.contains(IDB_APK_STORE)) {
          db.createObjectStore(IDB_APK_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Saves an automatic pre-sync safety snapshot in IndexedDB before Mode Online updates
 * so that previous device data is double-protected against any interruption.
 */
export async function savePreSyncSafetySnapshot(data: AppDatabase): Promise<boolean> {
  const db = await openIDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(
        {
          savedAt: new Date().toISOString(),
          installedAppVersion: data.installedAppVersion,
          database: data,
        },
        PRE_SYNC_SNAPSHOT_KEY
      );
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function saveApkBlob(file: Blob): Promise<boolean> {
  const db = await openIDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_APK_STORE, 'readwrite');
      tx.objectStore(IDB_APK_STORE).put(file, IDB_APK_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadApkBlob(): Promise<Blob | null> {
  const db = await openIDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_APK_STORE, 'readonly');
      const req = tx.objectStore(IDB_APK_STORE).get(IDB_APK_KEY);
      req.onsuccess = () => resolve((req.result as Blob) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteApkBlob(): Promise<void> {
  const db = await openIDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_APK_STORE, 'readwrite');
      tx.objectStore(IDB_APK_STORE).delete(IDB_APK_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Generates a valid Bubblewrap / PWABuilder `twa-manifest.json` so Admin
 * can compile a genuine signed Android APK wrapper for this PWA in one step.
 */
export function downloadTwaManifest(appName: string, version: string, originUrl: string): void {
  const parsed = new URL(originUrl);
  const manifest = {
    packageId: 'id.ponpes.trubusiman.admguru',
    host: parsed.host,
    name: appName || 'Adm Guru Pesantren Trubus Iman',
    launcherName: 'Adm Trubus',
    display: 'standalone',
    themeColor: '#065F46',
    themeColorDark: '#042F2E',
    navigationColor: '#065F46',
    backgroundColor: '#F6F8F7',
    enableNotifications: true,
    startUrl: '/',
    iconUrl: `${parsed.origin}/pwa-512x512.png`,
    maskableIconUrl: `${parsed.origin}/pwa-maskable-512x512.png`,
    appVersionName: version,
    appVersionCode: Math.max(1, Number(version.replace(/\./g, '')) || 130),
    webManifestUrl: `${parsed.origin}/manifest.webmanifest`,
    fallbackType: 'customtabs',
    orientation: 'portrait',
  };
  const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'twa-manifest.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function resolveStorageKeys(scopeKey?: string) {
  if (!scopeKey) {
    return {
      lsKey: LS_KEY,
      idbKey: IDB_RECORD_KEY,
    };
  }
  const safeScope = scopeKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    lsKey: `${LS_KEY}_uid_${safeScope}`,
    idbKey: `${IDB_RECORD_KEY}_uid_${safeScope}`,
  };
}

async function readFromIDB(idbKey = IDB_RECORD_KEY): Promise<AppDatabase | null> {
  const db = await openIDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(idbKey);
      req.onsuccess = () => resolve((req.result as AppDatabase) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeToIDB(data: AppDatabase, idbKey = IDB_RECORD_KEY): Promise<void> {
  const db = await openIDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(data, idbKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function readFromAnyLocalStorageKey(scopeKey?: string): AppDatabase | null {
  try {
    if (scopeKey) {
      const { lsKey } = resolveStorageKeys(scopeKey);
      const raw = localStorage.getItem(lsKey);
      if (raw) {
        const parsed = JSON.parse(raw) as AppDatabase;
        if (parsed && typeof parsed === 'object' && parsed.profile) {
          return parsed;
        }
      }
      return null;
    }

    for (const key of LEGACY_LS_KEYS) {
      const lsRaw = localStorage.getItem(key);
      if (lsRaw) {
        const parsed = JSON.parse(lsRaw) as AppDatabase;
        if (parsed && typeof parsed === 'object' && parsed.profile) {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage read error
  }
  return null;
}

export async function readRawDatabaseForScope(scopeKey?: string): Promise<AppDatabase | null> {
  const { idbKey } = resolveStorageKeys(scopeKey);
  const idbRaw = await readFromIDB(idbKey);
  const lsRaw = readFromAnyLocalStorageKey(scopeKey);
  if (!idbRaw && !lsRaw) return null;
  if (idbRaw && lsRaw) {
    return {
      ...lsRaw,
      ...idbRaw,
      profile: {
        ...lsRaw.profile,
        ...idbRaw.profile,
        photoDataUrl: idbRaw.profile?.photoDataUrl || lsRaw.profile?.photoDataUrl || null,
      },
      branding: {
        ...lsRaw.branding,
        ...idbRaw.branding,
        logoDataUrl: idbRaw.branding?.logoDataUrl || lsRaw.branding?.logoDataUrl || null,
        thumbnailDataUrl:
          idbRaw.branding?.thumbnailDataUrl || lsRaw.branding?.thumbnailDataUrl || null,
      },
    };
  }
  return idbRaw || lsRaw;
}

export function normalizeAndReconcileDatabase(raw: Partial<AppDatabase>): {
  database: AppDatabase;
  upgradedFrom: string | null;
} {
  const defaults = createInitialDatabase();
  const merged: AppDatabase = {
    ...defaults,
    ...raw,
    profile: { ...defaults.profile, ...(raw.profile || {}) },
    branding: { ...defaults.branding, ...(raw.branding || {}) },
    syncConfig: { ...defaults.syncConfig, ...(raw.syncConfig || {}) },
    announcements: Array.isArray(raw.announcements) ? raw.announcements : defaults.announcements,
    classes: Array.isArray(raw.classes) ? raw.classes : defaults.classes,
    students: Array.isArray(raw.students) ? raw.students : defaults.students,
    bsiInfo: raw.bsiInfo && typeof raw.bsiInfo === 'object' ? raw.bsiInfo : null,
    schedules: Array.isArray(raw.schedules) ? raw.schedules : defaults.schedules,
    attendances: Array.isArray(raw.attendances) ? raw.attendances : [],
    gradeSheets: Array.isArray(raw.gradeSheets) ? raw.gradeSheets : [],
    remedialRecords: Array.isArray(raw.remedialRecords)
      ? raw.remedialRecords
      : defaults.remedialRecords,
    journals: Array.isArray(raw.journals) ? raw.journals : [],
    journalReportMeta: { ...defaults.journalReportMeta!, ...(raw.journalReportMeta || {}) },
    journalSettings: { ...defaults.journalSettings!, ...(raw.journalSettings || {}) },
    labuEntries: Array.isArray(raw.labuEntries) ? raw.labuEntries : [],
    labuMonthlyExtras:
      raw.labuMonthlyExtras && typeof raw.labuMonthlyExtras === 'object'
        ? raw.labuMonthlyExtras
        : {},
    labuSettings: { ...defaults.labuSettings!, ...(raw.labuSettings || {}) },
    perangkatAjar: Array.isArray(raw.perangkatAjar)
      ? raw.perangkatAjar
      : defaults.perangkatAjar,
    questionBank: Array.isArray(raw.questionBank)
      ? raw.questionBank
      : defaults.questionBank,
    academicCalendar: Array.isArray(raw.academicCalendar)
      ? raw.academicCalendar
      : defaults.academicCalendar,
    counselingRecords: Array.isArray(raw.counselingRecords)
      ? raw.counselingRecords
      : defaults.counselingRecords,
    teacherArchives: Array.isArray(raw.teacherArchives)
      ? raw.teacherArchives
      : defaults.teacherArchives,
    supervisionNotes:
      raw.supervisionNotes && typeof raw.supervisionNotes === 'object'
        ? raw.supervisionNotes
        : {},
    nonClassTypes:
      Array.isArray(raw.nonClassTypes) && raw.nonClassTypes.length > 0
        ? raw.nonClassTypes
        : defaults.nonClassTypes,
    subjects: (() => {
      if (Array.isArray(raw.subjects)) {
        const seen = new Set<string>();
        const clean: string[] = [];
        for (const item of raw.subjects) {
          const trimmed = String(item || '').trim();
          if (trimmed && !seen.has(trimmed.toLowerCase())) {
            seen.add(trimmed.toLowerCase());
            clean.push(trimmed);
          }
        }
        return clean;
      }
      const seen = new Set<string>();
      const collected: string[] = [];
      const pushUnique = (val?: string) => {
        const trimmed = String(val || '').trim();
        if (trimmed && trimmed.toLowerCase() !== 'harian' && !seen.has(trimmed.toLowerCase())) {
          seen.add(trimmed.toLowerCase());
          collected.push(trimmed);
        }
      };
      (defaults.subjects || []).forEach(pushUnique);
      if (Array.isArray(raw.classes)) {
        raw.classes.forEach((c) => c.subjects?.forEach(pushUnique));
      }
      if (Array.isArray(raw.schedules)) {
        raw.schedules.forEach((s) => pushUnique(s.subject));
      }
      if (Array.isArray(raw.gradeSheets)) {
        raw.gradeSheets.forEach((g) => pushUnique(g.subject));
      }
      if (Array.isArray(raw.journals)) {
        raw.journals.forEach((j) => pushUnique(j.subject));
      }
      return collected;
    })(),
    extracurriculars: Array.isArray(raw.extracurriculars) ? raw.extracurriculars : [],
    reminders: Array.isArray(raw.reminders) ? raw.reminders : [],
    versionHistory: Array.isArray(raw.versionHistory) ? raw.versionHistory : defaults.versionHistory,
    dynamicGuideChapters: Array.isArray(raw.dynamicGuideChapters)
      ? raw.dynamicGuideChapters
      : [],
  };

  const reconciled = reconcileAppVersion(merged);
  const currentDb = reconciled.database;
  const syncedLabu =
    currentDb.journals.some((j) => j.category === 'in_class')
      ? reconcileLabuWithJournals({
          journals: currentDb.journals,
          existingLabuEntries: currentDb.labuEntries || [],
          existingExtras: currentDb.labuMonthlyExtras || {},
          schedules: currentDb.schedules,
          classes: currentDb.classes,
          students: currentDb.students,
          attendances: currentDb.attendances,
          defaultAcademicYear: currentDb.profile.academicYear,
        })
      : {
          labuEntries: refreshLabuCountsFromStudentsAndAttendance({
            labuEntries: currentDb.labuEntries || [],
            classes: currentDb.classes,
            students: currentDb.students,
            attendances: currentDb.attendances,
          }),
          labuMonthlyExtras: currentDb.labuMonthlyExtras || {},
        };

  const syncedJournals =
    syncedLabu.labuEntries.length > 0
      ? reconcileJournalsWithLabu({
          labuEntries: syncedLabu.labuEntries,
          existingJournals: currentDb.journals,
        })
      : currentDb.journals;

  return {
    database: {
      ...currentDb,
      journals: syncedJournals,
      labuEntries: syncedLabu.labuEntries,
      labuMonthlyExtras: syncedLabu.labuMonthlyExtras,
    },
    upgradedFrom: reconciled.upgradedFrom,
  };
}

/**
 * Loads the persisted database from IndexedDB (primary) or localStorage (including legacy keys),
 * automatically runs non-destructive version reconciliation & schema migration while keeping
 * 100% of existing user data from previous versions intact.
 */
export async function loadDatabase(scopeKey?: string): Promise<{
  database: AppDatabase;
  upgradedFrom: string | null;
}> {
  const raw = await readRawDatabaseForScope(scopeKey);

  if (!raw || typeof raw !== 'object' || !raw.profile) {
    const initial = createInitialDatabase();
    await saveDatabase(initial, scopeKey);
    return { database: initial, upgradedFrom: null };
  }

  const normalized = normalizeAndReconcileDatabase(raw);
  await saveDatabase(normalized.database, scopeKey);
  return normalized;
}

/**
 * Persists database to IndexedDB and mirrors to localStorage (gracefully
 * handling QuotaExceededError if large custom images are stored in IDB).
 */
export async function saveDatabase(data: AppDatabase, scopeKey?: string): Promise<void> {
  const { lsKey, idbKey } = resolveStorageKeys(scopeKey);
  await writeToIDB(data, idbKey);
  try {
    localStorage.setItem(lsKey, JSON.stringify(data));
  } catch {
    // If localStorage quota is exceeded (e.g., high-res logo/thumbnail), store light mirror in LS
    try {
      const lightCopy: AppDatabase = {
        ...data,
        profile: {
          ...data.profile,
          photoDataUrl: null,
        },
        branding: {
          ...data.branding,
          logoDataUrl: null,
          thumbnailDataUrl: null,
        },
        journals: data.journals.map((j) => ({
          ...j,
          photoDataUrl: null,
        })),
        teacherArchives: (data.teacherArchives || []).map((a) => ({
          ...a,
          fileDataUrl: null,
        })),
        journalSettings: data.journalSettings
          ? {
              ...data.journalSettings,
              kopImageDataUrl: null,
              guruSignatureDataUrl: null,
              kepalaSignatureDataUrl: null,
              pengawasSignatureDataUrl: null,
              stempelDataUrl: null,
            }
          : undefined,
        labuSettings: data.labuSettings
          ? {
              ...data.labuSettings,
              kopImageDataUrl: null,
              guruSignatureDataUrl: null,
              kepalaSignatureDataUrl: null,
              pengawasSignatureDataUrl: null,
              stempelDataUrl: null,
            }
          : undefined,
      };
      localStorage.setItem(lsKey, JSON.stringify(lightCopy));
    } catch {
      // IndexedDB already holds the full authoritative copy
    }
  }
}

/**
 * Exports full device database as a downloadable `.agti.json` backup file.
 */
export function downloadBackupFile(data: AppDatabase): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(
    2,
    '0'
  )}`;
  const safeData: AppDatabase = {
    ...data,
    syncConfig: {
      ...data.syncConfig,
      githubToken: '',
    },
  };
  const payload = {
    app: 'Adm Guru Pesantren Trubus Iman',
    exportedAt: now.toISOString(),
    appVersion: safeData.installedAppVersion,
    data: safeData,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const filename = `cadangan_adm_trubus_iman_${stamp}.agti.json`;
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

/**
 * Validates and parses an uploaded `.agti.json` or `.json` backup file.
 */
export async function parseBackupFile(file: File): Promise<AppDatabase> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('File cadangan rusak atau bukan format JSON yang valid.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Struktur file cadangan tidak dikenali.');
  }

  const candidate =
    'data' in parsed && parsed.data && typeof parsed.data === 'object'
      ? (parsed.data as Partial<AppDatabase>)
      : (parsed as Partial<AppDatabase>);

  if (!candidate.profile || !Array.isArray(candidate.classes)) {
    throw new Error('File bukan cadangan resmi Adm Guru Pesantren Trubus Iman.');
  }

  const defaults = createInitialDatabase();
  const restored: AppDatabase = {
    ...defaults,
    ...candidate,
    profile: { ...defaults.profile, ...candidate.profile },
    branding: { ...defaults.branding, ...(candidate.branding || {}) },
    syncConfig: { ...defaults.syncConfig, ...(candidate.syncConfig || {}) },
    announcements: Array.isArray(candidate.announcements)
      ? candidate.announcements
      : defaults.announcements,
    classes: candidate.classes,
    students: Array.isArray(candidate.students) ? candidate.students : [],
    bsiInfo: candidate.bsiInfo && typeof candidate.bsiInfo === 'object' ? candidate.bsiInfo : null,
    schedules: Array.isArray(candidate.schedules) ? candidate.schedules : [],
    attendances: Array.isArray(candidate.attendances) ? candidate.attendances : [],
    gradeSheets: Array.isArray(candidate.gradeSheets) ? candidate.gradeSheets : [],
    remedialRecords: Array.isArray(candidate.remedialRecords)
      ? candidate.remedialRecords
      : defaults.remedialRecords,
    journals: Array.isArray(candidate.journals) ? candidate.journals : [],
    journalReportMeta: { ...defaults.journalReportMeta!, ...(candidate.journalReportMeta || {}) },
    journalSettings: { ...defaults.journalSettings!, ...(candidate.journalSettings || {}) },
    labuEntries: Array.isArray(candidate.labuEntries) ? candidate.labuEntries : [],
    labuMonthlyExtras:
      candidate.labuMonthlyExtras && typeof candidate.labuMonthlyExtras === 'object'
        ? candidate.labuMonthlyExtras
        : {},
    labuSettings: { ...defaults.labuSettings!, ...(candidate.labuSettings || {}) },
    perangkatAjar: Array.isArray(candidate.perangkatAjar)
      ? candidate.perangkatAjar
      : defaults.perangkatAjar,
    questionBank: Array.isArray(candidate.questionBank)
      ? candidate.questionBank
      : defaults.questionBank,
    academicCalendar: Array.isArray(candidate.academicCalendar)
      ? candidate.academicCalendar
      : defaults.academicCalendar,
    counselingRecords: Array.isArray(candidate.counselingRecords)
      ? candidate.counselingRecords
      : defaults.counselingRecords,
    teacherArchives: Array.isArray(candidate.teacherArchives)
      ? candidate.teacherArchives
      : defaults.teacherArchives,
    supervisionNotes:
      candidate.supervisionNotes && typeof candidate.supervisionNotes === 'object'
        ? candidate.supervisionNotes
        : {},
    nonClassTypes:
      Array.isArray(candidate.nonClassTypes) && candidate.nonClassTypes.length > 0
        ? candidate.nonClassTypes
        : defaults.nonClassTypes,
    extracurriculars: Array.isArray(candidate.extracurriculars) ? candidate.extracurriculars : [],
    reminders: Array.isArray(candidate.reminders) ? candidate.reminders : [],
    versionHistory: Array.isArray(candidate.versionHistory)
      ? candidate.versionHistory
      : defaults.versionHistory,
    dynamicGuideChapters: Array.isArray(candidate.dynamicGuideChapters)
      ? candidate.dynamicGuideChapters
      : [],
  };

  const reconciledDb = reconcileAppVersion(restored).database;
  const syncedLabu =
    reconciledDb.journals.some((j) => j.category === 'in_class')
      ? reconcileLabuWithJournals({
          journals: reconciledDb.journals,
          existingLabuEntries: reconciledDb.labuEntries || [],
          existingExtras: reconciledDb.labuMonthlyExtras || {},
          schedules: reconciledDb.schedules,
          classes: reconciledDb.classes,
          students: reconciledDb.students,
          attendances: reconciledDb.attendances,
          defaultAcademicYear: reconciledDb.profile.academicYear,
        })
      : {
          labuEntries: reconciledDb.labuEntries || [],
          labuMonthlyExtras: reconciledDb.labuMonthlyExtras || {},
        };

  return {
    ...reconciledDb,
    journals: reconcileJournalsWithLabu({
      labuEntries: syncedLabu.labuEntries,
      existingJournals: reconciledDb.journals,
    }),
    labuEntries: syncedLabu.labuEntries,
    labuMonthlyExtras: syncedLabu.labuMonthlyExtras,
  };
}

/**
 * Dynamically applies Admin custom Logo (favicon) and Online Thumbnail (og:image & twitter:image)
 * to the document head so social preview and browser tabs reflect Admin edits immediately.
 */
export function applyBrandingToDocument(branding: AppDatabase['branding']): void {
  if (typeof document === 'undefined') return;

  if (branding.appName) {
    document.title = branding.appName;
  }

  const iconHref = isSafeImageSource(branding.logoDataUrl)
    ? branding.logoDataUrl!
    : '/logo-trubus-iman.png';
  let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!favicon) {
    favicon = document.createElement('link');
    favicon.rel = 'icon';
    document.head.appendChild(favicon);
  }
  favicon.href = iconHref;

  const thumbHref = isSafeImageSource(branding.thumbnailDataUrl)
    ? branding.thumbnailDataUrl!
    : '/og-thumbnail.png';
  const metaSelectors = ['meta[property="og:image"]', 'meta[name="twitter:image"]'];
  for (const selector of metaSelectors) {
    const tag = document.querySelector<HTMLMetaElement>(selector);
    if (tag) {
      tag.content = thumbHref;
    }
  }
}
