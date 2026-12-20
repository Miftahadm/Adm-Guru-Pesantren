/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';
import { AppMode, NavTab, ScheduleItem } from './types';
import { createDefaultReportSettings, getTodayDayOfWeek } from './data/defaultData';
import { useAppStore } from './hooks/useAppStore';
import { useTeacherAuth } from './hooks/useTeacherAuth';
import { buildAlarmSpeechText, sendBrowserNotification } from './utils/audioAlarm';
import { runGitHubSync } from './utils/githubSync';
import {
  reconcileJournalsWithLabu,
  reconcileLabuWithJournals,
  refreshLabuCountsFromStudentsAndAttendance,
} from './utils/labuUtils';
import {
  consumeIncomingIntegrationFromUrl,
  copyTextToClipboard,
  ExternalRosterPayload,
  getAdmNgajarLink,
  loadSppIntegration,
  mergeExternalRosterIntoDb,
  saveSppIntegration,
  SppIntegrationConfig,
} from './utils/sppIntegration';
import { AuthScreen } from './components/AuthScreen';
import { Layout } from './components/Layout';
import { AlarmModal } from './components/AlarmModal';
import { OnboardingModal } from './components/OnboardingModal';
import { QrIntegrationModal } from './components/QrIntegrationModal';
import { SppViewerModal } from './components/SppViewerModal';
import { DashboardPage } from './pages/DashboardPage';
import { SchedulePage } from './pages/SchedulePage';
import { StudentsPage } from './pages/StudentsPage';
import { AttendancePage } from './pages/AttendancePage';
import { GradesPage } from './pages/GradesPage';
import { JournalPage } from './pages/JournalPage';
import { LabuPage } from './pages/LabuPage';
import { PerangkatAjarPage } from './pages/PerangkatAjarPage';
import { AcademicCalendarPage } from './pages/AcademicCalendarPage';
import { CounselingPage } from './pages/CounselingPage';
import { ExtracurricularPage } from './pages/ExtracurricularPage';
import { RemindersPage } from './pages/RemindersPage';
import { ReportsPage } from './pages/ReportsPage';
import { BackupPage } from './pages/BackupPage';
import { AdminPanelPage } from './pages/AdminPanelPage';
import { VersionHistoryPage } from './pages/VersionHistoryPage';
import { MoreMenuPage } from './pages/MoreMenuPage';
import { GuidePage } from './pages/GuidePage';
import { QuestionBankPage } from './pages/QuestionBankPage';
import { SupervisionArchivePage } from './pages/SupervisionArchivePage';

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
    syncNowWithCloud,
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
  const [sppIntegration, setSppIntegration] = useState<SppIntegrationConfig | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [sppViewerOpen, setSppViewerOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const triggeredKeyRef = useRef<Set<string>>(new Set());
  const snoozeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const dbRef = useRef(db);
  dbRef.current = db;

  // Load / consume incoming SPP integration ONLY for authenticated Adm. Ngajar accounts
  useEffect(() => {
    if (!user) {
      setQrModalOpen(false);
      setSppViewerOpen(false);
      setLinkCopied(false);
      return;
    }
    const incoming = consumeIncomingIntegrationFromUrl();
    setSppIntegration(incoming || loadSppIntegration());
  }, [user]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyLinkQue = useCallback(async () => {
    if (!user) return;
    const url = getAdmNgajarLink();
    const ok = await copyTextToClipboard(url);
    if (!ok) return;
    setLinkCopied(true);
    if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setLinkCopied(false);
    }, 2500);
  }, [user]);

  const handleImportSppRoster = useCallback(
    (payload: ExternalRosterPayload) => {
      const merged = mergeExternalRosterIntoDb(dbRef.current, payload);
      updateDb((prev) => {
        const res = mergeExternalRosterIntoDb(prev, payload);
        return {
          ...res.nextDb,
          labuEntries: refreshLabuCountsFromStudentsAndAttendance({
            labuEntries: res.nextDb.labuEntries || [],
            classes: res.nextDb.classes,
            students: res.nextDb.students,
            attendances: res.nextDb.attendances,
          }),
        };
      });

      const syncedAt = new Date().toISOString();
      setSppIntegration((prev) => {
        if (!prev) return prev;
        const updated = saveSppIntegration({
          ...prev,
          lastRosterSyncAt: syncedAt,
          syncedClassesCount: merged.totalSyncedClasses || prev.syncedClassesCount || 0,
          syncedStudentsCount: merged.totalSyncedStudents || prev.syncedStudentsCount || 0,
        });
        return updated || prev;
      });

      return {
        addedClasses: merged.addedClasses,
        addedStudents: merged.addedStudents,
        updatedStudents: merged.updatedStudents,
      };
    },
    [updateDb]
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
            'Pengingat Jadwal · Adm. Ngajar',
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
      <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-800 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-700">
            Memeriksa akun guru Pesantren Trubus Iman...
          </p>
        </div>
      </div>
    );
  }

  if (!user && !offlineGuestMode) {
    if (preLoginAdminOpen) {
      return (
        <div className="min-h-screen bg-[#F6F8F7] text-slate-900">
          <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setPreLoginAdminOpen(false)}
              className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Halaman Masuk
            </button>
            <span className="text-xs font-semibold text-slate-500 truncate">
              {db.branding.appName}
            </span>
          </header>
          <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <AdminPanelPage
              db={db}
              onUpdateDatabase={updateDb}
              onSyncNow={handleSyncNow}
              isSyncing={isSyncing}
            />
          </main>
        </div>
      );
    }

    return (
      <AuthScreen
        loading={authLoading}
        error={authError}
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
      />
    );
  }

  if (!loaded) {
    return (
      <div className="min-h-screen bg-[#F6F8F7] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-800 mx-auto animate-pulse" />
          <p className="text-sm font-semibold text-slate-700">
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
        sppIntegration={user ? sppIntegration : null}
        linkCopied={linkCopied}
        onOpenQrIntegration={user ? () => setQrModalOpen(true) : undefined}
        onCopyLinkQue={user ? () => { void handleCopyLinkQue(); } : undefined}
        onOpenSppViewer={user ? () => setSppViewerOpen(true) : undefined}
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
            sppIntegration={user ? sppIntegration : null}
            linkCopied={linkCopied}
            onOpenQrIntegration={user ? () => setQrModalOpen(true) : undefined}
            onCopyLinkQue={user ? () => { void handleCopyLinkQue(); } : undefined}
            onOpenSppViewer={user ? () => setSppViewerOpen(true) : undefined}
          />
        )}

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
            sppIntegration={user ? sppIntegration : null}
            linkCopied={linkCopied}
            onOpenQrIntegration={user ? () => setQrModalOpen(true) : undefined}
            onCopyLinkQue={user ? () => { void handleCopyLinkQue(); } : undefined}
            onOpenSppViewer={user ? () => setSppViewerOpen(true) : undefined}
          />
        )}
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

      {user && (
        <>
          <QrIntegrationModal
            open={qrModalOpen}
            currentIntegration={sppIntegration}
            onClose={() => setQrModalOpen(false)}
            onConnected={(cfg) => {
              setSppIntegration(cfg);
            }}
            onDisconnected={() => {
              setSppIntegration(null);
              setSppViewerOpen(false);
            }}
            onOpenSppViewer={() => {
              setQrModalOpen(false);
              setSppViewerOpen(true);
            }}
            onImportRoster={handleImportSppRoster}
          />

          <SppViewerModal
            open={sppViewerOpen}
            integration={sppIntegration}
            onClose={() => setSppViewerOpen(false)}
            onManage={() => {
              setSppViewerOpen(false);
              setQrModalOpen(true);
            }}
            onImportRoster={handleImportSppRoster}
          />
        </>
      )}
    </>
  );
}
