import React from 'react';
import {
  Bell,
  BookMarked,
  BookOpen,
  Calendar,
  Camera,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Cloud,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  GitCommitHorizontal,
  HardDriveDownload,
  HeartHandshake,
  Link2,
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
import { SppIntegrationConfig } from '../utils/sppIntegration';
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
  sppIntegration?: SppIntegrationConfig | null;
  linkCopied?: boolean;
  onOpenQrIntegration?: () => void;
  onCopyLinkQue?: () => void;
  onOpenSppViewer?: () => void;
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
  sppIntegration,
  linkCopied = false,
  onOpenQrIntegration,
  onCopyLinkQue,
  onOpenSppViewer,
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
        `Assalamualaikum ${db.profile.nickName}, suara pengingat Adm. Ngajar aktif dan siap digunakan.`,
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
                        alt={authUser.displayName || 'Guru'}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover border-2 border-emerald-300 group-hover:border-emerald-500 transition-colors"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-emerald-800 text-white flex items-center justify-center font-bold border-2 border-emerald-300 group-hover:bg-emerald-900 transition-colors">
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
                    alt={authUser.displayName || 'Guru'}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-emerald-200 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-emerald-800 text-white flex items-center justify-center font-bold shrink-0">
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
                      Aktifkan sinkronisasi Cloud serta fitur Scan QR Integrasi &amp; LinkQue (Data &amp; Input SPP)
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

          {authUser && (onOpenQrIntegration || onCopyLinkQue) && (
            <div className="px-4 py-3.5 space-y-2.5 bg-white">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    Integrasi Data &amp; Input SPP
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    {sppIntegration
                      ? sppIntegration.lastRosterSyncAt
                        ? `Terhubung ke ${sppIntegration.appName} · ${sppIntegration.syncedStudentsCount || 0} santri/siswa & ${sppIntegration.syncedClassesCount || 0} kelas siap dipakai di Absensi & Daftar Nilai.`
                        : `Terhubung ke ${sppIntegration.appName} · Sinkronkan nama santri/siswa & kelas untuk Absensi & Daftar Nilai.`
                      : 'Klik ikon kamera pada foto akun, Scan QR, atau salin LinkQue Adm. Ngajar untuk mengambil nama santri/siswa & kelas ke Absensi & Daftar Nilai.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onOpenQrIntegration && (
                    <button
                      type="button"
                      onClick={onOpenQrIntegration}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Scan QR Integrasi
                    </button>
                  )}
                  {onCopyLinkQue && (
                    <button
                      type="button"
                      onClick={onCopyLinkQue}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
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
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka SPP
                    </button>
                  )}
                </div>
              </div>

              {sppIntegration?.lastRosterSyncAt && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('attendance')}
                    className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-[11px] font-semibold"
                  >
                    Buka Absensi Kelas
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('grades')}
                    className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-semibold"
                  >
                    Buka Daftar Nilai
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
