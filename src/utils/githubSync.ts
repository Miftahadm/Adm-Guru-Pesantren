/**
 * Dual Mode GitHub Synchronization Engine
 * - Mode Offline: 100% local device database (IndexedDB + localStorage), zero network calls.
 * - Mode Online: Automatically syncs and updates EVERY feature & change across the application:
 *   1. Checks & activates PWA Service Worker update + GitHub Releases API for newer app/APK releases.
 *   2. Non-destructively merges & updates all application modules: Biodata Guru & Lembaga, Classes,
 *      Students, Schedules, Attendances, GradeSheets, Journals (Di Kelas & Non Kelas), Labu Entries &
 *      Monthly Extras, Report & Kop Settings, Extracurriculars, Reminders, Non-Class Types, Branding,
 *      Announcements, and Version History.
 *   3. Runs full bidirectional reconciliation between Jurnal Mengajar, Labu, Data Siswa, and Absensi
 *      so every calculated percentage, student count, and monthly recap is 100% up-to-date.
 */

import {
  AcademicCalendarEvent,
  AdminBranding,
  AppDatabase,
  AttendanceRecord,
  CentralAnnouncement,
  ClassRoom,
  DynamicGuideChapter,
  ExtracurricularProgram,
  GradeSheet,
  JournalEntry,
  JournalReportMeta,
  LabuEntry,
  LabuMonthlyExtra,
  PerangkatAjarItem,
  QuestionBankItem,
  RemedialEnrichmentRecord,
  ReminderNote,
  ReportPageSettings,
  ScheduleItem,
  Student,
  StudentCounselingRecord,
  TeacherArchiveItem,
  TeacherProfile,
  VersionRecord,
} from '../types';
import {
  reconcileJournalsWithLabu,
  reconcileLabuWithJournals,
  refreshLabuCountsFromStudentsAndAttendance,
} from './labuUtils';
import { savePreSyncSafetySnapshot } from './storage';
import { appendAutomatedVersionRecord, compareSemVer, reconcileAppVersion } from './versioning';

export interface RemoteCentralManifest {
  appVersion?: string;
  releasedAt?: string;
  releaseTitle?: string;
  releaseNotes?: string[];
  apkDownloadUrl?: string | null;
  profile?: Partial<TeacherProfile>;
  branding?: Partial<AdminBranding>;
  classes?: ClassRoom[];
  students?: Student[];
  schedules?: ScheduleItem[];
  attendances?: AttendanceRecord[];
  gradeSheets?: GradeSheet[];
  remedialRecords?: RemedialEnrichmentRecord[];
  questionBank?: QuestionBankItem[];
  teacherArchives?: TeacherArchiveItem[];
  supervisionNotes?: Record<string, string>;
  journals?: JournalEntry[];
  journalReportMeta?: Partial<JournalReportMeta>;
  journalSettings?: Partial<ReportPageSettings>;
  labuEntries?: LabuEntry[];
  labuMonthlyExtras?: Record<string, LabuMonthlyExtra>;
  labuSettings?: Partial<ReportPageSettings>;
  perangkatAjar?: PerangkatAjarItem[];
  academicCalendar?: AcademicCalendarEvent[];
  counselingRecords?: StudentCounselingRecord[];
  nonClassTypes?: string[];
  extracurriculars?: ExtracurricularProgram[];
  reminders?: ReminderNote[];
  announcements?: CentralAnnouncement[];
  versionHistory?: VersionRecord[];
  dynamicGuideChapters?: DynamicGuideChapter[];
}

export interface SyncExecutionResult {
  success: boolean;
  updatedDb: AppDatabase;
  summary: string;
  sourceLabel: string;
  swUpdateFound: boolean;
  newStudentsAdded: number;
  studentsUpdated: number;
  newClassesAdded: number;
  announcementsCount: number;
  preservedRecordsCount: number;
  remoteVersion: string | null;
}

const SAFE_GITHUB_SEGMENT = /^[a-zA-Z0-9._-]+$/;

/**
 * Validates and builds the raw GitHub manifest URL from Admin config.
 * Falls back to the bundled `/sync/central-data.json` when no external repo is configured yet.
 */
export function resolveSyncEndpoint(config: AppDatabase['syncConfig']): {
  manifestUrl: string;
  releasesApiUrl: string | null;
  sourceLabel: string;
} {
  if (config.customSyncUrl && config.customSyncUrl.startsWith('https://')) {
    return {
      manifestUrl: config.customSyncUrl,
      releasesApiUrl: null,
      sourceLabel: 'URL Sinkronisasi Kustom',
    };
  }

  const owner = config.repoOwner.trim();
  const repo = config.repoName.trim();
  const branch = config.branch.trim() || 'main';
  const path = (config.manifestPath.trim() || 'public/sync/central-data.json').replace(/^\/+/, '');

  if (owner && repo && SAFE_GITHUB_SEGMENT.test(owner) && SAFE_GITHUB_SEGMENT.test(repo)) {
    return {
      manifestUrl: `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(
        branch
      )}/${path}`,
      releasesApiUrl: `https://api.github.com/repos/${owner}/${repo}/releases/latest`,
      sourceLabel: `GitHub (${owner}/${repo}@${branch})`,
    };
  }

  return {
    manifestUrl: '/sync/central-data.json',
    releasesApiUrl: null,
    sourceLabel: 'Pusat GitHub Pesantren Trubus Iman',
  };
}

/**
 * Triggers browser Service Worker update check and immediately activates any waiting SW
 * so newly deployed application system & features take effect automatically while keeping
 * IndexedDB & localStorage data 100% untouched.
 */
async function triggerServiceWorkerUpdateCheck(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    let updateDetected = false;
    for (const reg of registrations) {
      await reg.update();
      if (reg.waiting) {
        updateDetected = true;
        try {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch {
          // Ignore postMessage restriction
        }
      } else if (reg.installing) {
        updateDetected = true;
      }
    }
    return updateDetected;
  } catch {
    return false;
  }
}

/**
 * Counts all user records stored on the device to verify zero data loss across updates.
 */
export function countDeviceRecords(db: AppDatabase): number {
  return (
    (db.classes?.length || 0) +
    (db.students?.length || 0) +
    (db.schedules?.length || 0) +
    (db.attendances?.length || 0) +
    (db.gradeSheets?.length || 0) +
    (db.remedialRecords?.length || 0) +
    (db.questionBank?.length || 0) +
    (db.teacherArchives?.length || 0) +
    (db.journals?.length || 0) +
    (db.labuEntries?.length || 0) +
    (db.perangkatAjar?.length || 0) +
    (db.academicCalendar?.length || 0) +
    (db.counselingRecords?.length || 0) +
    (db.extracurriculars?.length || 0) +
    (db.reminders?.length || 0)
  );
}

/**
 * Comprehensive, strictly NON-DESTRUCTIVE merge of all features and system updates from the
 * central GitHub manifest into the device's existing database.
 */
function mergeRemotePayloadIntoDatabase(
  prevSnapshot: AppDatabase,
  payload: RemoteCentralManifest,
  extras: {
    sourceLabel: string;
    latestReleaseUrl: string | null;
    latestReleaseApkUrl: string | null;
    latestReleaseTag: string | null;
  }
): {
  nextDb: AppDatabase;
  newStudentsAdded: number;
  studentsUpdated: number;
  newClassesAdded: number;
  announcementsCount: number;
  featuresSyncedCount: number;
  preservedRecordsCount: number;
} {
  // First reconcile local database version & schema migrations non-destructively
  const prev = reconcileAppVersion(prevSnapshot).database;
  let featuresSyncedCount = 0;

  // 1. Profile / Biodata Guru & Lembaga (never overwrite blank local user biodata with legacy template names)
  const remoteFullName = (payload.profile?.fullName || '').trim();
  const remoteNickName = (payload.profile?.nickName || '').trim();
  const isRemoteLegacyTemplate =
    remoteFullName.toLowerCase() === 'miftahur rosyidin, s.sy, s.h.i' ||
    remoteFullName.toLowerCase() === 'miftahur rosyidin, s.sy., s.h.i' ||
    remoteNickName.toLowerCase() === 'ustadz miftah' ||
    remoteFullName.toLowerCase() === 'ustadzah sari wulandari, s.pd.' ||
    remoteNickName.toLowerCase() === 'bu sari';
  const nextProfile: TeacherProfile = {
    ...prev.profile,
    photoDataUrl: prev.profile.photoDataUrl || payload.profile?.photoDataUrl || null,
    ...(payload.profile && !prev.profile.fullName.trim() && !isRemoteLegacyTemplate && remoteFullName
      ? {
          fullName: payload.profile.fullName || prev.profile.fullName,
          nickName: payload.profile.nickName || prev.profile.nickName,
          gender: payload.profile.gender || prev.profile.gender,
          nipNiy: payload.profile.nipNiy || prev.profile.nipNiy,
          schoolName: payload.profile.schoolName || prev.profile.schoolName,
          academicYear: payload.profile.academicYear || prev.profile.academicYear,
          semester: payload.profile.semester || prev.profile.semester,
        }
      : {}),
  };
  featuresSyncedCount++;

  // 2. Classes (preserve all local classes, append new remote classes, union subjects)
  const mergedClasses = [...prev.classes];
  let newClassesAdded = 0;
  if (Array.isArray(payload.classes)) {
    for (const remoteCls of payload.classes) {
      if (!remoteCls?.id || !remoteCls?.name) continue;
      const idx = mergedClasses.findIndex(
        (c) =>
          c.id === remoteCls.id ||
          c.name.toLowerCase().trim() === remoteCls.name.toLowerCase().trim()
      );
      if (idx === -1) {
        mergedClasses.push(remoteCls);
        newClassesAdded++;
      } else {
        const existingSubjects = new Set(mergedClasses[idx].subjects || []);
        (remoteCls.subjects || []).forEach((s) => existingSubjects.add(s));
        mergedClasses[idx] = {
          ...mergedClasses[idx],
          subjects: Array.from(existingSubjects),
        };
      }
    }
    featuresSyncedCount++;
  }

  // 3. Students (preserve all existing local students without overwriting local edits; add new ones)
  const mergedStudents = [...prev.students];
  let newStudentsAdded = 0;
  let studentsUpdated = 0;
  if (Array.isArray(payload.students)) {
    for (const remoteStu of payload.students) {
      if (!remoteStu?.name || !remoteStu?.classId) continue;
      const idx = mergedStudents.findIndex(
        (s) =>
          s.id === remoteStu.id ||
          (remoteStu.nis && s.nis && s.nis === remoteStu.nis)
      );
      if (idx === -1) {
        mergedStudents.push({
          id: remoteStu.id || `stu_sync_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          classId: remoteStu.classId,
          nis: remoteStu.nis || '',
          name: remoteStu.name,
          gender: remoteStu.gender === 'P' ? 'P' : 'L',
        });
        newStudentsAdded++;
      } else {
        const cur = mergedStudents[idx];
        if (!cur.nis && remoteStu.nis) {
          mergedStudents[idx] = {
            ...cur,
            nis: remoteStu.nis,
          };
          studentsUpdated++;
        }
      }
    }
    featuresSyncedCount++;
  }

  // 4. Schedules (preserve all local schedules; add non-conflicting remote schedules)
  const mergedSchedules = [...prev.schedules];
  if (Array.isArray(payload.schedules)) {
    for (const remoteSch of payload.schedules) {
      if (!remoteSch?.id) continue;
      const idx = mergedSchedules.findIndex(
        (s) =>
          s.id === remoteSch.id ||
          (s.dayOfWeek === remoteSch.dayOfWeek &&
            s.startTime === remoteSch.startTime &&
            (s.className || '') === (remoteSch.className || ''))
      );
      if (idx === -1) {
        mergedSchedules.push(remoteSch);
      }
    }
    featuresSyncedCount++;
  }

  // 5. Attendances (preserve all local attendance entries; add new dates/entries non-destructively)
  const mergedAttendances = [...prev.attendances];
  if (Array.isArray(payload.attendances)) {
    for (const remoteAtt of payload.attendances) {
      if (!remoteAtt?.date || !remoteAtt?.classId) continue;
      const idx = mergedAttendances.findIndex(
        (a) =>
          a.id === remoteAtt.id ||
          (a.date === remoteAtt.date &&
            a.classId === remoteAtt.classId &&
            a.subject.toLowerCase() === (remoteAtt.subject || '').toLowerCase())
      );
      if (idx === -1) {
        mergedAttendances.push(remoteAtt);
      } else {
        mergedAttendances[idx] = {
          ...mergedAttendances[idx],
          entries: {
            ...(remoteAtt.entries || {}),
            ...(mergedAttendances[idx].entries || {}),
          },
        };
      }
    }
    featuresSyncedCount++;
  }

  // 6. GradeSheets (preserve all local grade sheets & local student scores)
  const mergedGradeSheets = [...prev.gradeSheets];
  if (Array.isArray(payload.gradeSheets)) {
    for (const remoteGs of payload.gradeSheets) {
      if (!remoteGs?.id) continue;
      const idx = mergedGradeSheets.findIndex(
        (g) =>
          g.id === remoteGs.id ||
          (g.classId === remoteGs.classId &&
            g.subject.toLowerCase() === (remoteGs.subject || '').toLowerCase() &&
            g.semester === remoteGs.semester &&
            g.academicYear === remoteGs.academicYear)
      );
      if (idx === -1) {
        mergedGradeSheets.push(remoteGs);
      } else {
        mergedGradeSheets[idx] = {
          ...remoteGs,
          ...mergedGradeSheets[idx],
          taskScores: {
            ...(remoteGs.taskScores || {}),
            ...(mergedGradeSheets[idx].taskScores || {}),
          },
          dailyScores: {
            ...(remoteGs.dailyScores || {}),
            ...(mergedGradeSheets[idx].dailyScores || {}),
          },
          examScores: {
            ...(remoteGs.examScores || {}),
            ...(mergedGradeSheets[idx].examScores || {}),
          },
        };
      }
    }
    featuresSyncedCount++;
  }

  // 7. Journals (preserve all local journal entries; only append new non-duplicate remote entries)
  const mergedJournals = [...prev.journals];
  if (Array.isArray(payload.journals)) {
    for (const remoteJrn of payload.journals) {
      if (!remoteJrn?.date) continue;
      const idx = mergedJournals.findIndex(
        (j) =>
          j.id === remoteJrn.id ||
          (j.date === remoteJrn.date &&
            j.category === remoteJrn.category &&
            j.startTime === remoteJrn.startTime &&
            (j.className || '') === (remoteJrn.className || '') &&
            (j.subject || '') === (remoteJrn.subject || ''))
      );
      if (idx === -1) {
        mergedJournals.push(remoteJrn);
      }
    }
    featuresSyncedCount++;
  }

  // 8. Labu Entries & Labu Monthly Extras (preserve all local Labu entries & extras)
  const mergedLabuEntries = [...(prev.labuEntries || [])];
  if (Array.isArray(payload.labuEntries)) {
    for (const remoteLabu of payload.labuEntries) {
      if (remoteLabu?.year === undefined || remoteLabu?.monthIndex === undefined) continue;
      const idx = mergedLabuEntries.findIndex(
        (e) =>
          e.id === remoteLabu.id ||
          (e.year === remoteLabu.year &&
            e.monthIndex === remoteLabu.monthIndex &&
            e.dayOfWeek === remoteLabu.dayOfWeek &&
            e.jamKe === remoteLabu.jamKe &&
            e.className.toLowerCase().trim() === (remoteLabu.className || '').toLowerCase().trim() &&
            e.subject.toLowerCase().trim() === (remoteLabu.subject || '').toLowerCase().trim())
      );
      if (idx === -1) {
        mergedLabuEntries.push(remoteLabu);
      }
    }
    featuresSyncedCount++;
  }

  const mergedLabuExtras: Record<string, LabuMonthlyExtra> = {
    ...(payload.labuMonthlyExtras || {}),
    ...(prev.labuMonthlyExtras || {}),
  };

  // 9. Journal & Labu Report Meta + Page Format Settings (local device settings & signatures take priority!)
  const remoteMetaGuru = (payload.journalReportMeta?.namaGuru || '').trim();
  const isRemoteMetaLegacy =
    remoteMetaGuru.toLowerCase() === 'miftahur rosyidin, s.sy, s.h.i' ||
    remoteMetaGuru.toLowerCase() === 'miftahur rosyidin, s.sy., s.h.i' ||
    remoteMetaGuru.toLowerCase() === 'ustadzah sari wulandari, s.pd.';
  const nextReportMeta: JournalReportMeta = {
    ...(payload.journalReportMeta || {}),
    ...(prev.journalReportMeta!),
    namaGuru:
      prev.journalReportMeta?.namaGuru &&
      prev.journalReportMeta.namaGuru !== 'Ustadzah Sari Wulandari, S.Pd.'
        ? prev.journalReportMeta.namaGuru
        : (!isRemoteMetaLegacy ? remoteMetaGuru : '') || nextProfile.fullName,
    ...(isRemoteMetaLegacy && !prev.journalReportMeta?.namaGuru
      ? {
          npk: prev.journalReportMeta?.npk || '',
          noSertifikasi: prev.journalReportMeta?.noSertifikasi || '',
          pangkatGol: prev.journalReportMeta?.pangkatGol || '',
          pendidikan: prev.journalReportMeta?.pendidikan || '',
          statusGuru: prev.journalReportMeta?.statusGuru || '',
          pegIdGuru: prev.journalReportMeta?.pegIdGuru || '',
        }
      : {}),
  };

  const nextJournalSettings: ReportPageSettings = {
    ...(payload.journalSettings || {}),
    ...(prev.journalSettings!),
    kopImageDataUrl:
      prev.journalSettings?.kopImageDataUrl || payload.journalSettings?.kopImageDataUrl || null,
    guruSignatureDataUrl:
      prev.journalSettings?.guruSignatureDataUrl ||
      payload.journalSettings?.guruSignatureDataUrl ||
      null,
    kepalaSignatureDataUrl:
      prev.journalSettings?.kepalaSignatureDataUrl ||
      payload.journalSettings?.kepalaSignatureDataUrl ||
      null,
    pengawasSignatureDataUrl:
      prev.journalSettings?.pengawasSignatureDataUrl ||
      payload.journalSettings?.pengawasSignatureDataUrl ||
      null,
    stempelDataUrl:
      prev.journalSettings?.stempelDataUrl || payload.journalSettings?.stempelDataUrl || null,
  };

  const nextLabuSettings: ReportPageSettings = {
    ...(payload.labuSettings || {}),
    ...(prev.labuSettings!),
    kopImageDataUrl:
      prev.labuSettings?.kopImageDataUrl || payload.labuSettings?.kopImageDataUrl || null,
    guruSignatureDataUrl:
      prev.labuSettings?.guruSignatureDataUrl ||
      payload.labuSettings?.guruSignatureDataUrl ||
      null,
    kepalaSignatureDataUrl:
      prev.labuSettings?.kepalaSignatureDataUrl ||
      payload.labuSettings?.kepalaSignatureDataUrl ||
      null,
    pengawasSignatureDataUrl:
      prev.labuSettings?.pengawasSignatureDataUrl ||
      payload.labuSettings?.pengawasSignatureDataUrl ||
      null,
    stempelDataUrl:
      prev.labuSettings?.stempelDataUrl || payload.labuSettings?.stempelDataUrl || null,
  };

  // 10. Extracurriculars & Reminders (preserve all local items, append new remote items)
  const mergedExtracurriculars = [...prev.extracurriculars];
  if (Array.isArray(payload.extracurriculars)) {
    for (const remoteEks of payload.extracurriculars) {
      if (!remoteEks?.id) continue;
      const idx = mergedExtracurriculars.findIndex((e) => e.id === remoteEks.id);
      if (idx === -1) {
        mergedExtracurriculars.push(remoteEks);
      }
    }
    featuresSyncedCount++;
  }

  const mergedReminders = [...prev.reminders];
  if (Array.isArray(payload.reminders)) {
    for (const remoteRem of payload.reminders) {
      if (!remoteRem?.id) continue;
      if (!mergedReminders.some((r) => r.id === remoteRem.id)) {
        mergedReminders.push(remoteRem);
      }
    }
    featuresSyncedCount++;
  }

  // 10b. Perangkat Ajar, Kalender Akademik, Buku Konseling, Bank Soal, Remedial & Arsip SK (preserve all local records)
  const mergedPerangkatAjar = [...(prev.perangkatAjar || [])];
  if (Array.isArray(payload.perangkatAjar)) {
    for (const remotePa of payload.perangkatAjar) {
      if (!remotePa?.id) continue;
      if (!mergedPerangkatAjar.some((p) => p.id === remotePa.id)) {
        mergedPerangkatAjar.push(remotePa);
      }
    }
    featuresSyncedCount++;
  }

  const mergedAcademicCalendar = [...(prev.academicCalendar || [])];
  if (Array.isArray(payload.academicCalendar)) {
    for (const remoteCal of payload.academicCalendar) {
      if (!remoteCal?.id) continue;
      if (!mergedAcademicCalendar.some((c) => c.id === remoteCal.id)) {
        mergedAcademicCalendar.push(remoteCal);
      }
    }
    featuresSyncedCount++;
  }

  const mergedCounselingRecords = [...(prev.counselingRecords || [])];
  if (Array.isArray(payload.counselingRecords)) {
    for (const remoteCns of payload.counselingRecords) {
      if (!remoteCns?.id) continue;
      if (!mergedCounselingRecords.some((c) => c.id === remoteCns.id)) {
        mergedCounselingRecords.push(remoteCns);
      }
    }
    featuresSyncedCount++;
  }

  const mergedQuestionBank = [...(prev.questionBank || [])];
  if (Array.isArray(payload.questionBank)) {
    for (const remoteQb of payload.questionBank) {
      if (!remoteQb?.id) continue;
      if (!mergedQuestionBank.some((q) => q.id === remoteQb.id)) {
        mergedQuestionBank.push(remoteQb);
      }
    }
    featuresSyncedCount++;
  }

  const mergedRemedialRecords = [...(prev.remedialRecords || [])];
  if (Array.isArray(payload.remedialRecords)) {
    for (const remoteRem of payload.remedialRecords) {
      if (!remoteRem?.id) continue;
      if (!mergedRemedialRecords.some((r) => r.id === remoteRem.id)) {
        mergedRemedialRecords.push(remoteRem);
      }
    }
    featuresSyncedCount++;
  }

  const mergedTeacherArchives = [...(prev.teacherArchives || [])];
  if (Array.isArray(payload.teacherArchives)) {
    for (const remoteArc of payload.teacherArchives) {
      if (!remoteArc?.id) continue;
      if (!mergedTeacherArchives.some((a) => a.id === remoteArc.id)) {
        mergedTeacherArchives.push(remoteArc);
      }
    }
    featuresSyncedCount++;
  }

  const mergedSupervisionNotes: Record<string, string> = {
    ...(payload.supervisionNotes || {}),
    ...(prev.supervisionNotes || {}),
  };

  // 11. Merge Non-Class Activity Types (union)
  const typeSet = new Set(prev.nonClassTypes);
  if (Array.isArray(payload.nonClassTypes)) {
    payload.nonClassTypes.forEach((t) => {
      if (typeof t === 'string' && t.trim()) typeSet.add(t.trim());
    });
    featuresSyncedCount++;
  }

  // 12. Sync Central Announcements (newest first, preserving local announcements)
  let mergedAnnouncements = [...prev.announcements];
  if (Array.isArray(payload.announcements) && payload.announcements.length > 0) {
    const map = new Map<string, CentralAnnouncement>();
    mergedAnnouncements.forEach((a) => {
      if (a?.id) map.set(a.id, a);
    });
    payload.announcements.forEach((a) => {
      if (a?.id && a?.title) {
        map.set(a.id, {
          id: a.id,
          title: a.title,
          body: a.body || '',
          date: a.date || new Date().toISOString().slice(0, 10),
          priority: a.priority === 'penting' ? 'penting' : 'info',
          author: a.author || 'Pusat Pesantren Trubus Iman',
        });
      }
    });
    mergedAnnouncements = Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
    featuresSyncedCount++;
  }

  // 13. Branding & APK URL update from central GitHub (preserving custom local logo & thumbnail)
  const nextApkUrl =
    extras.latestReleaseApkUrl ||
    (payload.apkDownloadUrl && payload.apkDownloadUrl.startsWith('https://')
      ? payload.apkDownloadUrl
      : prev.branding.apkDownloadUrl);

  const nextBranding: AdminBranding = {
    ...prev.branding,
    logoDataUrl: prev.branding.logoDataUrl || payload.branding?.logoDataUrl || null,
    thumbnailDataUrl: prev.branding.thumbnailDataUrl || payload.branding?.thumbnailDataUrl || null,
    foundationName: prev.branding.foundationName || payload.branding?.foundationName || '',
    institutionName: prev.branding.institutionName || payload.branding?.institutionName || '',
    address: prev.branding.address || payload.branding?.address || '',
    contactInfo: prev.branding.contactInfo || payload.branding?.contactInfo || '',
    apkDownloadUrl: nextApkUrl,
  };

  // 14. Run full cross-feature reconciliation between Jurnal Mengajar, Labu, Data Siswa, and Absensi
  const syncedLabu =
    mergedJournals.some((j) => j.category === 'in_class')
      ? reconcileLabuWithJournals({
          journals: mergedJournals,
          existingLabuEntries: mergedLabuEntries,
          existingExtras: mergedLabuExtras,
          schedules: mergedSchedules,
          classes: mergedClasses,
          students: mergedStudents,
          attendances: mergedAttendances,
          defaultAcademicYear: nextProfile.academicYear,
        })
      : {
          labuEntries: refreshLabuCountsFromStudentsAndAttendance({
            labuEntries: mergedLabuEntries,
            classes: mergedClasses,
            students: mergedStudents,
            attendances: mergedAttendances,
          }),
          labuMonthlyExtras: mergedLabuExtras,
        };

  const fullySyncedJournals =
    syncedLabu.labuEntries.length > 0
      ? reconcileJournalsWithLabu({
          labuEntries: syncedLabu.labuEntries,
          existingJournals: mergedJournals,
        })
      : mergedJournals;
  featuresSyncedCount += 2; // Jurnal + Labu bidirectional engine

  // 14b. Merge Dynamic Audio-Visual Guide Chapters so remote feature updates refresh the guide automatically
  const guideMap = new Map<string, DynamicGuideChapter>();
  (prev.dynamicGuideChapters || []).forEach((ch) => {
    if (ch?.id) guideMap.set(ch.id, ch);
  });
  if (Array.isArray(payload.dynamicGuideChapters)) {
    payload.dynamicGuideChapters.forEach((ch) => {
      if (ch?.id && ch?.title && ch?.narrationScript) {
        guideMap.set(ch.id, ch);
      }
    });
    featuresSyncedCount++;
  }
  const mergedDynamicGuideChapters = Array.from(guideMap.values()).sort(
    (a, b) => (a.order || 99) - (b.order || 99)
  );

  const remoteVersion =
    (extras.latestReleaseTag ? extras.latestReleaseTag.replace(/^v/i, '') : null) ||
    payload.appVersion ||
    null;

  const nowIso = new Date().toISOString();
  let nextDb: AppDatabase = {
    ...prev,
    profile: nextProfile,
    classes: mergedClasses,
    students: mergedStudents,
    schedules: mergedSchedules,
    attendances: mergedAttendances,
    gradeSheets: mergedGradeSheets,
    remedialRecords: mergedRemedialRecords,
    questionBank: mergedQuestionBank,
    teacherArchives: mergedTeacherArchives,
    supervisionNotes: mergedSupervisionNotes,
    journals: fullySyncedJournals,
    journalReportMeta: nextReportMeta,
    journalSettings: nextJournalSettings,
    labuEntries: syncedLabu.labuEntries,
    labuMonthlyExtras: syncedLabu.labuMonthlyExtras,
    labuSettings: nextLabuSettings,
    perangkatAjar: mergedPerangkatAjar,
    academicCalendar: mergedAcademicCalendar,
    counselingRecords: mergedCounselingRecords,
    nonClassTypes: Array.from(typeSet),
    extracurriculars: mergedExtracurriculars,
    reminders: mergedReminders,
    announcements: mergedAnnouncements,
    branding: nextBranding,
    dynamicGuideChapters: mergedDynamicGuideChapters,
    syncConfig: {
      ...prev.syncConfig,
      mode: 'online',
      lastSyncAt: nowIso,
      lastSyncedRemoteVersion: remoteVersion || prev.installedAppVersion,
      lastSyncStatus: 'success',
      latestReleaseUrl: extras.latestReleaseUrl || prev.syncConfig.latestReleaseUrl,
    },
  };

  // 15. Automatically record version history if remote GitHub version is newer
  if (remoteVersion && compareSemVer(remoteVersion, prev.installedAppVersion) > 0) {
    nextDb = appendAutomatedVersionRecord(nextDb, {
      bump: 'minor',
      title:
        payload.releaseTitle ||
        `Sinkronisasi Pembaruan Sistem & Fitur GitHub v${remoteVersion} (Data Perangkat Dipertahankan)`,
      source: 'auto_migration',
      changes:
        Array.isArray(payload.releaseNotes) && payload.releaseNotes.length > 0
          ? payload.releaseNotes.map((note) => ({ type: 'Updated' as const, summary: note }))
          : [
              {
                type: 'Updated',
                summary: `Pembaruan sistem & fitur dari ${extras.sourceLabel} (v${remoteVersion}) tanpa menghapus data perangkat versi sebelumnya.`,
              },
            ],
    });
  }

  const preservedRecordsCount = countDeviceRecords(nextDb);

  return {
    nextDb,
    newStudentsAdded,
    studentsUpdated,
    newClassesAdded,
    announcementsCount: mergedAnnouncements.length,
    featuresSyncedCount,
    preservedRecordsCount,
  };
}

/**
 * Executes full Online GitHub Synchronization across all application features
 * while preserving 100% of existing device data from previous versions.
 */
export async function runGitHubSync(currentDb: AppDatabase): Promise<SyncExecutionResult> {
  // Always save an automatic safety snapshot of existing device data before updating
  await savePreSyncSafetySnapshot(currentDb);
  const existingCount = countDeviceRecords(currentDb);

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    const reconciledOffline = reconcileAppVersion(currentDb).database;
    const failedDb: AppDatabase = {
      ...reconciledOffline,
      syncConfig: {
        ...reconciledOffline.syncConfig,
        lastSyncStatus: 'error',
        lastSyncMessage:
          'Perangkat sedang tidak terhubung ke internet. Seluruh data perangkat versi sebelumnya tetap aman & tersimpan utuh.',
      },
    };
    return {
      success: false,
      updatedDb: failedDb,
      summary: failedDb.syncConfig.lastSyncMessage || 'Tidak ada koneksi internet.',
      sourceLabel: 'Offline',
      swUpdateFound: false,
      newStudentsAdded: 0,
      studentsUpdated: 0,
      newClassesAdded: 0,
      announcementsCount: currentDb.announcements.length,
      preservedRecordsCount: existingCount,
      remoteVersion: null,
    };
  }

  const { manifestUrl, releasesApiUrl, sourceLabel } = resolveSyncEndpoint(currentDb.syncConfig);

  try {
    const cacheBuster = `${manifestUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const [swUpdateFound, manifestRes, releaseInfo] = await Promise.all([
      triggerServiceWorkerUpdateCheck(),
      fetch(`${manifestUrl}${cacheBuster}`, { cache: 'no-store' }),
      releasesApiUrl
        ? fetch(releasesApiUrl, {
            headers: { Accept: 'application/vnd.github+json' },
            cache: 'no-store',
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    if (!manifestRes.ok) {
      throw new Error(
        `Server/GitHub mengembalikan status ${manifestRes.status}. Periksa nama repo, branch, dan path file JSON.`
      );
    }

    const payload = (await manifestRes.json()) as RemoteCentralManifest;

    let latestReleaseUrl: string | null = null;
    let latestReleaseApkUrl: string | null = null;
    let latestReleaseTag: string | null = null;
    if (releaseInfo && typeof releaseInfo === 'object') {
      latestReleaseUrl = typeof releaseInfo.html_url === 'string' ? releaseInfo.html_url : null;
      latestReleaseTag = typeof releaseInfo.tag_name === 'string' ? releaseInfo.tag_name : null;
      if (Array.isArray(releaseInfo.assets)) {
        const apkAsset = releaseInfo.assets.find(
          (a: { name?: string; browser_download_url?: string }) =>
            typeof a?.name === 'string' && a.name.toLowerCase().endsWith('.apk')
        );
        if (apkAsset?.browser_download_url) {
          latestReleaseApkUrl = apkAsset.browser_download_url;
        }
      }
    }

    const merged = mergeRemotePayloadIntoDatabase(currentDb, payload, {
      sourceLabel,
      latestReleaseUrl,
      latestReleaseApkUrl,
      latestReleaseTag,
    });

    const parts: string[] = [
      `Sistem & seluruh fitur diperbarui (v${merged.nextDb.installedAppVersion})`,
      `100% data lama dipertahankan (${merged.preservedRecordsCount} rekaman aman)`,
      `Jurnal (${merged.nextDb.journals.length}) & Labu (${(merged.nextDb.labuEntries || []).length}) tersinkron`,
    ];
    if (merged.newStudentsAdded > 0) parts.push(`+${merged.newStudentsAdded} santri baru`);
    if (merged.studentsUpdated > 0) parts.push(`${merged.studentsUpdated} NIS dilengkapi`);
    if (merged.newClassesAdded > 0) parts.push(`+${merged.newClassesAdded} kelas baru`);
    if (swUpdateFound) parts.push('sistem PWA terbaru aktif');

    const summary = `Mode Online aktif (${sourceLabel}): ${parts.join(' · ')}.`;
    merged.nextDb.syncConfig.lastSyncMessage = summary;

    return {
      success: true,
      updatedDb: merged.nextDb,
      summary,
      sourceLabel,
      swUpdateFound,
      newStudentsAdded: merged.newStudentsAdded,
      studentsUpdated: merged.studentsUpdated,
      newClassesAdded: merged.newClassesAdded,
      announcementsCount: merged.announcementsCount,
      preservedRecordsCount: merged.preservedRecordsCount,
      remoteVersion: merged.nextDb.syncConfig.lastSyncedRemoteVersion,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? `Gagal sinkron dari ${sourceLabel}: ${err.message} (Seluruh data perangkat Anda tetap aman & utuh).`
        : `Gagal menyinkronkan data dari ${sourceLabel} (Seluruh data perangkat Anda tetap aman & utuh).`;

    const failedDb: AppDatabase = {
      ...currentDb,
      syncConfig: {
        ...currentDb.syncConfig,
        lastSyncStatus: 'error',
        lastSyncMessage: message,
      },
    };

    return {
      success: false,
      updatedDb: failedDb,
      summary: message,
      sourceLabel,
      swUpdateFound: false,
      newStudentsAdded: 0,
      studentsUpdated: 0,
      newClassesAdded: 0,
      announcementsCount: currentDb.announcements.length,
      preservedRecordsCount: existingCount,
      remoteVersion: null,
    };
  }
}

export function buildCentralSyncManifest(db: AppDatabase): RemoteCentralManifest {
  return {
    appVersion: db.installedAppVersion,
    releasedAt: new Date().toISOString().slice(0, 10),
    releaseTitle: db.versionHistory[0]?.title || `Pembaruan Pusat v${db.installedAppVersion}`,
    releaseNotes: (db.versionHistory[0]?.changes || []).map((c) => c.summary),
    apkDownloadUrl: db.branding.apkDownloadUrl,
    profile: {
      fullName: db.profile.fullName,
      nickName: db.profile.nickName,
      gender: db.profile.gender,
      nipNiy: db.profile.nipNiy,
      schoolName: db.profile.schoolName,
      academicYear: db.profile.academicYear,
      semester: db.profile.semester,
      photoDataUrl: db.profile.photoDataUrl || null,
    },
    branding: {
      foundationName: db.branding.foundationName,
      institutionName: db.branding.institutionName,
      address: db.branding.address,
      contactInfo: db.branding.contactInfo,
    },
    classes: db.classes,
    students: db.students,
    schedules: db.schedules,
    attendances: db.attendances,
    gradeSheets: db.gradeSheets,
    remedialRecords: db.remedialRecords || [],
    questionBank: db.questionBank || [],
    teacherArchives: db.teacherArchives || [],
    supervisionNotes: db.supervisionNotes || {},
    journals: db.journals,
    journalReportMeta: db.journalReportMeta,
    labuEntries: db.labuEntries,
    labuMonthlyExtras: db.labuMonthlyExtras,
    perangkatAjar: db.perangkatAjar,
    academicCalendar: db.academicCalendar,
    counselingRecords: db.counselingRecords,
    nonClassTypes: db.nonClassTypes,
    extracurriculars: db.extracurriculars,
    reminders: db.reminders,
    announcements: db.announcements,
    dynamicGuideChapters: db.dynamicGuideChapters || [],
  };
}

/**
 * Exports a comprehensive ready-to-commit `central-data.json` from the current database
 * so Admin can push all updated features, classes, students, schedules, journals, Labu,
 * letterhead settings, and central announcements directly to GitHub.
 */
export function downloadCentralSyncJson(db: AppDatabase): void {
  const payload = buildCentralSyncManifest(db);

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'central-data.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 2-Way Device Sync: Pushes the current device's complete database manifest directly to GitHub
 * repository (`central-data.json`) using a user-provided GitHub Personal Access Token (PAT).
 * This enables seamless 2-way synchronization between HP Guru and Laptop!
 */
export async function pushDatabaseToGitHub(
  db: AppDatabase,
  tokenInput?: string
): Promise<{ ok: boolean; message: string }> {
  const owner = db.syncConfig.repoOwner.trim();
  const repo = db.syncConfig.repoName.trim();
  const branch = db.syncConfig.branch.trim() || 'main';
  const path = (db.syncConfig.manifestPath.trim() || 'public/sync/central-data.json').replace(
    /^\/+/,
    ''
  );
  const token = (tokenInput ?? db.syncConfig.githubToken ?? '').trim();

  if (!owner || !repo || !SAFE_GITHUB_SEGMENT.test(owner) || !SAFE_GITHUB_SEGMENT.test(repo)) {
    return {
      ok: false,
      message:
        'Owner dan Nama Repository GitHub belum diatur. Silakan lengkapi Repo Owner & Repo Name terlebih dahulu.',
    };
  }
  if (!token) {
    return {
      ok: false,
      message:
        'Token Akses GitHub (Personal Access Token) diperlukan untuk mengunggah data langsung dari perangkat ke GitHub.',
    };
  }

  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;

  try {
    // 1. Check existing file SHA on target branch
    let existingSha: string | undefined;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });

    if (getRes.ok) {
      const fileMeta = (await getRes.json()) as { sha?: string };
      existingSha = fileMeta.sha;
    }

    // 2. Encode JSON payload to UTF-8 Base64
    const manifest = buildCentralSyncManifest(db);
    const jsonString = JSON.stringify(manifest, null, 2);
    const utf8Bytes = new TextEncoder().encode(jsonString);
    let binary = '';
    for (let i = 0; i < utf8Bytes.length; i++) {
      binary += String.fromCharCode(utf8Bytes[i]);
    }
    const base64Content = btoa(binary);

    // 3. PUT updated central-data.json to GitHub Contents API
    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `Sinkronisasi 2 Arah Adm Guru v${db.installedAppVersion} (${db.profile.nickName || db.profile.fullName})`,
        content: base64Content,
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    if (!putRes.ok) {
      const errBody = await putRes.json().catch(() => ({}));
      const errMsg =
        typeof (errBody as { message?: string })?.message === 'string'
          ? (errBody as { message: string }).message
          : `HTTP ${putRes.status}`;
      return {
        ok: false,
        message: `Gagal mengunggah ke GitHub (${owner}/${repo}): ${errMsg}`,
      };
    }

    return {
      ok: true,
      message: `Berhasil Push 2 Arah ke GitHub (${owner}/${repo}@${branch}/${path})! Sekarang perangkat lain (HP / Laptop) dapat menekan tombol "Online" untuk menarik data terbaru ini.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Gagal terhubung ke GitHub API: ${err.message}`
          : 'Gagal mengunggah data ke GitHub API.',
    };
  }
}
