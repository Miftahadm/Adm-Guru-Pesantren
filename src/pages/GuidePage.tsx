import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  ListOrdered,
  MousePointerClick,
  Home,
  Globe,
  Calendar,
  BookMarked,
  Users,
  CheckSquare,
  Award,
  BookOpen,
  FileSpreadsheet,
  CalendarDays,
  HeartHandshake,
  Printer,
  Radio,
  Layers,
  ExternalLink,
} from 'lucide-react';
import { AppDatabase, NavTab } from '../types';
import {
  playGuideTransitionTone,
  speakIndonesianWithCallback,
  stopSpeech,
} from '../utils/audioAlarm';

interface GuidePageProps {
  db: AppDatabase;
  onNavigate: (tab: NavTab) => void;
  onOpenProfile?: () => void;
}

export type GuidePlayMode = 'sequential' | 'selective';

export interface GuideStepItem {
  stepNumber: number;
  title: string;
  detail: string;
  badge: string;
}

export interface GuideChapter {
  id: string;
  order: number;
  title: string;
  shortTitle: string;
  category: 'Utama' | 'Akademik & KBM' | 'Laporan & Otomasi';
  targetTab: NavTab;
  openProfileModal?: boolean;
  durationSec: number;
  accentColor: string;
  iconName:
    | 'home'
    | 'globe'
    | 'calendar'
    | 'perangkat'
    | 'users'
    | 'attendance'
    | 'grades'
    | 'journal'
    | 'labu'
    | 'kalender'
    | 'konseling'
    | 'reports';
  summary: string;
  narrationScript: string;
  highlights: string[];
  steps: GuideStepItem[];
}

const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'beranda-biodata',
    order: 1,
    title: 'Beranda, Biodata & Foto Profil Guru',
    shortTitle: 'Beranda & Biodata',
    category: 'Utama',
    targetTab: 'dashboard',
    openProfileModal: true,
    durationSec: 12,
    accentColor: 'from-emerald-600 to-teal-700',
    iconName: 'home',
    summary:
      'Pusat kendali harian guru dengan tampilan Logo Pesantren di atas Foto Profil, ringkasan jadwal hari ini, serta pintasan cepat ke seluruh fitur.',
    narrationScript:
      'Bab satu: Beranda dan Biodata Guru. Di halaman Beranda, Anda dapat melihat ringkasan jadwal mengajar hari ini, pengumuman pesantren, serta tombol Biodata Guru untuk mengatur nama lengkap, gelar, sapaan suara alarm, dan mengunggah foto profil diri yang tampil rapi di bawah logo Trubus Iman.',
    highlights: [
      'Logo Trubus Iman otomatis tampil di atas Foto Profil Guru',
      'Pengaturan Nama Lengkap, NIP/NIY & Sapaan Alarm Suara',
      'Pintasan 1-Klik ke Bagikan APK Android & Seluruh Modul',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Buka Pengaturan Biodata & Lembaga',
        detail: 'Klik tombol "Biodata Guru" di kartu utama Beranda untuk mengisi identitas lengkap dan tahun ajaran.',
        badge: 'Identitas Guru',
      },
      {
        stepNumber: 2,
        title: 'Unggah Foto Data Diri Guru',
        detail: 'Pilih foto profil terbaik Anda; sistem otomatis merapikan ukuran gambar agar ringan dan tampil di bawah logo.',
        badge: 'Foto Profil',
      },
      {
        stepNumber: 3,
        title: 'Pantau Ringkasan KBM Harian',
        detail: 'Lihat jadwal aktif hari ini, status pengingat, dan akses cepat ke seluruh modul administrasi.',
        badge: 'Monitoring Harian',
      },
    ],
  },
  {
    id: 'mode-operasi-sync',
    order: 2,
    title: 'Mode Operasi: Offline Perangkat vs Online GitHub',
    shortTitle: 'Mode Offline & Online',
    category: 'Utama',
    targetTab: 'dashboard',
    durationSec: 12,
    accentColor: 'from-blue-600 to-indigo-700',
    iconName: 'globe',
    summary:
      'Bekerja 100% tanpa internet di kelas (Offline) atau klik Mode Online untuk menyinkronkan pembaruan seluruh fitur dan data pusat dari GitHub.',
    narrationScript:
      'Bab dua: Mode Operasi Offline dan Online. Aplikasi ini menyimpan seluruh data secara aman di perangkat Anda meski tanpa sinyal internet. Saat Anda mengeklik tombol Mode Online Sinkronisasi GitHub di Beranda, aplikasi otomatis memperbarui seluruh fitur, jadwal, jurnal, Labu, dan pengumuman terbaru.',
    highlights: [
      'Mode Offline: Data tersimpan aman di memori perangkat (IndexedDB)',
      'Klik Mode Online: Otomatis tarik & perbarui seluruh fitur terbaru',
      'Dilengkapi Cadangkan & Pulihkan JSON/ZIP kapan saja',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Gunakan Mode Offline Saat Mengajar',
        detail: 'Input absensi, nilai, dan jurnal di dalam kelas tanpa khawatir koneksi internet terputus.',
        badge: '100% Offline-First',
      },
      {
        stepNumber: 2,
        title: 'Klik Tombol "Online (Sinkronisasi GitHub)"',
        detail: 'Satu klik pada tombol Online di Beranda langsung menyinkronkan data dan pembaruan fitur aplikasi.',
        badge: 'Auto-Update',
      },
      {
        stepNumber: 3,
        title: 'Cek Status & Riwayat Pembaruan',
        detail: 'Waktu sinkronisasi terakhir dan versi data terbaru langsung tercatat secara transparan.',
        badge: 'Terverifikasi',
      },
    ],
  },
  {
    id: 'jadwal-alarm',
    order: 3,
    title: 'Jadwal Mengajar & Alarm Suara Otomatis',
    shortTitle: 'Jadwal & Alarm Suara',
    category: 'Akademik & KBM',
    targetTab: 'schedule',
    durationSec: 12,
    accentColor: 'from-teal-600 to-emerald-700',
    iconName: 'calendar',
    summary:
      'Kelola kelas, mata pelajaran, dan jam mengajar mingguan lengkap dengan pengingat alarm suara Bahasa Indonesia otomatis sebelum kelas dimulai.',
    narrationScript:
      'Bab tiga: Jadwal Mengajar dan Alarm Suara. Tambahkan daftar kelas beserta mata pelajaran yang diampu, lalu susun jadwal mingguan dari Senin hingga Ahad. Aplikasi akan membunyikan bel dan menyapa nama Anda dengan suara Bahasa Indonesia beberapa menit sebelum jam mengajar dimulai.',
    highlights: [
      'Alarm suara Bahasa Indonesia menyapa nama panggilan guru',
      'Pengaturan pengingat 5, 10, atau 15 menit sebelum masuk kelas',
      'Terhubung otomatis dengan Jurnal Mengajar & Terusan Otomatis',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Atur Daftar Kelas & Mata Pelajaran',
        detail: 'Buat kelas (misal Kelas 7A, KMI 1) dan daftarkan mata pelajaran yang Anda ajarkan.',
        badge: 'Master Kelas',
      },
      {
        stepNumber: 2,
        title: 'Input Jam Mengajar Mingguan',
        detail: 'Tentukan hari, jam ke, waktu mulai-selesai, serta aktifkan pengingat alarm untuk tiap sesi.',
        badge: 'Jadwal KBM',
      },
      {
        stepNumber: 3,
        title: 'Uji & Dengarkan Sapaan Alarm Suara',
        detail: 'Klik tombol Uji Alarm Suara untuk memastikan volume dan kecepatan bicara sudah pas.',
        badge: 'Voice TTS',
      },
    ],
  },
  {
    id: 'perangkat-ajar',
    order: 4,
    title: 'Generator Perangkat Ajar (Prota, Promes & RPP 1 Hal)',
    shortTitle: 'Prota, Promes & RPP',
    category: 'Akademik & KBM',
    targetTab: 'perangkat',
    durationSec: 12,
    accentColor: 'from-violet-600 to-purple-700',
    iconName: 'perangkat',
    summary:
      'Susun Program Tahunan (Prota), Program Semester (Promes), dan Modul Ajar/RPP 1 Halaman yang materinya otomatis menjadi saran di Jurnal Mengajar.',
    narrationScript:
      'Bab empat: Generator Perangkat Ajar. Anda dapat menyusun Program Tahunan, Program Semester, dan Modul Ajar atau RPP Satu Halaman dengan cepat. Setiap topik materi yang disimpan di Perangkat Ajar akan otomatis muncul sebagai pilihan materi siap pakai saat Anda mengisi Jurnal Mengajar.',
    highlights: [
      'Template cepat Prota, Promes, dan Modul Ajar / RPP 1 Halaman',
      'Topik materi otomatis terhubung ke saran input Jurnal Mengajar',
      'Cetak langsung ke dokumen PDF resmi atau tabel Excel',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Pilih Jenis Dokumen (Prota / Promes / Modul RPP)',
        detail: 'Isi kompetensi, materi pokok, alokasi JP, tujuan pembelajaran, dan langkah kegiatan.',
        badge: 'Perencanaan',
      },
      {
        stepNumber: 2,
        title: 'Gunakan Materi Otomatis di Jurnal',
        detail: 'Saat mengisi Jurnal Mengajar, pilih topik dari Perangkat Ajar tanpa perlu mengetik ulang.',
        badge: 'Integrasi Jurnal',
      },
      {
        stepNumber: 3,
        title: 'Ekspor PDF RPP 1 Halaman & Excel',
        detail: 'Unduh dokumen perangkat ajar lengkap dengan blok pengesahan Kepala Madrasah dan Guru.',
        badge: 'Cetak Resmi',
      },
    ],
  },
  {
    id: 'data-santri',
    order: 5,
    title: 'Data Santri / Siswa & Impor Massal',
    shortTitle: 'Data Santri / Siswa',
    category: 'Akademik & KBM',
    targetTab: 'students',
    durationSec: 11,
    accentColor: 'from-cyan-600 to-blue-700',
    iconName: 'users',
    summary:
      'Kelola database santri per kelas lengkap dengan NIS dan jenis kelamin (L/P) yang otomatis menghitung jumlah murid di Labu dan Absensi.',
    narrationScript:
      'Bab lima: Data Santri dan Siswa. Masukkan data santri satu per satu atau tempel daftar nama santri sekaligus secara massal. Jumlah santri laki-laki dan perempuan per kelas akan dihitung secara otomatis untuk tabel Absensi, Daftar Nilai, dan Laporan Bulanan Labu.',
    highlights: [
      'Input satuan atau tambah massal banyak santri sekaligus',
      'Rekap jumlah santri Laki-laki (L) & Perempuan (P) otomatis',
      'Tersinkron langsung ke Absensi, Nilai, Konseling & Labu',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Pilih Kelas & Tambah Santri',
        detail: 'Gunakan fitur Tambah Massal untuk menyalin daftar nama santri dari file sekolah dengan cepat.',
        badge: 'Input Cepat',
      },
      {
        stepNumber: 2,
        title: 'Verifikasi NIS & Jenis Kelamin (L/P)',
        detail: 'Pastikan data L/P sesuai agar perhitungan kolom murid di Labu akurat.',
        badge: 'Akurasi Data',
      },
      {
        stepNumber: 3,
        title: 'Kelola Perpindahan atau Pembaruan',
        detail: 'Edit atau cari nama santri lintas kelas dalam hitungan detik.',
        badge: 'Manajemen Kelas',
      },
    ],
  },
  {
    id: 'absensi-santri',
    order: 6,
    title: 'Absensi Santri Harian & Per Mata Pelajaran',
    shortTitle: 'Absensi Santri (H/S/I/A)',
    category: 'Akademik & KBM',
    targetTab: 'attendance',
    durationSec: 12,
    accentColor: 'from-emerald-600 to-green-700',
    iconName: 'attendance',
    summary:
      'Catat kehadiran santri (Hadir, Sakit, Izin, Alpa) dengan tombol "Hadir Semua" 1-klik dan sinkronkan langsung ke rekap ketidakhadiran Labu.',
    narrationScript:
      'Bab enam: Absensi Santri. Pilih kelas, mata pelajaran, dan tanggal, lalu tekan Hadir Semua untuk mempercepat pencatatan, dan cukup ubah santri yang Sakit, Izin, atau Alpa. Data ketidakhadiran santri ini juga dapat ditarik otomatis ke Jurnal dan Laporan Bulanan Labu.',
    highlights: [
      'Tombol 1-Klik "Set Hadir Semua" menghemat waktu di kelas',
      'Status H (Hadir), S (Sakit), I (Izin), A (Alpa) + catatan',
      'Rekap persentase kehadiran otomatis per bulan & semester',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Pilih Kelas, Mapel & Tanggal KBM',
        detail: 'Sistem menampilkan daftar seluruh santri di kelas tersebut secara instan.',
        badge: 'Siap Absen',
      },
      {
        stepNumber: 2,
        title: 'Tandai Status H / S / I / A',
        detail: 'Klik tombol status warna-warni untuk setiap santri dan tambahkan keterangan bila perlu.',
        badge: '1-Klik Status',
      },
      {
        stepNumber: 3,
        title: 'Simpan & Lihat Persentase Kehadiran',
        detail: 'Data tersimpan otomatis dan siap dicetak di Pusat Laporan atau disinkronkan ke Labu.',
        badge: 'Terekap Otomatis',
      },
    ],
  },
  {
    id: 'daftar-nilai-kkm',
    order: 7,
    title: 'Daftar Nilai, Analisis KKM & Rapor Bayangan PDF',
    shortTitle: 'Nilai, KKM & Rapor',
    category: 'Akademik & KBM',
    targetTab: 'grades',
    durationSec: 13,
    accentColor: 'from-amber-600 to-orange-700',
    iconName: 'grades',
    summary:
      'Input nilai Tugas, UH, PTS, dan PAS dengan perhitungan rata-rata otomatis, analisis ketuntasan KKM (Remedial/Pengayaan), serta cetak Rapor Bayangan.',
    narrationScript:
      'Bab tujuh: Daftar Nilai dan Analisis KKM. Masukkan nilai Tugas, Ulangan Harian, PTS, dan PAS. Aplikasi otomatis menghitung nilai akhir, predikat A sampai D, memisahkan santri yang Tuntas Pengayaan atau Belum Tuntas Remedial sesuai standar KKM, serta mencetak Kartu Rapor Bayangan PDF per santri.',
    highlights: [
      'Hitung otomatis Rata-rata, Predikat (A/B/C/D) & Peringkat',
      'Analisis KKM interaktif: Daftar Santri Remedial vs Pengayaan',
      'Cetak Kartu Rapor Bayangan PDF individual maupun kolektif',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Atur Bobot / Standar KKM & Input Nilai',
        detail: 'Ketik nilai Tugas 1-3, UH 1-2, PTS, dan PAS langsung pada tabel interaktif.',
        badge: 'Tabel Nilai',
      },
      {
        stepNumber: 2,
        title: 'Buka Panel Analisis Ketuntasan KKM',
        detail: 'Lihat jumlah santri yang lulus KKM dan daftar santri yang membutuhkan program Remedial.',
        badge: 'Analisis KKM',
      },
      {
        stepNumber: 3,
        title: 'Cetak Rapor Bayangan Santri (PDF)',
        detail: 'Unduh kartu laporan capaian akademik santri siap bagikan ke wali santri.',
        badge: 'Rapor Bayangan',
      },
    ],
  },
  {
    id: 'jurnal-mengajar',
    order: 8,
    title: 'Jurnal Mengajar, Impor Excel & Terusan Otomatis',
    shortTitle: 'Jurnal & Terusan Otomatis',
    category: 'Laporan & Otomasi',
    targetTab: 'journal',
    durationSec: 14,
    accentColor: 'from-emerald-700 to-teal-800',
    iconName: 'journal',
    summary:
      'Catat kegiatan mengajar KBM & Non-KBM, impor file Excel jurnal, atau gunakan Terusan Otomatis untuk men-generate jurnal sebulan penuh dalam 1 klik.',
    narrationScript:
      'Bab delapan: Jurnal Mengajar dan Terusan Otomatis. Anda dapat mencatat jurnal harian, memilih materi dari Perangkat Ajar, mengimpor file Excel jurnal yang sudah ada, atau menggunakan fitur Terusan Otomatis untuk mengisi jurnal satu bulan penuh berdasarkan Jadwal Mengajar dengan melewati hari libur Kalender Akademik.',
    highlights: [
      'Sinkronisasi 2 Arah: Setiap perubahan Jurnal otomatis mengupdate Labu',
      'Terusan Otomatis 1 Bulan Penuh (otomatis melewati hari libur)',
      'Impor file Excel/CSV & Preview PDF resmi ber-Kop Pesantren',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Input Jurnal atau Pilih Materi dari RPP',
        detail: 'Catat tanggal, kelas, jam ke, materi, serta kehadiran guru dan siswa.',
        badge: 'Input & Saran RPP',
      },
      {
        stepNumber: 2,
        title: 'Gunakan "Terusan Otomatis" / Impor Excel',
        detail: 'Generate kegiatan mengajar sebulan penuh dari Jadwal Mengajar hanya dalam satu klik.',
        badge: 'Otomasi Bulan',
      },
      {
        stepNumber: 3,
        title: 'Preview & Cetak PDF / Excel Ber-Kop',
        detail: 'Lihat tampilan dokumen sebelum dicetak lengkap dengan kop surat dan tanda tangan.',
        badge: 'Siap Cetak',
      },
    ],
  },
  {
    id: 'labu-sinkron',
    order: 9,
    title: 'Labu (Laporan Bulanan) & Sinkronisasi 2 Arah',
    shortTitle: 'Labu (Laporan Bulanan)',
    category: 'Laporan & Otomasi',
    targetTab: 'labu',
    durationSec: 14,
    accentColor: 'from-teal-700 to-cyan-800',
    iconName: 'labu',
    summary:
      'Format resmi Laporan Bulanan (LABU) yang terhubung 2 arah secara real-time dengan Jurnal Mengajar, Absensi, Data Santri, dan Tugas Tambahan.',
    narrationScript:
      'Bab sembilan: Laporan Bulanan atau Labu. Labu dirancang persis mengikuti format standar laporan bulanan pesantren. Setiap kali Anda menambah, mengubah, atau menghapus data di Jurnal Mengajar, tabel Labu pada bulan tersebut otomatis ikut berubah secara real-time, lengkap dengan rekap jam mengajar dan tugas tambahan.',
    highlights: [
      'Otomatis terupdate real-time setiap ada perubahan di Jurnal Mengajar',
      'Hitung otomatis jumlah murid L/P, absen guru, absen siswa & total JP',
      'Ekspor Excel & PDF persis format resmi LABU Pesantren Trubus Iman',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Pilih Bulan & Tahun Laporan Labu',
        detail: 'Data Labu langsung terisi otomatis dari Jurnal Mengajar dan Jadwal pada bulan tersebut.',
        badge: 'Auto-Sync Jurnal',
      },
      {
        stepNumber: 2,
        title: 'Periksa Tugas Tambahan & Rekap Absensi',
        detail: 'Jam tugas tambahan non-KBM dan ketidakhadiran siswa/guru terakumulasi secara presisi.',
        badge: 'Rekap Presisi',
      },
      {
        stepNumber: 3,
        title: 'Preview & Unduh PDF / Excel Format LABU',
        detail: 'Cetak halaman Labu lengkap dengan Kop Pesantren dan blok tanda tangan resmi.',
        badge: 'Standar Resmi',
      },
    ],
  },
  {
    id: 'kalender-akademik',
    order: 10,
    title: 'Kalender Akademik & Hari Libur Pesantren',
    shortTitle: 'Kalender Akademik',
    category: 'Laporan & Otomasi',
    targetTab: 'kalender',
    durationSec: 11,
    accentColor: 'from-indigo-600 to-blue-700',
    iconName: 'kalender',
    summary:
      'Atur tanggal libur nasional, libur pesantren, dan pekan ujian agar fitur Terusan Otomatis Jurnal melewati tanggal-tanggal libur secara cerdas.',
    narrationScript:
      'Bab sepuluh: Kalender Akademik dan Hari Libur Pesantren. Daftarkan agenda pesantren, ujian semester, maupun hari libur. Tanggal yang ditandai sebagai hari libur akan otomatis dilewati saat Anda menjalankan fitur Terusan Otomatis di Jurnal Mengajar.',
    highlights: [
      'Tandai Hari Libur Nasional, Libur Pesantren, Ujian & Agenda',
      'Terintegrasi langsung dengan filter libur Terusan Otomatis Jurnal',
      'Dilengkapi preset agenda akademik pesantren siap pakai',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Tambah Agenda atau Rentang Hari Libur',
        detail: 'Masukkan tanggal mulai dan selesai beserta kategori agenda akademik.',
        badge: 'Jadwal Libur',
      },
      {
        stepNumber: 2,
        title: 'Aktifkan Opsi "Lewati di Terusan Jurnal"',
        detail: 'Pastikan jurnal otomatis tidak terbuat pada tanggal merah atau libur pesantren.',
        badge: 'Filter Cerdas',
      },
      {
        stepNumber: 3,
        title: 'Pantau Timeline Akademik Tahunan',
        detail: 'Lihat seluruh agenda penting semester berjalan dalam satu tampilan rapi.',
        badge: 'Kalender Terpadu',
      },
    ],
  },
  {
    id: 'buku-konseling-wa',
    order: 11,
    title: 'Buku Konseling, Adab, Prestasi & WA Wali Santri',
    shortTitle: 'Konseling & WA Wali',
    category: 'Akademik & KBM',
    targetTab: 'konseling',
    durationSec: 12,
    accentColor: 'from-rose-600 to-pink-700',
    iconName: 'konseling',
    summary:
      'Catat pembinaan adab, capaian tahfidz, prestasi, atau pelanggaran santri dengan sistem poin dan tombol kirim laporan WhatsApp ke Wali Santri.',
    narrationScript:
      'Bab sebelas: Buku Konseling, Adab, Prestasi, dan Tahfidz. Catat perkembangan akhlak, hafalan tahfidz, prestasi, maupun pembinaan santri. Tersedia tombol Kirim WhatsApp Satu Klik untuk menyampaikan laporan pembinaan yang santun dan terformat rapi langsung ke nomor orang tua atau wali santri.',
    highlights: [
      'Kategori Adab, Tahfidz, Prestasi, Pembinaan & Pelanggaran',
      'Rekap skor poin kebaikan dan riwayat pembinaan per santri',
      '1-Klik Kirim Laporan WhatsApp otomatis ke Orang Tua / Wali Santri',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Pilih Santri & Kategori Catatan',
        detail: 'Tentukan apakah catatan berupa Prestasi, Tahfidz, Adab, atau Pembinaan/Pelanggaran.',
        badge: 'Rekam Jejak',
      },
      {
        stepNumber: 2,
        title: 'Isi Deskripsi, Tindak Lanjut & Nomor WA Wali',
        detail: 'Tuliskan kronologi singkat serta solusi pembinaan yang telah dilakukan guru.',
        badge: 'Pembinaan',
      },
      {
        stepNumber: 3,
        title: 'Klik "Kirim WA Wali" atau Cetak PDF',
        detail: 'Pesan laporan resmi berformat sopan siap dikirimkan ke WhatsApp wali santri.',
        badge: 'Komunikasi Wali',
      },
    ],
  },
  {
    id: 'portofolio-ttd-digital',
    order: 12,
    title: 'Kop, TTD/Stempel Digital & Bundel Portofolio 1-Klik',
    shortTitle: 'TTD Digital & Portofolio',
    category: 'Laporan & Otomasi',
    targetTab: 'reports',
    durationSec: 14,
    accentColor: 'from-slate-800 to-emerald-800',
    iconName: 'reports',
    summary:
      'Unggah gambar tanda tangan digital & stempel transparan, lalu cetak Bundel Portofolio Administrasi Guru Lengkap (8 Bagian PDF / 8 Sheet Excel) dalam 1 klik.',
    narrationScript:
      'Bab dua belas: Tanda Tangan Digital dan Cetak Bundel Portofolio Lengkap. Di Pengaturan Kop dan Format Halaman, Anda dapat mengunggah gambar tanda tangan Guru, Kepala Madrasah, Pengawas, serta Stempel transparan. Kemudian di Pusat Laporan, cukup satu klik untuk mengunduh Bundel Portofolio Administrasi Guru Lengkap delapan bagian siap supervisi dan akreditasi.',
    highlights: [
      'Unggah Tanda Tangan Digital (Guru, Kepala, Pengawas) & Stempel',
      '1-Klik Bundel Portofolio PDF Lengkap (Sampul + 8 Dokumen Resmi)',
      '1-Klik Workbook Excel Lengkap (8 Sheet Administrasi Terpadu)',
    ],
    steps: [
      {
        stepNumber: 1,
        title: 'Atur Kop Surat, TTD Digital & Stempel',
        detail: 'Unggah PNG transparan tanda tangan dan stempel di menu Pengaturan Kop & Format.',
        badge: 'Legalisasi Digital',
      },
      {
        stepNumber: 2,
        title: 'Pilih Ukuran Kertas A4 / F4 & Orientasi',
        detail: 'Sesuaikan ukuran kertas cetak dan tampilkan Preview dokumen sebelum diunduh.',
        badge: 'A4 & F4 Resmi',
      },
      {
        stepNumber: 3,
        title: 'Klik "Unduh Bundel Portofolio Lengkap"',
        detail: 'Dapatkan 1 file PDF atau Excel berisi seluruh 8 dokumen administrasi guru sekaligus!',
        badge: '1-Klik 8 Dokumen',
      },
    ],
  },
];

function renderChapterIcon(iconName: GuideChapter['iconName'], className = 'w-5 h-5') {
  switch (iconName) {
    case 'home':
      return <Home className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'perangkat':
      return <BookMarked className={className} />;
    case 'users':
      return <Users className={className} />;
    case 'attendance':
      return <CheckSquare className={className} />;
    case 'grades':
      return <Award className={className} />;
    case 'journal':
      return <BookOpen className={className} />;
    case 'labu':
      return <FileSpreadsheet className={className} />;
    case 'kalender':
      return <CalendarDays className={className} />;
    case 'konseling':
      return <HeartHandshake className={className} />;
    case 'reports':
      return <Printer className={className} />;
  }
}

export const GuidePage: React.FC<GuidePageProps> = ({
  db,
  onNavigate,
  onOpenProfile,
}) => {
  const [playMode, setPlayMode] = useState<GuidePlayMode>('sequential');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(true);
  const [voiceRate, setVoiceRate] = useState<number>(db.profile.voiceRate || 1.0);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0);
  const [categoryFilter, setCategoryFilter] = useState<string>('Semua');
  const [completedIds, setCompletedIds] = useState<string[]>([]);

  const speechDoneRef = useRef<boolean>(false);
  const playModeRef = useRef<GuidePlayMode>(playMode);
  const activeIndexRef = useRef<number>(activeIndex);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const voiceEnabledRef = useRef<boolean>(voiceEnabled);

  playModeRef.current = playMode;
  activeIndexRef.current = activeIndex;
  isPlayingRef.current = isPlaying;
  voiceEnabledRef.current = voiceEnabled;

  const currentChapter = GUIDE_CHAPTERS[activeIndex] || GUIDE_CHAPTERS[0];
  const teacherGreetingName =
    db.profile.nickName?.trim() || db.profile.fullName?.trim() || 'Ustadz Miftah';

  const markChapterCompleted = useCallback((chapterId: string) => {
    setCompletedIds((prev) => (prev.includes(chapterId) ? prev : [...prev, chapterId]));
  }, []);

  const advanceOrFinishChapter = useCallback(() => {
    const idx = activeIndexRef.current;
    const chap = GUIDE_CHAPTERS[idx];
    if (chap) {
      markChapterCompleted(chap.id);
    }

    if (playModeRef.current === 'sequential') {
      if (idx < GUIDE_CHAPTERS.length - 1) {
        const nextIdx = idx + 1;
        setActiveIndex(nextIdx);
        setProgressPct(0);
        setActiveStepIdx(0);
      } else {
        // Finished all 12 chapters
        setIsPlaying(false);
        setProgressPct(100);
        stopSpeech();
      }
    } else {
      // Selective mode: stop after playing the chosen chapter
      setIsPlaying(false);
      setProgressPct(100);
      stopSpeech();
    }
  }, [markChapterCompleted]);

  // Trigger audio chime & TTS whenever a chapter starts playing
  useEffect(() => {
    if (!isPlaying) {
      stopSpeech();
      return;
    }

    speechDoneRef.current = false;
    const chapter = GUIDE_CHAPTERS[activeIndex];
    if (!chapter) return;

    if (voiceEnabled) {
      playGuideTransitionTone(db.profile.alarmVolume ?? 0.6);
      const introPrefix =
        activeIndex === 0 && playMode === 'sequential'
          ? `Assalamualaikum ${teacherGreetingName}. Selamat datang di panduan audio visual aplikasi Administrasi Guru Pesantren Trubus Iman. `
          : '';
      const started = speakIndonesianWithCallback(
        `${introPrefix}${chapter.narrationScript}`,
        {
          volume: db.profile.alarmVolume ?? 0.95,
          rate: voiceRate,
          onEnd: () => {
            speechDoneRef.current = true;
          },
          onError: () => {
            speechDoneRef.current = true;
          },
        }
      );
      if (!started) {
        speechDoneRef.current = true;
      }
    } else {
      speechDoneRef.current = true;
    }

    return () => {
      stopSpeech();
    };
  }, [
    isPlaying,
    activeIndex,
    voiceEnabled,
    voiceRate,
    playMode,
    teacherGreetingName,
    db.profile.alarmVolume,
  ]);

  // Smooth visual animation timer that drives step highlights and chapter completion
  useEffect(() => {
    if (!isPlaying) return;

    const chapter = GUIDE_CHAPTERS[activeIndex];
    const totalMs = (chapter?.durationSec || 12) * 1000;
    const tickMs = 120;
    const increment = (tickMs / totalMs) * 100;

    const timer = window.setInterval(() => {
      setProgressPct((prev) => {
        const next = Math.min(100, prev + increment);

        // Update highlighted step (0, 1, 2) smoothly based on progress
        if (next < 34) {
          setActiveStepIdx(0);
        } else if (next < 68) {
          setActiveStepIdx(1);
        } else {
          setActiveStepIdx(2);
        }

        // If visual progress reaches 100%, check if TTS finished (or wait up to a tiny buffer)
        if (next >= 100) {
          const synthSpeaking =
            typeof window !== 'undefined' &&
            'speechSynthesis' in window &&
            window.speechSynthesis.speaking;

          if (!voiceEnabledRef.current || speechDoneRef.current || !synthSpeaking) {
            window.clearInterval(timer);
            window.setTimeout(() => {
              if (isPlayingRef.current) {
                advanceOrFinishChapter();
              }
            }, 450);
          }
        }
        return next;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [isPlaying, activeIndex, advanceOrFinishChapter]);

  // Clean up speech on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const handleStartSequentialFromBeginning = () => {
    stopSpeech();
    setPlayMode('sequential');
    setActiveIndex(0);
    setProgressPct(0);
    setActiveStepIdx(0);
    setIsPlaying(true);
  };

  const handleSelectChapter = (index: number, autoStart = true) => {
    stopSpeech();
    setActiveIndex(index);
    setProgressPct(0);
    setActiveStepIdx(0);
    if (autoStart) {
      setIsPlaying(true);
    }
  };

  const handleTogglePlayPause = () => {
    if (isPlaying) {
      setIsPlaying(false);
      stopSpeech();
    } else {
      if (progressPct >= 100) {
        setProgressPct(0);
        setActiveStepIdx(0);
      }
      setIsPlaying(true);
    }
  };

  const handlePrevChapter = () => {
    stopSpeech();
    const prevIdx = activeIndex > 0 ? activeIndex - 1 : GUIDE_CHAPTERS.length - 1;
    setActiveIndex(prevIdx);
    setProgressPct(0);
    setActiveStepIdx(0);
  };

  const handleNextChapter = () => {
    stopSpeech();
    const nextIdx = activeIndex < GUIDE_CHAPTERS.length - 1 ? activeIndex + 1 : 0;
    setActiveIndex(nextIdx);
    setProgressPct(0);
    setActiveStepIdx(0);
  };

  const handleReplayCurrent = () => {
    stopSpeech();
    setProgressPct(0);
    setActiveStepIdx(0);
    setIsPlaying(true);
  };

  const handleOpenTargetFeature = (chapter: GuideChapter) => {
    stopSpeech();
    setIsPlaying(false);
    onNavigate(chapter.targetTab);
    if (chapter.openProfileModal && onOpenProfile) {
      window.setTimeout(() => onOpenProfile(), 150);
    }
  };

  const filteredChapters =
    categoryFilter === 'Semua'
      ? GUIDE_CHAPTERS
      : GUIDE_CHAPTERS.filter((c) => c.category === categoryFilter);

  return (
    <div className="space-y-5 pb-8">
      {/* Top Banner & Mode Switcher */}
      <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white rounded-2xl p-5 shadow-lg border border-emerald-700/50">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-700/60 border border-emerald-500/40 text-emerald-100 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
              <span>Panduan Interaktif Audio-Visual Animatif (12 Fitur Utama)</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              Petunjuk Penggunaan Aplikasi & Penjelasan Fitur
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
              Dengarkan penjelasan suara Bahasa Indonesia disertai simulasi animasi langkah demi
              langkah. Anda dapat memutar penjelasan <strong>secara teratur berurutan (Bab 1–12)</strong>{' '}
              atau <strong>memilih langsung topik fitur</strong> yang diinginkan.
            </p>
          </div>

          {/* 2 Mode Selector Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleStartSequentialFromBeginning}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition shadow-md ${
                playMode === 'sequential'
                  ? 'bg-amber-400 text-slate-900 hover:bg-amber-300 ring-2 ring-amber-200'
                  : 'bg-emerald-950/60 text-emerald-100 hover:bg-emerald-950 border border-emerald-600/50'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
              <span>Putar Teratur Semua Fitur (1–12)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayMode('selective');
              }}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
                playMode === 'selective'
                  ? 'bg-white text-emerald-900 shadow-md ring-2 ring-emerald-200'
                  : 'bg-emerald-950/60 text-emerald-100 hover:bg-emerald-950 border border-emerald-600/50'
              }`}
            >
              <MousePointerClick className="w-4 h-4" />
              <span>Mode Pilih Penjelasan Fitur</span>
            </button>
          </div>
        </div>

        {/* Overall Sequence Timeline Mini Dots */}
        <div className="mt-4 pt-3 border-t border-emerald-700/60 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {GUIDE_CHAPTERS.map((chap, idx) => {
              const isCurrent = idx === activeIndex;
              const isDone = completedIds.includes(chap.id);
              return (
                <button
                  key={chap.id}
                  type="button"
                  onClick={() => handleSelectChapter(idx, true)}
                  title={`${chap.order}. ${chap.title}`}
                  className={`h-7 px-2.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                    isCurrent
                      ? 'bg-amber-400 text-slate-950 shadow scale-105'
                      : isDone
                        ? 'bg-emerald-600/80 text-white hover:bg-emerald-500'
                        : 'bg-emerald-950/60 text-emerald-200/80 hover:bg-emerald-800/80'
                  }`}
                >
                  <span>{chap.order}</span>
                  <span className="hidden xl:inline max-w-[90px] truncate">
                    {chap.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-emerald-200 font-medium flex items-center gap-2">
            <span>
              Mode Aktif:{' '}
              <strong className="text-amber-300">
                {playMode === 'sequential'
                  ? 'Putar Berurutan Otomatis'
                  : 'Pilihan Topik Fitur'}
              </strong>
            </span>
            <span>•</span>
            <span>
              Selesai: <strong>{completedIds.length}/12 Bab</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Main Audio-Visual Animated Stage */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Stage Header & Audio Controller Bar */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm">
              {currentChapter.order}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-400">
                  {currentChapter.category}
                </span>
                {isPlaying && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-300 text-[10px] font-bold">
                    <Radio className="w-3 h-3 animate-ping" />
                    SEDANG DIPUTAR
                  </span>
                )}
              </div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                {currentChapter.title}
              </h3>
            </div>
          </div>

          {/* Playback Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            <button
              type="button"
              onClick={handlePrevChapter}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Bab Sebelumnya"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleTogglePlayPause}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold text-xs sm:text-sm transition shadow ${
                isPlaying
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>Jeda</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{progressPct > 0 && progressPct < 100 ? 'Lanjutkan' : 'Putar Penjelasan'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleNextChapter}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Bab Berikutnya"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleReplayCurrent}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Ulangi Bab Ini"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <div className="h-5 w-px bg-slate-700 mx-1 hidden sm:block" />

            {/* Voice Mute/Unmute Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !voiceEnabled;
                setVoiceEnabled(next);
                if (!next) stopSpeech();
              }}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${
                voiceEnabled
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
              title={voiceEnabled ? 'Suara Narator Aktif' : 'Suara Narator Dimatikan'}
            >
              {voiceEnabled ? (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span className="hidden md:inline">Suara Aktif</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4" />
                  <span className="hidden md:inline">Tanpa Suara</span>
                </>
              )}
            </button>

            {/* Voice Speed Selector */}
            <select
              value={voiceRate}
              onChange={(e) => setVoiceRate(Number(e.target.value))}
              className="bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold rounded-xl px-2.5 py-2 focus:outline-none focus:border-emerald-500"
              title="Kecepatan Suara Narator"
            >
              <option value={0.9}>0.9x Santai</option>
              <option value={1.0}>1.0x Normal</option>
              <option value={1.15}>1.15x Cepat</option>
            </select>
          </div>
        </div>

        {/* Chapter Progress Bar */}
        <div className="h-2 bg-slate-200 w-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 via-teal-500 to-amber-400 transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Animated Stage Content Grid */}
        <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left 7 Cols: Visual Animated Demonstration Canvas */}
          <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 text-white p-5 border border-slate-800 shadow-inner relative overflow-hidden">
            {/* Top Animated Status & Soundwave Visualizer */}
            <div className="flex items-center justify-between gap-3 z-10">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-10 h-10 rounded-xl bg-gradient-to-br ${currentChapter.accentColor} flex items-center justify-center shadow-md`}
                >
                  {renderChapterIcon(currentChapter.iconName, 'w-5 h-5 text-white')}
                </div>
                <div>
                  <span className="text-[11px] text-emerald-300 font-semibold block">
                    Simulasi Visual Interaktif • Bab {currentChapter.order} dari 12
                  </span>
                  <h4 className="text-sm sm:text-base font-bold text-white">
                    {currentChapter.shortTitle}
                  </h4>
                </div>
              </div>

              {/* Animated Audio Equalizer Bars */}
              <div className="flex items-center gap-2 bg-slate-950/70 border border-slate-700/70 px-3 py-1.5 rounded-xl">
                <div className="flex items-end gap-1 h-4">
                  {[0, 1, 2, 3, 4].map((bar) => (
                    <span
                      key={bar}
                      className={`w-1 rounded-full transition-all duration-150 ${
                        isPlaying && voiceEnabled
                          ? 'bg-emerald-400 animate-bounce'
                          : 'bg-slate-600 h-1.5'
                      }`}
                      style={{
                        height:
                          isPlaying && voiceEnabled
                            ? `${8 + ((bar * 7 + Math.round(progressPct)) % 10)}px`
                            : '6px',
                        animationDelay: `${bar * 120}ms`,
                      }}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-semibold text-emerald-200">
                  {isPlaying
                    ? voiceEnabled
                      ? 'Narasi Suara Aktif'
                      : 'Animasi Berjalan'
                    : 'Siap Diputar'}
                </span>
              </div>
            </div>

            {/* Center Dynamic Visual Mockup Card showing the active Step Animation */}
            <div className="my-5 z-10 bg-slate-950/65 border border-emerald-500/30 rounded-2xl p-4 sm:p-5 backdrop-blur-sm transition-all duration-300">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5" />
                  Langkah {currentChapter.steps[activeStepIdx]?.stepNumber || 1}:{' '}
                  {currentChapter.steps[activeStepIdx]?.badge}
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {Math.round(progressPct)}%
                </span>
              </div>

              <h5 className="text-base sm:text-lg font-bold text-amber-300 mb-1.5 transition-all">
                {currentChapter.steps[activeStepIdx]?.title}
              </h5>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed mb-4">
                {currentChapter.steps[activeStepIdx]?.detail}
              </p>

              {/* Animated Visual Feature Highlights Chips */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-slate-800">
                {currentChapter.highlights.map((hl, idx) => {
                  const isHighlighted = idx === activeStepIdx;
                  return (
                    <div
                      key={idx}
                      className={`p-2.5 rounded-xl border text-xs transition-all duration-300 flex items-start gap-2 ${
                        isHighlighted
                          ? 'bg-emerald-600/30 border-emerald-400 text-white shadow-md scale-[1.02]'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300'
                      }`}
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          isHighlighted ? 'text-amber-300 animate-pulse' : 'text-emerald-500'
                        }`}
                      />
                      <span className="leading-snug font-medium">{hl}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Narrator Subtitle Box & Direct Open Feature Action */}
            <div className="z-10 space-y-3">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5">
                <div className="flex items-center justify-between text-[11px] text-emerald-400 font-bold uppercase tracking-wider mb-1">
                  <span>Teks Narasi Audio-Visual (Subtitel Bahasa Indonesia)</span>
                  <span>Sapaan: {teacherGreetingName}</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed italic">
                  "{currentChapter.narrationScript}"
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-300">
                  Ingin langsung mencoba fitur <strong>{currentChapter.shortTitle}</strong>?
                </span>
                <button
                  type="button"
                  onClick={() => handleOpenTargetFeature(currentChapter)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs sm:text-sm transition shadow-md"
                >
                  <span>Buka & Praktikkan Fitur Ini</span>
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Step-by-Step Interactive Breakdown for Current Chapter */}
          <div className="lg:col-span-5 flex flex-col justify-between bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Alur Penggunaan (3 Langkah Mudah)
                </span>
                <span className="text-xs text-slate-500">
                  Klik langkah untuk melihat detail
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mb-4 leading-relaxed">
                {currentChapter.summary}
              </p>

              <div className="space-y-3">
                {currentChapter.steps.map((st, idx) => {
                  const isStepActive = idx === activeStepIdx;
                  return (
                    <button
                      key={st.stepNumber}
                      type="button"
                      onClick={() => {
                        setActiveStepIdx(idx);
                        setProgressPct(idx === 0 ? 15 : idx === 1 ? 50 : 85);
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all duration-200 flex items-start gap-3 ${
                        isStepActive
                          ? 'bg-white border-emerald-600 shadow-md ring-2 ring-emerald-500/20'
                          : 'bg-white/70 border-slate-200 hover:border-emerald-300'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs shrink-0 transition ${
                          isStepActive
                            ? 'bg-emerald-600 text-white shadow'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {st.stepNumber}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold text-slate-900">
                            {st.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                              isStepActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {st.badge}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          {st.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Navigation Footer inside Right Panel */}
            <div className="mt-5 pt-4 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handlePrevChapter}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 transition"
              >
                ← Bab Sebelumnya
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextIdx =
                    activeIndex < GUIDE_CHAPTERS.length - 1 ? activeIndex + 1 : 0;
                  handleSelectChapter(nextIdx, true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition shadow-sm"
              >
                <span>Putar Bab Berikutnya</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Topic Picker Grid (Pilihan Penjelasan Fitur yang Dipilih) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-emerald-700" />
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                Daftar Pilihan Penjelasan Fitur (Klik Topik untuk Memutar)
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih salah satu kartu fitur di bawah ini untuk langsung mendengarkan penjelasan suara
              dan melihat animasi penggunaannya.
            </p>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {['Semua', 'Utama', 'Akademik & KBM', 'Laporan & Otomasi'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  categoryFilter === cat
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* 12 Feature Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredChapters.map((chapter) => {
            const realIndex = GUIDE_CHAPTERS.findIndex((c) => c.id === chapter.id);
            const isSelected = realIndex === activeIndex;
            const isCompleted = completedIds.includes(chapter.id);

            return (
              <div
                key={chapter.id}
                className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50/60 shadow-md ring-2 ring-emerald-500/20'
                    : 'border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-xl bg-gradient-to-br ${chapter.accentColor} text-white flex items-center justify-center shadow-sm shrink-0`}
                      >
                        {renderChapterIcon(chapter.iconName, 'w-4 h-4')}
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                          Bab {chapter.order} • {chapter.category}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900 leading-snug">
                          {chapter.title}
                        </h4>
                      </div>
                    </div>

                    {isCompleted && (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0"
                        title="Sudah dipelajari"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Selesai
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                    {chapter.summary}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode('selective');
                      handleSelectChapter(realIndex, true);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      isSelected && isPlaying
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>
                      {isSelected && isPlaying ? 'Sedang Diputar...' : 'Putar Penjelasan'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenTargetFeature(chapter)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold transition"
                  >
                    <span>Buka Fitur</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
