import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  CalendarPlus,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  RefreshCw,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  ClassRoom,
  DayOfWeek,
  JournalEntry,
  JournalReportMeta,
} from '../types';
import { DAY_NAMES } from '../data/defaultData';
import {
  BULAN_INDONESIA,
  ParsedJournalImportResult,
  PatternFrequency,
  WeekdayPatternSlot,
  buildEffectiveReportMeta,
  exportTerusanLaporanExcel,
  exportTerusanLaporanMultiMonthExcel,
  exportTerusanLaporanPDF,
  extractWeekdayPatterns,
  extractWeekdayPatternsFromSchedules,
  generateTerusanForMonths,
  getAvailableJournalMonths,
  parseJournalExcelOrCsv,
} from '../utils/journalTerusan';

interface TerusanModalProps {
  open: boolean;
  initialTab?: 'terusan' | 'import' | 'identitas' | 'info';
  defaultTargetYear?: number;
  defaultTargetMonth?: number;
  db: AppDatabase;
  onClose: () => void;
  onSaveImportedJournals: (params: {
    nextJournals: JournalEntry[];
    nextClasses: ClassRoom[];
    nextNonClassTypes: string[];
    nextMeta: JournalReportMeta;
    focusYear: number;
    focusMonthIndex: number;
  }) => void;
  onApplyTerusan: (params: {
    mergedJournals: JournalEntry[];
    focusYear: number;
    focusMonthIndex: number;
  }) => void;
  onUpdateReportMeta: (nextMeta: JournalReportMeta) => void;
}

export const TerusanModal: React.FC<TerusanModalProps> = ({
  open,
  initialTab = 'terusan',
  defaultTargetYear,
  defaultTargetMonth,
  db,
  onClose,
  onSaveImportedJournals,
  onApplyTerusan,
  onUpdateReportMeta,
}) => {
  const [tab, setTab] = useState<'terusan' | 'import' | 'identitas' | 'info'>(initialTab);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Import state
  const [importPreview, setImportPreview] = useState<ParsedJournalImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importReplaceMonth, setImportReplaceMonth] = useState(true);
  const [importFileName, setImportFileName] = useState('');

  // Available months with recorded journals
  const availableMonths = useMemo(() => getAvailableJournalMonths(db.journals), [db.journals]);
  const hasActiveSchedules = useMemo(
    () => db.schedules.some((s) => s.active && s.type === 'mengajar'),
    [db.schedules]
  );

  // Source & Target months for Terusan ('schedule' = fallback from Jadwal Mengajar)
  const [sourceKey, setSourceKey] = useState<string>('');
  const [targetYear, setTargetYear] = useState<number>(
    defaultTargetYear ?? new Date().getFullYear()
  );
  const [targetMonthIndex, setTargetMonthIndex] = useState<number>(
    defaultTargetMonth ?? new Date().getMonth()
  );
  const [monthCount, setMonthCount] = useState<number>(1);
  const [overwriteTarget, setOverwriteTarget] = useState<boolean>(false);
  const [skipAcademicHolidays, setSkipAcademicHolidays] = useState<boolean>(true);
  const [holidayInput, setHolidayInput] = useState<string>('');
  const [excludedDates, setExcludedDates] = useState<string[]>([]);
  const [patterns, setPatterns] = useState<WeekdayPatternSlot[]>([]);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const activeAcademicHolidayCount = useMemo(
    () => (db.academicCalendar || []).filter((ev) => ev.skipInTerusan).length,
    [db.academicCalendar]
  );

  // Report Meta form state
  const [metaForm, setMetaForm] = useState<JournalReportMeta>(() =>
    buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding)
  );
  const [exportYear, setExportYear] = useState<number>(
    defaultTargetYear ?? new Date().getFullYear()
  );
  const [exportMonthIndex, setExportMonthIndex] = useState<number>(
    defaultTargetMonth ?? new Date().getMonth()
  );

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setStatusFeedback(null);
    setImportError(null);
    setMetaForm(buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding));

    const latest = availableMonths[0];
    if (latest) {
      const key = `${latest.year}-${String(latest.monthIndex).padStart(2, '0')}`;
      setSourceKey(key);
      if (defaultTargetYear !== undefined && defaultTargetMonth !== undefined) {
        setTargetYear(defaultTargetYear);
        setTargetMonthIndex(defaultTargetMonth);
        setExportYear(defaultTargetYear);
        setExportMonthIndex(defaultTargetMonth);
      } else {
        const nextDt = new Date(latest.year, latest.monthIndex + 1, 1);
        setTargetYear(nextDt.getFullYear());
        setTargetMonthIndex(nextDt.getMonth());
        setExportYear(latest.year);
        setExportMonthIndex(latest.monthIndex);
      }
    } else if (hasActiveSchedules) {
      setSourceKey('schedule');
      const now = new Date();
      setTargetYear(defaultTargetYear ?? now.getFullYear());
      setTargetMonthIndex(defaultTargetMonth ?? now.getMonth());
      setExportYear(defaultTargetYear ?? now.getFullYear());
      setExportMonthIndex(defaultTargetMonth ?? now.getMonth());
    } else {
      setSourceKey('');
    }
  }, [
    open,
    initialTab,
    defaultTargetYear,
    defaultTargetMonth,
    availableMonths,
    hasActiveSchedules,
    db.journalReportMeta,
    db.profile,
    db.branding,
  ]);

  // Re-extract weekday patterns whenever sourceKey, journals, or schedules change
  useEffect(() => {
    if (!sourceKey) {
      setPatterns([]);
      return;
    }
    if (sourceKey === 'schedule') {
      setPatterns(extractWeekdayPatternsFromSchedules(db.schedules));
      return;
    }
    const [yStr, mStr] = sourceKey.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    if (!Number.isNaN(y) && !Number.isNaN(m)) {
      setPatterns(extractWeekdayPatterns(db.journals, y, m));
    }
  }, [sourceKey, db.journals, db.schedules]);

  const patternsByDay = useMemo(() => {
    const map = new Map<DayOfWeek, WeekdayPatternSlot[]>();
    for (const p of patterns) {
      const list = map.get(p.dayOfWeek) || [];
      list.push(p);
      map.set(p.dayOfWeek, list);
    }
    return map;
  }, [patterns]);

  const activeSlotsCount = useMemo(
    () => patterns.filter((p) => p.frequency !== 'disabled').length,
    [patterns]
  );

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportPreview(null);
    setImportFileName(file.name);

    try {
      const parsed = await parseJournalExcelOrCsv(file, db.classes, db.nonClassTypes);
      setImportPreview(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = (jumpToTerusan: boolean) => {
    if (!importPreview) return;

    const targetPrefix = `${importPreview.detectedYear}-${String(
      importPreview.detectedMonthIndex + 1
    ).padStart(2, '0')}-`;

    const baseJournals = importReplaceMonth
      ? db.journals.filter((j) => !j.date.startsWith(targetPrefix))
      : [...db.journals];

    const mergedJournals = [...baseJournals, ...importPreview.entries].sort(
      (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
    );

    const nextClasses = [...db.classes, ...importPreview.newClassesToAdd];
    const nextNonClassTypes = Array.from(
      new Set([...db.nonClassTypes, ...importPreview.newNonClassTypes])
    );

    const currentEffective = buildEffectiveReportMeta(
      db.journalReportMeta,
      db.profile,
      db.branding
    );
    const nextMeta: JournalReportMeta = {
      ...currentEffective,
      ...importPreview.detectedMeta,
    };

    setMetaForm(nextMeta);

    onSaveImportedJournals({
      nextJournals: mergedJournals,
      nextClasses,
      nextNonClassTypes,
      nextMeta,
      focusYear: importPreview.detectedYear,
      focusMonthIndex: importPreview.detectedMonthIndex,
    });

    const newSrcKey = `${importPreview.detectedYear}-${String(importPreview.detectedMonthIndex).padStart(2, '0')}`;
    setSourceKey(newSrcKey);

    const nextMonthDt = new Date(importPreview.detectedYear, importPreview.detectedMonthIndex + 1, 1);
    setTargetYear(nextMonthDt.getFullYear());
    setTargetMonthIndex(nextMonthDt.getMonth());
    setExportYear(importPreview.detectedYear);
    setExportMonthIndex(importPreview.detectedMonthIndex);

    setStatusFeedback(
      `Berhasil mengimpor ${importPreview.entries.length} entri (${importPreview.distinctDatesCount} hari) untuk ${BULAN_INDONESIA[importPreview.detectedMonthIndex]} ${importPreview.detectedYear}. Kelas & mata pelajaran otomatis disinkronkan ke seluruh aplikasi.`
    );
    setImportPreview(null);

    if (jumpToTerusan) {
      setTab('terusan');
    }
  };

  const handleCycleFrequency = (slotId: string, nextFreq: PatternFrequency) => {
    setPatterns((prev) =>
      prev.map((p) => (p.slotId === slotId ? { ...p, frequency: nextFreq } : p))
    );
  };

  const handleAddHoliday = () => {
    if (!holidayInput || excludedDates.includes(holidayInput)) return;
    setExcludedDates((prev) => [...prev, holidayInput].sort());
    setHolidayInput('');
  };

  const handleExecuteTerusan = (andDownloadExcel: boolean) => {
    if (patterns.length === 0) return;

    const result = generateTerusanForMonths({
      targetStartYear: targetYear,
      targetStartMonthIndex: targetMonthIndex,
      monthCount,
      patterns,
      excludedDatesISO: excludedDates,
      existingJournals: db.journals,
      overwriteTargetMonths: overwriteTarget,
      academicCalendar: db.academicCalendar,
      skipAcademicHolidays,
    });

    onApplyTerusan({
      mergedJournals: result.mergedJournals,
      focusYear: targetYear,
      focusMonthIndex: targetMonthIndex,
    });

    let exportedFilename = '';
    if (andDownloadExcel) {
      exportedFilename = exportTerusanLaporanMultiMonthExcel({
        months: result.targetMonthsSummary.map((m) => ({
          year: m.year,
          monthIndex: m.monthIndex,
        })),
        journals: result.mergedJournals,
        meta: metaForm,
        attendances: db.attendances,
        settings: db.journalSettings,
      });
    }

    const totalCreated = result.createdEntries.length;
    const summaryLabel = result.targetMonthsSummary
      .map((s) => `${s.label} (${s.entriesCount} kegiatan / ${s.daysCount} hari)`)
      .join(', ');
    const skippedInfo =
      result.skippedHolidaysCount > 0
        ? ` (${result.skippedHolidaysCount} tanggal libur Kalender Akademik dilewati otomatis)`
        : '';

    setStatusFeedback(
      totalCreated > 0
        ? `Terusan berhasil membuat ${totalCreated} catatan otomatis: ${summaryLabel}${skippedInfo}.${
            andDownloadExcel ? ` File Excel (${exportedFilename}) telah diunduh.` : ''
          }`
        : `Seluruh jadwal terusan pada bulan tujuan sudah tercatat sebelumnya${skippedInfo}.${
            andDownloadExcel ? ` File Excel (${exportedFilename}) tetap diunduh.` : ' Aktifkan opsi timpa jika ingin memperbarui.'
          }`
    );
  };

  const hasAnyTerusanSource = availableMonths.length > 0 || hasActiveSchedules;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between gap-3 bg-emerald-950 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-800/80 border border-emerald-700 flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Terusan &amp; Impor Excel Jurnal Mengajar
              </h3>
              <p className="text-xs text-emerald-200 truncate">
                Pencatatan KBM otomatis berkesinambungan antarbulan &amp; ekspor format resmi Excel/PDF
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-emerald-200 hover:bg-emerald-900 shrink-0"
            aria-label="Tutup modal Terusan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex flex-wrap gap-2">
          {[
            { id: 'terusan' as const, label: 'Terusan Bulan Berikutnya', icon: CalendarPlus },
            { id: 'import' as const, label: 'Impor Excel / CSV', icon: Upload },
            { id: 'identitas' as const, label: 'Identitas & Unduh', icon: UserCheck },
            { id: 'info' as const, label: 'Info Teknis', icon: Info },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setStatusFeedback(null);
                }}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4 max-h-[72vh] overflow-y-auto">
          {statusFeedback && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-950 dark:text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-medium">{statusFeedback}</p>
            </div>
          )}

          {/* TAB 1: IMPOR EXCEL / CSV */}
          {tab === 'import' && (
            <div className="space-y-4">
              <div className="rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45 p-5 text-center space-y-3">
                <FileSpreadsheet className="w-9 h-9 text-emerald-800 dark:text-emerald-300 mx-auto" />
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Unggah File Jurnal Mengajar (.xlsx, .xls, atau .csv)
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-lg mx-auto leading-relaxed">
                    Mendukung langsung format <strong>JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN</strong>{' '}
                    lengkap dengan pengelompokan tanggal, Jam Ke-, Kelas, Mata Pelajaran, Kegiatan/Materi, serta Identitas Guru &amp; Madrasah.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  Pilih File Excel / CSV
                </button>
                {importFileName && (
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">File dipilih: {importFileName}</p>
                )}
              </div>

              {importError && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 p-4 text-xs text-rose-900 dark:text-rose-200 font-medium">
                  {importError}
                </div>
              )}

              {importPreview && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 glass:border-white/60">
                    <div>
                      <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide">
                        Pratinjau Hasil Pembacaan File
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        Periode: {BULAN_INDONESIA[importPreview.detectedMonthIndex]}{' '}
                        {importPreview.detectedYear}
                      </h4>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs font-mono">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-700 dark:text-slate-300 font-semibold">
                        {importPreview.distinctDatesCount} Hari
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200 font-semibold">
                        {importPreview.inClassCount} Di Kelas
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 text-amber-900 dark:text-amber-200 font-semibold">
                        {importPreview.nonClassCount} Non Kelas
                      </span>
                    </div>
                  </div>

                  {importPreview.detectedMeta.namaGuru && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 rounded-xl p-3">
                      <p>
                        <span className="text-slate-500 dark:text-slate-400">Guru:</span>{' '}
                        <strong className="text-slate-900 dark:text-slate-100">{importPreview.detectedMeta.namaGuru}</strong>
                      </p>
                      <p>
                        <span className="text-slate-500 dark:text-slate-400">Madrasah:</span>{' '}
                        <strong className="text-slate-900 dark:text-slate-100">
                          {importPreview.detectedMeta.namaMadrasah || '-'}
                        </strong>
                      </p>
                      {importPreview.detectedMeta.kepalaMadrasah && (
                        <p>
                          <span className="text-slate-500 dark:text-slate-400">Kepala Madrasah:</span>{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {importPreview.detectedMeta.kepalaMadrasah}
                          </strong>
                        </p>
                      )}
                      {importPreview.detectedMeta.pengawasMadrasah && (
                        <p>
                          <span className="text-slate-500 dark:text-slate-400">Pengawas:</span>{' '}
                          <strong className="text-slate-900 dark:text-slate-100">
                            {importPreview.detectedMeta.pengawasMadrasah}
                          </strong>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Sample preview rows */}
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
                    {importPreview.entries.slice(0, 10).map((item) => (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.date} · Jam {item.jamKe || item.startTime} ·{' '}
                            {item.category === 'in_class'
                              ? `${item.className} (${item.subject})`
                              : 'Non Kelas'}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">{item.activity}</p>
                        </div>
                        <span className="text-[11px] font-mono text-emerald-800 dark:text-emerald-300 shrink-0">
                          {item.hasil}
                        </span>
                      </div>
                    ))}
                    {importPreview.entries.length > 10 && (
                      <p className="px-3 py-2 text-center text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45">
                        + {importPreview.entries.length - 10} entri lainnya siap diimpor...
                      </p>
                    )}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importReplaceMonth}
                      onChange={(e) => setImportReplaceMonth(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300"
                    />
                    Ganti catatan yang sudah ada di bulan{' '}
                    <strong>
                      {BULAN_INDONESIA[importPreview.detectedMonthIndex]} {importPreview.detectedYear}
                    </strong>{' '}
                    agar tidak duplikat
                  </label>

                  <div className="flex flex-wrap justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleConfirmImport(false)}
                      className="min-h-[42px] px-4 rounded-xl border border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 text-xs font-semibold"
                    >
                      Simpan ke Jurnal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmImport(true)}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Simpan &amp; Lanjutkan ke Terusan
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: TERUSAN OTOMATIS BULAN BERIKUTNYA */}
          {tab === 'terusan' && (
            <div className="space-y-4">
              {!hasAnyTerusanSource ? (
                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    Belum ada jurnal sumber maupun jadwal mengajar aktif
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Silakan impor file Excel/CSV jurnal bulan pertama, catat jurnal minimal 1 pekan di
                    Jurnal Mengajar, atau isi Jadwal Mengajar terlebih dahulu.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('import')}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Impor Excel Sekarang
                  </button>
                </div>
              ) : (
                <>
                  {/* Source & Target Config Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        1. Pola Sumber KBM
                      </label>
                      <select
                        value={sourceKey}
                        onChange={(e) => setSourceKey(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-semibold"
                      >
                        {availableMonths.map((m) => {
                          const key = `${m.year}-${String(m.monthIndex).padStart(2, '0')}`;
                          return (
                            <option key={key} value={key}>
                              {m.label} ({m.count} entri)
                            </option>
                          );
                        })}
                        {hasActiveSchedules && (
                          <option value="schedule">
                            Dari Jadwal Mengajar Aktif ({db.schedules.filter((s) => s.active && s.type === 'mengajar').length} slot)
                          </option>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        2. Mulai Bulan Tujuan
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={targetMonthIndex}
                          onChange={(e) => setTargetMonthIndex(Number(e.target.value))}
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2 text-xs font-semibold"
                        >
                          {BULAN_INDONESIA.map((name, idx) => (
                            <option key={name} value={idx}>
                              {name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={2024}
                          max={2035}
                          value={targetYear}
                          onChange={(e) => setTargetYear(Number(e.target.value) || 2026)}
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-mono font-semibold"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                        3. Durasi Terusan
                      </label>
                      <select
                        value={monthCount}
                        onChange={(e) => setMonthCount(Number(e.target.value))}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-semibold"
                      >
                        <option value={1}>1 Bulan ({BULAN_INDONESIA[targetMonthIndex]})</option>
                        <option value={2}>2 Bulan Berurutan</option>
                        <option value={3}>3 Bulan (1 Triwulan)</option>
                        <option value={6}>6 Bulan (1 Semester)</option>
                      </select>
                    </div>
                  </div>

                  {/* Weekday Patterns Extracted */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          Pola KBM &amp; Non Kelas Otomatis per Hari ({activeSlotsCount} slot aktif)
                        </h4>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Terusan menyesuaikan tanggal kalender bulan berikutnya secara otomatis sesuai hari
                          (Senin–Sabtu/Ahad).
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                      {([1, 2, 3, 4, 5, 6, 7] as DayOfWeek[]).map((dow) => {
                        const daySlots = patternsByDay.get(dow);
                        if (!daySlots || daySlots.length === 0) return null;
                        return (
                          <div
                            key={dow}
                            className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl overflow-hidden"
                          >
                            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between">
                              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                                Hari {DAY_NAMES[dow]}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                {daySlots.filter((s) => s.frequency !== 'disabled').length}/{daySlots.length}{' '}
                                kegiatan aktif
                              </span>
                            </div>
                            <div className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55">
                              {daySlots.map((slot) => (
                                <div
                                  key={slot.slotId}
                                  className={`px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                                    slot.frequency === 'disabled' ? 'opacity-50 bg-slate-50/60' : ''
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 glass:bg-white/52 font-mono text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                        Jam {slot.jamKe}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                          slot.category === 'in_class'
                                            ? 'bg-emerald-50 text-emerald-900 dark:text-emerald-200'
                                            : 'bg-amber-50 text-amber-900'
                                        }`}
                                      >
                                        {slot.category === 'in_class'
                                          ? `${slot.className} · ${slot.subject}`
                                          : 'Non Kelas'}
                                      </span>
                                      {sourceKey !== 'schedule' && (
                                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                          (muncul {slot.occurrencesInSource}/{slot.totalDaysForWeekday}x)
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-slate-700 dark:text-slate-300 font-medium mt-0.5 truncate">
                                      {slot.activity}
                                    </p>
                                  </div>

                                  <select
                                    value={slot.frequency}
                                    onChange={(e) =>
                                      handleCycleFrequency(slot.slotId, e.target.value as PatternFrequency)
                                    }
                                    className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/68 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300 shrink-0"
                                  >
                                    <option value="weekly">Setiap Pekan</option>
                                    <option value="first_occurrence">Awal Bulan Saja</option>
                                    <option value="disabled">Lewati / Nonaktif</option>
                                  </select>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Holiday Exclusions & Overwrite toggle */}
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Kecualikan Tanggal Libur / Tanggal Merah (opsional):
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={holidayInput}
                          onChange={(e) => setHolidayInput(e.target.value)}
                          className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/68 px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={handleAddHoliday}
                          className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-white text-xs font-semibold"
                        >
                          + Libur
                        </button>
                      </div>
                    </div>

                    {excludedDates.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {excludedDates.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setExcludedDates((prev) => prev.filter((x) => x !== d))}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-rose-800 dark:text-rose-200 text-[11px] font-mono inline-flex items-center gap-1"
                          >
                            {d} <X className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}

                    <label className="flex items-center gap-2 text-xs text-emerald-950 dark:text-emerald-100 font-medium cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={skipAcademicHolidays}
                        onChange={(e) => setSkipAcademicHolidays(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300"
                      />
                      Lewati otomatis tanggal libur dari menu Kalender Akademik ({activeAcademicHolidayCount}{' '}
                      agenda libur aktif)
                    </label>

                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={overwriteTarget}
                        onChange={(e) => setOverwriteTarget(e.target.checked)}
                        className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300"
                      />
                      Timpa entri yang sudah ada pada bulan tujuan (kosongkan centang untuk hanya mengisi
                      hari/jam yang belum ada)
                    </label>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={activeSlotsCount === 0}
                      onClick={() => handleExecuteTerusan(false)}
                      className="min-h-[46px] rounded-xl border border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 disabled:opacity-40 text-xs font-bold inline-flex items-center justify-center gap-2"
                    >
                      <CalendarPlus className="w-4 h-4" />
                      Terapkan Terusan ke Jurnal
                    </button>
                    <button
                      type="button"
                      disabled={activeSlotsCount === 0}
                      onClick={() => handleExecuteTerusan(true)}
                      className="min-h-[46px] rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs"
                    >
                      <Download className="w-4 h-4" />
                      Terapkan &amp; Unduh Excel (.xlsx)
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 3: IDENTITAS LAPORAN & UNDUH EXCEL / PDF */}
          {tab === 'identitas' && (
            <div className="space-y-4">
              {/* Quick Export Section */}
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                    Unduh Langsung Laporan Kinerja (Format Terusan)
                  </p>
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                    Menghasilkan file .xlsx / .pdf lengkap dengan Absensi S/I/A otomatis &amp; Kop Pengaturan
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={exportMonthIndex}
                    onChange={(e) => setExportMonthIndex(Number(e.target.value))}
                    className="min-h-[38px] rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-semibold"
                  >
                    {BULAN_INDONESIA.map((name, idx) => (
                      <option key={name} value={idx}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    value={exportYear}
                    onChange={(e) => setExportYear(Number(e.target.value) || 2026)}
                    className="w-20 min-h-[38px] rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-mono font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const fname = exportTerusanLaporanPDF({
                        year: exportYear,
                        monthIndex: exportMonthIndex,
                        journals: db.journals,
                        meta: metaForm,
                        attendances: db.attendances,
                        settings: db.journalSettings,
                        branding: db.branding,
                      });
                      setStatusFeedback(`File PDF ${fname} berhasil diunduh.`);
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fname = exportTerusanLaporanExcel({
                        year: exportYear,
                        monthIndex: exportMonthIndex,
                        journals: db.journals,
                        meta: metaForm,
                        attendances: db.attendances,
                        settings: db.journalSettings,
                      });
                      setStatusFeedback(`File Excel ${fname} berhasil diunduh.`);
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .xlsx
                  </button>
                </div>
              </div>

              {/* Editable Identitas Guru & Madrasah */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  { key: 'namaGuru' as const, label: 'Nama Guru' },
                  { key: 'pegIdGuru' as const, label: 'PEG ID / NIY Guru' },
                  { key: 'npk' as const, label: 'NPK' },
                  { key: 'noSertifikasi' as const, label: 'No. Sertifikasi' },
                  { key: 'pangkatGol' as const, label: 'Pangkat / Gol Ruang' },
                  { key: 'pendidikan' as const, label: 'Pendidikan Terakhir' },
                  { key: 'statusGuru' as const, label: 'Status Guru' },
                  { key: 'namaMadrasah' as const, label: 'Nama Madrasah / Sekolah' },
                  { key: 'alamatMadrasah' as const, label: 'Alamat Madrasah' },
                  { key: 'jumlahRuangKelas' as const, label: 'Jumlah Ruang Kelas' },
                  { key: 'statusMadrasah' as const, label: 'Status Madrasah / Akreditasi' },
                  { key: 'internet' as const, label: 'Ketersediaan Internet' },
                  { key: 'kepalaMadrasah' as const, label: 'Nama Kepala Madrasah' },
                  { key: 'pegIdKepala' as const, label: 'PEG ID / NIP Kepala Madrasah' },
                  { key: 'pengawasMadrasah' as const, label: 'Nama Pengawas Madrasah (opsional)' },
                  { key: 'nipPengawas' as const, label: 'NIP Pengawas Madrasah' },
                  { key: 'kotaTtd' as const, label: 'Kota Tanda Tangan (mis. Paser)' },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {field.label}
                    </label>
                    <input
                      type="text"
                      value={metaForm[field.key]}
                      onChange={(e) =>
                        setMetaForm((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateReportMeta(metaForm);
                    setStatusFeedback('Identitas Guru, Madrasah, dan Tanda Tangan Terusan disimpan.');
                  }}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold"
                >
                  Simpan Identitas Laporan
                </button>
              </div>
            </div>
          )}

          {/* TAB 4: INFO TEKNIS PENGGUNAAN TERUSAN OTOMATIS */}
          {tab === 'info' && (
            <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-4 space-y-1.5">
                <h4 className="font-bold text-emerald-950 dark:text-emerald-100 text-sm flex items-center gap-1.5">
                  <BookOpenCheck className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
                  Cara Kerja Terusan Otomatis
                </h4>
                <p className="leading-relaxed text-emerald-950/90 dark:text-emerald-100/90">
                  Sistem membaca pola hari (Senin–Sabtu/Ahad) dari bulan sumber yang dipilih (hasil Impor Excel, catatan manual, atau Jadwal Mengajar aktif), lalu memetakan setiap slot ke tanggal kalender yang sesuai di 1–6 bulan berikutnya secara otomatis.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-slate-100">Frekuensi Pola</p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    <strong>Setiap Pekan</strong> berulang tiap minggu; <strong>Awal Bulan Saja</strong> hanya masuk pada kemunculan pertama hari tersebut di bulan target; <strong>Lewati</strong> menonaktifkan slot.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-slate-100">Sinkronisasi Absensi &amp; Kelas</p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Kelas &amp; mapel baru dari Excel otomatis masuk ke Jadwal, Siswa, Absensi &amp; Nilai. Angka S/I/A pada laporan otomatis ditarik dari Absensi harian jika belum diisi manual.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
