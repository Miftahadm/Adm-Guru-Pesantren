import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  CloudOff,
  DownloadCloud,
  FileCheck2,
  FileSpreadsheet,
  GitCommitHorizontal,
  HardDrive,
  HardDriveDownload,
  HeartHandshake,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  PlayCircle,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  UserCog,
  Users,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppDatabase, AppMode, NavTab } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import { UiThemeMode } from '../utils/uiTheme';
import { BrandLogo } from './BrandLogo';
import { CommandPalette } from './CommandPalette';
import { GlassyNavTabItem, GlassyNavTabs } from './GlassyNavTabs';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import { ThemeModeSwitcher } from './ThemeModeSwitcher';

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
  uiTheme: UiThemeMode;
  onChangeUiTheme: (mode: UiThemeMode) => void;
  children: React.ReactNode;
}

const PAGE_TITLES: Record<NavTab, string> = {
  dashboard: 'Beranda',
  schedule: 'Jadwal Mengajar',
  attendance: 'Absensi Santri',
  grades: 'Daftar Nilai',
  journal: 'Jurnal Mengajar',
  labu: 'Laporan Bulanan',
  perangkat: 'Perangkat Ajar',
  banksoal: 'Bank Soal & Kisi-Kisi',
  supervisi: 'Supervisi PKG & Arsip SK',
  kalender: 'Kaldik Pondok',
  konseling: 'Konseling & Adab',
  students: 'Data Santri',
  extracurricular: 'Ekskul & Les',
  reminders: 'Catatan & Pengingat',
  reports: 'Rekap & Portofolio',
  backup: 'Cadangan & Sync',
  admin: 'Panel Admin',
  versions: 'Riwayat Versi',
  guide: 'Petunjuk Penggunaan',
  more: 'Menu Lainnya',
};

const SIDEBAR_GROUPS: Array<{
  heading: string;
  items: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    heading: 'Mengajar',
    items: [
      { id: 'dashboard', label: 'Beranda', icon: Home },
      { id: 'schedule', label: 'Jadwal Mengajar', icon: CalendarDays },
      { id: 'attendance', label: 'Absensi Santri', icon: CheckSquare },
      { id: 'grades', label: 'Daftar Nilai', icon: Award },
      { id: 'journal', label: 'Jurnal Mengajar', icon: BookOpen },
      { id: 'students', label: 'Data Santri', icon: Users },
    ],
  },
  {
    heading: 'Kurikulum & Laporan',
    items: [
      { id: 'perangkat', label: 'Perangkat Ajar', icon: BookMarked },
      { id: 'banksoal', label: 'Bank Soal', icon: FileCheck2 },
      { id: 'labu', label: 'Laporan Bulanan', icon: ClipboardList },
      { id: 'kalender', label: 'Kaldik Pondok', icon: Calendar },
      { id: 'reports', label: 'Rekap & Portofolio', icon: FileSpreadsheet },
    ],
  },
  {
    heading: 'Pembinaan & Data',
    items: [
      { id: 'konseling', label: 'Konseling & Adab', icon: HeartHandshake },
      { id: 'extracurricular', label: 'Ekskul & Les', icon: Sparkles },
      { id: 'reminders', label: 'Pengingat', icon: Bell },
      { id: 'supervisi', label: 'Supervisi & SK', icon: ClipboardCheck },
      { id: 'backup', label: 'Cadangan & Sync', icon: HardDriveDownload },
    ],
  },
  {
    heading: 'Bantuan & Sistem',
    items: [
      { id: 'guide', label: 'Petunjuk Pakai', icon: PlayCircle },
      { id: 'admin', label: 'Panel Admin', icon: Shield },
      { id: 'versions', label: 'Riwayat Versi', icon: GitCommitHorizontal },
    ],
  },
];

const DESKTOP_GLASS_TABS: GlassyNavTabItem[] = [
  { id: 'dashboard', label: 'Beranda', icon: Home },
  { id: 'schedule', label: 'Jadwal', icon: CalendarDays },
  { id: 'attendance', label: 'Absensi', icon: CheckSquare },
  { id: 'grades', label: 'Nilai', icon: Award },
  { id: 'journal', label: 'Jurnal', icon: BookOpen },
  { id: 'students', label: 'Santri', icon: Users },
  { id: 'labu', label: 'LA.BU', icon: ClipboardList },
  { id: 'more', label: 'Lainnya', icon: LayoutGrid },
];

const MOBILE_BOTTOM_TABS: GlassyNavTabItem[] = [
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
  uiTheme,
  onChangeUiTheme,
  children,
}) => {
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const isDesktopMoreSection = ![
    'dashboard',
    'schedule',
    'attendance',
    'grades',
    'journal',
    'students',
    'labu',
  ].includes(activeTab);
  const desktopActiveTabId: NavTab = isDesktopMoreSection ? 'more' : activeTab;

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
  const mobileActiveTabId: NavTab = isMoreSection ? 'more' : activeTab;

  const syncLabel =
    cloudSyncStatus === 'syncing'
      ? 'Menyinkronkan'
      : cloudSyncStatus === 'offline'
        ? 'Offline'
        : cloudSyncStatus === 'error'
          ? 'Perlu Sync'
          : 'Tersinkron';

  return (
    <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B1120] glass:bg-transparent text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border-r border-slate-200/90 dark:border-slate-800 glass:border-white/75 z-30 transition-colors">
        <div className="h-14 px-4 border-b border-slate-200/80 dark:border-slate-800 glass:border-white/65 flex items-center gap-3 shrink-0">
          <BrandLogo
            logoDataUrl={db.branding.logoDataUrl}
            size="sm"
            onClick={() => onSelectTab('admin')}
            title="Buka Panel Admin"
          />
          <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
            {db.branding.appName}
          </span>
        </div>

        {/* Mode Switcher */}
        <div className="px-3 pt-3 pb-1 space-y-2">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 glass:bg-white/45 glass:border glass:border-white/65">
            <button
              type="button"
              onClick={() => onSelectMode('offline')}
              className={`min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                db.syncConfig.mode === 'offline'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-slate-100 glass:bg-white/85 glass:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <HardDrive className="w-3.5 h-3.5 shrink-0" />
              Offline
            </button>
            <button
              type="button"
              onClick={() => onSelectMode('online')}
              disabled={isSyncing}
              className={`min-h-[34px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                db.syncConfig.mode === 'online'
                  ? 'bg-emerald-800 text-white shadow-xs dark:bg-emerald-600'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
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

          <ThemeModeSwitcher
            value={uiTheme}
            onChange={onChangeUiTheme}
            variant="sidebar"
          />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Navigasi utama">
          {SIDEBAR_GROUPS.map((group) => (
            <div key={group.heading}>
              <p className="px-2.5 mb-1 text-[11px] font-semibold text-slate-400 dark:text-slate-500 glass:text-emerald-950/60">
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
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium transition-all duration-200 whitespace-nowrap ${
                        active
                          ? 'glass-nav-v5-sidebar-active text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white glass:text-slate-700 glass:hover:bg-white/60 glass:hover:text-slate-950 border border-transparent'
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

        <div className="p-3 border-t border-slate-200/80 dark:border-slate-800 glass:border-white/65 space-y-2 shrink-0">
          <PWAInstallButton />

          {authUser ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/50 border border-slate-200/80 dark:border-slate-700 glass:border-white/75">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {authUser.email}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  {cloudSyncStatus === 'syncing' ? (
                    <RefreshCw className="w-3 h-3 animate-spin text-emerald-700 dark:text-emerald-400" />
                  ) : cloudSyncStatus === 'offline' || cloudSyncStatus === 'error' ? (
                    <CloudOff className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
                  )}
                  <span>{syncLabel}</span>
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onSyncCloud && (
                  <button
                    type="button"
                    onClick={onSyncCloud}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="w-7 h-7 rounded-lg hover:bg-emerald-100 dark:hover:bg-slate-700 text-emerald-800 dark:text-emerald-400 flex items-center justify-center transition-colors"
                    title="Sinkronkan cloud"
                    aria-label="Sinkronkan cloud"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                    />
                  </button>
                )}
                {onSwitchAccount && (
                  <button
                    type="button"
                    onClick={onSwitchAccount}
                    className="w-7 h-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center transition-colors"
                    title="Ganti akun"
                    aria-label="Ganti akun"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            offlineGuestMode &&
            onLoginGoogle && (
              <button
                type="button"
                onClick={onLoginGoogle}
                className="w-full min-h-[36px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Masuk Akun Google
              </button>
            )
          )}

          <button
            type="button"
            onClick={onOpenProfileModal}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 glass:hover:bg-white/60 text-left transition-colors"
          >
            {db.profile.photoDataUrl ? (
              <img
                src={db.profile.photoDataUrl}
                alt={db.profile.fullName || 'Foto Profil Guru'}
                className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <UserCog className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {db.profile.nickName || db.profile.fullName || 'Isi Biodata Guru'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {db.profile.schoolName || 'Ketuk untuk lengkapi profil'}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Desktop Slim Top Bar (56px, single row) */}
        <header className="hidden lg:flex sticky top-0 z-20 h-14 bg-white/95 dark:bg-slate-900/90 glass:bg-white/58 glass:border-white/75 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800 px-6 items-center justify-between gap-6 transition-colors">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            {PAGE_TITLES[activeTab]}
          </p>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="w-full max-w-md h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200/70 dark:bg-slate-800 dark:hover:bg-slate-700/80 glass:bg-white/55 glass:hover:bg-white/75 glass:border glass:border-white/80 text-slate-500 dark:text-slate-400 glass:text-slate-600 text-xs flex items-center justify-between gap-2 transition-colors"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span>Cari menu, fitur, atau nama santri...</span>
            </span>
            <kbd className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">Ctrl+K</kbd>
          </button>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
              {db.syncConfig.mode === 'online' ? 'Online' : 'Offline'} · v{db.installedAppVersion}
            </span>
            <button
              type="button"
              onClick={() => onSelectTab('reports')}
              className="h-9 px-3.5 rounded-lg bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Rekap Resmi
            </button>
          </div>
        </header>

        {/* Compact Mobile Top App Bar (52px) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 dark:bg-slate-900/90 glass:bg-white/62 glass:border-white/75 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800 px-4 flex items-center justify-between gap-2 transition-colors">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo
              logoDataUrl={db.branding.logoDataUrl}
              size="sm"
              onClick={() => onSelectTab('admin')}
              title="Buka Panel Admin"
            />
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {activeTab === 'dashboard' ? db.branding.appName : PAGE_TITLES[activeTab]}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 glass:hover:bg-white/60"
              aria-label="Cari menu atau santri"
            >
              <Search className="w-4 h-4" />
            </button>
            {authUser && onSyncCloud ? (
              <button
                type="button"
                onClick={onSyncCloud}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-emerald-800 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800 glass:hover:bg-white/60"
                title={`Sinkron cloud (${syncLabel})`}
                aria-label="Sinkronisasi Cloud"
              >
                {cloudSyncStatus === 'syncing' ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : cloudSyncStatus === 'offline' || cloudSyncStatus === 'error' ? (
                  <CloudOff className="w-4 h-4 text-amber-700 dark:text-amber-400" />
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
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-800 dark:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap"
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
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 glass:hover:bg-white/60 overflow-hidden"
              aria-label="Biodata & Pengaturan Guru"
            >
              {db.profile.photoDataUrl ? (
                <img
                  src={db.profile.photoDataUrl}
                  alt={db.profile.fullName || 'Foto Profil Guru'}
                  className="w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : authUser?.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || 'Guru'}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <UserCog className="w-5 h-5" />
              )}
            </button>
          </div>
        </header>

        {/* Automatic Version Update Notification Banner */}
        {upgradedFrom && (
          <div className="bg-emerald-900 text-white px-4 py-2 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <DownloadCloud className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">
                Diperbarui dari <strong>v{upgradedFrom}</strong> ke{' '}
                <strong>v{db.installedAppVersion}</strong>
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
                Lihat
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

        {/* Desktop Floating Glassy Navigation Tabs V5 */}
        <div className="hidden lg:block sticky top-14 z-20 px-6 pt-3 pb-1 pointer-events-none print:hidden">
          <div className="max-w-6xl mx-auto flex justify-center">
            <div className="pointer-events-auto max-w-full">
              <GlassyNavTabs
                items={DESKTOP_GLASS_TABS}
                activeId={desktopActiveTabId}
                onSelect={onSelectTab}
                variant="desktop"
                ariaLabel="Navigasi tab utama"
              />
            </div>
          </div>
        </div>

        {/* Primary Content Container */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 pb-28 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Floating Glassy Navigation Tabs V5 Dock */}
      <GlassyNavTabs
        items={MOBILE_BOTTOM_TABS}
        activeId={mobileActiveTabId}
        onSelect={onSelectTab}
        variant="mobile"
        ariaLabel="Navigasi bawah"
      />

      <CommandPalette
        open={paletteOpen}
        db={db}
        onClose={() => setPaletteOpen(false)}
        onNavigate={onSelectTab}
        onOpenProfile={onOpenProfileModal}
        onSyncCloud={onSyncCloud}
        canSyncCloud={Boolean(authUser && onSyncCloud)}
        uiTheme={uiTheme}
        onChangeUiTheme={onChangeUiTheme}
      />

      <OfflineIndicator />
    </div>
  );
};
