import React from 'react';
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
  GitCommitHorizontal,
  HardDriveDownload,
  HeartHandshake,
  LogIn,
  LogOut,
  PlayCircle,
  RefreshCw,
  Shield,
  Sparkles,
  UserCog,
  Users,
  Volume2,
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
  const sections = [
    {
      heading: 'Panduan & Tutorial Aplikasi',
      items: [
        {
          id: 'guide' as NavTab,
          title: 'Petunjuk Penggunaan Aplikasi (Audio-Visual Animatif)',
          desc: 'Penjelasan suara & animasi singkat semua fitur secara teratur maupun pilihan topik fitur',
          icon: PlayCircle,
        },
      ],
    },
    {
      heading: 'Mengajar & Perangkat Kurikulum',
      items: [
        {
          id: 'perangkat' as NavTab,
          title: 'Perangkat Ajar (Prota, Promes & Modul Ajar / RPP)',
          desc: 'Generator RPP 1 Halaman & topik materi tersinkron ke Jurnal Mengajar',
          icon: BookMarked,
        },
        {
          id: 'banksoal' as NavTab,
          title: 'Bank Soal, Kisi-Kisi & Kartu Soal Ujian (C1–C6 HOTS)',
          desc: `${(db.questionBank || []).length} butir soal (UH/PTS/PAS) · Tarik 1-Klik dari RPP & cetak Kartu Soal PDF`,
          icon: FileCheck2,
        },
        {
          id: 'journal' as NavTab,
          title: 'Jurnal Mengajar & Lampiran Foto Bukti Kegiatan',
          desc: 'Kalender jurnal, Lampiran Foto Bukti KBM, Kop, TTD Digital, Terusan & PDF/Excel',
          icon: BookOpen,
        },
        {
          id: 'labu' as NavTab,
          title: 'Labu (Laporan Bulanan)',
          desc: 'Wajib mengajar, murid L/P, presentasi guru/siswa, Terusan & Kop',
          icon: ClipboardList,
        },
        {
          id: 'kalender' as NavTab,
          title: 'Kaldik Pondok (Impor PDF / Excel · Rujukan Semua Data)',
          desc: 'Impor dari PDF/Excel, edit/tambah/hapus sebagian atau menyeluruh & rujukan Terusan Jurnal',
          icon: Calendar,
        },
        {
          id: 'students' as NavTab,
          title: 'Data Santri / Siswa',
          desc: 'Kelola daftar santri per kelas & impor dari Excel',
          icon: Users,
        },
      ],
    },
    {
      heading: 'Pembinaan Santri & Di Luar Mengajar',
      items: [
        {
          id: 'konseling' as NavTab,
          title: 'Buku Konseling, Adab, Prestasi & Tahfidz Santri',
          desc: 'Catatan poin prestasi/tahfidz/adab & kirim laporan 1-klik ke WA Wali Santri',
          icon: HeartHandshake,
        },
        {
          id: 'extracurricular' as NavTab,
          title: 'Ekstrakurikuler & Les',
          desc: 'Absensi anggota dan jurnal kegiatan ekskul/halaqah',
          icon: Sparkles,
        },
        {
          id: 'reminders' as NavTab,
          title: 'Catatan & Pengingat',
          desc: 'Pengingat sekali, harian, atau mingguan',
          icon: Bell,
        },
      ],
    },
    {
      heading: 'Supervisi, Arsip SK & Portofolio Resmi',
      items: [
        {
          id: 'supervisi' as NavTab,
          title: 'Supervisi PKG Mandiri (10 Komponen) & Arsip SK / Sertifikat Guru',
          desc: `${(db.teacherArchives || []).length} dokumen SK/Sertifikat · Skor kesiapan supervisi akademik & cetak instrumen PKG`,
          icon: ClipboardCheck,
        },
        {
          id: 'reports' as NavTab,
          title: 'Rekap & Cetak Bundel Portofolio Lengkap (1-Klik · 11 Bagian)',
          desc: 'Unduh Bundel Portofolio 11 Bagian PDF / Excel Multi-Sheet siap supervisi',
          icon: FileSpreadsheet,
        },
        {
          id: 'backup' as NavTab,
          title: 'Cadangan, Pulihkan & Sinkronisasi 2 Arah (HP ↔ Laptop)',
          desc: 'Simpan file .agti.json, Pengingat Auto-Backup & Push 2 Arah langsung ke GitHub',
          icon: HardDriveDownload,
        },
      ],
    },
    {
      heading: 'Aplikasi & Admin',
      items: [
        {
          id: 'admin' as NavTab,
          title: 'Panel Admin (Password 2011)',
          desc: 'Edit gambar Logo Aplikasi, Thumbnail Online & Kop Surat',
          icon: Shield,
        },
        {
          id: 'versions' as NavTab,
          title: 'Riwayat Versi & Pembaruan Otomatis',
          desc: `Versi aktif v${db.installedAppVersion} · Catatan perubahan dari masa ke masa`,
          icon: GitCommitHorizontal,
        },
      ],
    },
  ];

  const handleTestSound = () => {
    playAlarmChime(db.profile.alarmVolume);
    window.setTimeout(() => {
      speakIndonesian(
        `Assalamualaikum ${db.profile.nickName}, suara pengingat Adm Guru Pesantren Trubus Iman aktif dan siap digunakan.`,
        db.profile.alarmVolume,
        db.profile.voiceRate
      );
    }, 550);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Menu Lainnya</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {db.branding.appName} · v{db.installedAppVersion}
          </p>
        </div>
        <PWAInstallButton compact />
      </div>

      {/* Featured Interactive Audio-Visual Tutorial Card */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white p-4 sm:p-5 shadow-md border border-emerald-700/60">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0 shadow">
              <PlayCircle className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-700/70 border border-emerald-500/40 text-amber-300 text-[11px] font-bold">
                <Sparkles className="w-3 h-3" />
                <span>Fitur Audio-Visual Animatif</span>
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
                Petunjuk Penggunaan Aplikasi &amp; Penjelasan Semua Fitur
              </h2>
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                Dilengkapi narasi suara Bahasa Indonesia dan animasi langkah penggunaan. Bisa diputar{' '}
                <strong>secara teratur berurutan (Bab 1–12)</strong> atau{' '}
                <strong>pilih langsung penjelasan fitur</strong> yang diinginkan.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('guide')}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm transition shadow shrink-0"
          >
            <PlayCircle className="w-4 h-4" />
            <span>Buka Panduan Audio-Visual</span>
          </button>
        </div>
      </div>

      {sections.map((section) => (
        <div key={section.heading} className="space-y-2">
          <h2 className="text-xs font-semibold text-slate-500 px-1">{section.heading}</h2>
          <div className="rounded-2xl bg-white border border-slate-200/90 divide-y divide-slate-100 overflow-hidden">
            {section.items.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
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
      ))}

      {/* Quick Settings Actions */}
      <div className="space-y-2">
        <h2 className="text-xs font-semibold text-slate-500 px-1">Pengaturan Perangkat</h2>
        <div className="rounded-2xl bg-white border border-slate-200/90 divide-y divide-slate-100 overflow-hidden">
          <button
            type="button"
            onClick={onOpenProfile}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left"
          >
            <div className="flex items-center gap-3.5">
              {db.profile.photoDataUrl ? (
                <img
                  src={db.profile.photoDataUrl}
                  alt={db.profile.fullName}
                  className="w-10 h-10 rounded-xl object-cover border border-emerald-200 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <UserCog className="w-5 h-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-slate-900">Pengaturan Biodata &amp; Kelas</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {db.profile.fullName} · {db.classes.length} kelas diampu
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleTestSound}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-800 flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">Uji Suara Pengingat</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tes nada bel &amp; suara Bahasa Indonesia di perangkat ini
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>

          {authUser ? (
            <div className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50/40">
              <div className="flex items-center gap-3.5 min-w-0">
                {authUser.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={authUser.displayName || 'Guru'}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-emerald-200 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-emerald-800 text-white flex items-center justify-center font-bold shrink-0">
                    {(authUser.displayName || authUser.email || 'G')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    Akun Google: {authUser.email}
                  </p>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    {cloudSyncStatus === 'syncing'
                      ? 'Sedang menyinkronkan ke Cloud...'
                      : cloudSyncStatus === 'offline'
                        ? 'Sedang Offline · Perubahan disimpan lokal & akan tersinkron otomatis saat online'
                        : 'Data otomatis tersinkron lintas HP, Tablet & Laptop'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onSyncCloud && (
                  <button
                    type="button"
                    onClick={onSyncCloud}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="min-h-[36px] px-3 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-50 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5"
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
                    className="min-h-[36px] px-3 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar / Ganti Akun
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
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-emerald-950">
                      Masuk / Daftar dengan Akun Google
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Aktifkan sinkronisasi Cloud agar data guru bisa dibuka di perangkat manapun
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0">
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
