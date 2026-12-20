import React from 'react';
import {
  AlertCircle,
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Cloud,
  CloudOff,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  HardDrive,
  HeartHandshake,
  Link2,
  LogIn,
  LogOut,
  Megaphone,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  Users,
  Volume2,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppDatabase, AppMode, NavTab, ScheduleItem } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import { SppIntegrationConfig } from '../utils/sppIntegration';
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
  sppIntegration?: SppIntegrationConfig | null;
  linkCopied?: boolean;
  onOpenQrIntegration?: () => void;
  onCopyLinkQue?: () => void;
  onOpenSppViewer?: () => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi,';
  if (hour < 15) return 'Selamat siang,';
  if (hour < 18) return 'Selamat sore,';
  return 'Selamat malam,';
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
  onSwitchAccount,
  onLoginGoogle,
  sppIntegration,
  linkCopied = false,
  onOpenQrIntegration,
  onCopyLinkQue,
  onOpenSppViewer,
}) => {
  const [shareModalOpen, setShareModalOpen] = React.useState(false);
  const todayDow = getTodayDayOfWeek();
  const todayISO = formatLocalDateISO();
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const todaySchedules = db.schedules
    .filter((s) => s.dayOfWeek === todayDow && s.active)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const nextSchedule =
    todaySchedules.find((s) => {
      const [h, m] = s.startTime.split(':').map(Number);
      return h * 60 + m >= nowMinutes;
    }) || todaySchedules[0];

  // Check if any class has missing attendance today
  const classMissingAttendance = db.classes.find(
    (cls) => !db.attendances.some((att) => att.classId === cls.id && att.date === todayISO)
  );

  const exactTodayJournals = db.journals
    .filter((j) => j.date === todayISO)
    .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

  // If no journal is dated exact todayISO, fall back to journal activities recorded on the same day of week (e.g. Hari Kamis)
  const sameWeekdayJournals = React.useMemo(() => {
    if (exactTodayJournals.length > 0) return exactTodayJournals;
    const matching = db.journals.filter((j) => getIsoDateDayOfWeek(j.date) === todayDow);
    if (matching.length === 0) return [];
    const latestDate = matching.reduce(
      (max, j) => (j.date > max ? j.date : max),
      matching[0].date
    );
    return matching
      .filter((j) => j.date === latestDate)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
  }, [db.journals, exactTodayJournals, todayDow]);

  const activeDayJournals =
    exactTodayJournals.length > 0 ? exactTodayJournals : sameWeekdayJournals;
  const isExactTodayJournal = exactTodayJournals.length > 0;

  const nextJournalActivity =
    activeDayJournals.find((j) => {
      const [h, m] = (j.startTime || '07:30').split(':').map(Number);
      return (h || 0) * 60 + (m || 0) >= nowMinutes;
    }) || activeDayJournals[0];

  const teachingTodayCount =
    todaySchedules.filter((s) => s.type === 'mengajar').length ||
    activeDayJournals.filter((j) => j.category === 'in_class').length;

  const todayJournals = activeDayJournals;
  const inClassCount = db.journals.filter((j) => j.category === 'in_class').length;
  const nonClassCount = db.journals.filter((j) => j.category === 'non_class').length;

  const backupSummary = db.lastBackupAt
    ? `Cadangan terakhir ${new Date(db.lastBackupAt).toLocaleDateString('id-ID')}`
    : 'Data di perangkat · belum dicadangkan';

  const todayKaldik = isKaldikHolidayDate(db.academicCalendar, todayISO);
  const upcomingKaldik = getUpcomingKaldikEvents(db.academicCalendar, todayISO, 3);

  return (
    <div className="space-y-6">
      {/* Hero Greeting Card (Pesantren Trubus Iman Emerald Header) */}
      <section className="rounded-3xl bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#047857] text-white p-6 sm:p-7 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-4">
            {db.profile.photoDataUrl ? (
              <div className="flex flex-col items-center gap-2 shrink-0">
                <BrandLogo
                  logoDataUrl={db.branding.logoDataUrl}
                  size="md"
                  className="ring-2 ring-white/25 shadow-xs"
                  onClick={() => onNavigate('admin')}
                  title="Buka Panel Admin"
                />
                <img
                  src={db.profile.photoDataUrl}
                  alt={db.profile.fullName}
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover ring-2 ring-white/30 shadow-sm bg-white"
                />
              </div>
            ) : (
              <BrandLogo
                logoDataUrl={db.branding.logoDataUrl}
                size="lg"
                className="ring-2 ring-white/20"
                onClick={() => onNavigate('admin')}
                title="Buka Panel Admin"
              />
            )}
            <div>
              <div className="flex items-center gap-2 text-xs text-emerald-200">
                <HardDrive className="w-3.5 h-3.5 shrink-0" />
                <span>{backupSummary}</span>
              </div>
              <p className="mt-2 text-sm text-emerald-100">{getTimeGreeting()}</p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {db.profile.nickName || db.profile.fullName}
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-emerald-100/90">
                {db.profile.schoolName} · {DAY_NAMES[todayDow]}, {formatTodayIndonesian()}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="min-h-[42px] px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs sm:text-sm font-semibold text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 text-amber-300" />
              Share APK (WA)
            </button>
            <button
              type="button"
              onClick={onOpenProfile}
              className="min-h-[42px] px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap"
            >
              Edit Biodata
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="min-h-[42px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Rekap Resmi
            </button>
          </div>
        </div>

        {/* Next Schedule Highlight inside Hero (with automatic Journal fallback when no active schedule exists for today) */}
        {nextSchedule ? (
          <div className="mt-6 rounded-2xl bg-white text-slate-900 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-center gap-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 px-3.5 py-2.5 text-center shrink-0 min-w-[74px]">
                <p className="text-[10px] font-semibold text-emerald-800">Nanti</p>
                <p className="font-mono text-lg font-bold text-emerald-950 tabular-nums leading-tight">
                  {nextSchedule.startTime}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-base font-bold text-slate-900 truncate">
                  {nextSchedule.type === 'mengajar'
                    ? `${nextSchedule.className} · ${nextSchedule.subject}`
                    : nextSchedule.type === 'istirahat'
                      ? 'Waktu Istirahat'
                      : 'Waktu Pulang'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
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
                className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4" />
                Uji Alarm Suara
              </button>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
              >
                Semua Jadwal
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : nextJournalActivity ? (
          <div className="mt-6 rounded-2xl bg-white text-slate-900 p-4 sm:p-5 space-y-3.5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <div className="rounded-xl bg-teal-50 border border-teal-200/80 px-3.5 py-2.5 text-center shrink-0 min-w-[74px]">
                  <p className="text-[10px] font-semibold text-teal-800">
                    {nextJournalActivity.jamKe
                      ? `Jam Ke-${nextJournalActivity.jamKe}`
                      : 'Jurnal'}
                  </p>
                  <p className="font-mono text-lg font-bold text-teal-950 tabular-nums leading-tight">
                    {nextJournalActivity.startTime || '07:30'}
                  </p>
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                      <BookOpen className="w-3 h-3" />
                      {isExactTodayJournal
                        ? `Kegiatan Jurnal Hari Ini (${activeDayJournals.length} Sesi)`
                        : `Otomatis dari Jurnal Hari ${DAY_NAMES[todayDow]} (${activeDayJournals.length} Sesi)`}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                      {nextJournalActivity.category === 'in_class' ? 'Di Kelas' : 'Non Kelas'}
                    </span>
                  </div>
                  <p className="text-base font-bold text-slate-900 truncate">
                    {nextJournalActivity.category === 'in_class'
                      ? `${nextJournalActivity.className || 'Kelas'} · ${nextJournalActivity.subject || 'Mata Pelajaran'}`
                      : nextJournalActivity.nonClassType || 'Kegiatan Guru Non Kelas'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                    {nextJournalActivity.startTime || '07:30'}–{nextJournalActivity.endTime || '08:50'}
                    {nextJournalActivity.activity || nextJournalActivity.material
                      ? ` · ${nextJournalActivity.activity || nextJournalActivity.material}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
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
                  className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Volume2 className="w-4 h-4" />
                  Uji Alarm Suara
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('journal')}
                  className="min-h-[40px] px-3 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-900 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Buka Jurnal
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('schedule')}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  Atur Jadwal
                </button>
              </div>
            </div>

            {activeDayJournals.length > 1 && (
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 overflow-x-auto pb-1">
                {activeDayJournals.map((j) => {
                  const isCurrent = j.id === nextJournalActivity.id;
                  return (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => onNavigate('journal')}
                      className={`px-3 py-1.5 rounded-xl text-left text-xs shrink-0 border transition-colors ${
                        isCurrent
                          ? 'bg-emerald-50/90 border-emerald-300 text-emerald-950 font-semibold'
                          : 'bg-slate-50 border-slate-200/80 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-mono font-bold text-emerald-800">
                        {j.startTime}–{j.endTime}
                      </span>{' '}
                      ·{' '}
                      <span>
                        {j.category === 'in_class'
                          ? `${j.className} (${j.subject})`
                          : j.nonClassType}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 rounded-2xl bg-white/10 border border-white/15 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5 text-emerald-200 shrink-0" />
              <p className="text-sm text-emerald-50">
                Belum ada jadwal aktif maupun kegiatan jurnal untuk hari {DAY_NAMES[todayDow]}.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-semibold whitespace-nowrap"
              >
                Isi Jurnal
              </button>
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="min-h-[40px] px-3.5 rounded-xl bg-white text-emerald-950 text-xs font-semibold whitespace-nowrap"
              >
                Atur Jadwal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Akun Google Guru & Sinkronisasi Cloud Lintas Perangkat */}
      {authUser ? (
        <section className="rounded-2xl bg-white border border-emerald-200/90 p-4 sm:p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {onOpenQrIntegration ? (
                <button
                  type="button"
                  onClick={onOpenQrIntegration}
                  title="Scan QR Integrasi (Data & Input SPP)"
                  aria-label="Scan QR Integrasi dari Foto Akun"
                  className="relative shrink-0 group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 rounded-full"
                >
                  {authUser.photoURL || db.profile.photoDataUrl ? (
                    <img
                      src={authUser.photoURL || db.profile.photoDataUrl || undefined}
                      alt={authUser.displayName || authUser.email || 'Guru'}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-full object-cover border-2 border-emerald-300 group-hover:border-emerald-500 transition-colors"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-emerald-800 text-white font-bold text-base flex items-center justify-center border-2 border-emerald-300 group-hover:bg-emerald-900 transition-colors">
                      {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
                    </div>
                  )}
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-amber-400 group-hover:bg-amber-300 text-slate-950 ring-2 ring-white flex items-center justify-center shadow-xs transition-colors">
                    <Camera className="w-3 h-3" />
                  </span>
                </button>
              ) : authUser.photoURL || db.profile.photoDataUrl ? (
                <img
                  src={authUser.photoURL || db.profile.photoDataUrl || undefined}
                  alt={authUser.displayName || authUser.email || 'Guru'}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover border border-emerald-300 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-emerald-800 text-white font-bold text-base flex items-center justify-center shrink-0">
                  {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 truncate">
                    Akun Guru: {authUser.email}
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                      cloudSyncStatus === 'syncing'
                        ? 'bg-sky-50 border border-sky-200 text-sky-800'
                        : cloudSyncStatus === 'offline'
                          ? 'bg-amber-50 border border-amber-200 text-amber-800'
                          : cloudSyncStatus === 'error'
                            ? 'bg-rose-50 border border-rose-200 text-rose-800'
                            : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                    }`}
                  >
                    {cloudSyncStatus === 'syncing' ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin" /> Menyinkronkan Cloud...
                      </>
                    ) : cloudSyncStatus === 'offline' ? (
                      <>
                        <CloudOff className="w-3 h-3" /> Offline · Disimpan Lokal
                      </>
                    ) : cloudSyncStatus === 'error' ? (
                      <>
                        <CloudOff className="w-3 h-3" /> Gangguan Sync Cloud
                      </>
                    ) : (
                      <>
                        <Cloud className="w-3 h-3" /> Tersinkron Lintas Perangkat
                      </>
                    )}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Buka aplikasi ini di HP, Tablet, atau Laptop manapun dengan email Google ini untuk
                  mengakses data administrasi Anda yang sama.
                  {lastCloudSyncAt && (
                    <span className="text-slate-400 tabular-nums">
                      {' · '}Sinkron: {new Date(lastCloudSyncAt).toLocaleTimeString('id-ID')}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onSyncCloud && (
                <button
                  type="button"
                  onClick={onSyncCloud}
                  disabled={cloudSyncStatus === 'syncing'}
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  Sinkron Cloud
                </button>
              )}
              {onSwitchAccount && (
                <button
                  type="button"
                  onClick={onSwitchAccount}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Ganti Akun
                </button>
              )}
            </div>
          </div>

          {isNewAccountCreated && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-950">
              <span>
                Selamat datang! Akun Google Anda berhasil didaftarkan sebagai ruang data pribadi guru
                Pesantren Trubus Iman. Silakan lengkapi biodata Anda melalui tombol Edit Biodata.
              </span>
              {onDismissNewAccount && (
                <button
                  type="button"
                  onClick={onDismissNewAccount}
                  className="text-emerald-800 font-semibold hover:underline shrink-0"
                >
                  Tutup
                </button>
              )}
            </div>
          )}

          {cloudSyncError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {cloudSyncError}
            </p>
          )}

          {/* Integrasi Data & Input SPP via Scan QR & LinkQue (Khusus Akun Adm. Ngajar) */}
          {(onOpenQrIntegration || onCopyLinkQue) && (
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">
                    Integrasi Aplikasi Lain · Data &amp; Input SPP
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    {sppIntegration
                      ? sppIntegration.lastRosterSyncAt
                        ? `Terhubung ke ${sppIntegration.appName} · ${sppIntegration.syncedStudentsCount || 0} santri/siswa & ${sppIntegration.syncedClassesCount || 0} kelas siap dipakai di Absensi & Daftar Nilai.`
                        : `Terhubung ke ${sppIntegration.appName} · Tarik nama santri/siswa & kelas untuk Absensi Kelas dan Sistem Penilaian.`
                      : 'Klik ikon kamera pada foto akun, Scan QR, atau salin LinkQue Adm. Ngajar untuk mengambil nama santri/siswa & kelas dari aplikasi Data & Input SPP ke Absensi & Penilaian.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenQrIntegration && (
                    <button
                      type="button"
                      onClick={onOpenQrIntegration}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Scan QR Integrasi
                    </button>
                  )}
                  {onCopyLinkQue && (
                    <button
                      type="button"
                      onClick={onCopyLinkQue}
                      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        linkCopied
                          ? 'bg-emerald-200 text-emerald-950'
                          : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                      }`}
                    >
                      {linkCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          Link Tersalin
                        </>
                      ) : (
                        <>
                          <Link2 className="w-3.5 h-3.5" />
                          LinkQue
                        </>
                      )}
                    </button>
                  )}
                  {sppIntegration && onOpenSppViewer && (
                    <button
                      type="button"
                      onClick={onOpenSppViewer}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka Data &amp; Input SPP
                    </button>
                  )}
                </div>
              </div>

              {sppIntegration?.lastRosterSyncAt && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px] text-emerald-800 font-medium">
                    Sinkron terakhir: {new Date(sppIntegration.lastRosterSyncAt).toLocaleString('id-ID')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('attendance')}
                    className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckSquare className="w-3 h-3" />
                    Buka Absensi
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('grades')}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Award className="w-3 h-3" />
                    Buka Nilai
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
        offlineGuestMode &&
        onLoginGoogle && (
          <section className="rounded-2xl bg-amber-50/90 border border-amber-200/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-amber-950">
                  Mode Offline Perangkat (Belum Masuk Akun Google)
                </p>
                <p className="text-xs text-amber-900/80 mt-0.5">
                  Masuk dengan akun Google Adm. Ngajar agar data otomatis tersinkron lintas
                  perangkat serta membuka fitur <strong>Scan QR Integrasi</strong> &amp;{' '}
                  <strong>LinkQue</strong> (Data &amp; Input SPP).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLoginGoogle}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              Masuk Akun Google
            </button>
          </section>
        )
      )}

      {/* Dual Mode Bar: Offline (Perangkat/APK) vs Online (Sinkronisasi GitHub) */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Mode Operasi:{' '}
                <span className={db.syncConfig.mode === 'online' ? 'text-emerald-800' : 'text-slate-700'}>
                  {db.syncConfig.mode === 'online'
                    ? 'Online (Sinkronisasi GitHub)'
                    : 'Offline (Penyimpanan Perangkat)'}
                </span>
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                Aman: Data Versi Sebelumnya 100% Dipertahankan
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {db.syncConfig.mode === 'online'
                ? 'Terhubung ke pusat GitHub: sistem & seluruh fitur aplikasi otomatis diperbarui tanpa menghapus data yang sudah ada di perangkat dari versi sebelumnya.'
                : 'Berjalan 100% lokal di perangkat Anda. Klik Online kapan saja untuk memperbarui sistem & fitur terbaru dari GitHub sambil tetap mempertahankan seluruh data perangkat versi sebelumnya.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200">
              <button
                type="button"
                onClick={() => onSelectMode('offline')}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  db.syncConfig.mode === 'offline'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <HardDrive className="w-4 h-4 shrink-0" />
                Offline
              </button>
              <button
                type="button"
                onClick={() => onSelectMode('online')}
                disabled={isSyncing}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  db.syncConfig.mode === 'online'
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isSyncing ? (
                  <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
                ) : (
                  <Cloud className="w-4 h-4 shrink-0" />
                )}
                {isSyncing ? 'Memperbarui...' : 'Online'}
              </button>
            </div>

            {db.syncConfig.mode === 'online' && (
              <button
                type="button"
                onClick={onSyncNow}
                disabled={isSyncing}
                className="min-h-[42px] px-3 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                title="Perbarui sistem & fitur dari GitHub sekarang (data perangkat tetap aman)"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Sinkron Ulang</span>
              </button>
            )}
          </div>
        </div>

        {/* Sync Feedback Line */}
        {(db.syncConfig.lastSyncMessage || db.syncConfig.lastSyncAt || swUpdateReady) && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <p
              className={
                db.syncConfig.lastSyncStatus === 'error'
                  ? 'text-rose-700 font-medium'
                  : 'text-slate-600'
              }
            >
              {db.syncConfig.lastSyncMessage || 'Belum pernah disinkronkan dengan GitHub.'}
              {db.syncConfig.lastSyncAt && (
                <span className="text-slate-400 tabular-nums">
                  {' · '}
                  Terakhir: {new Date(db.syncConfig.lastSyncAt).toLocaleString('id-ID')}
                </span>
              )}
            </p>
            {swUpdateReady && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[34px] px-3 rounded-lg bg-emerald-800 text-white text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
              >
                Terapkan Sistem Baru (Data Aman)
              </button>
            )}
          </div>
        )}
      </section>

      {/* Kaldik Pondok Global Reference Strip */}
      <section className="rounded-2xl bg-white border border-slate-200/90 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              todayKaldik.isHoliday
                ? 'bg-rose-100 text-rose-800'
                : todayKaldik.allEvents.length > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-700'
            }`}
          >
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-extrabold text-slate-900">
                Rujukan Kaldik Pondok Hari Ini
              </p>
              <span
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  todayKaldik.isHoliday
                    ? 'bg-rose-100 text-rose-800'
                    : todayKaldik.allEvents.length > 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {todayKaldik.isHoliday
                  ? 'Libur KBM (Kaldik Pondok)'
                  : todayKaldik.allEvents.length > 0
                    ? 'Ada Agenda Kaldik'
                    : 'Hari KBM Aktif'}
              </span>
            </div>
            {todayKaldik.allEvents.length > 0 ? (
              <p className="text-xs text-slate-700 mt-0.5 font-semibold">
                {todayKaldik.allEvents.map((e) => e.title).join(' · ')}
              </p>
            ) : upcomingKaldik.length > 0 ? (
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Agenda terdekat: <strong className="text-slate-700">{upcomingKaldik[0].startDate}</strong> — {upcomingKaldik[0].title}
              </p>
            ) : (
              <p className="text-xs text-slate-500 mt-0.5">
                Belum ada agenda Kaldik Pondok terdekat. Impor PDF/Excel di menu Kaldik Pondok.
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('kalender')}
          className="min-h-[36px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold whitespace-nowrap self-start md:self-auto"
        >
          Kelola Kaldik Pondok ({(db.academicCalendar || []).length})
        </button>
      </section>

      {/* Missing Attendance Alert Banner */}
      {classMissingAttendance && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200/90 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0" />
            <p className="text-sm text-amber-950">
              Absensi <strong>{classMissingAttendance.name}</strong> hari ini belum diisi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="min-h-[40px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            Isi sekarang
          </button>
        </div>
      )}

      {/* Main Content Two-Column Desktop Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Kegiatan Belajar Mengajar */}
        <div className="lg:col-span-8 space-y-6">
          <div>
            <h2 className="text-sm font-semibold text-slate-500 mb-3">
              Kegiatan Belajar Mengajar
            </h2>
            <div className="grid grid-cols-2 gap-3.5 sm:gap-4">
              <button
                type="button"
                onClick={() => onNavigate('schedule')}
                className="text-left rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 hover:border-emerald-300 hover:shadow-xs transition-all group"
              >
                <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
                  <CalendarDays className="w-5 h-5" />
                </div>
                <h3 className="mt-3.5 text-base font-bold text-slate-900 group-hover:text-emerald-900">
                  Jadwal
                </h3>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {teachingTodayCount} jam mengajar hari ini
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-left rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 hover:border-emerald-300 hover:shadow-xs transition-all group"
              >
                <div className="w-11 h-11 rounded-xl bg-sky-50 text-sky-800 flex items-center justify-center">
                  <CheckSquare className="w-5 h-5" />
                </div>
                <h3 className="mt-3.5 text-base font-bold text-slate-900 group-hover:text-emerald-900">
                  Absensi
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Hadir, sakit, izin, alpa
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('grades')}
                className="text-left rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 hover:border-emerald-300 hover:shadow-xs transition-all group"
              >
                <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <h3 className="mt-3.5 text-base font-bold text-slate-900 group-hover:text-emerald-900">
                  Daftar Nilai
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Tugas, PH, UTS &amp; UAS
                </p>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="text-left rounded-2xl bg-white border border-slate-200/90 p-4 sm:p-5 hover:border-emerald-300 hover:shadow-xs transition-all group"
              >
                <div className="w-11 h-11 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center">
                  <BookOpen className="w-5 h-5" />
                </div>
                <h3 className="mt-3.5 text-base font-bold text-slate-900 group-hover:text-emerald-900">
                  Jurnal Mengajar
                </h3>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {inClassCount} Di Kelas · {nonClassCount} Non Kelas
                </p>
              </button>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-slate-500 mb-3">
              Di Luar Mengajar &amp; Administrasi
            </h2>
            <div className="rounded-2xl bg-white border border-slate-200/90 divide-y divide-slate-100">
              {[
                {
                  id: 'perangkat' as NavTab,
                  title: 'Perangkat Ajar (Prota, Promes & RPP 1 Halaman)',
                  desc: `${(db.perangkatAjar || []).length} dokumen kurikulum · Tersinkron ke materi Jurnal`,
                  icon: BookMarked,
                },
                {
                  id: 'banksoal' as NavTab,
                  title: 'Bank Soal, Kisi-Kisi & Kartu Soal Ujian (C1–C6 HOTS)',
                  desc: `${(db.questionBank || []).length} butir soal (UH/PTS/PAS) · Tarik 1-Klik dari RPP & cetak Kartu Soal PDF`,
                  icon: FileCheck2,
                },
                {
                  id: 'supervisi' as NavTab,
                  title: 'Supervisi PKG Mandiri (10 Komponen) & Arsip SK / Sertifikat Guru',
                  desc: `${(db.teacherArchives || []).length} dokumen SK/Sertifikat · Checklist kesiapan supervisi akademik`,
                  icon: ClipboardCheck,
                },
                {
                  id: 'labu' as NavTab,
                  title: 'Labu (Laporan Bulanan)',
                  desc: `${(db.labuEntries || []).length} baris rekap bulanan · Impor & Terusan`,
                  icon: ClipboardList,
                },
                {
                  id: 'konseling' as NavTab,
                  title: 'Buku Konseling, Adab, Prestasi & Tahfidz Santri',
                  desc: `${(db.counselingRecords || []).length} catatan santri · Kirim WA Wali Santri 1-Klik`,
                  icon: HeartHandshake,
                },
                {
                  id: 'kalender' as NavTab,
                  title: 'Kaldik Pondok (Kalender Rujukan PDF / Excel)',
                  desc: `${(db.academicCalendar || []).length} agenda · Impor PDF/Excel, rujukan semua data & Terusan`,
                  icon: Calendar,
                },
                {
                  id: 'students' as NavTab,
                  title: 'Data Santri / Siswa',
                  desc: `${db.students.length} santri di ${db.classes.length} kelas · Impor Excel`,
                  icon: Users,
                },
                {
                  id: 'extracurricular' as NavTab,
                  title: 'Ekstrakurikuler & Les',
                  desc: `${db.extracurriculars.length} program aktif · Absensi & jurnal`,
                  icon: Sparkles,
                },
                {
                  id: 'reminders' as NavTab,
                  title: 'Catatan & Pengingat',
                  desc: `${db.reminders.filter((r) => r.active).length} pengingat aktif`,
                  icon: Bell,
                },
                {
                  id: 'reports' as NavTab,
                  title: 'Rekap & Cetak Bundel Portofolio Lengkap (1-Klik · 11 Bagian)',
                  desc: 'Ekspor Bundel Portofolio 11 Bagian PDF / Excel Multi-Sheet siap supervisi',
                  icon: FileSpreadsheet,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Summary Panel */}
        <div className="lg:col-span-4 space-y-5">
          {/* Skor Kesiapan Supervisi Akademik & PKG Mandiri */}
          {(() => {
            const sup = evaluateSupervisionReadiness(db);
            return (
              <div className="rounded-2xl bg-gradient-to-br from-emerald-900 to-teal-900 text-white p-5 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-amber-300 shrink-0" />
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-100">
                      Skor Kesiapan Supervisi PKG
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-extrabold">
                    {sup.predikat}
                  </span>
                </div>
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <p className="text-3xl font-extrabold font-mono text-white">
                      {sup.readinessPct}%
                    </p>
                    <p className="text-xs text-emerald-200 mt-0.5">
                      {sup.completedCount}/10 komponen lengkap · {(db.teacherArchives || []).length} Arsip SK
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('supervisi')}
                    className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold text-white inline-flex items-center gap-1"
                  >
                    Buka PKG
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="w-full h-2 rounded-full bg-emerald-950/70 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 rounded-full transition-all"
                    style={{ width: `${sup.readinessPct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Pengumuman & Info Pusat Pesantren (Synced from GitHub) */}
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-emerald-800 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900">Info &amp; Pengumuman Pusat</h3>
              </div>
              <button
                type="button"
                onClick={() => onSelectMode('online')}
                disabled={isSyncing}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap"
              >
                {isSyncing ? 'Memuat...' : 'Perbarui'}
              </button>
            </div>
            {db.announcements.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Belum ada pengumuman pusat. Aktifkan mode Online untuk mengambil pengumuman dari GitHub.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {db.announcements.slice(0, 3).map((ann) => (
                  <div
                    key={ann.id}
                    className="pb-3 last:pb-0 border-b last:border-b-0 border-slate-100"
                  >
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      <span
                        className={
                          ann.priority === 'penting'
                            ? 'font-bold text-amber-800'
                            : 'font-semibold text-emerald-800'
                        }
                      >
                        {ann.priority === 'penting' ? 'Penting' : 'Info Pusat'}
                      </span>
                      {' · '}
                      {formatIndonesianDate(ann.date)}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5 leading-snug">
                      {ann.title}
                    </p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ann.body}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{ann.author}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ringkasan Jurnal Hari Ini */}
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                {isExactTodayJournal
                  ? 'Jurnal Hari Ini'
                  : `Kegiatan Jurnal Hari ${DAY_NAMES[todayDow]}`}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('journal')}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
              >
                Buka Jurnal
              </button>
            </div>
            {todayJournals.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                Belum ada catatan jurnal untuk hari ini. Anda dapat mencatat kegiatan mengajar Di Kelas maupun kegiatan guru Non Kelas.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {todayJournals.slice(0, 3).map((j) => (
                  <div
                    key={j.id}
                    className="pb-3 last:pb-0 border-b last:border-b-0 border-slate-100"
                  >
                    <p className="text-xs text-slate-500 tabular-nums">
                      {j.category === 'in_class' ? 'Di Kelas' : 'Non Kelas'} · {j.startTime}–{j.endTime}
                    </p>
                    <p className="text-sm font-semibold text-slate-900 mt-0.5">
                      {j.category === 'in_class'
                        ? `${j.className} · ${j.subject}`
                        : j.nonClassType}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{j.activity}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Info Versi & Panel Admin */}
          <div className="rounded-2xl bg-white border border-slate-200/90 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Status Aplikasi</span>
              <span className="font-mono text-xs font-semibold text-emerald-800">
                v{db.installedAppVersion}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Seluruh perubahan versi dicatat otomatis dari masa ke masa. Pengaturan logo, thumbnail online, dan kop surat dikelola melalui Panel Admin.
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5"
              >
                <Shield className="w-3.5 h-3.5 text-emerald-800" />
                Panel Admin
              </button>
              <button
                type="button"
                onClick={() => onNavigate('versions')}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-800"
              >
                Riwayat Versi
              </button>
            </div>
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
