import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
  History,
  RefreshCw,
} from 'lucide-react';
import {
  AppDatabase,
  DynamicGuideChapter,
  DynamicGuideStepItem,
  NavTab,
} from '../types';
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
export type GuideStepItem = DynamicGuideStepItem;
export type GuideChapter = DynamicGuideChapter;

function buildLiveGuideChapters(db: AppDatabase): DynamicGuideChapter[] {
  const appVersion = db.installedAppVersion || '2.0.0';
  const teacherFullName = db.profile.fullName?.trim() || 'Bapak/Ibu Guru';
  const teacherNick = db.profile.nickName?.trim() || db.profile.fullName?.trim() || 'Guru';
  const hasPhoto = Boolean(db.profile.photoDataUrl);
  const classesCount = db.classes.length;
  const studentsCount = db.students.length;
  const schedulesCount = db.schedules.length;
  const perangkatCount = (db.perangkatAjar || []).length;
  const journalsCount = db.journals.length;
  const labuCount = (db.labuEntries || []).length;
  const kaldikCount = (db.academicCalendar || []).length;
  const counselingCount = (db.counselingRecords || []).length;
  const announcementsCount = (db.announcements || []).length;
  const syncModeLabel =
    db.syncConfig.mode === 'online'
      ? 'Online (Sinkronisasi GitHub)'
      : 'Offline Perangkat';
  const latestRelease = db.versionHistory?.[0];
  const prevRelease = db.versionHistory?.[1];

  const baseChapters: DynamicGuideChapter[] = [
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
      summary: `Pusat kendali harian ${teacherFullName} dengan tampilan Logo Pesantren di atas Foto Profil (${
        hasPhoto ? 'Foto sudah terpasang' : 'siap unggah foto'
      }), ringkasan jadwal aktif (otomatis mengambil kegiatan Jurnal jika jadwal hari ini kosong) & Kaldik Pondok hari ini.`,
      narrationScript: `Bab satu: Beranda dan Biodata Guru. Saat ini profil aktif adalah ${teacherFullName} dengan sapaan ${teacherNick}. Di halaman Beranda, Anda dapat melihat jadwal mengajar aktif hari ini; dan bilamana belum ada jadwal aktif pada hari tersebut, sistem otomatis mengambil dan menampilkan data kegiatan Jurnal pada hari itu. Tersedia pula rujukan Kaldik Pondok serta tombol Biodata Guru untuk mengatur foto profil diri di bawah logo Trubus Iman.`,
      highlights: [
        'Logo Trubus Iman otomatis tampil di atas Foto Profil Guru',
        'Otomatis menampilkan kegiatan Jurnal jika jadwal aktif hari ini kosong',
        `Biodata aktif: ${teacherNick} (${classesCount} kelas, ${studentsCount} santri)`,
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Buka Pengaturan Biodata & Lembaga',
          detail:
            'Klik tombol "Biodata Guru" di kartu utama Beranda untuk mengisi identitas lengkap, gelar, NIP/NIY, dan tahun ajaran.',
          badge: 'Identitas Guru',
        },
        {
          stepNumber: 2,
          title: 'Unggah Foto Data Diri Guru',
          detail:
            'Pilih foto profil terbaik Anda; sistem otomatis merapikan ukuran gambar agar ringan dan tampil di bawah logo.',
          badge: hasPhoto ? 'Foto Terpasang' : 'Foto Profil',
        },
        {
          stepNumber: 3,
          title: 'Jadwal Aktif & Fallback Otomatis Jurnal Hari Ini',
          detail:
            'Jika jadwal aktif hari ini belum diatur, Beranda otomatis menampilkan kegiatan dari Jurnal Mengajar hari tersebut lengkap dengan tombol Uji Alarm Suara.',
          badge: 'Auto-Jurnal Harian',
        },
      ],
    },
    {
      id: 'mode-operasi-sync',
      order: 2,
      title: 'Mode Operasi: Offline vs Online (Update Tanpa Hapus Data)',
      shortTitle: 'Mode Offline & Online',
      category: 'Utama',
      targetTab: 'dashboard',
      durationSec: 13,
      accentColor: 'from-blue-600 to-indigo-700',
      iconName: 'globe',
      updatedInVersion: appVersion,
      summary: `Mode saat ini: ${syncModeLabel} (v${appVersion}). Bekerja 100% Offline di kelas atau klik Mode Online untuk memperbarui fitur & sistem dari GitHub tanpa menghapus data perangkat versi sebelumnya.`,
      narrationScript: `Bab dua: Mode Operasi Offline dan Online. Aplikasi versi ${appVersion} menyimpan seluruh data secara aman di memori perangkat Anda meski tanpa internet. Saat mengeklik tombol Mode Online Sinkronisasi GitHub di Beranda, sistem terlebih dahulu membuat cadangan pengaman internal lalu menggabungkan pembaruan fitur, panduan, dan pengumuman terbaru tanpa menghapus data yang sudah ada di perangkat versi sebelumnya.`,
      highlights: [
        'Snapshot Pengaman otomatis sebelum pembaruan Mode Online',
        'Update sistem & fitur mempertahankan 100% data versi sebelumnya',
        `Status saat ini: ${announcementsCount} pengumuman pusat tersinkron`,
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Gunakan Mode Offline Saat Mengajar',
          detail:
            'Input absensi, nilai, dan jurnal di dalam kelas tanpa khawatir koneksi internet terputus.',
          badge: '100% Offline-First',
        },
        {
          stepNumber: 2,
          title: 'Klik Tombol "Online (Sinkronisasi GitHub)"',
          detail:
            'Satu klik pada tombol Online di Beranda otomatis memperbarui sistem & fitur sambil menjaga seluruh data lama tetap utuh.',
          badge: 'Aman Tanpa Hapus Data',
        },
        {
          stepNumber: 3,
          title: 'Cek Versi & Pembaruan Otomatis Panduan',
          detail:
            'Setiap kali versi aplikasi terupdate, Riwayat Versi dan Petunjuk Audio-Visual ini ikut terupdate otomatis.',
          badge: `Aktif v${appVersion}`,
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
      summary: `Kelola ${classesCount} kelas dan ${schedulesCount} sesi jam mengajar mingguan lengkap dengan sapaan alarm suara Bahasa Indonesia serta deteksi agenda Kaldik Pondok hari ini.`,
      narrationScript: `Bab tiga: Jadwal Mengajar dan Alarm Suara. Saat ini tercatat ${schedulesCount} sesi jadwal di ${classesCount} kelas. Aplikasi akan membunyikan bel dan menyapa ${teacherNick} dengan suara Bahasa Indonesia sebelum jam mengajar dimulai, serta menampilkan penanda jika bertepatan dengan agenda atau hari libur Kaldik Pondok.`,
      highlights: [
        `Alarm suara menyapa ${teacherNick} dalam Bahasa Indonesia`,
        'Menampilkan penanda agenda / libur rujukan dari Kaldik Pondok',
        'Terhubung otomatis dengan Jurnal Mengajar & Terusan Otomatis',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Atur Daftar Kelas & Mata Pelajaran',
          detail:
            'Buat kelas (misal Kelas 7A, KMI 1) dan daftarkan mata pelajaran yang Anda ajarkan.',
          badge: `${classesCount} Kelas Aktif`,
        },
        {
          stepNumber: 2,
          title: 'Input Jam Mengajar Mingguan',
          detail:
            'Tentukan hari, jam ke, waktu mulai-selesai, serta aktifkan pengingat alarm untuk tiap sesi.',
          badge: `${schedulesCount} Sesi Jadwal`,
        },
        {
          stepNumber: 3,
          title: 'Uji & Dengarkan Sapaan Alarm Suara',
          detail:
            'Klik tombol Uji Alarm Suara untuk memastikan volume dan kecepatan bicara sudah pas.',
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
      summary: `Susun Program Tahunan, Program Semester, dan Modul Ajar/RPP 1 Halaman (${perangkatCount} item tersimpan) yang materinya otomatis menjadi saran siap pakai di Jurnal Mengajar.`,
      narrationScript: `Bab empat: Generator Perangkat Ajar. Saat ini terdapat ${perangkatCount} dokumen perangkat ajar tersimpan. Setiap topik materi yang disimpan pada Prota, Promes, maupun RPP Satu Halaman akan otomatis muncul sebagai pilihan materi siap pakai saat Anda mengisi Jurnal Mengajar.`,
      highlights: [
        `Tersimpan ${perangkatCount} item Prota, Promes & Modul RPP 1 Halaman`,
        'Topik materi otomatis terhubung ke saran input Jurnal Mengajar',
        'Cetak langsung ke dokumen PDF resmi atau tabel Excel',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Pilih Jenis Dokumen (Prota / Promes / Modul RPP)',
          detail:
            'Isi kompetensi, materi pokok, alokasi JP, tujuan pembelajaran, dan langkah kegiatan.',
          badge: 'Perencanaan',
        },
        {
          stepNumber: 2,
          title: 'Gunakan Materi Otomatis di Jurnal',
          detail:
            'Saat mengisi Jurnal Mengajar, pilih topik dari Perangkat Ajar tanpa perlu mengetik ulang.',
          badge: 'Integrasi Jurnal',
        },
        {
          stepNumber: 3,
          title: 'Ekspor PDF RPP 1 Halaman & Excel',
          detail:
            'Unduh dokumen perangkat ajar lengkap dengan blok pengesahan Kepala Madrasah dan Guru.',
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
      summary: `Kelola database santri (${studentsCount} santri aktif) per kelas lengkap dengan NIS dan jenis kelamin (L/P) yang otomatis menghitung jumlah murid di Labu dan Absensi.`,
      narrationScript: `Bab lima: Data Santri dan Siswa. Saat ini tercatat ${studentsCount} data santri di ${classesCount} kelas. Jumlah santri laki-laki dan perempuan per kelas dihitung secara otomatis untuk tabel Absensi, Daftar Nilai, Buku Konseling, dan Laporan Bulanan Labu.`,
      highlights: [
        `${studentsCount} santri terdata rapi dengan input satuan atau massal`,
        'Rekap jumlah santri Laki-laki (L) & Perempuan (P) otomatis',
        'Tersinkron langsung ke Absensi, Nilai, Konseling & Labu',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Pilih Kelas & Tambah Santri',
          detail:
            'Gunakan fitur Tambah Massal untuk menyalin daftar nama santri dari file sekolah dengan cepat.',
          badge: 'Input Cepat',
        },
        {
          stepNumber: 2,
          title: 'Verifikasi NIS & Jenis Kelamin (L/P)',
          detail:
            'Pastikan data L/P sesuai agar perhitungan kolom murid di Labu akurat.',
          badge: 'Akurasi Data',
        },
        {
          stepNumber: 3,
          title: 'Kelola Perpindahan atau Pembaruan',
          detail:
            'Edit atau cari nama santri lintas kelas dalam hitungan detik.',
          badge: 'Manajemen Kelas',
        },
      ],
    },
    {
      id: 'absensi-santri',
      order: 6,
      title: 'Absensi Santri Harian & Rujukan Kaldik Pondok',
      shortTitle: 'Absensi Santri (H/S/I/A)',
      category: 'Akademik & KBM',
      targetTab: 'attendance',
      durationSec: 12,
      accentColor: 'from-emerald-600 to-green-700',
      iconName: 'attendance',
      summary:
        'Catat kehadiran santri (Hadir, Sakit, Izin, Alpa) dengan tombol "Hadir Semua" 1-klik, dilengkapi pengingat otomatis jika tanggal dipilih bertepatan dengan hari libur/ujian Kaldik Pondok.',
      narrationScript:
        'Bab enam: Absensi Santri. Pilih kelas, mata pelajaran, dan tanggal, lalu tekan Hadir Semua untuk mempercepat pencatatan. Halaman Absensi juga menampilkan info otomatis apabila tanggal yang dipilih bertepatan dengan hari libur atau ujian di Kaldik Pondok, serta terhubung langsung ke rekap ketidakhadiran Labu.',
      highlights: [
        'Tombol 1-Klik "Set Hadir Semua" menghemat waktu di kelas',
        'Banner rujukan otomatis jika tanggal termasuk agenda Kaldik Pondok',
        'Rekap persentase kehadiran otomatis per bulan & semester',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Pilih Kelas, Mapel & Tanggal KBM',
          detail:
            'Sistem menampilkan daftar santri sekaligus memeriksa apakah tanggal tersebut ada agenda Kaldik Pondok.',
          badge: 'Siap Absen',
        },
        {
          stepNumber: 2,
          title: 'Tandai Status H / S / I / A',
          detail:
            'Klik tombol status warna-warni untuk setiap santri dan tambahkan keterangan bila perlu.',
          badge: '1-Klik Status',
        },
        {
          stepNumber: 3,
          title: 'Simpan & Lihat Persentase Kehadiran',
          detail:
            'Data tersimpan otomatis dan siap dicetak di Pusat Laporan atau disinkronkan ke Labu.',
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
        'Input nilai Tugas, UH, PTS, dan PAS dengan perhitungan rata-rata otomatis, analisis ketuntasan KKM (Remedial/Pengayaan), serta cetak Rapor Bayangan PDF.',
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
          detail:
            'Ketik nilai Tugas 1-3, UH 1-2, PTS, dan PAS langsung pada tabel interaktif.',
          badge: 'Tabel Nilai',
        },
        {
          stepNumber: 2,
          title: 'Buka Panel Analisis Ketuntasan KKM',
          detail:
            'Lihat jumlah santri yang lulus KKM dan daftar santri yang membutuhkan program Remedial.',
          badge: 'Analisis KKM',
        },
        {
          stepNumber: 3,
          title: 'Cetak Rapor Bayangan Santri (PDF)',
          detail:
            'Unduh kartu laporan capaian akademik santri siap bagikan ke wali santri.',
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
      summary: `Catat kegiatan KBM & Non-KBM (${journalsCount} entri jurnal tercatat), impor file Excel, atau gunakan Terusan Otomatis sebulan penuh yang otomatis melewati tanggal libur Kaldik Pondok.`,
      narrationScript: `Bab delapan: Jurnal Mengajar dan Terusan Otomatis. Saat ini tercatat ${journalsCount} entri jurnal. Anda dapat mengisi jurnal harian, menarik materi dari Perangkat Ajar, mengimpor file Excel, atau menjalankan Terusan Otomatis sebulan penuh yang secara cerdas melewati tanggal libur Kaldik Pondok sekaligus menyinkronkan Laporan Bulanan Labu.`,
      highlights: [
        'Sinkronisasi 2 Arah: Setiap perubahan Jurnal otomatis mengupdate Labu',
        'Terusan Otomatis 1 Bulan Penuh melewati hari libur Kaldik Pondok',
        'Impor file Excel/CSV & Preview PDF resmi ber-Kop Pesantren',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Input Jurnal atau Pilih Materi dari RPP',
          detail:
            'Catat tanggal, kelas, jam ke, materi, serta lihat catatan Kaldik Pondok pada tanggal tersebut.',
          badge: 'Input & Saran RPP',
        },
        {
          stepNumber: 2,
          title: 'Gunakan "Terusan Otomatis" / Impor Excel',
          detail:
            'Generate kegiatan mengajar sebulan penuh dari Jadwal Mengajar dengan melewati hari libur Kaldik.',
          badge: 'Otomasi Kaldik',
        },
        {
          stepNumber: 3,
          title: 'Preview & Cetak PDF / Excel Ber-Kop',
          detail:
            'Lihat tampilan dokumen sebelum dicetak lengkap dengan kop surat dan tanda tangan.',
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
      summary: `Format resmi Laporan Bulanan LABU (${labuCount} baris terekap) yang terhubung 2 arah secara real-time dengan Jurnal Mengajar, Absensi, Data Santri, Tugas Tambahan, dan ringkasan Kaldik Pondok bulan aktif.`,
      narrationScript: `Bab sembilan: Laporan Bulanan atau Labu. Saat ini terdapat ${labuCount} baris rekaman Labu. Setiap perubahan pada Jurnal Mengajar otomatis memperbarui tabel Labu secara real-time, lengkap dengan rekap jam mengajar, tugas tambahan, ketidakhadiran siswa, serta daftar agenda Kaldik Pondok pada bulan laporan tersebut.`,
      highlights: [
        'Otomatis terupdate real-time setiap ada perubahan di Jurnal Mengajar',
        'Hitung otomatis murid L/P, absen guru/siswa, JP & ringkasan Kaldik bulan aktif',
        'Ekspor Excel & PDF persis format resmi LABU Pesantren Trubus Iman',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Pilih Bulan & Tahun Laporan Labu',
          detail:
            'Data Labu beserta agenda Kaldik Pondok bulan berjalan langsung tampil otomatis.',
          badge: 'Auto-Sync Jurnal',
        },
        {
          stepNumber: 2,
          title: 'Periksa Tugas Tambahan & Rekap Absensi',
          detail:
            'Jam tugas tambahan non-KBM dan ketidakhadiran siswa/guru terakumulasi secara presisi.',
          badge: 'Rekap Presisi',
        },
        {
          stepNumber: 3,
          title: 'Preview & Unduh PDF / Excel Format LABU',
          detail:
            'Cetak halaman Labu lengkap dengan Kop Pesantren dan blok tanda tangan resmi.',
          badge: 'Standar Resmi',
        },
      ],
    },
    {
      id: 'kalender-akademik',
      order: 10,
      title: 'Kaldik Pondok (Impor PDF/Excel, Rujukan Global & Kelola Fleksibel)',
      shortTitle: 'Kaldik Pondok',
      category: 'Laporan & Otomasi',
      targetTab: 'kalender',
      durationSec: 14,
      accentColor: 'from-indigo-600 to-blue-700',
      iconName: 'kalender',
      updatedInVersion: appVersion,
      summary: `Impor Kaldik Pondok dari file PDF atau Excel (${kaldikCount} agenda aktif tersimpan) menjadi kalender rujukan seluruh data aplikasi. Mendukung edit, tambah, serta hapus sebagian terpilih maupun menyeluruh.`,
      narrationScript: `Bab sepuluh: Kaldik Pondok. Saat ini terdapat ${kaldikCount} agenda Kaldik Pondok aktif. Anda dapat mengimpor jadwal langsung dari file PDF atau Excel Kaldik Pondok Trubus Iman. Data ini menjadi rujukan di Beranda, Jadwal, Absensi, Jurnal, Terusan Otomatis, Labu, dan Bundel Portofolio, serta bebas diedit, ditambah, atau dihapus sebagian terpilih maupun menyeluruh.`,
      highlights: [
        `Impor PDF/Excel resmi (${kaldikCount} agenda Kaldik aktif tersimpan)`,
        'Kalender rujukan terpadu untuk Beranda, Jadwal, Absensi, Jurnal & Labu',
        'Bisa tambah, edit massal/satuan, hapus sebagian, atau hapus menyeluruh',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Impor PDF atau Excel Kaldik Pondok',
          detail:
            'Unggah PDF Kaldik Pondok, file Excel, atau muat langsung PDF Kaldik Ponpes Trubus Iman.',
          badge: 'Impor PDF/Excel',
        },
        {
          stepNumber: 2,
          title: 'Edit, Tambah, Hapus Sebagian atau Menyeluruh',
          detail:
            'Centang baris pilihan untuk ubah kategori atau hapus sebagian, maupun hapus menyeluruh dengan konfirmasi aman.',
          badge: 'CRUD Lengkap',
        },
        {
          stepNumber: 3,
          title: 'Rujukan Otomatis di Seluruh Fitur Aplikasi',
          detail:
            'Tanggal libur & ujian pondok otomatis muncul di Beranda, Jadwal, Absensi, Jurnal, dan Terusan Otomatis.',
          badge: 'Rujukan Global',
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
      summary: `Catat pembinaan adab, capaian tahfidz, prestasi, atau pelanggaran santri (${counselingCount} catatan tersimpan) dengan sistem poin dan tombol kirim laporan WhatsApp ke Wali Santri.`,
      narrationScript: `Bab sebelas: Buku Konseling, Adab, Prestasi, dan Tahfidz. Saat ini tercatat ${counselingCount} riwayat pembinaan. Tersedia tombol Kirim WhatsApp Satu Klik untuk menyampaikan laporan pembinaan yang santun dan terformat rapi langsung ke nomor orang tua atau wali santri.`,
      highlights: [
        'Kategori Adab, Tahfidz, Prestasi, Pembinaan & Pelanggaran',
        `Rekap skor poin kebaikan (${counselingCount} catatan tercatat)`,
        '1-Klik Kirim Laporan WhatsApp otomatis ke Orang Tua / Wali Santri',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Pilih Santri & Kategori Catatan',
          detail:
            'Tentukan apakah catatan berupa Prestasi, Tahfidz, Adab, atau Pembinaan/Pelanggaran.',
          badge: 'Rekam Jejak',
        },
        {
          stepNumber: 2,
          title: 'Isi Deskripsi, Tindak Lanjut & Nomor WA Wali',
          detail:
            'Tuliskan kronologi singkat serta solusi pembinaan yang telah dilakukan guru.',
          badge: 'Pembinaan',
        },
        {
          stepNumber: 3,
          title: 'Klik "Kirim WA Wali" atau Cetak PDF',
          detail:
            'Pesan laporan resmi berformat sopan siap dikirimkan ke WhatsApp wali santri.',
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
        'Unggah gambar tanda tangan digital & stempel transparan, lalu cetak Bundel Portofolio Administrasi Guru Lengkap (8 Bagian PDF / 9 Sheet Excel termasuk Kaldik Pondok) dalam 1 klik.',
      narrationScript:
        'Bab dua belas: Tanda Tangan Digital dan Cetak Bundel Portofolio Lengkap. Unggah tanda tangan Guru, Kepala Madrasah, Pengawas, dan Stempel transparan di Pengaturan Kop. Di Pusat Laporan, satu klik langsung mengunduh Bundel Portofolio Lengkap berisi delapan bagian PDF atau sembilan sheet Excel termasuk Kaldik Pondok siap supervisi dan akreditasi.',
      highlights: [
        'Unggah Tanda Tangan Digital (Guru, Kepala, Pengawas) & Stempel',
        '1-Klik Bundel Portofolio PDF Lengkap (Sampul + 8 Dokumen Resmi)',
        '1-Klik Workbook Excel Lengkap (9 Sheet termasuk Kaldik Pondok)',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Atur Kop Surat, TTD Digital & Stempel',
          detail:
            'Unggah PNG transparan tanda tangan dan stempel di menu Pengaturan Kop & Format.',
          badge: 'Legalisasi Digital',
        },
        {
          stepNumber: 2,
          title: 'Pilih Ukuran Kertas A4 / F4 & Orientasi',
          detail:
            'Sesuaikan ukuran kertas cetak dan tampilkan Preview dokumen sebelum diunduh.',
          badge: 'A4 & F4 Resmi',
        },
        {
          stepNumber: 3,
          title: 'Klik "Unduh Bundel Portofolio Lengkap (11 Bagian)"',
          detail:
            'Dapatkan 1 file PDF atau Excel berisi seluruh 11 dokumen administrasi guru sekaligus!',
          badge: '1-Klik Lengkap',
        },
      ],
    },
    {
      id: 'bank-soal-hots',
      order: 13,
      title: 'Bank Soal, Kisi-Kisi & Kartu Soal Ujian (C1–C6 HOTS)',
      shortTitle: 'Bank Soal & Kisi-Kisi',
      category: 'Akademik & KBM',
      targetTab: 'banksoal',
      durationSec: 13,
      accentColor: 'from-violet-700 to-indigo-800',
      iconName: 'banksoal',
      updatedInVersion: appVersion,
      summary: `Susun Kisi-Kisi Penulisan Soal, Kartu Soal Resmi, dan Naskah Ujian (UH/PTS/PAS) berstandar Taksonomi Bloom C1–C6 HOTS (${(db.questionBank || []).length} butir soal) yang terhubung 1-klik dari Perangkat Ajar.`,
      narrationScript: `Bab tiga belas: Bank Soal, Kisi-Kisi, dan Kartu Soal Ujian HOTS. Saat ini tersimpan ${(db.questionBank || []).length} butir soal ujian. Anda dapat menarik kompetensi dan materi dari Perangkat Ajar dalam satu klik untuk menyusun kisi-kisi, memilih level kognitif C1 hingga C6 HOTS, serta mencetak Tabel Kisi-Kisi, Kartu Soal Resmi, maupun Naskah Soal dan Kunci Jawaban PDF.`,
      highlights: [
        `1-Klik Tarik Kisi-Kisi dari Perangkat Ajar (${(db.questionBank || []).length} butir soal aktif)`,
        'Klasifikasi Level Kognitif Taksonomi Bloom (C1–C3 LOTS/MOTS & C4–C6 HOTS)',
        'Cetak PDF Kisi-Kisi, Kartu Soal Resmi & Naskah Soal + Kunci Jawaban',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Tarik Materi dari Perangkat Ajar atau Tambah Soal',
          detail:
            'Klik "Tarik 1-Klik dari Perangkat Ajar" untuk otomatis mengisi kompetensi dasar dan indikator soal.',
          badge: 'Integrasi RPP',
        },
        {
          stepNumber: 2,
          title: 'Tentukan Level Kognitif (C1–C6 HOTS) & Bentuk Soal',
          detail:
            'Pilih bentuk Pilihan Ganda atau Uraian beserta bobot skor dan kunci jawaban.',
          badge: 'Standar HOTS',
        },
        {
          stepNumber: 3,
          title: 'Cetak Tabel Kisi-Kisi, Kartu Soal & Naskah PDF',
          detail:
            'Beralih antar tab Tabel Kisi-Kisi, Kartu Soal Resmi, dan Naskah Soal lalu unduh PDF ber-Kop.',
          badge: 'Kartu Soal PDF',
        },
      ],
    },
    {
      id: 'supervisi-pkg-arsip-sk',
      order: 14,
      title: 'Supervisi PKG Mandiri (10 Komponen) & Brankas Arsip SK / Sertifikat',
      shortTitle: 'Supervisi PKG & Arsip SK',
      category: 'Laporan & Otomasi',
      targetTab: 'supervisi',
      durationSec: 13,
      accentColor: 'from-emerald-800 to-teal-900',
      iconName: 'supervisi',
      updatedInVersion: appVersion,
      summary: `Pantau Skor Kesiapan Supervisi Akademik & PKG Mandiri secara real-time (10 komponen kelengkapan administrasi) dan simpan dokumen SK Mengajar, Surat Tugas, serta Sertifikat Pelatihan (${(db.teacherArchives || []).length} dokumen).`,
      narrationScript: `Bab empat belas: Supervisi PKG Mandiri dan Brankas Arsip SK Guru. Sistem mengevaluasi sepuluh komponen kelengkapan administrasi Anda secara otomatis untuk menghitung Skor Kesiapan Supervisi dan Predikat PKG. Anda juga dapat mengarsipkan SK Mengajar, Surat Tugas, serta Sertifikat Pelatihan lengkap dengan lampiran berkas dan cetak PDF Instrumen Supervisi.`,
      highlights: [
        'Evaluasi Otomatis 10 Komponen Kesiapan Supervisi Akademik & PKG',
        `Brankas Arsip SK Mengajar, Surat Tugas & Sertifikat (${(db.teacherArchives || []).length} dokumen)`,
        'Cetak Instrumen Kesiapan Supervisi PKG PDF & Sinkronisasi 2 Arah GitHub',
      ],
      steps: [
        {
          stepNumber: 1,
          title: 'Periksa Skor Kesiapan Supervisi PKG (10 Komponen)',
          detail:
            'Lihat persentase kesiapan administrasi mulai dari Jadwal, RPP, Kaldik, Absensi, Nilai, Remedial, Bank Soal, Jurnal Berfoto, Labu, hingga SK.',
          badge: '10 Komponen PKG',
        },
        {
          stepNumber: 2,
          title: 'Simpan SK Mengajar, Surat Tugas & Sertifikat',
          detail:
            'Unggah foto atau PDF SK Pembagian Tugas Mengajar dan Sertifikat Diklat/MGMP ke Brankas Arsip.',
          badge: 'Brankas SK',
        },
        {
          stepNumber: 3,
          title: 'Cetak Instrumen Supervisi PKG Resmi (PDF)',
          detail:
            'Unduh lembar verifikasi supervisi lengkap dengan tanda tangan Guru, Kepala Madrasah, dan Pengawas.',
          badge: 'Siap Supervisi',
        },
      ],
    },
  ];

  // Bab 15 Dinamis: Otomatis tersusun dari Riwayat Versi / Pembaruan Terbaru Aplikasi
  const latestChanges = latestRelease?.changes || [];
  const topThreeChanges = latestChanges.slice(0, 3);
  const dynamicUpdateHighlights = [
    topThreeChanges[0]?.summary ||
      `Aplikasi diperbarui ke versi v${appVersion} (${latestRelease?.title || 'Rilis Terbaru'})`,
    topThreeChanges[1]?.summary ||
      'Sinkronisasi Mode Online mempertahankan seluruh data perangkat versi sebelumnya',
    topThreeChanges[2]?.summary ||
      'Petunjuk Audio-Visual otomatis memperbarui narasi & langkah setiap ada rilis baru',
  ];

  const dynamicUpdateSteps: DynamicGuideStepItem[] = [
    {
      stepNumber: 1,
      title: topThreeChanges[0]
        ? `[${topThreeChanges[0].type}] Pembaruan Utama v${appVersion}`
        : `Pembaruan Sistem Versi ${appVersion}`,
      detail:
        topThreeChanges[0]?.summary ||
        `Rilis versi ${appVersion} membawa peningkatan fitur terbaru di aplikasi ini.`,
      badge: latestRelease?.releasedAt || `v${appVersion}`,
    },
    {
      stepNumber: 2,
      title: topThreeChanges[1]
        ? `[${topThreeChanges[1].type}] Peningkatan Fitur & Integrasi`
        : 'Integrasi & Sinkronisasi Aman',
      detail:
        topThreeChanges[1]?.summary ||
        'Seluruh fitur saling terhubung secara otomatis tanpa menghilangkan data perangkat versi lama.',
      badge: topThreeChanges[1]?.type || 'Terintegrasi',
    },
    {
      stepNumber: 3,
      title: topThreeChanges[2]
        ? `[${topThreeChanges[2].type}] Pembaruan Panduan & Stabilitas`
        : 'Cek Catatan Lengkap di Riwayat Versi',
      detail:
        topThreeChanges[2]?.summary ||
        `Total ${db.versionHistory?.length || 1} versi tercatat${
          prevRelease ? ` (sebelumnya v${prevRelease.version})` : ''
        }. Halaman Petunjuk ini otomatis mengikuti setiap pembaruan terbaru.`,
      badge: 'Auto-Update Guide',
    },
  ];

  const changeNarrations = latestChanges
    .slice(0, 4)
    .map((c, idx) => `Pembaruan ke-${idx + 1}: ${c.summary}.`)
    .join(' ');

  const latestUpdateChapter: DynamicGuideChapter = {
    id: 'pembaruan-terbaru',
    order: 15,
    title: `Pembaruan Terbaru v${appVersion}: ${latestRelease?.title || 'Fitur & Sistem Terkini'}`,
    shortTitle: `Update v${appVersion}`,
    category: 'Pembaruan Terbaru',
    targetTab: 'versions',
    durationSec: 15,
    accentColor: 'from-amber-500 via-orange-600 to-rose-600',
    iconName: 'sparkles',
    updatedInVersion: appVersion,
    summary: `Ringkasan otomatis rilis versi ${appVersion} (${
      latestRelease?.releasedAt || 'terbaru'
    }): ${
      latestRelease?.title || 'Peningkatan fitur aplikasi'
    }. Bab ini otomatis diperbarui setiap kali aplikasi mendapat update versi baru maupun Sinkronisasi GitHub Mode Online.`,
    narrationScript: `Bab lima belas: Pembaruan Terbaru Aplikasi versi ${appVersion}, yaitu ${
      latestRelease?.title || 'pembaruan sistem dan fitur terkini'
    }. ${
      changeNarrations ||
      'Aplikasi telah diperbarui dengan menjaga seluruh data sebelumnya tetap aman.'
    } Halaman petunjuk audio visual ini akan selalu terupdate otomatis setiap kali ada pembaruan aplikasi di perangkat Anda.`,
    highlights: dynamicUpdateHighlights,
    steps: dynamicUpdateSteps,
  };

  // Gabungkan bab bawaan + bab pembaruan terbaru + dynamicGuideChapters dari GitHub Mode Online (jika ada)
  const mergedChapters: DynamicGuideChapter[] = [...baseChapters, latestUpdateChapter];

  if (Array.isArray(db.dynamicGuideChapters) && db.dynamicGuideChapters.length > 0) {
    for (const remoteChap of db.dynamicGuideChapters) {
      if (!remoteChap || !remoteChap.id || !remoteChap.title) continue;
      const sanitizedRemote: DynamicGuideChapter = {
        ...remoteChap,
        highlights:
          Array.isArray(remoteChap.highlights) && remoteChap.highlights.length > 0
            ? remoteChap.highlights
            : ['Pembaruan panduan otomatis dari pusat'],
        steps:
          Array.isArray(remoteChap.steps) && remoteChap.steps.length > 0
            ? remoteChap.steps
            : [
                {
                  stepNumber: 1,
                  title: remoteChap.shortTitle || remoteChap.title,
                  detail: remoteChap.summary || 'Ikuti langkah terbaru pada fitur ini.',
                  badge: remoteChap.updatedInVersion
                    ? `v${remoteChap.updatedInVersion}`
                    : 'Baru',
                },
              ],
      };

      const existingIdx = mergedChapters.findIndex((c) => c.id === sanitizedRemote.id);
      if (existingIdx >= 0) {
        mergedChapters[existingIdx] = sanitizedRemote;
      } else {
        mergedChapters.push(sanitizedRemote);
      }
    }
  }

  return mergedChapters
    .sort((a, b) => a.order - b.order)
    .map((chap, idx) => ({
      ...chap,
      order: idx + 1,
    }));
}

function renderChapterIcon(
  iconName: DynamicGuideChapter['iconName'],
  className = 'w-5 h-5'
) {
  switch (iconName) {
    case 'home':
      return <Home className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'perangkat':
      return <BookMarked className={className} />;
    case 'banksoal':
      return <Layers className={className} />;
    case 'supervisi':
      return <CheckCircle2 className={className} />;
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
    case 'sparkles':
    default:
      return <Sparkles className={className} />;
  }
}

export const GuidePage: React.FC<GuidePageProps> = ({
  db,
  onNavigate,
  onOpenProfile,
}) => {
  const chapters = useMemo(() => buildLiveGuideChapters(db), [db]);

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
  const chaptersRef = useRef<DynamicGuideChapter[]>(chapters);

  playModeRef.current = playMode;
  activeIndexRef.current = activeIndex;
  isPlayingRef.current = isPlaying;
  voiceEnabledRef.current = voiceEnabled;
  chaptersRef.current = chapters;

  // Pastikan activeIndex selalu aman jika jumlah bab berubah setelah update versi / GitHub sync
  useEffect(() => {
    if (activeIndex >= chapters.length && chapters.length > 0) {
      setActiveIndex(chapters.length - 1);
    }
  }, [activeIndex, chapters.length]);

  const currentChapter = chapters[activeIndex] || chapters[0];
  const teacherGreetingName =
    db.profile.nickName?.trim() || db.profile.fullName?.trim() || 'Bapak/Ibu Guru';

  const markChapterCompleted = useCallback((chapterId: string) => {
    setCompletedIds((prev) => (prev.includes(chapterId) ? prev : [...prev, chapterId]));
  }, []);

  const advanceOrFinishChapter = useCallback(() => {
    const idx = activeIndexRef.current;
    const list = chaptersRef.current;
    const chap = list[idx];
    if (chap) {
      markChapterCompleted(chap.id);
    }

    if (playModeRef.current === 'sequential') {
      if (idx < list.length - 1) {
        const nextIdx = idx + 1;
        setActiveIndex(nextIdx);
        setProgressPct(0);
        setActiveStepIdx(0);
      } else {
        setIsPlaying(false);
        setProgressPct(100);
        stopSpeech();
      }
    } else {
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
    const chapter = chapters[activeIndex];
    if (!chapter) return;

    if (voiceEnabled) {
      playGuideTransitionTone(db.profile.alarmVolume ?? 0.6);
      const introPrefix =
        activeIndex === 0 && playMode === 'sequential'
          ? `Assalamualaikum ${teacherGreetingName}. Selamat datang di panduan audio visual aplikasi Administrasi Guru Pesantren Trubus Iman versi ${db.installedAppVersion}. `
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
    chapters,
    voiceEnabled,
    voiceRate,
    playMode,
    teacherGreetingName,
    db.profile.alarmVolume,
    db.installedAppVersion,
  ]);

  // Smooth visual animation timer that drives step highlights and chapter completion
  useEffect(() => {
    if (!isPlaying) return;

    const chapter = chapters[activeIndex];
    const totalSteps = Math.max(1, chapter?.steps.length || 3);
    const totalMs = (chapter?.durationSec || 12) * 1000;
    const tickMs = 120;
    const increment = (tickMs / totalMs) * 100;

    const timer = window.setInterval(() => {
      setProgressPct((prev) => {
        const next = Math.min(100, prev + increment);

        const stepIdx = Math.min(
          totalSteps - 1,
          Math.floor((next / 100) * totalSteps)
        );
        setActiveStepIdx(stepIdx);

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
  }, [isPlaying, activeIndex, chapters, advanceOrFinishChapter]);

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

  const handleJumpToLatestUpdate = () => {
    const updateIdx = chapters.findIndex((c) => c.id === 'pembaruan-terbaru');
    const targetIdx = updateIdx >= 0 ? updateIdx : chapters.length - 1;
    stopSpeech();
    setPlayMode('selective');
    setActiveIndex(targetIdx);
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
    const prevIdx = activeIndex > 0 ? activeIndex - 1 : chapters.length - 1;
    setActiveIndex(prevIdx);
    setProgressPct(0);
    setActiveStepIdx(0);
  };

  const handleNextChapter = () => {
    stopSpeech();
    const nextIdx = activeIndex < chapters.length - 1 ? activeIndex + 1 : 0;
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

  const handleOpenTargetFeature = (chapter: DynamicGuideChapter) => {
    stopSpeech();
    setIsPlaying(false);
    onNavigate(chapter.targetTab);
    if (chapter.openProfileModal && onOpenProfile) {
      window.setTimeout(() => onOpenProfile(), 150);
    }
  };

  const filteredChapters =
    categoryFilter === 'Semua'
      ? chapters
      : chapters.filter((c) => c.category === categoryFilter);

  const completedValidCount = completedIds.filter((id) =>
    chapters.some((c) => c.id === id)
  ).length;

  return (
    <div className="space-y-5 pb-8">
      {/* Top Banner & Mode Switcher */}
      <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white rounded-2xl p-5 shadow-lg border border-emerald-700/50">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-700/60 border border-emerald-500/40 text-emerald-100 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
                <span>
                  Panduan Audio-Visual Animatif ({chapters.length} Fitur & Update)
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-bold">
                <RefreshCw className="w-3 h-3" />
                <span>Auto-Update · Tersinkron v{db.installedAppVersion}</span>
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              Petunjuk Penggunaan Aplikasi & Penjelasan Fitur
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/90 max-w-2xl leading-relaxed">
              Dengarkan penjelasan suara Bahasa Indonesia disertai simulasi animasi
              langkah demi langkah. Konten panduan dan{' '}
              <strong>Bab Pembaruan Terbaru (v{db.installedAppVersion})</strong>{' '}
              otomatis terupdate setiap kali aplikasi mendapat pembaruan sistem atau
              Sinkronisasi GitHub.
            </p>
          </div>

          {/* Mode Selector & Quick Latest Update Buttons */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 flex-wrap">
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
              <span>Putar Teratur Semua (1–{chapters.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPlayMode('selective');
              }}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition ${
                playMode === 'selective'
                  ? 'bg-white dark:bg-slate-900 glass:bg-white/68 glass:backdrop-blur-xl text-emerald-900 dark:text-emerald-200 shadow-md ring-2 ring-emerald-200'
                  : 'bg-emerald-950/60 text-emerald-100 hover:bg-emerald-950 border border-emerald-600/50'
              }`}
            >
              <MousePointerClick className="w-4 h-4" />
              <span>Pilih Fitur</span>
            </button>

            <button
              type="button"
              onClick={handleJumpToLatestUpdate}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-400 hover:to-amber-400 shadow-md transition"
              title={`Putar penjelasan pembaruan versi ${db.installedAppVersion}`}
            >
              <Sparkles className="w-4 h-4" />
              <span>Update v{db.installedAppVersion}</span>
            </button>
          </div>
        </div>

        {/* Overall Sequence Timeline Mini Dots */}
        <div className="mt-4 pt-3 border-t border-emerald-700/60 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {chapters.map((chap, idx) => {
              const isCurrent = idx === activeIndex;
              const isDone = completedIds.includes(chap.id);
              const isLatestUpdate = chap.category === 'Pembaruan Terbaru';
              return (
                <button
                  key={chap.id}
                  type="button"
                  onClick={() => handleSelectChapter(idx, true)}
                  title={`${chap.order}. ${chap.title}`}
                  className={`h-7 px-2.5 rounded-lg text-xs font-bold transition flex items-center gap-1 ${
                    isCurrent
                      ? 'bg-amber-400 text-slate-950 shadow scale-105'
                      : isLatestUpdate
                        ? 'bg-orange-500/80 text-white hover:bg-orange-400 border border-amber-300/60'
                        : isDone
                          ? 'bg-emerald-600/80 text-white hover:bg-emerald-500'
                          : 'bg-emerald-950/60 text-emerald-200/80 hover:bg-emerald-800/80'
                  }`}
                >
                  <span>{chap.order}</span>
                  <span className="hidden xl:inline max-w-[95px] truncate">
                    {chap.shortTitle}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="text-xs text-emerald-200 font-medium flex items-center gap-2 flex-wrap">
            <span>
              Mode:{' '}
              <strong className="text-amber-300">
                {playMode === 'sequential'
                  ? 'Putar Berurutan Otomatis'
                  : 'Pilihan Topik Fitur'}
              </strong>
            </span>
            <span>•</span>
            <span>
              Selesai:{' '}
              <strong>
                {completedValidCount}/{chapters.length} Bab
              </strong>
            </span>
            <button
              type="button"
              onClick={() => {
                stopSpeech();
                setIsPlaying(false);
                onNavigate('versions');
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-950 text-emerald-200 border border-emerald-600/40 transition"
            >
              <History className="w-3 h-3" />
              <span>Riwayat Versi</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Audio-Visual Animated Stage */}
      <div className="bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-sm overflow-hidden">
        {/* Stage Header & Audio Controller Bar */}
        <div className="bg-slate-900 text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm">
              {currentChapter.order}
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] uppercase tracking-wider font-bold text-emerald-400">
                  {currentChapter.category}
                </span>
                {currentChapter.updatedInVersion && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-300 text-[10px] font-bold">
                    Update v{currentChapter.updatedInVersion}
                  </span>
                )}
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
                  <span>
                    {progressPct > 0 && progressPct < 100
                      ? 'Lanjutkan'
                      : 'Putar Penjelasan'}
                  </span>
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
                  : 'bg-slate-800 text-slate-400 dark:text-slate-500 border border-slate-700'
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
        <div className="h-2 bg-slate-200 dark:bg-slate-700 glass:bg-white/60 w-full overflow-hidden">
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
                    Simulasi Visual Interaktif • Bab {currentChapter.order} dari{' '}
                    {chapters.length}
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
                  Langkah{' '}
                  {currentChapter.steps[activeStepIdx]?.stepNumber || activeStepIdx + 1}:{' '}
                  {currentChapter.steps[activeStepIdx]?.badge}
                </span>
                <span className="text-xs text-slate-400 dark:text-slate-500 font-mono">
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
                  const isHighlighted =
                    idx === activeStepIdx % Math.max(1, currentChapter.highlights.length);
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
                          isHighlighted
                            ? 'text-amber-300 animate-pulse'
                            : 'text-emerald-500'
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
                  Ingin langsung mencoba{' '}
                  <strong>{currentChapter.shortTitle}</strong>?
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
          <div className="lg:col-span-5 flex flex-col justify-between bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 rounded-2xl p-4 sm:p-5 border border-slate-200 dark:border-slate-700 glass:border-white/75">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Alur Penggunaan ({currentChapter.steps.length} Langkah Mudah)
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Klik langkah untuk melihat detail
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
                {currentChapter.summary}
              </p>

              <div className="space-y-3">
                {currentChapter.steps.map((st, idx) => {
                  const isStepActive = idx === activeStepIdx;
                  const totalSteps = Math.max(1, currentChapter.steps.length);
                  return (
                    <button
                      key={`${currentChapter.id}-step-${st.stepNumber}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveStepIdx(idx);
                        setProgressPct(
                          Math.min(95, Math.round(((idx + 0.5) / totalSteps) * 100))
                        );
                      }}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all duration-200 flex items-start gap-3 ${
                        isStepActive
                          ? 'bg-white dark:bg-slate-900 glass:bg-white/68 glass:backdrop-blur-xl border-emerald-600 shadow-md ring-2 ring-emerald-500/20'
                          : 'bg-white/70 dark:bg-slate-800/70 glass:bg-white/50 border-slate-200 dark:border-slate-700 glass:border-white/75 hover:border-emerald-300 dark:hover:border-emerald-600'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs shrink-0 transition ${
                          isStepActive
                            ? 'bg-emerald-600 text-white shadow'
                            : 'bg-slate-200 dark:bg-slate-700 glass:bg-white/60 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {st.stepNumber}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                            {st.title}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                              isStepActive
                                ? 'bg-emerald-100 text-emerald-800 dark:text-emerald-300'
                                : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {st.badge}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                          {st.detail}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Navigation Footer inside Right Panel */}
            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handlePrevChapter}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 glass:border-white/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 text-xs font-bold text-slate-700 dark:text-slate-300 transition"
              >
                ← Bab Sebelumnya
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextIdx =
                    activeIndex < chapters.length - 1 ? activeIndex + 1 : 0;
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
      <div className="bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                Daftar Pilihan Penjelasan Fitur ({chapters.length} Bab Terupdate)
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Pilih salah satu kartu fitur di bawah ini untuk langsung mendengarkan
              penjelasan suara dan melihat animasi penggunaannya.
            </p>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              'Semua',
              'Pembaruan Terbaru',
              'Utama',
              'Akademik & KBM',
              'Laporan & Otomasi',
            ].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  categoryFilter === cat
                    ? cat === 'Pembaruan Terbaru'
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'bg-emerald-700 text-white shadow-sm'
                    : cat === 'Pembaruan Terbaru'
                      ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                      : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 glass:hover:bg-white/80'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Dynamic Feature Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredChapters.map((chapter) => {
            const realIndex = chapters.findIndex((c) => c.id === chapter.id);
            const isSelected = realIndex === activeIndex;
            const isCompleted = completedIds.includes(chapter.id);
            const isLatestUpdate = chapter.category === 'Pembaruan Terbaru';

            return (
              <div
                key={chapter.id}
                className={`rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                  isSelected
                    ? 'border-emerald-600 bg-emerald-50/60 shadow-md ring-2 ring-emerald-500/20'
                    : isLatestUpdate
                      ? 'border-amber-300 bg-amber-50/40 hover:border-amber-400 hover:shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 hover:border-emerald-300 dark:hover:border-emerald-600 hover:shadow-sm'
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
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider block ${
                            isLatestUpdate ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          Bab {chapter.order} • {chapter.category}
                        </span>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                          {chapter.title}
                        </h4>
                      </div>
                    </div>

                    {isCompleted ? (
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 glass:bg-emerald-100/72 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold shrink-0"
                        title="Sudah dipelajari"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Selesai
                      </span>
                    ) : chapter.updatedInVersion ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/55 glass:bg-amber-100/72 text-amber-800 dark:text-amber-300 text-[10px] font-bold shrink-0">
                        v{chapter.updatedInVersion}
                      </span>
                    ) : null}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                    {chapter.summary}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 glass:border-white/70 flex items-center justify-between gap-2">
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
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-600 glass:border-white/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 text-slate-700 dark:text-slate-300 text-xs font-semibold transition"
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
