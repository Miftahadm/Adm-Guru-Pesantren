import React, { useState } from 'react';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import {
  AppDatabase,
  JournalCategory,
  PageOrientation,
  PaperSize,
} from '../types';
import { formatLocalDateISO } from '../data/defaultData';
import {
  exportAttendanceOfficial,
  exportExtracurricularOfficial,
  exportGradesOfficial,
  exportRemindersOfficial,
  exportScheduleOfficial,
  exportStudentsOfficial,
  exportVersionHistoryOfficial,
  formatTodayIndonesian,
} from '../utils/exportOfficial';
import {
  BULAN_INDONESIA,
  buildEffectiveReportMeta,
  exportTerusanLaporanExcel,
  exportTerusanLaporanPDF,
} from '../utils/journalTerusan';
import {
  exportLabuExcel,
  exportLabuPDF,
  makeLabuMonthKey,
} from '../utils/labuUtils';
import {
  exportFullPortfolioBundleExcel,
  exportFullPortfolioBundlePDF,
} from '../utils/portfolioBundle';
import { createDefaultReportSettings } from '../data/defaultData';
import { BrandLogo } from '../components/BrandLogo';

interface ReportsPageProps {
  db: AppDatabase;
}

type ReportModule =
  | 'attendance'
  | 'grades'
  | 'journal'
  | 'labu'
  | 'schedule'
  | 'students'
  | 'extracurricular'
  | 'reminders'
  | 'versions';

export const ReportsPage: React.FC<ReportsPageProps> = ({ db }) => {
  const todayISO = formatLocalDateISO();
  const firstOfMonth = `${todayISO.slice(0, 7)}-01`;

  const [moduleType, setModuleType] = useState<ReportModule>('attendance');
  const [selectedClassId, setSelectedClassId] = useState(db.classes[0]?.id || '');
  const [selectedSubject, setSelectedSubject] = useState('Harian');
  const [attendanceMode, setAttendanceMode] = useState<'summary' | 'matrix'>('summary');
  const [journalFilter, setJournalFilter] = useState<'all' | JournalCategory>('all');
  const [selectedEkskulId, setSelectedEkskulId] = useState(db.extracurriculars[0]?.id || '');
  const [startDate, setStartDate] = useState(firstOfMonth);
  const [endDate, setEndDate] = useState(todayISO);
  const [paperSize, setPaperSize] = useState<PaperSize>('a4');
  const [orientation, setOrientation] = useState<PageOrientation>('portrait');
  const [bundleMonthIndex, setBundleMonthIndex] = useState<number>(9); // Oktober default
  const [bundleYear, setBundleYear] = useState<number>(2026);
  const [bundleFeedback, setBundleFeedback] = useState<string | null>(null);

  const activeClass = db.classes.find((c) => c.id === selectedClassId) || db.classes[0];
  const classStudents = db.students
    .filter((s) => s.classId === activeClass?.id)
    .sort((a, b) => a.name.localeCompare(b.name));

  const setQuickRange = (range: 'week' | 'month' | 'semester') => {
    const now = new Date();
    const end = formatLocalDateISO(now);
    const start = new Date(now);
    if (range === 'week') start.setDate(now.getDate() - 7);
    else if (range === 'month') start.setDate(1);
    else start.setMonth(now.getMonth() - 5);
    setStartDate(formatLocalDateISO(start));
    setEndDate(end);
  };

  const runExport = (format: 'pdf' | 'excel') => {
    const opts = { paperSize, orientation, includeSignature: true };

    switch (moduleType) {
      case 'attendance':
        if (!activeClass) return;
        exportAttendanceOfficial({
          format,
          mode: attendanceMode,
          branding: db.branding,
          profile: db.profile,
          classRoom: activeClass,
          subject: selectedSubject,
          students: classStudents,
          records: db.attendances,
          startDate,
          endDate,
          options: opts,
        });
        break;
      case 'grades': {
        if (!activeClass) return;
        const subj = selectedSubject === 'Harian' ? activeClass.subjects[0] || 'IPA' : selectedSubject;
        const sheet = db.gradeSheets.find(
          (g) => g.classId === activeClass.id && g.subject === subj
        ) || {
          id: 'empty',
          classId: activeClass.id,
          subject: subj,
          semester: db.profile.semester,
          academicYear: db.profile.academicYear,
          taskColumns: [{ id: 't1', label: 'T1', title: 'Tugas 1', date: todayISO }],
          dailyColumns: [{ id: 'ph1', label: 'PH1', title: 'PH 1', date: todayISO }],
          taskScores: {},
          dailyScores: {},
          examScores: {},
          updatedAt: new Date().toISOString(),
        };
        exportGradesOfficial({
          format,
          branding: db.branding,
          profile: db.profile,
          classRoom: activeClass,
          students: classStudents,
          sheet,
          options: opts,
        });
        break;
      }
      case 'journal': {
        const [yStr, mStr] = startDate.split('-');
        const yr = Number(yStr) || new Date().getFullYear();
        const mIdx = (Number(mStr) || 1) - 1;
        const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
        const effSettings = {
          ...(db.journalSettings || createDefaultReportSettings('landscape')),
          paperSize,
          orientation,
        };
        if (format === 'pdf') {
          exportTerusanLaporanPDF({
            year: yr,
            monthIndex: mIdx,
            journals: db.journals,
            meta,
            attendances: db.attendances,
            settings: effSettings,
            branding: db.branding,
            categoryFilter: journalFilter,
          });
        } else {
          exportTerusanLaporanExcel({
            year: yr,
            monthIndex: mIdx,
            journals: db.journals,
            meta,
            attendances: db.attendances,
            settings: effSettings,
          });
        }
        break;
      }
      case 'labu': {
        const [yStr, mStr] = startDate.split('-');
        const yr = Number(yStr) || new Date().getFullYear();
        const mIdx = (Number(mStr) || 1) - 1;
        const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
        const effSettings = {
          ...(db.labuSettings || createDefaultReportSettings('landscape')),
          paperSize,
          orientation,
        };
        const extra = db.labuMonthlyExtras?.[makeLabuMonthKey(yr, mIdx)];
        if (format === 'pdf') {
          exportLabuPDF({
            year: yr,
            monthIndex: mIdx,
            entries: db.labuEntries || [],
            extra,
            meta,
            settings: effSettings,
            branding: db.branding,
          });
        } else {
          exportLabuExcel({
            year: yr,
            monthIndex: mIdx,
            entries: db.labuEntries || [],
            extra,
            meta,
            settings: effSettings,
          });
        }
        break;
      }
      case 'schedule':
        exportScheduleOfficial({
          format,
          branding: db.branding,
          profile: db.profile,
          schedules: db.schedules,
          options: opts,
        });
        break;
      case 'students':
        exportStudentsOfficial({
          format,
          branding: db.branding,
          profile: db.profile,
          classRoom: activeClass || null,
          students: db.students,
          classes: db.classes,
          options: opts,
        });
        break;
      case 'extracurricular': {
        const prog = db.extracurriculars.find((e) => e.id === selectedEkskulId) || db.extracurriculars[0];
        if (!prog) return;
        exportExtracurricularOfficial({
          format,
          branding: db.branding,
          profile: db.profile,
          program: prog,
          options: opts,
        });
        break;
      }
      case 'reminders':
        exportRemindersOfficial({
          format,
          branding: db.branding,
          profile: db.profile,
          reminders: db.reminders,
          options: opts,
        });
        break;
      case 'versions':
        exportVersionHistoryOfficial({
          format,
          branding: db.branding,
          profile: db.profile,
          versions: db.versionHistory,
          options: opts,
        });
        break;
    }
  };

  const MODULE_OPTIONS: Array<{ id: ReportModule; label: string }> = [
    { id: 'attendance', label: 'Absensi KBM' },
    { id: 'grades', label: 'Daftar Nilai' },
    { id: 'journal', label: 'Jurnal Mengajar' },
    { id: 'labu', label: 'Labu (Bulanan)' },
    { id: 'schedule', label: 'Jadwal Mengajar' },
    { id: 'students', label: 'Data Siswa' },
    { id: 'extracurricular', label: 'Ekskul & Les' },
    { id: 'reminders', label: 'Catatan & Pengingat' },
    { id: 'versions', label: 'Riwayat Versi' },
  ];

  const [previewYearStr, previewMonthStr] = startDate.split('-');
  const previewMonthLabel =
    BULAN_INDONESIA[(Number(previewMonthStr) || 1) - 1] || '';

  const previewTitle =
    moduleType === 'attendance'
      ? attendanceMode === 'matrix'
        ? 'DAFTAR HADIR SANTRI PER TANGGAL'
        : 'REKAPITULASI ABSENSI SANTRI'
      : moduleType === 'grades'
        ? 'DAFTAR NILAI SANTRI'
        : moduleType === 'journal'
          ? journalFilter === 'non_class'
            ? `JURNAL KEGIATAN GURU (NON KELAS) · ${previewMonthLabel} ${previewYearStr}`
            : journalFilter === 'in_class'
              ? `JURNAL MENGAJAR GURU (DI KELAS) · ${previewMonthLabel} ${previewYearStr}`
              : `JURNAL MENGAJAR & LAPORAN KINERJA HARIAN · ${previewMonthLabel} ${previewYearStr}`
          : moduleType === 'labu'
            ? `LAPORAN BULANAN (LABU) · ${previewMonthLabel} ${previewYearStr}`
            : moduleType === 'schedule'
              ? 'JADWAL MENGAJAR GURU'
              : moduleType === 'students'
                ? 'DAFTAR DATA SANTRI / SISWA'
                : moduleType === 'extracurricular'
                  ? 'LAPORAN EKSTRAKURIKULER & LES'
                  : moduleType === 'reminders'
                    ? 'DAFTAR CATATAN & PENGINGAT GURU'
                    : 'RIWAYAT VERSI & PEMBARUAN APLIKASI';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
          Rekap &amp; Unduh Dokumen Resmi
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Ekspor seluruh data aplikasi dalam format resmi PDF (Kop Surat + TTD Digital) &amp; Excel Pesantren Trubus Iman
        </p>
      </div>

      {/* 1-Click Complete Portfolio Bundle Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-emerald-950 text-white p-5 sm:p-6 shadow-md border border-emerald-800/80 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-bold">
              FITUR UNGGULAN · SIAP SUPERVISI PENGAWAS &amp; AKREDITASI
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-white">
              Cetak Bundel Portofolio Administrasi Guru Lengkap (1-Klik)
            </h2>
            <p className="text-xs text-emerald-100/90 leading-relaxed">
              Menggabungkan otomatis <strong>8 Dokumen Resmi</strong> sekaligus: (1) Sampul &amp; Foto Profil Identitas Guru, (2) Jadwal Mengajar, (3) Perangkat Ajar Prota/Promes/RPP, (4) Kalender Akademik, (5) Rekap Absensi Santri, (6) Daftar Nilai &amp; Analisis KKM, (7) Jurnal Mengajar Bulanan, serta (8) Labu &amp; Buku Konseling Santri.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5 bg-emerald-950/70 border border-emerald-700 rounded-xl p-1.5">
              <select
                value={bundleMonthIndex}
                onChange={(e) => setBundleMonthIndex(Number(e.target.value))}
                className="min-h-[36px] rounded-lg bg-emerald-900 text-white px-2.5 text-xs font-bold border border-emerald-700"
              >
                {BULAN_INDONESIA.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={2024}
                max={2035}
                value={bundleYear}
                onChange={(e) => setBundleYear(Number(e.target.value) || 2026)}
                className="w-20 min-h-[36px] rounded-lg bg-emerald-900 text-white px-2 text-xs font-mono font-bold text-center border border-emerald-700"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const fname = exportFullPortfolioBundlePDF({
                  db,
                  year: bundleYear,
                  monthIndex: bundleMonthIndex,
                });
                setBundleFeedback(`Bundel Portofolio PDF Lengkap (${fname}) berhasil diunduh.`);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors"
            >
              <FileText className="w-4 h-4" />
              Unduh Bundel PDF Lengkap
            </button>

            <button
              type="button"
              onClick={() => {
                const fname = exportFullPortfolioBundleExcel({
                  db,
                  year: bundleYear,
                  monthIndex: bundleMonthIndex,
                });
                setBundleFeedback(`Bundel Portofolio Excel 8-Sheet (${fname}) berhasil diunduh.`);
              }}
              className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Bundel Excel (8 Sheet)
            </button>
          </div>
        </div>

        {bundleFeedback && (
          <div className="rounded-xl bg-emerald-800/80 border border-emerald-600 px-3.5 py-2 text-xs text-emerald-100 font-medium">
            {bundleFeedback}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Report Builder Form */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Data yang Direkap
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MODULE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setModuleType(opt.id)}
                    className={`min-h-[42px] px-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                      moduleType === opt.id
                        ? 'border-emerald-800 bg-emerald-800 text-white'
                        : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {(moduleType === 'attendance' || moduleType === 'grades' || moduleType === 'students') && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">Kelas</label>
                <div className="flex flex-wrap gap-2">
                  {db.classes.map((cls) => (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => {
                        setSelectedClassId(cls.id);
                        setSelectedSubject(moduleType === 'attendance' ? 'Harian' : cls.subjects[0] || 'IPA');
                      }}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold ${
                        activeClass?.id === cls.id
                          ? 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {cls.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(moduleType === 'attendance' || moduleType === 'grades') && activeClass && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Mata Pelajaran
                </label>
                <div className="flex flex-wrap gap-2">
                  {(moduleType === 'attendance'
                    ? ['Harian', ...activeClass.subjects]
                    : activeClass.subjects
                  ).map((subj) => (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => setSelectedSubject(subj)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-medium ${
                        selectedSubject === subj
                          ? 'bg-emerald-800 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 glass:hover:bg-white/80'
                      }`}
                    >
                      {subj}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {moduleType === 'attendance' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Bentuk Rekap Absensi
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAttendanceMode('summary')}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      attendanceMode === 'summary'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Ringkas (Jumlah H, S, I, A &amp; %)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttendanceMode('matrix')}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      attendanceMode === 'matrix'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Per Tanggal (Matriks Hadir)
                  </button>
                </div>
              </div>
            )}

            {moduleType === 'journal' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Kategori Jurnal Mengajar
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'all' as const, label: 'Gabungan' },
                    { id: 'in_class' as const, label: 'Di Kelas Saja' },
                    { id: 'non_class' as const, label: 'Non Kelas Saja' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setJournalFilter(f.id)}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                        journalFilter === f.id
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {moduleType === 'extracurricular' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Pilih Program Ekskul / Les
                </label>
                <select
                  value={selectedEkskulId}
                  onChange={(e) => setSelectedEkskulId(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl"
                >
                  {db.extracurriculars.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} ({e.type})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(moduleType === 'attendance' || moduleType === 'journal' || moduleType === 'labu') && (
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Rentang Tanggal</label>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  />
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  />
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'week' as const, label: 'Minggu ini' },
                    { id: 'month' as const, label: 'Bulan ini' },
                    { id: 'semester' as const, label: 'Semester ini' },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setQuickRange(r.id)}
                      className="min-h-[34px] px-3 rounded-lg bg-slate-100 dark:bg-slate-800 glass:bg-white/52 hover:bg-slate-200 dark:hover:bg-slate-600 glass:hover:bg-white/80 text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Paper & Orientation Options */}
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Ukuran Kertas PDF
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['a4', 'f4'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPaperSize(sz)}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold uppercase ${
                        paperSize === sz
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {sz === 'f4' ? 'F4 (Folio)' : 'A4'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Orientasi PDF
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'portrait' as const, label: 'Potret' },
                    { id: 'landscape' as const, label: 'Lanskap' },
                  ].map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setOrientation(o.id)}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                        orientation === o.id
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Download Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => runExport('pdf')}
                className="min-h-[48px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <FileText className="w-4 h-4" />
                Unduh PDF Resmi ({paperSize.toUpperCase()})
              </button>
              <button
                type="button"
                onClick={() => runExport('excel')}
                className="min-h-[48px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Unduh Excel Resmi (.xlsx)
              </button>
            </div>
          </div>
        </div>

        {/* Right: Live Official Letterhead Preview */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4 sticky top-6">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400">Pratinjau Format Resmi Sekolah</p>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 dark:text-slate-500">
                <Printer className="w-3.5 h-3.5" />
                {paperSize.toUpperCase()} · {orientation === 'portrait' ? 'Potret' : 'Lanskap'}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl p-5 shadow-xs text-[10px] text-slate-800 dark:text-slate-200 space-y-3">
              {/* Mini Official Kop Surat */}
              <div className="flex items-center gap-3 pb-2.5 border-b-2 border-emerald-900">
                <BrandLogo logoDataUrl={db.branding.logoDataUrl} size="md" />
                <div className="flex-1 text-center leading-tight">
                  <p className="font-bold text-[9px] text-slate-700 dark:text-slate-300 uppercase">
                    {db.branding.foundationName}
                  </p>
                  <p className="font-bold text-xs text-emerald-900 dark:text-emerald-200 uppercase mt-0.5">
                    {db.branding.institutionName}
                  </p>
                  <p className="text-[8px] text-slate-500 dark:text-slate-400 mt-0.5">{db.branding.address}</p>
                </div>
              </div>

              <p className="text-center font-bold text-[11px] text-slate-900 dark:text-slate-100 pt-1">
                {previewTitle}
              </p>

              <div className="grid grid-cols-2 gap-1 text-[9px] text-slate-600 dark:text-slate-300">
                <p>
                  <strong>Guru:</strong> {db.profile.fullName}
                </p>
                <p>
                  <strong>TA:</strong> {db.profile.semester} / {db.profile.academicYear}
                </p>
              </div>

              {/* Representative Skeleton Table Lines */}
              <div className="border border-slate-200 dark:border-slate-700 glass:border-white/75 rounded overflow-hidden">
                <div className="bg-emerald-900 text-white px-2.5 py-1.5 grid grid-cols-4 font-semibold text-[8.5px]">
                  <span>No</span>
                  <span className="col-span-2">Uraian / Nama Santri</span>
                  <span className="text-right">Keterangan</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-[8.5px] text-slate-500 dark:text-slate-400">
                  <div className="px-2.5 py-1.5 grid grid-cols-4">
                    <span>1</span>
                    <span className="col-span-2">Data tersinkron otomatis dari perangkat</span>
                    <span className="text-right font-mono">Resmi</span>
                  </div>
                  <div className="px-2.5 py-1.5 grid grid-cols-4 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45">
                    <span>2</span>
                    <span className="col-span-2">Siap dicetak atau dibagikan langsung</span>
                    <span className="text-right font-mono">Resmi</span>
                  </div>
                </div>
              </div>

              {/* Signature Preview */}
              <div className="pt-4 grid grid-cols-2 gap-4 text-[8.5px] text-slate-700 dark:text-slate-300">
                <div>
                  <p>Mengetahui,</p>
                  <p>{db.branding.principalTitle}</p>
                  <p className="mt-6 font-bold text-slate-900 dark:text-slate-100">{db.branding.principalName}</p>
                  <p className="text-slate-500 dark:text-slate-400">{db.branding.principalNip}</p>
                </div>
                <div className="text-right">
                  <p>
                    {db.branding.city}, {formatTodayIndonesian()}
                  </p>
                  <p>Guru Pengampu,</p>
                  <p className="mt-6 font-bold text-slate-900 dark:text-slate-100">{db.profile.fullName}</p>
                  <p className="text-slate-500 dark:text-slate-400">{db.profile.nipNiy}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
