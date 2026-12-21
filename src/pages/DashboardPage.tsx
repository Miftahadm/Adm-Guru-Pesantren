import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  FileCheck2,
  FileSpreadsheet,
  HardDriveDownload,
  HeartHandshake,
  LogIn,
  Megaphone,
  PlayCircle,
  RefreshCw,
  Share2,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppDatabase, AppMode, NavTab, ScheduleItem } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import { DAY_NAMES, formatLocalDateISO, getTodayDayOfWeek } from '../data/defaultData';
import { formatIndonesianDate, formatTodayIndonesian } from '../utils/exportOfficial';
import { getUpcomingKaldikEvents, isKaldikHolidayDate } from '../utils/kaldikPondok';
import { evaluateSupervisionReadiness } from './SupervisionArchivePage';
import { BrandLogo } from '../components/BrandLogo';
import { ShareApkModal } from '../components/ShareApkModal';

interface DashboardPageProps {
  db: AppDatabase;
  onNavigate: (tab: NavTab) => void;
  onTriggerAlarmPreview: (schedule: ScheduleItem) => void;
  onOpenProfile: () => void;
  onSelectMode: (mode: AppMode) => void;
  onSyncNow: () => void;
  isSyncing: boolean;
  swUpdateReady: boolean;
  authUser?: User | null;
  offlineGuestMode?: boolean;
  cloudSyncStatus?: CloudSyncState;
  cloudSyncError?: string | null;
  lastCloudSyncAt?: string | null;
  isNewAccountCreated?: boolean;
  onDismissNewAccount?: () => void;
  onSyncCloud?: () => void;
  onSwitchAccount?: () => void;
  onLoginGoogle?: () => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

function getIsoDateDayOfWeek(isoDate: string): number | null {
  if (!isoDate) return null;
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [y, m, d] = parts;
  return getTodayDayOfWeek(new Date(y, m - 1, d));
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  db,
  onNavigate,
  onTriggerAlarmPreview,
  onOpenProfile,
  onSelectMode,
  onSyncNow,
  isSyncing,
  swUpdateReady,
  authUser,
  offlineGuestMode,
  cloudSyncStatus = 'idle',
  cloudSyncError,
  lastCloudSyncAt,
  isNewAccountCreated,
  onDismissNewAccount,
  onSyncCloud,
  onLoginGoogle,
}) => {
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const todayDow = getTodayDayOfWeek();
  const todayISO = formatLocalDateISO();
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();

  const todaySchedules = useMemo(
    () =>
      db.schedules
        .filter((s) => s.dayOfWeek === todayDow && s.active)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [db.schedules, todayDow]
  );

  const nextSchedule = useMemo(
    () =>
      todaySchedules.find((s) => {
        const [h, m] = s.startTime.split(':').map(Number);
        return h * 60 + m >= nowMinutes;
      }) || todaySchedules[0],
    [todaySchedules, nowMinutes]
  );

  const classMissingAttendance = useMemo(
    () =>
      db.classes.find(
        (cls) => !db.attendances.some((att) => att.classId === cls.id && att.date === todayISO)
      ),
    [db.classes, db.attendances, todayISO]
  );

  const exactTodayJournals = useMemo(
    () =>
      db.journals
        .filter((j) => j.date === todayISO)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')),
    [db.journals, todayISO]
  );

  const sameWeekdayJournals = useMemo(() => {
    if (exactTodayJournals.length > 0) return exactTodayJournals;
    const matching = db.journals.filter((j) => getIsoDateDayOfWeek(j.date) === todayDow);
    if (matching.length === 0) return [];
    const latestDate = matching.reduce((max, j) => (j.date > max ? j.date : max), matching[0].date);
    return matching
      .filter((j) => j.date === latestDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [db.journals, exactTodayJournals, todayDow]);

  const activeDayJournals =
    exactTodayJournals.length > 0 ? exactTodayJournals : sameWeekdayJournals;
  const isExactTodayJournal = exactTodayJournals.length > 0;

  const nextJournalActivity = useMemo(
    () =>
      activeDayJournals.find((j) => {
        const [h, m] = (j.startTime || '07:30').split(':').map(Number);
        return (h || 0) * 60 + (m || 0) >= nowMinutes;
      }) || activeDayJournals[0],
    [activeDayJournals, nowMinutes]
  );

  const teachingTodayCount =
    todaySchedules.filter((s) => s.type === 'mengajar').length ||
    activeDayJournals.filter((j) => j.category === 'in_class').length;

  const inClassCount = db.journals.filter((j) => j.category === 'in_class').length;
  const nonClassCount = db.journals.filter((j) => j.category === 'non_class').length;
  const todayKaldik = isKaldikHolidayDate(db.academicCalendar, todayISO);
  const upcomingKaldik = getUpcomingKaldikEvents(db.academicCalendar, todayISO, 3);
  const sup = useMemo(() => evaluateSupervisionReadiness(db), [db]);

  const backupLabel = db.lastBackupAt
    ? `Cadangan ${new Date(db.lastBackupAt).toLocaleDateString('id-ID')}`
    : 'Belum dicadangkan';

  const coreModules: Array<{
    id: NavTab;
    title: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: string;
  }> = [
    {
      id: 'schedule',
      title: 'Jadwal',
      meta: `${teachingTodayCount} sesi hari ini`,
      icon: CalendarDays,
      tone: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 glass:bg-emerald-100/75',
    },
    {
      id: 'attendance',
      title: 'Absensi',
      meta: classMissingAttendance ? `${classMissingAttendance.name} belum diisi` : 'Hadir, sakit, izin, alpa',
      icon: CheckSquare,
      tone: 'bg-sky-50 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300 glass:bg-sky-100/75',
    },
    {
      id: 'grades',
      title: 'Daftar Nilai',
      meta: `${db.gradeSheets.length} lembar penilaian`,
      icon: Award,
      tone: 'bg-amber-50 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 glass:bg-amber-100/75',
    },
    {
      id: 'journal',
      title: 'Jurnal',
      meta: `${inClassCount} kelas · ${nonClassCount} non kelas`,
      icon: BookOpen,
      tone: 'bg-teal-50 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300 glass:bg-teal-100/75',
    },
  ];

  const secondaryModules: Array<{
    id: NavTab;
    title: string;
    meta: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'perangkat',
      title: 'Perangkat Ajar',
      meta: `${(db.perangkatAjar || []).length} dokumen`,
      icon: BookMarked,
    },
    {
      id: 'banksoal',
      title: 'Bank Soal',
      meta: `${(db.questionBank || []).length} butir soal`,
      icon: FileCheck2,
    },
    {
      id: 'labu',
      title: 'Laporan Bulanan',
      meta: `${(db.labuEntries || []).length} baris rekap`,
      icon: ClipboardList,
    },
    {
      id: 'konseling',
      title: 'Konseling & Adab',
      meta: `${(db.counselingRecords || []).length} catatan`,
      icon: HeartHandshake,
    },
    {
      id: 'students',
      title: 'Data Santri',
      meta: `${db.students.length} santri`,
      icon: Users,
    },
    {
      id: 'kalender',
      title: 'Kaldik Pondok',
      meta: `${(db.academicCalendar || []).length} agenda`,
      icon: Calendar,
    },
    {
      id: 'extracurricular',
      title: 'Ekskul & Les',
      meta: `${db.extracurriculars.length} program`,
      icon: Sparkles,
    },
    {
      id: 'reminders',
      title: 'Pengingat',
      meta: `${db.reminders.filter((r) => r.active).length} aktif`,
      icon: Bell,
    },
    {
      id: 'supervisi',
      title: 'Supervisi & SK',
      meta: `${(db.teacherArchives || []).length} arsip SK`,
      icon: ClipboardCheck,
    },
    {
      id: 'reports',
      title: 'Rekap & Portofolio',
      meta: 'Ekspor PDF & Excel',
      icon: FileSpreadsheet,
    },
    {
      id: 'backup',
      title: 'Cadangan & Sync',
      meta: backupLabel,
      icon: HardDriveDownload,
    },
    {
      id: 'guide',
      title: 'Petunjuk Pakai',
      meta: 'Panduan audio-visual',
      icon: PlayCircle,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Focused Hero Header */}
      <section className="rounded-3xl bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#047857] dark:from-[#022C22] dark:via-[#064E3B] dark:to-[#065F46] glass:from-[#064E3B]/85 glass:via-[#065F46]/80 glass:to-[#0D9488]/78 glass:backdrop-blur-2xl glass:border glass:border-white/25 glass:shadow-xl text-white p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            {db.profile.photoDataUrl ? (
              <img
                src={db.profile.photoDataUrl}
                alt={db.profile.fullName || 'Foto Profil Guru'}
                className="w-14 h-14 rounded-2xl object-cover ring-2 ring-white/25 bg-white shrink-0"
                onClick={() => onNavigate('admin')}
                title="Klik logo untuk Panel Admin"
              />
            ) : (
              <BrandLogo
                logoDataUrl={db.branding.logoDataUrl}
                size="lg"
                className="ring-2 ring-white/20"
                onClick={() => onNavigate('admin')}
                title="Buka Panel Admin"
              />
            )}
            <div className="min-w-0">
              <p className="text-xs text-emerald-100/90 tabular-nums truncate">
                {DAY_NAMES[todayDow]}, {formatTodayIndonesian()} · {backupLabel}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-0.5 truncate">
                {db.profile.nickName || db.profile.fullName
                  ? `${getTimeGreeting()}, ${db.profile.nickName || db.profile.fullName}`
                  : `${getTimeGreeting()}, Bapak/Ibu Guru`}
              </h1>
              <p className="text-xs text-emerald-100/80 truncate mt-0.5">
                {db.profile.schoolName || 'Biodata belum diisi · Klik Biodata untuk melengkapi'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-amber-300" />
              Share APK
            </button>
            <button
              type="button"
              onClick={onOpenProfile}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-xs font-medium text-white whitespace-nowrap transition-colors"
            >
              Biodata
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="min-h-[38px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold whitespace-nowrap transition-colors"
            >
              Rekap Resmi
            </button>
          </div>
        </div>

        {/* Integrated Next Schedule / Journal Highlight */}
        {nextSchedule ? (
          <div className="mt-5 rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/75 glass:backdrop-blur-xl text-slate-900 dark:text-slate-100 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/70 glass:bg-emerald-100/70 px-3 py-2 text-center shrink-0 min-w-[68px]">
                <p className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">Berikutnya</p>
                <p className="font-mono text-base font-bold text-emerald-950 dark:text-emerald-100 tabular-nums leading-tight">
                  {nextSchedule.startTime}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {nextSchedule.type === 'mengajar'
                    ? `${nextSchedule.className} · ${nextSchedule.subject}`
                    : nextSchedule.type === 'istirahat'
                      ? 'Waktu Istirahat'
                      : 'Waktu Pulang'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  {nextSchedule.startTime}–{nextSchedule.endTime} ·{' '}
                  {nextSchedule.alarmLeadMinutes === 0
                    ? 'Alarm tepat waktu'
                    : `Alarm ${nextSchedule.alarmLeadMinutes} menit sebelumnya`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onTriggerAlarmPreview(nextSchedule)}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/70 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Uji Alarm
              </button>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 glass:border-white/75 dark:border-slate-700 hover:bg-slate-50 glass:hover:bg-white/65 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                Jadwal
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : nextJournalActivity ? (
          <div className="mt-5 rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/75 glass:backdrop-blur-xl text-slate-900 dark:text-slate-100 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="rounded-xl bg-teal-50 dark:bg-teal-950/70 px-3 py-2 text-center shrink-0 min-w-[68px]">
                <p className="text-[10px] font-semibold text-teal-800 dark:text-teal-300">
                  {nextJournalActivity.jamKe ? `Jam ${nextJournalActivity.jamKe}` : 'Jurnal'}
                </p>
                <p className="font-mono text-base font-bold text-teal-950 dark:text-teal-100 tabular-nums leading-tight">
                  {nextJournalActivity.startTime || '07:30'}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-400 truncate">
                  {isExactTodayJournal
                    ? `Jurnal hari ini · ${activeDayJournals.length} sesi`
                    : `Rujukan jurnal ${DAY_NAMES[todayDow]} · ${activeDayJournals.length} sesi`}
                </p>
                <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                  {nextJournalActivity.category === 'in_class'
                    ? `${nextJournalActivity.className || 'Kelas'} · ${nextJournalActivity.subject || 'Mapel'}`
                    : nextJournalActivity.nonClassType || 'Kegiatan Non Kelas'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onTriggerAlarmPreview({
                    id: `jrn_preview_${nextJournalActivity.id}`,
                    dayOfWeek: todayDow,
                    type: 'mengajar',
                    startTime: nextJournalActivity.startTime || '07:30',
                    endTime: nextJournalActivity.endTime || '08:50',
                    classId: nextJournalActivity.classId,
                    className:
                      nextJournalActivity.category === 'in_class'
                        ? nextJournalActivity.className || 'Kelas'
                        : nextJournalActivity.location || 'Pesantren',
                    subject:
                      nextJournalActivity.category === 'in_class'
                        ? nextJournalActivity.subject || 'Mata Pelajaran'
                        : nextJournalActivity.nonClassType || 'Kegiatan Non Kelas',
                    alarmLeadMinutes: 5,
                    active: true,
                    notes: nextJournalActivity.activity,
                  })
                }
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/70 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Uji Alarm
              </button>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 glass:border-white/75 dark:border-slate-700 hover:bg-slate-50 glass:hover:bg-white/65 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
              >
                Buka Jurnal
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-50">
              <Clock className="w-4 h-4 text-emerald-200 shrink-0" />
              <span>Belum ada jadwal atau jurnal untuk hari {DAY_NAMES[todayDow]}.</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="min-h-[34px] px-3 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-semibold whitespace-nowrap"
              >
                Isi Jurnal
              </button>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-slate-900 glass:bg-white/70 text-emerald-950 dark:text-emerald-100 hover:bg-emerald-50 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap"
              >
                Atur Jadwal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Actionable Notice Strip (only shown when something requires action) */}
      {!db.profile.fullName.trim() && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 glass:bg-emerald-50/70 glass:backdrop-blur-lg border border-emerald-200 dark:border-emerald-800/70 glass:border-white/75 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-emerald-950 dark:text-emerald-100">
            <AlertCircle className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              Biodata akun masih kosong. Silakan isi nama, unit sekolah, dan kelas Anda di perangkat ini.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenProfile}
            className="min-h-[36px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
          >
            Isi Biodata
          </button>
        </div>
      )}

      {isNewAccountCreated && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 glass:bg-emerald-50/70 glass:backdrop-blur-lg border border-emerald-200 dark:border-emerald-800/70 glass:border-white/75 px-4 py-3 flex items-center justify-between gap-3 text-xs text-emerald-950 dark:text-emerald-100">
          <span>
            Akun Google berhasil terdaftar. Lengkapi biodata Anda melalui tombol <strong>Biodata</strong> di atas.
          </span>
          {onDismissNewAccount && (
            <button
              type="button"
              onClick={onDismissNewAccount}
              className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline shrink-0"
            >
              Tutup
            </button>
          )}
        </div>
      )}

      {classMissingAttendance && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/70 glass:backdrop-blur-lg border border-amber-200 dark:border-amber-800/60 glass:border-white/75 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              Absensi <strong>{classMissingAttendance.name}</strong> hari ini belum diisi.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="min-h-[36px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 dark:bg-amber-600 dark:hover:bg-amber-500 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
          >
            Isi Sekarang
          </button>
        </div>
      )}

      {swUpdateReady && (
        <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/45 glass:bg-sky-50/70 glass:backdrop-blur-lg border border-sky-200 dark:border-sky-800/60 glass:border-white/75 px-4 py-3 flex items-center justify-between gap-3 text-xs text-sky-950 dark:text-sky-100">
          <span>Versi baru aplikasi siap diterapkan tanpa menghapus data perangkat.</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[34px] px-3 rounded-lg bg-sky-800 dark:bg-sky-600 text-white font-semibold whitespace-nowrap shrink-0"
          >
            Terapkan Baru
          </button>
        </div>
      )}

      {/* 4-Column Live KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('schedule')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 hover:border-emerald-300 dark:hover:border-emerald-700 glass:hover:bg-white/75 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Mengajar Hari Ini</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {teachingTodayCount}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">sesi terjadwal</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 hover:border-emerald-300 dark:hover:border-emerald-700 glass:hover:bg-white/75 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Santri</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {db.students.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {db.classes.length} kelas aktif
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('journal')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 hover:border-emerald-300 dark:hover:border-emerald-700 glass:hover:bg-white/75 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Jurnal Tercatat</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
            {db.journals.length}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {inClassCount} kelas · {nonClassCount} non kelas
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('supervisi')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 hover:border-emerald-300 dark:hover:border-emerald-700 glass:hover:bg-white/75 transition-colors"
        >
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Kesiapan PKG</p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-900 dark:text-emerald-400 tabular-nums">
            {sup.readinessPct}%
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {sup.completedCount}/10 · {sup.predikat}
          </p>
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Primary & Secondary Modules */}
        <div className="lg:col-span-8 space-y-5">
          <div>
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 glass:text-emerald-950/70 mb-2.5 px-0.5">
              Kegiatan Utama
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {coreModules.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="text-left rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 hover:border-emerald-300 dark:hover:border-emerald-700 glass:hover:bg-white/78 transition-colors group"
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.tone}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="mt-3 text-sm font-bold text-slate-900 dark:text-slate-100 group-hover:text-emerald-900 dark:group-hover:text-emerald-300">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{item.meta}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 glass:text-emerald-950/70 mb-2.5 px-0.5">
              Modul Administrasi &amp; Pembinaan
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {secondaryModules.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="rounded-xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 px-3.5 py-3 flex items-center justify-between gap-3 hover:border-emerald-300 dark:hover:border-emerald-700 glass:hover:bg-white/78 text-left transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 glass:bg-white/70 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{item.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{item.meta}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 dark:text-slate-600 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Clean Summary Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          {/* Cloud / Offline Account Status */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {cloudSyncStatus === 'offline' || cloudSyncStatus === 'error' ? (
                  <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                ) : (
                  <Cloud className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                )}
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {authUser ? 'Sinkronisasi Cloud' : 'Mode Perangkat'}
                </h3>
              </div>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {authUser
                  ? cloudSyncStatus === 'syncing'
                    ? 'Menyinkronkan'
                    : cloudSyncStatus === 'offline'
                      ? 'Offline'
                      : cloudSyncStatus === 'error'
                        ? 'Gangguan'
                        : 'Aktif'
                  : 'Lokal'}
              </span>
            </div>

            {authUser ? (
              <>
                <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                  {authUser.email}
                  {lastCloudSyncAt && (
                    <span className="text-slate-400 dark:text-slate-500 tabular-nums">
                      {' · '}
                      {new Date(lastCloudSyncAt).toLocaleTimeString('id-ID', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </p>
                {cloudSyncError && (
                  <p className="text-[11px] text-rose-700 dark:text-rose-400 leading-snug">{cloudSyncError}</p>
                )}
                <div className="flex items-center gap-2">
                  {onSyncCloud && (
                    <button
                      type="button"
                      onClick={onSyncCloud}
                      disabled={cloudSyncStatus === 'syncing'}
                      className="flex-1 min-h-[36px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                      />
                      Sinkron
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={isSyncing}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 glass:hover:bg-white/65 dark:hover:bg-slate-800 glass:bg-white/55 glass:border-white/80 text-slate-700 dark:text-slate-200 text-xs font-medium whitespace-nowrap"
                  >
                    {isSyncing ? 'Cek...' : 'Cek Update'}
                  </button>
                </div>
              </>
            ) : (
              offlineGuestMode &&
              onLoginGoogle && (
                <div className="space-y-2.5">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Masuk dengan akun Google agar data otomatis tersinkron di semua perangkat.
                  </p>
                  <button
                    type="button"
                    onClick={onLoginGoogle}
                    className="w-full min-h-[38px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    Masuk Akun Google
                  </button>
                </div>
              )
            )}
          </div>

          {/* Kaldik Pondok Summary */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Kaldik Pondok</h3>
              <button
                type="button"
                onClick={() => onNavigate('kalender')}
                className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:text-emerald-950 dark:hover:text-emerald-300"
              >
                Kelola
              </button>
            </div>
            {todayKaldik.allEvents.length > 0 ? (
              <div className="text-xs">
                <p className={todayKaldik.isHoliday ? 'font-semibold text-rose-700 dark:text-rose-400' : 'font-semibold text-emerald-800 dark:text-emerald-400'}>
                  {todayKaldik.isHoliday ? 'Libur KBM Hari Ini' : 'Agenda Hari Ini'}
                </p>
                <p className="text-slate-700 dark:text-slate-300 mt-0.5 leading-relaxed">
                  {todayKaldik.allEvents.map((e) => e.title).join(' · ')}
                </p>
              </div>
            ) : upcomingKaldik.length > 0 ? (
              <div className="space-y-2">
                {upcomingKaldik.slice(0, 2).map((ev) => (
                  <div key={ev.id} className="text-xs">
                    <p className="text-slate-400 dark:text-slate-500 tabular-nums">{formatIndonesianDate(ev.startDate)}</p>
                    <p className="text-slate-800 dark:text-slate-200 font-medium truncate">{ev.title}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada agenda Kaldik. Impor PDF atau Excel di menu Kaldik Pondok.
              </p>
            )}
          </div>

          {/* Pengumuman Pusat */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Megaphone className="w-4 h-4 text-emerald-800 dark:text-emerald-400 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Pengumuman Pusat</h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectMode('online')}
                disabled={isSyncing}
                className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:text-emerald-950 dark:hover:text-emerald-300 whitespace-nowrap"
              >
                {isSyncing ? 'Memuat...' : 'Perbarui'}
              </button>
            </div>
            {db.announcements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">Belum ada pengumuman pusat.</p>
            ) : (
              <div className="space-y-3">
                {db.announcements.slice(0, 3).map((ann) => (
                  <div
                    key={ann.id}
                    className="pb-3 last:pb-0 border-b last:border-b-0 border-slate-100 dark:border-slate-800 glass:border-white/60"
                  >
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span
                        className={
                          ann.priority === 'penting'
                            ? 'font-bold text-amber-800 dark:text-amber-400'
                            : 'font-semibold text-emerald-800 dark:text-emerald-400'
                        }
                      >
                        {ann.priority === 'penting' ? 'Penting' : 'Info'}
                      </span>
                      {' · '}
                      {formatIndonesianDate(ann.date)}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 leading-snug">
                      {ann.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2 leading-relaxed">
                      {ann.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ringkasan Jurnal */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/60 glass:backdrop-blur-xl glass:shadow-sm border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isExactTodayJournal ? 'Jurnal Hari Ini' : `Jurnal Hari ${DAY_NAMES[todayDow]}`}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="text-xs font-semibold text-emerald-800 dark:text-emerald-400 hover:text-emerald-950 dark:hover:text-emerald-300"
              >
                Lihat
              </button>
            </div>
            {activeDayJournals.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada catatan jurnal untuk hari ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {activeDayJournals.slice(0, 3).map((j) => (
                  <div
                    key={j.id}
                    className="pb-2.5 last:pb-0 border-b last:border-b-0 border-slate-100 dark:border-slate-800 glass:border-white/60"
                  >
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {j.category === 'in_class' ? 'Di Kelas' : 'Non Kelas'} · {j.startTime}–{j.endTime}
                    </p>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                      {j.category === 'in_class'
                        ? `${j.className} · ${j.subject}`
                        : j.nonClassType}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <ShareApkModal
        open={shareModalOpen}
        db={db}
        onClose={() => setShareModalOpen(false)}
        onOpenAdmin={() => onNavigate('admin')}
      />
    </div>
  );
};
