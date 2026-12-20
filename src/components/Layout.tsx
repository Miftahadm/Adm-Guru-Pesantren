import React from 'react';
import {
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  CloudOff,
  DownloadCloud,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  GitCommitHorizontal,
  HardDrive,
  HardDriveDownload,
  HeartHandshake,
  Home,
  LayoutGrid,
  Link2,
  LogIn,
  LogOut,
  PlayCircle,
  RefreshCw,
  Shield,
  Sparkles,
  UserCog,
  Users,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppDatabase, AppMode, NavTab } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import { SppIntegrationConfig } from '../utils/sppIntegration';
import { BrandLogo } from './BrandLogo';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface LayoutProps {
  db: AppDatabase;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenProfileModal: () => void;
  onSelectMode: (mode: AppMode) => void;
  isSyncing: boolean;
  upgradedFrom: string | null;
  onDismissUpgrade: () => void;
  authUser?: User | null;
  offlineGuestMode?: boolean;
  cloudSyncStatus?: CloudSyncState;
  onSyncCloud?: () => void;
  onSwitchAccount?: () => void;
  onLoginGoogle?: () => void;
  sppIntegration?: SppIntegrationConfig | null;
  linkCopied?: boolean;
  onOpenQrIntegration?: () => void;
  onCopyLinkQue?: () => void;
  onOpenSppViewer?: () => void;
  children: React.ReactNode;
}

const PAGE_TITLES: Record<NavTab, string> = {
  dashboard: 'Beranda',
  schedule: 'Jadwal Mengajar',
  attendance: 'Absensi Santri',
  grades: 'Daftar Nilai, KKM & Tindak Lanjut',
  journal: 'Jurnal Mengajar & Bukti Foto',
  labu: 'Labu (Laporan Bulanan)',
  perangkat: 'Perangkat Ajar (Prota, Promes & RPP)',
  banksoal: 'Bank Soal, Kisi-Kisi & Kartu Soal HOTS',
  supervisi: 'Supervisi PKG Mandiri & Arsip SK Guru',
  kalender: 'Kaldik Pondok (Kalender Rujukan)',
  konseling: 'Buku Konseling, Adab & Prestasi Santri',
  students: 'Data Siswa',
  extracurricular: 'Ekstrakurikuler & Les',
  reminders: 'Catatan & Pengingat',
  reports: 'Rekap & Unduh Resmi',
  backup: 'Cadangan, Pulihkan & Sync 2 Arah',
  admin: 'Panel Admin',
  versions: 'Riwayat Versi Aplikasi',
  guide: 'Petunjuk Penggunaan Audio-Visual',
  more: 'Menu Lainnya',
};

const SIDEBAR_GROUPS: Array<{
  heading: string;
  items: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    heading: 'Kegiatan Mengajar',
    items: [
      { id: 'dashboard', label: 'Beranda', icon: Home },
      { id: 'schedule', label: 'Jadwal Mengajar', icon: CalendarDays },
      { id: 'perangkat', label: 'Perangkat Ajar & RPP', icon: BookMarked },
      { id: 'banksoal', label: 'Bank Soal & Kisi-Kisi', icon: FileCheck2 },
      { id: 'attendance', label: 'Absensi', icon: CheckSquare },
      { id: 'grades', label: 'Nilai, KKM & Remedial', icon: Award },
      { id: 'journal', label: 'Jurnal & Bukti Foto', icon: BookOpen },
      { id: 'labu', label: 'Labu (Laporan Bulanan)', icon: ClipboardList },
      { id: 'students', label: 'Data Siswa', icon: Users },
    ],
  },
  {
    heading: 'Di Luar Mengajar & Data',
    items: [
      { id: 'supervisi', label: 'Supervisi PKG & Arsip SK', icon: ClipboardCheck },
      { id: 'konseling', label: 'Buku Konseling & Adab', icon: HeartHandshake },
      { id: 'kalender', label: 'Kaldik Pondok (Rujukan)', icon: Calendar },
      { id: 'extracurricular', label: 'Ekskul & Les', icon: Sparkles },
      { id: 'reminders', label: 'Catatan & Pengingat', icon: Bell },
      { id: 'reports', label: 'Rekap & Portofolio', icon: FileSpreadsheet },
      { id: 'backup', label: 'Cadangan & Sync 2 Arah', icon: HardDriveDownload },
    ],
  },
  {
    heading: 'Sistem & Pengelolaan',
    items: [
      { id: 'guide', label: 'Petunjuk Audio-Visual', icon: PlayCircle },
      { id: 'admin', label: 'Panel Admin', icon: Shield },
      { id: 'versions', label: 'Riwayat Versi', icon: GitCommitHorizontal },
    ],
  },
];

const MOBILE_BOTTOM_TABS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Beranda', icon: Home },
  { id: 'schedule', label: 'Jadwal', icon: CalendarDays },
  { id: 'attendance', label: 'Absensi', icon: CheckSquare },
  { id: 'grades', label: 'Nilai', icon: Award },
  { id: 'more', label: 'Lainnya', icon: LayoutGrid },
];

export const Layout: React.FC<LayoutProps> = ({
  db,
  activeTab,
  onSelectTab,
  onOpenProfileModal,
  onSelectMode,
  isSyncing,
  upgradedFrom,
  onDismissUpgrade,
  authUser,
  offlineGuestMode,
  cloudSyncStatus = 'idle',
  onSyncCloud,
  onSwitchAccount,
  onLoginGoogle,
  sppIntegration,
  linkCopied = false,
  onOpenQrIntegration,
  onCopyLinkQue,
  onOpenSppViewer,
  children,
}) => {
  const isMoreSection = [
    'more',
    'guide',
    'journal',
    'labu',
    'perangkat',
    'banksoal',
    'supervisi',
    'kalender',
    'konseling',
    'students',
    'extracurricular',
    'reminders',
    'reports',
    'backup',
    'admin',
    'versions',
  ].includes(activeTab);

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-slate-900 flex">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200/90 z-30">
        <div className="px-5 py-4 border-b border-slate-200/80 flex items-center gap-3">
          <BrandLogo
            logoDataUrl={db.branding.logoDataUrl}
            size="md"
            onClick={() => onSelectTab('admin')}
            title="Buka Panel Admin"
          />
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-slate-900 truncate leading-tight">
              {db.branding.appName}
            </h1>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              v{db.installedAppVersion} ·{' '}
              {db.syncConfig.mode === 'online' ? 'Mode Online (GitHub)' : 'Mode Offline (Perangkat)'}
            </p>
          </div>
        </div>

        {/* Dual Mode Switcher in Sidebar */}
        <div className="px-4 pt-3 pb-1">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => onSelectMode('offline')}
              className={`min-h-[36px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                db.syncConfig.mode === 'offline'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              Offline
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('online')}
              disabled={isSyncing}
              className={`min-h-[36px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                db.syncConfig.mode === 'online'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
              ) : (
                <Cloud className="w-3.5 h-3.5 shrink-0" />
              )}
              Online
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Navigasi utama">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.heading}>
              <p className="px-3 mb-1.5 text-[11px] font-semibold text-slate-400 tracking-wide">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200/80 space-y-2.5">
          <PWAInstallButton />

          {/* Google Account & Cross-Device Cloud Sync Card */}
          {authUser ? (
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-2.5 space-y-2">
              <div className="flex items-center gap-2 min-w-0">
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
                        className="w-9 h-9 rounded-full object-cover border border-emerald-300 group-hover:border-emerald-500 transition-colors"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center group-hover:bg-emerald-900 transition-colors">
                        {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
                      </div>
                    )}
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-amber-400 group-hover:bg-amber-300 text-slate-950 ring-2 ring-emerald-50 flex items-center justify-center shadow-xs transition-colors">
                      <Camera className="w-2.5 h-2.5" />
                    </span>
                  </button>
                ) : authUser.photoURL || db.profile.photoDataUrl ? (
                  <img
                    src={authUser.photoURL || db.profile.photoDataUrl || undefined}
                    alt={authUser.displayName || authUser.email || 'Guru'}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-emerald-300 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-slate-900 truncate">
                    {authUser.email}
                  </p>
                  <p className="text-[10px] text-emerald-800 inline-flex items-center gap-1">
                    {cloudSyncStatus === 'syncing' ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin" /> Menyinkronkan...
                      </>
                    ) : cloudSyncStatus === 'offline' ? (
                      <>
                        <CloudOff className="w-3 h-3 text-amber-700" /> Offline · Lokal
                      </>
                    ) : cloudSyncStatus === 'error' ? (
                      <>
                        <CloudOff className="w-3 h-3 text-rose-700" /> Perlu Sinkron
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Cloud Tersinkron
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {onSyncCloud && (
                  <button
                    type="button"
                    onClick={onSyncCloud}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="min-h-[30px] px-2 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-100/70 text-[11px] font-semibold text-emerald-900 inline-flex items-center justify-center gap-1"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                    />
                    Sinkron
                  </button>
                )}
                {onSwitchAccount && (
                  <button
                    type="button"
                    onClick={onSwitchAccount}
                    className="min-h-[30px] px-2 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-800 text-[11px] font-semibold text-slate-700 inline-flex items-center justify-center gap-1"
                  >
                    <LogOut className="w-3 h-3" />
                    Ganti Akun
                  </button>
                )}
              </div>
              {(onOpenQrIntegration || onCopyLinkQue) && (
                <div className="pt-1.5 border-t border-emerald-200/70 space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {onOpenQrIntegration && (
                      <button
                        type="button"
                        onClick={onOpenQrIntegration}
                        className="min-h-[30px] px-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                        title="Scan QR Integrasi Data & Input SPP"
                      >
                        <Camera className="w-3 h-3 shrink-0" />
                        Scan QR
                      </button>
                    )}
                    {onCopyLinkQue && (
                      <button
                        type="button"
                        onClick={onCopyLinkQue}
                        className={`min-h-[30px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
                          linkCopied
                            ? 'bg-emerald-300 text-emerald-950'
                            : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                        }`}
                        title="Salin link Adm. Ngajar (LinkQue)"
                      >
                        {linkCopied ? (
                          <>
                            <Check className="w-3 h-3 shrink-0" />
                            Tersalin
                          </>
                        ) : (
                          <>
                            <Link2 className="w-3 h-3 shrink-0" />
                            LinkQue
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  {sppIntegration && onOpenSppViewer && (
                    <button
                      type="button"
                      onClick={onOpenSppViewer}
                      className="w-full min-h-[28px] px-2 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-100/70 text-[11px] font-semibold text-emerald-900 inline-flex items-center justify-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      Data &amp; Input SPP
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            offlineGuestMode &&
            onLoginGoogle && (
              <button
                type="button"
                onClick={onLoginGoogle}
                className="w-full min-h-[36px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Masuk Akun Google
              </button>
            )
          )}

          <button
            type="button"
            onClick={onOpenProfileModal}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-left transition-colors"
          >
            {db.profile.photoDataUrl ? (
              <img
                src={db.profile.photoDataUrl}
                alt={db.profile.fullName}
                className="w-8 h-8 rounded-lg object-cover border border-emerald-200 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                <UserCog className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">{db.profile.nickName}</p>
              <p className="text-[11px] text-slate-500 truncate">{db.profile.schoolName}</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0">
        {/* Compact Mobile Top App Bar (52px) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo
              logoDataUrl={db.branding.logoDataUrl}
              size="sm"
              onClick={() => onSelectTab('admin')}
              title="Buka Panel Admin"
            />
            <span className="text-sm font-bold text-slate-900 truncate">
              {activeTab === 'dashboard' ? db.branding.appName : PAGE_TITLES[activeTab]}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {authUser && onSyncCloud ? (
              <button
                type="button"
                onClick={onSyncCloud}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-emerald-800 hover:bg-emerald-50"
                title={`Akun: ${authUser.email} · Klik untuk sinkron cloud`}
                aria-label="Sinkronisasi Cloud Akun Google"
              >
                {cloudSyncStatus === 'syncing' ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : cloudSyncStatus === 'offline' ? (
                  <CloudOff className="w-4 h-4 text-amber-700" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
              </button>
            ) : (
              offlineGuestMode &&
              onLoginGoogle && (
                <button
                  type="button"
                  onClick={onLoginGoogle}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Masuk
                </button>
              )
            )}
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenProfileModal}
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 hover:bg-slate-100 overflow-hidden"
              aria-label="Biodata & Pengaturan Guru"
            >
              {db.profile.photoDataUrl ? (
                <img
                  src={db.profile.photoDataUrl}
                  alt={db.profile.fullName}
                  className="w-7 h-7 rounded-lg object-cover border border-emerald-200"
                />
              ) : authUser?.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || 'Guru'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-emerald-200"
                />
              ) : (
                <UserCog className="w-5 h-5" />
              )}
            </button>
          </div>
        </header>

        {/* Automatic Version Update Notification Banner */}
        {upgradedFrom && (
          <div className="bg-emerald-900 text-white px-4 py-2.5 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <DownloadCloud className="w-4 h-4 text-amber-300 shrink-0" />
              <span>
                Aplikasi otomatis diperbarui dari <strong>v{upgradedFrom}</strong> ke{' '}
                <strong>v{db.installedAppVersion}</strong> dan tercatat di Riwayat Versi.
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onDismissUpgrade();
                  onSelectTab('versions');
                }}
                className="underline font-medium text-amber-300 hover:text-amber-200 whitespace-nowrap"
              >
                Lihat Detail
              </button>
              <button
                type="button"
                onClick={onDismissUpgrade}
                className="text-emerald-200 hover:text-white"
              >
                Tutup
              </button>
            </div>
          </div>
        )}

        {/* Primary Content Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (60px) */}
      <nav
        aria-label="Navigasi bawah"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {MOBILE_BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.id === 'more' ? isMoreSection : activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-emerald-800' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
                <span className={`text-[10px] leading-tight ${active ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
};
