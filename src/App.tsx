/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { AppMode, NavTab, ScheduleItem } from './types';
import { createDefaultReportSettings, DEFAULT_SUBJECTS, getTodayDayOfWeek } from './data/defaultData';
import { useAppStore } from './hooks/useAppStore';
import { useTeacherAuth } from './hooks/useTeacherAuth';
import { buildAlarmSpeechText, sendBrowserNotification } from './utils/audioAlarm';
import { runGitHubSync } from './utils/githubSync';
import {
  applyUiThemeToDocument,
  isValidUiTheme,
  readStoredUiTheme,
  saveUiTheme,
  UiThemeMode,
} from './utils/uiTheme';
import {
  reconcileJournalsWithLabu,
  reconcileLabuWithJournals,
  refreshLabuCountsFromStudentsAndAttendance,
} from './utils/labuUtils';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import { AlarmModal } from './components/AlarmModal';
import { OnboardingModal } from './components/OnboardingModal';
import { DashboardPage } from './pages/DashboardPage';

const SchedulePage = lazy(() =>
  import('./pages/SchedulePage').then((m) => ({ default: m.SchedulePage }))
);
const StudentsPage = lazy(() =>
  import('./pages/StudentsPage').then((m) => ({ default: m.StudentsPage }))
);
const AttendancePage = lazy(() =>
  import('./pages/AttendancePage').then((m) => ({ default: m.AttendancePage }))
);
const GradesPage = lazy(() =>
  import('./pages/GradesPage').then((m) => ({ default: m.GradesPage }))
);
const JournalPage = lazy(() =>
  import('./pages/JournalPage').then((m) => ({ default: m.JournalPage }))
);
const LabuPage = lazy(() =>
  import('./pages/LabuPage').then((m) => ({ default: m.LabuPage }))
);
const PerangkatAjarPage = lazy(() =>
  import('./pages/PerangkatAjarPage').then((m) => ({ default: m.PerangkatAjarPage }))
);
const AcademicCalendarPage = lazy(() =>
  import('./pages/AcademicCalendarPage').then((m) => ({ default: m.AcademicCalendarPage }))
);
const CounselingPage = lazy(() =>
  import('./pages/CounselingPage').then((m) => ({ default: m.CounselingPage }))
);
const ExtracurricularPage = lazy(() =>
  import('./pages/ExtracurricularPage').then((m) => ({ default: m.ExtracurricularPage }))
);
const RemindersPage = lazy(() =>
  import('./pages/RemindersPage').then((m) => ({ default: m.RemindersPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const BackupPage = lazy(() =>
  import('./pages/BackupPage').then((m) => ({ default: m.BackupPage }))
);
const AdminPanelPage = lazy(() =>
  import('./pages/AdminPanelPage').then((m) => ({ default: m.AdminPanelPage }))
);
const VersionHistoryPage = lazy(() =>
  import('./pages/VersionHistoryPage').then((m) => ({ default: m.VersionHistoryPage }))
);
const MoreMenuPage = lazy(() =>
  import('./pages/MoreMenuPage').then((m) => ({ default: m.MoreMenuPage }))
);
const GuidePage = lazy(() =>
  import('./pages/GuidePage').then((m) => ({ default: m.GuidePage }))
);
const QuestionBankPage = lazy(() =>
  import('./pages/QuestionBankPage').then((m) => ({ default: m.QuestionBankPage }))
);
const SupervisionArchivePage = lazy(() =>
  import('./pages/SupervisionArchivePage').then((m) => ({ default: m.SupervisionArchivePage }))
);

function PageLoadingFallback() {
  return (
    <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
      <div className="w-8 h-8 rounded-full border-2 border-emerald-200 border-t-emerald-800 animate-spin" />
      <p className="text-xs font-semibold">Memuat halaman...</p>
    </div>
  );
}

export default function App() {
  const {
    authReady,
    user,
    offlineGuestMode,
    authLoading,
    authError,
    loginWithGoogle,
    enterOfflineMode,
    logout,
  } = useTeacherAuth();

  const {
    db,
    loaded,
    upgradedFrom,
    cloudSyncStatus,
    cloudSyncError,
    lastCloudSyncAt,
    isNewAccountCreated,
    isCloudAdmin,
    globalMasterInfo,
    globalRosterInfo,
    globalPublishStatus,
    globalPublishError,
    syncNowWithCloud,
    publishMasterConfigToCloud,
    publishMasterRosterToCloud,
    updateDb,
    replaceDb,
    dismissUpgradeNotice,
    dismissNewAccountNotice,
  } = useAppStore({ authReady, user, offlineGuestMode });
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [preLoginAdminOpen, setPreLoginAdminOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [activeAlarm, setActiveAlarm] = useState<ScheduleItem | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [uiTheme, setUiTheme] = useState<UiThemeMode>(() => readStoredUiTheme());

  const triggeredKeyRef = useRef<Set<string>>(new Set());
  const snoozeTimerRef = useRef<number | null>(null);
  const autoPromptedProfileKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user && !offlineGuestMode) {
      autoPromptedProfileKeyRef.current = null;
      return;
    }
    if (!loaded) return;
    const sessionKey = user?.uid || 'offline_guest';
    if (
      !db.profile.onboardingCompleted &&
      !db.profile.fullName.trim() &&
      autoPromptedProfileKeyRef.current !== sessionKey
    ) {
      autoPromptedProfileKeyRef.current = sessionKey;
      setProfileModalOpen(true);
    }
  }, [loaded, user, offlineGuestMode, db.profile.onboardingCompleted, db.profile.fullName]);

  // Apply persisted UI theme and adopt profile theme when database finishes loading
  useEffect(() => {
    applyUiThemeToDocument(uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    if (!loaded) return;
    if (isValidUiTheme(db.profile.uiTheme) && db.profile.uiTheme !== uiTheme) {
      setUiTheme(db.profile.uiTheme);
      saveUiTheme(db.profile.uiTheme);
    }
    // Only sync from loaded profile when loaded state transitions
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  const handleChangeUiTheme = useCallback(
    (mode: UiThemeMode) => {
      setUiTheme(mode);
      saveUiTheme(mode);
      if (loaded) {
        updateDb((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            uiTheme: mode,
          },
        }));
      }
    },
    [loaded, updateDb]
  );

  const handleSyncNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      const result = await runGitHubSync(db);
      replaceDb(result.updatedDb);
      if (result.swUpdateFound) {
        setSwUpdateReady(true);
      }
    } finally {
      setIsSyncing(false);
    }
  }, [db, replaceDb]);

  const handleSelectMode = useCallback(
    async (mode: AppMode) => {
      if (mode === 'offline') {
        updateDb((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            mode: 'offline',
            lastSyncMessage: 'Mode Offline aktif · Seluruh data disimpan & diproses langsung di perangkat.',
          },
        }));
        return;
      }

      // Mode Online selected: switch mode and automatically synchronize with GitHub
      setIsSyncing(true);
      try {
        const result = await runGitHubSync({
          ...db,
          syncConfig: {
            ...db.syncConfig,
            mode: 'online',
            lastSyncStatus: 'syncing',
          },
        });
        replaceDb(result.updatedDb);
        if (result.swUpdateFound) {
          setSwUpdateReady(true);
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [db, replaceDb, updateDb]
  );

  // Register PWA Service Worker for full offline caching & automatic updates
  useEffect(() => {
    try {
      registerSW({ immediate: true });
    } catch {
      // Safe fallback in environments where service worker registration is restricted
    }
  }, []);

  // Background real-time teaching schedule alarm watcher (checks every 15 seconds)
  useEffect(() => {
    if (!loaded || !db.profile.alarmSoundEnabled) return;

    const checkAlarms = () => {
      const now = new Date();
      const todayDow = getTodayDayOfWeek(now);
      const nowTotalMinutes = now.getHours() * 60 + now.getMinutes();
      const dayStamp = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

      for (const item of db.schedules) {
        if (!item.active || item.dayOfWeek !== todayDow) continue;
        const [h, m] = item.startTime.split(':').map(Number);
        if (Number.isNaN(h) || Number.isNaN(m)) continue;

        const targetMinute = h * 60 + m - item.alarmLeadMinutes;
        const triggerKey = `${dayStamp}_${item.id}_${targetMinute}`;

        if (nowTotalMinutes === targetMinute && !triggeredKeyRef.current.has(triggerKey)) {
          triggeredKeyRef.current.add(triggerKey);
          setActiveAlarm(item);
          sendBrowserNotification(
            `Pengingat Jadwal · ${db.branding.appName || 'Administrasi Ngajar'}`,
            buildAlarmSpeechText(item, db.profile)
          );
          break;
        }
      }
    };

    const intervalId = window.setInterval(checkAlarms, 15000);
    return () => window.clearInterval(intervalId);
  }, [loaded, db.schedules, db.profile]);

  // Clear pending snooze timers on unmount
  useEffect(() => {
    return () => {
      if (snoozeTimerRef.current) {
        window.clearTimeout(snoozeTimerRef.current);
      }
    };
  }, []);

  const handleAddSubject = useCallback(
    (subjectName: string, classId?: string) => {
      const clean = subjectName.trim();
      if (!clean || clean.toLowerCase() === 'harian') return;
      updateDb((prev) => {
        const baseSubjects = Array.isArray(prev.subjects) ? prev.subjects : DEFAULT_SUBJECTS;
        const existsInDb = baseSubjects.some((s) => s.toLowerCase() === clean.toLowerCase());
        const nextSubjects = existsInDb ? baseSubjects : [...baseSubjects, clean];

        const nextClasses = classId
          ? prev.classes.map((cls) => {
              if (cls.id !== classId) return cls;
              const existsInCls = cls.subjects.some((s) => s.toLowerCase() === clean.toLowerCase());
              return existsInCls ? cls : { ...cls, subjects: [...cls.subjects, clean] };
            })
          : prev.classes;

        return {
          ...prev,
          subjects: nextSubjects,
          classes: nextClasses,
        };
      });
    },
    [updateDb]
  );

  const handleSnoozeAlarm = (minutes: number) => {
    const snoozedItem = activeAlarm;
    setActiveAlarm(null);
    if (!snoozedItem) return;
    if (snoozeTimerRef.current) window.clearTimeout(snoozeTimerRef.current);
    snoozeTimerRef.current = window.setTimeout(() => {
      setActiveAlarm(snoozedItem);
    }, minutes * 60 * 1000);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B1120] glass:bg-transparent flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-800 dark:bg-emerald-600 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Memeriksa akun {db.branding.appName || 'Administrasi Ngajar'}...
          </p>
        </div>
      </div>
    );
  }

  if (!user && !offlineGuestMode) {
    if (preLoginAdminOpen) {
      return (
        <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B1120] glass:bg-transparent text-slate-900 dark:text-slate-100">
          <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 glass:bg-white/60 glass:border-white/75 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPreLoginAdminOpen(false)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 glass:bg-white/60 glass:border-white/80 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Halaman Masuk
            </button>
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
              {db.branding.appName}
            </span>
          </header>
          <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <Suspense fallback={<PageLoadingFallback />}>
              <AdminPanelPage
                db={db}
                onUpdateDatabase={updateDb}
                onSyncNow={handleSyncNow}
                isSyncing={isSyncing}
                authUser={user}
                isCloudAdmin={isCloudAdmin}
                cloudSyncStatus={cloudSyncStatus}
                globalMasterInfo={globalMasterInfo}
                globalRosterInfo={globalRosterInfo}
                globalPublishStatus={globalPublishStatus}
                globalPublishError={globalPublishError}
                onPublishMasterConfig={publishMasterConfigToCloud}
                onPublishMasterRoster={publishMasterRosterToCloud}
                onLoginAdminGoogle={() => {
                  void loginWithGoogle();
                }}
              />
            </Suspense>
          </main>
        </div>
      );
    }

    return (
      <AuthScreen
        loading={authLoading}
        error={authError}
        appName={db.branding.appName}
        logoDataUrl={db.branding.logoDataUrl}
        onGoogleLogin={() => {
          setPreLoginAdminOpen(false);
          void loginWithGoogle();
        }}
        onEnterOfflineMode={() => {
          setPreLoginAdminOpen(false);
          enterOfflineMode();
        }}
        onOpenAdmin={() => setPreLoginAdminOpen(true)}
        uiTheme={uiTheme}
        onChangeUiTheme={handleChangeUiTheme}
      />
    );
  }

  if (!loaded) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B1120] glass:bg-transparent flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-800 dark:bg-emerald-600 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            {user
              ? `Menyinkronkan data akun ${user.email || 'Google'}...`
              : 'Memuat data dari perangkat...'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Layout
        db={db}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenProfileModal={() => setProfileModalOpen(true)}
        onSelectMode={handleSelectMode}
        isSyncing={isSyncing}
        upgradedFrom={upgradedFrom}
        onDismissUpgrade={dismissUpgradeNotice}
        authUser={user}
        offlineGuestMode={offlineGuestMode}
        cloudSyncStatus={cloudSyncStatus}
        onSyncCloud={() => {
          void syncNowWithCloud();
        }}
        onSwitchAccount={() => {
          void logout();
        }}
        onLoginGoogle={() => {
          void loginWithGoogle();
        }}
        uiTheme={uiTheme}
        onChangeUiTheme={handleChangeUiTheme}
      >
        {activeTab === 'dashboard' && (
          <DashboardPage
            db={db}
            onNavigate={setActiveTab}
            onTriggerAlarmPreview={(sch) => setActiveAlarm(sch)}
            onOpenProfile={() => setProfileModalOpen(true)}
            onSelectMode={handleSelectMode}
            onSyncNow={handleSyncNow}
            isSyncing={isSyncing}
            swUpdateReady={swUpdateReady}
            authUser={user}
            offlineGuestMode={offlineGuestMode}
            cloudSyncStatus={cloudSyncStatus}
            cloudSyncError={cloudSyncError}
            lastCloudSyncAt={lastCloudSyncAt}
            isNewAccountCreated={isNewAccountCreated}
            onDismissNewAccount={dismissNewAccountNotice}
            onSyncCloud={() => {
              void syncNowWithCloud();
            }}
            onSwitchAccount={() => {
              void logout();
            }}
            onLoginGoogle={() => {
              void loginWithGoogle();
            }}
          />
        )}

        <Suspense fallback={<PageLoadingFallback />}>
        {activeTab === 'schedule' && (
          <SchedulePage
            db={db}
            onUpdateSchedules={(schedules) => updateDb((prev) => ({ ...prev, schedules }))}
            onTriggerAlarmPreview={(sch) => setActiveAlarm(sch)}
          />
        )}

        {activeTab === 'students' && (
          <StudentsPage
            db={db}
            onUpdateStudents={(students) =>
              updateDb((prev) => ({
                ...prev,
                students,
                labuEntries: refreshLabuCountsFromStudentsAndAttendance({
                  labuEntries: prev.labuEntries || [],
                  classes: prev.classes,
                  students,
                  attendances: prev.attendances,
                }),
              }))
            }
            onApplyClassesStudentsBsi={({ classes, students, bsiInfo }) =>
              updateDb((prev) => ({
                ...prev,
                classes,
                students,
                bsiInfo: bsiInfo !== undefined ? bsiInfo : prev.bsiInfo,
                labuEntries: refreshLabuCountsFromStudentsAndAttendance({
                  labuEntries: prev.labuEntries || [],
                  classes,
                  students,
                  attendances: prev.attendances,
                }),
              }))
            }
            cloudSyncEnabled={Boolean(user)}
            cloudSyncStatus={cloudSyncStatus}
          />
        )}

        {activeTab === 'attendance' && (
          <AttendancePage
            db={db}
            onUpdateAttendances={(attendances) =>
              updateDb((prev) => ({
                ...prev,
                attendances,
                labuEntries: refreshLabuCountsFromStudentsAndAttendance({
                  labuEntries: prev.labuEntries || [],
                  classes: prev.classes,
                  students: prev.students,
                  attendances,
                }),
              }))
            }
            onAddSubject={handleAddSubject}
            onOpenStudents={() => setActiveTab('students')}
          />
        )}

        {activeTab === 'grades' && (
          <GradesPage
            db={db}
            onUpdateGradeSheets={(gradeSheets) => updateDb((prev) => ({ ...prev, gradeSheets }))}
            onUpdateRemedialRecords={(remedialRecords) =>
              updateDb((prev) => ({ ...prev, remedialRecords }))
            }
            onAddSubject={handleAddSubject}
          />
        )}

        {activeTab === 'journal' && (
          <JournalPage
            db={db}
            onUpdateJournals={(journals) =>
              updateDb((prev) => {
                const synced = reconcileLabuWithJournals({
                  journals,
                  existingLabuEntries: prev.labuEntries || [],
                  existingExtras: prev.labuMonthlyExtras || {},
                  schedules: prev.schedules,
                  classes: prev.classes,
                  students: prev.students,
                  attendances: prev.attendances,
                  defaultAcademicYear: prev.profile.academicYear,
                });
                return {
                  ...prev,
                  journals,
                  labuEntries: synced.labuEntries,
                  labuMonthlyExtras: synced.labuMonthlyExtras,
                };
              })
            }
            onUpdateNonClassTypes={(nonClassTypes) =>
              updateDb((prev) => ({ ...prev, nonClassTypes }))
            }
            onSaveImportedJournals={({
              nextJournals,
              nextClasses,
              nextNonClassTypes,
              nextMeta,
            }) =>
              updateDb((prev) => {
                const synced = reconcileLabuWithJournals({
                  journals: nextJournals,
                  existingLabuEntries: prev.labuEntries || [],
                  existingExtras: prev.labuMonthlyExtras || {},
                  schedules: prev.schedules,
                  classes: nextClasses,
                  students: prev.students,
                  attendances: prev.attendances,
                  defaultAcademicYear: prev.profile.academicYear,
                });
                return {
                  ...prev,
                  journals: nextJournals,
                  classes: nextClasses,
                  nonClassTypes: nextNonClassTypes,
                  journalReportMeta: nextMeta,
                  labuEntries: synced.labuEntries,
                  labuMonthlyExtras: synced.labuMonthlyExtras,
                };
              })
            }
            onUpdateReportMeta={(journalReportMeta) =>
              updateDb((prev) => ({ ...prev, journalReportMeta }))
            }
            onUpdateJournalSettings={(journalSettings) =>
              updateDb((prev) => ({ ...prev, journalSettings }))
            }
            onSyncJournalReminder={(reminder) =>
              updateDb((prev) => {
                const exists = prev.reminders.some((r) => r.id === reminder.id);
                return {
                  ...prev,
                  reminders: exists
                    ? prev.reminders.map((r) => (r.id === reminder.id ? reminder : r))
                    : [reminder, ...prev.reminders],
                };
              })
            }
          />
        )}

        {activeTab === 'labu' && (
          <LabuPage
            db={db}
            onUpdateLabuEntries={(labuEntries) =>
              updateDb((prev) => ({
                ...prev,
                labuEntries,
                journals: reconcileJournalsWithLabu({
                  labuEntries,
                  existingJournals: prev.journals,
                }),
              }))
            }
            onUpdateLabuExtra={(monthKey, nextExtra) =>
              updateDb((prev) => ({
                ...prev,
                labuMonthlyExtras: {
                  ...(prev.labuMonthlyExtras || {}),
                  [monthKey]: nextExtra,
                },
              }))
            }
            onSaveImportedLabu={({
              nextEntries,
              nextExtras,
              nextClasses,
              nextMeta,
              nextKopLines,
            }) =>
              updateDb((prev) => ({
                ...prev,
                labuEntries: nextEntries,
                labuMonthlyExtras: nextExtras,
                classes: nextClasses,
                journals: reconcileJournalsWithLabu({
                  labuEntries: nextEntries,
                  existingJournals: prev.journals,
                }),
                journalReportMeta: nextMeta,
                labuSettings: nextKopLines
                  ? {
                      ...(prev.labuSettings || createDefaultReportSettings('landscape')),
                      kopLines: nextKopLines,
                    }
                  : prev.labuSettings,
              }))
            }
            onApplyLabuTerusan={({ mergedEntries, mergedExtras }) =>
              updateDb((prev) => ({
                ...prev,
                labuEntries: mergedEntries,
                labuMonthlyExtras: mergedExtras,
                journals: reconcileJournalsWithLabu({
                  labuEntries: mergedEntries,
                  existingJournals: prev.journals,
                }),
              }))
            }
            onUpdateReportMeta={(journalReportMeta) =>
              updateDb((prev) => ({ ...prev, journalReportMeta }))
            }
            onUpdateLabuSettings={(labuSettings) =>
              updateDb((prev) => ({ ...prev, labuSettings }))
            }
          />
        )}

        {activeTab === 'perangkat' && (
          <PerangkatAjarPage db={db} onUpdate={updateDb} />
        )}

        {activeTab === 'banksoal' && (
          <QuestionBankPage db={db} onUpdate={updateDb} />
        )}

        {activeTab === 'supervisi' && (
          <SupervisionArchivePage
            db={db}
            onUpdate={updateDb}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'kalender' && (
          <AcademicCalendarPage db={db} onUpdate={updateDb} />
        )}

        {activeTab === 'konseling' && (
          <CounselingPage db={db} onUpdate={updateDb} />
        )}

        {activeTab === 'extracurricular' && (
          <ExtracurricularPage
            db={db}
            onUpdateExtracurriculars={(extracurriculars) =>
              updateDb((prev) => ({ ...prev, extracurriculars }))
            }
          />
        )}

        {activeTab === 'reminders' && (
          <RemindersPage
            db={db}
            onUpdateReminders={(reminders) => updateDb((prev) => ({ ...prev, reminders }))}
          />
        )}

        {activeTab === 'reports' && <ReportsPage db={db} />}

        {activeTab === 'backup' && (
          <BackupPage
            db={db}
            onMarkBackedUp={() =>
              updateDb((prev) => ({ ...prev, lastBackupAt: new Date().toISOString() }))
            }
            onRestoreDatabase={replaceDb}
            onUpdateDatabase={updateDb}
            onSyncNow={handleSyncNow}
            isSyncing={isSyncing}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPanelPage
            db={db}
            onUpdateDatabase={updateDb}
            onSyncNow={handleSyncNow}
            isSyncing={isSyncing}
            authUser={user}
            isCloudAdmin={isCloudAdmin}
            cloudSyncStatus={cloudSyncStatus}
            globalMasterInfo={globalMasterInfo}
            globalRosterInfo={globalRosterInfo}
            globalPublishStatus={globalPublishStatus}
            globalPublishError={globalPublishError}
            onPublishMasterConfig={publishMasterConfigToCloud}
            onPublishMasterRoster={publishMasterRosterToCloud}
            onLoginAdminGoogle={() => {
              void loginWithGoogle();
            }}
          />
        )}

        {activeTab === 'versions' && (
          <VersionHistoryPage db={db} onOpenAdmin={() => setActiveTab('admin')} />
        )}

        {activeTab === 'guide' && (
          <GuidePage
            db={db}
            onNavigate={setActiveTab}
            onOpenProfile={() => setProfileModalOpen(true)}
          />
        )}

        {activeTab === 'more' && (
          <MoreMenuPage
            db={db}
            onNavigate={setActiveTab}
            onOpenProfile={() => setProfileModalOpen(true)}
            authUser={user}
            offlineGuestMode={offlineGuestMode}
            cloudSyncStatus={cloudSyncStatus}
            onSyncCloud={() => {
              void syncNowWithCloud();
            }}
            onSwitchAccount={() => {
              void logout();
            }}
            onLoginGoogle={() => {
              void loginWithGoogle();
            }}
            uiTheme={uiTheme}
            onChangeUiTheme={handleChangeUiTheme}
          />
        )}
        </Suspense>
      </Layout>

      <OnboardingModal
        open={profileModalOpen}
        profile={db.profile}
        classes={db.classes}
        onClose={() => setProfileModalOpen(false)}
        onSave={(profile, classes) =>
          updateDb((prev) => ({
            ...prev,
            profile,
            classes,
            journalReportMeta: prev.journalReportMeta
              ? {
                  ...prev.journalReportMeta,
                  namaGuru:
                    prev.journalReportMeta.namaGuru === prev.profile.fullName ||
                    !prev.journalReportMeta.namaGuru
                      ? profile.fullName
                      : prev.journalReportMeta.namaGuru,
                  pegIdGuru:
                    prev.journalReportMeta.pegIdGuru === prev.profile.nipNiy ||
                    !prev.journalReportMeta.pegIdGuru
                      ? profile.nipNiy
                      : prev.journalReportMeta.pegIdGuru,
                }
              : prev.journalReportMeta,
          }))
        }
      />

      <AlarmModal
        schedule={activeAlarm}
        profile={db.profile}
        onDismiss={() => setActiveAlarm(null)}
        onSnooze={handleSnoozeAlarm}
      />
    </>
  );
}
