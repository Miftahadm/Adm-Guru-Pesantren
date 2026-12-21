import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  FileCheck2,
  FileSpreadsheet,
  HardDriveDownload,
  HeartHandshake,
  LogIn,
  LogOut,
  PlayCircle,
  RefreshCw,
  Search,
  Sparkles,
  UserCog,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { AppDatabase, NavTab } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import { playAlarmChime, speakIndonesian } from '../utils/audioAlarm';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface MoreMenuPageProps {
  db: AppDatabase;
  onNavigate: (tab: NavTab) => void;
  onOpenProfile: () => void;
  authUser?: User | null;
  offlineGuestMode?: boolean;
  cloudSyncStatus?: CloudSyncState;
  onSyncCloud?: () => void;
  onSwitchAccount?: () => void;
  onLoginGoogle?: () => void;
}

export const MoreMenuPage: React.FC<MoreMenuPageProps> = ({
  db,
  onNavigate,
  onOpenProfile,
  authUser,
  offlineGuestMode,
  cloudSyncStatus = 'idle',
  onSyncCloud,
  onSwitchAccount,
  onLoginGoogle,
}) => {
  const [search, setSearch] = useState('');

  const sections = useMemo(
    () => [
      {
        heading: 'Mengajar & Kurikulum',
        items: [
          {
            id: 'perangkat' as NavTab,
            title: 'Perangkat Ajar',
            desc: `${(db.perangkatAjar || []).length} dokumen Prota, Promes & RPP`,
            icon: BookMarked,
            keywords: 'modul rpp kurikulum silabus',
          },
          {
            id: 'banksoal' as NavTab,
            title: 'Bank Soal & Kisi-Kisi',
            desc: `${(db.questionBank || []).length} butir soal UH, PTS & PAS`,
            icon: FileCheck2,
            keywords: 'ujian hots kartu soal',
          },
          {
            id: 'journal' as NavTab,
            title: 'Jurnal Mengajar',
            desc: `${db.journals.length} catatan kegiatan & lampiran foto`,
            icon: BookOpen,
            keywords: 'agenda laporan harian',
          },
          {
            id: 'labu' as NavTab,
            title: 'Laporan Bulanan (Labu)',
            desc: `${(db.labuEntries || []).length} baris rekap bulanan`,
            icon: ClipboardList,
            keywords: 'rekap bulan impor terusan',
          },
          {
            id: 'kalender' as NavTab,
            title: 'Kaldik Pondok',
            desc: `${(db.academicCalendar || []).length} agenda kalender akademik`,
            icon: Calendar,
            keywords: 'libur ujian tanggal pdf excel',
          },
          {
            id: 'students' as NavTab,
            title: 'Data Santri',
            desc: `${db.students.length} santri di ${db.classes.length} kelas`,
            icon: Users,
            keywords: 'siswa nis bsi impor json excel',
          },
        ],
      },
      {
        heading: 'Pembinaan & Kegiatan',
        items: [
          {
            id: 'konseling' as NavTab,
            title: 'Konseling, Adab & Tahfidz',
            desc: `${(db.counselingRecords || []).length} catatan poin & laporan WA wali`,
            icon: HeartHandshake,
            keywords: 'disiplin prestasi tahfidz',
          },
          {
            id: 'extracurricular' as NavTab,
            title: 'Ekskul & Les',
            desc: `${db.extracurriculars.length} program aktif`,
            icon: Sparkles,
            keywords: 'ekstrakurikuler halaqah',
          },
          {
            id: 'reminders' as NavTab,
            title: 'Catatan & Pengingat',
            desc: `${db.reminders.filter((r) => r.active).length} pengingat aktif`,
            icon: Bell,
            keywords: 'memo alarm tugas',
          },
        ],
      },
      {
        heading: 'Supervisi, Laporan & Data',
        items: [
          {
            id: 'supervisi' as NavTab,
            title: 'Supervisi PKG & Arsip SK',
            desc: `${(db.teacherArchives || []).length} arsip SK & sertifikat guru`,
            icon: ClipboardCheck,
            keywords: 'penilaian kinerja dokumen',
          },
          {
            id: 'reports' as NavTab,
            title: 'Rekap & Portofolio',
            desc: 'Cetak laporan resmi PDF & Excel',
            icon: FileSpreadsheet,
            keywords: 'ekspor bundel print',
          },
          {
            id: 'backup' as NavTab,
            title: 'Cadangan & Sync 2 Arah',
            desc: 'File cadangan & sinkronisasi GitHub',
            icon: HardDriveDownload,
            keywords: 'backup restore json',
          },
        ],
      },
      {
        heading: 'Panduan',
        items: [
          {
            id: 'guide' as NavTab,
            title: 'Petunjuk Penggunaan',
            desc: 'Penjelasan audio-visual setiap fitur aplikasi',
            icon: PlayCircle,
            keywords: 'tutorial suara bantuan',
          },
        ],
      },
    ],
    [db]
  );

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sections;
    return sections
      .map((sec) => ({
        ...sec,
        items: sec.items.filter((item) =>
          `${item.title} ${item.desc} ${item.keywords}`.toLowerCase().includes(q)
        ),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [search, sections]);

  const handleTestSound = () => {
    playAlarmChime(db.profile.alarmVolume);
    window.setTimeout(() => {
      speakIndonesian(
        `Assalamualaikum ${db.profile.nickName}, suara pengingat ${db.branding.appName} aktif dan siap digunakan.`,
        db.profile.alarmVolume,
        db.profile.voiceRate
      );
    }, 550);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Menu Lainnya</h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {db.branding.appName} · v{db.installedAppVersion}
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Quick Filter Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari fitur atau menu..."
          className="w-full min-h-[44px] rounded-xl bg-white border border-slate-200 pl-10 pr-10 text-sm focus:border-emerald-700 focus:outline-none"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-400 flex items-center justify-center absolute right-2 top-1/2 -translate-y-1/2"
            aria-label="Bersihkan pencarian"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {filteredSections.length === 0 ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">Menu tidak ditemukan</p>
          <p className="text-xs text-slate-500 mt-1">
            Coba kata kunci lain untuk menemukan fitur yang Anda cari.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredSections.map((section) => (
            <div key={section.heading} className="space-y-2">
              <h2 className="text-xs font-semibold text-slate-500 px-0.5">{section.heading}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      className="rounded-xl bg-white border border-slate-200/90 px-4 py-3.5 flex items-center justify-between gap-3 hover:border-emerald-300 text-left transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">{item.desc}</p>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Settings Actions */}
      <div className="space-y-2">
        <h2 className="text-xs font-semibold text-slate-500 px-0.5">Akun &amp; Perangkat</h2>
        <div className="rounded-2xl bg-white border border-slate-200/90 divide-y divide-slate-100 overflow-hidden">
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              {db.profile.photoDataUrl ? (
                <img
                  src={db.profile.photoDataUrl}
                  alt={db.profile.fullName}
                  className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <UserCog className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">Biodata &amp; Kelas</p>
                <p className="text-xs text-slate-500 truncate">
                  {db.profile.fullName} · {db.classes.length} kelas
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleTestSound}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
                <Volume2 className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Uji Suara Pengingat</p>
                <p className="text-xs text-slate-500">Tes nada bel &amp; suara Bahasa Indonesia</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
          </button>

          {authUser ? (
            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Guru'}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {authUser.email}
                  </p>
                  <p className="text-xs text-slate-500">
                    {cloudSyncStatus === 'syncing'
                      ? 'Menyinkronkan ke cloud...'
                      : cloudSyncStatus === 'offline'
                        ? 'Offline · disimpan di perangkat'
                        : 'Cloud tersinkron lintas perangkat'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onSyncCloud && (
                  <button
                    type="button"
                    onClick={onSyncCloud}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${cloudSyncStatus === 'syncing' ? 'animate-spin' : ''}`}
                    />
                    Sinkron
                  </button>
                )}
                {onSwitchAccount && (
                  <button
                    type="button"
                    onClick={onSwitchAccount}
                    className="min-h-[36px] px-3 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar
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
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-emerald-50/60 text-left"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                    <Cloud className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-emerald-950">
                      Masuk Akun Google
                    </p>
                    <p className="text-xs text-slate-500">Aktifkan sinkronisasi cloud</p>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0">
                  <LogIn className="w-3.5 h-3.5" />
                  Masuk
                </span>
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
};
