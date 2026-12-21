import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  JournalReportMeta,
  LabuEntry,
  LabuMonthlyExtra,
} from '../types';
import { BULAN_INDONESIA, buildEffectiveReportMeta } from '../utils/journalTerusan';
import {
  HARI_LABU,
  ParsedLabuImportResult,
  exportLabuExcel,
  exportLabuMultiMonthExcel,
  exportLabuPDF,
  generateLabuTerusanForMonths,
  getAvailableLabuMonths,
  makeLabuMonthKey,
  parseLabuExcelOrCsv,
  syncLabuFromAppData,
} from '../utils/labuUtils';

interface LabuTerusanModalProps {
  open: boolean;
  initialTab?: 'terusan' | 'import' | 'identitas' | 'info';
  defaultTargetYear: number;
  defaultTargetMonth: number;
  db: AppDatabase;
  onClose: () => void;
  onSaveImportedLabu: (params: {
    nextEntries: LabuEntry[];
    nextExtras: Record<string, LabuMonthlyExtra>;
    nextClasses: ClassRoom[];
    nextMeta: JournalReportMeta;
    nextKopLines?: string[];
    focusYear: number;
    focusMonthIndex: number;
  }) => void;
  onApplyLabuTerusan: (params: {
    mergedEntries: LabuEntry[];
    mergedExtras: Record<string, LabuMonthlyExtra>;
    focusYear: number;
    focusMonthIndex: number;
  }) => void;
  onUpdateReportMeta: (nextMeta: JournalReportMeta) => void;
}

export const LabuTerusanModal: React.FC<LabuTerusanModalProps> = ({
  open,
  initialTab = 'terusan',
  defaultTargetYear,
  defaultTargetMonth,
  db,
  onClose,
  onSaveImportedLabu,
  onApplyLabuTerusan,
  onUpdateReportMeta,
}) => {
  const [tab, setTab] = useState<'terusan' | 'import' | 'identitas' | 'info'>(initialTab);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [importPreview, setImportPreview] = useState<ParsedLabuImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importReplaceMonth, setImportReplaceMonth] = useState(true);
  const [importFileName, setImportFileName] = useState('');

  const availableMonths = useMemo(
    () => getAvailableLabuMonths(db.labuEntries || []),
    [db.labuEntries]
  );

  const [sourceKey, setSourceKey] = useState<string>('');
  const [targetYear, setTargetYear] = useState<number>(defaultTargetYear);
  const [targetMonthIndex, setTargetMonthIndex] = useState<number>(defaultTargetMonth);
  const [monthCount, setMonthCount] = useState<number>(1);
  const [overwriteTarget, setOverwriteTarget] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const [metaForm, setMetaForm] = useState<JournalReportMeta>(() =>
    buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding)
  );
  const [exportYear, setExportYear] = useState<number>(defaultTargetYear);
  const [exportMonthIndex, setExportMonthIndex] = useState<number>(defaultTargetMonth);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setStatusFeedback(null);
    setImportError(null);
    setMetaForm(buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding));

    const latest = availableMonths[0];
    if (latest) {
      setSourceKey(makeLabuMonthKey(latest.year, latest.monthIndex));
      const nextDt = new Date(latest.year, latest.monthIndex + 1, 1);
      setTargetYear(defaultTargetYear ?? nextDt.getFullYear());
      setTargetMonthIndex(defaultTargetMonth ?? nextDt.getMonth());
      setExportYear(latest.year);
      setExportMonthIndex(latest.monthIndex);
    } else {
      setSourceKey('auto_app');
      setTargetYear(defaultTargetYear);
      setTargetMonthIndex(defaultTargetMonth);
      setExportYear(defaultTargetYear);
      setExportMonthIndex(defaultTargetMonth);
    }
  }, [
    open,
    initialTab,
    defaultTargetYear,
    defaultTargetMonth,
    availableMonths,
    db.journalReportMeta,
    db.profile,
    db.branding,
  ]);

  const sourcePreviewEntries = useMemo(() => {
    if (sourceKey === 'auto_app') {
      return syncLabuFromAppData({
        year: targetYear,
        monthIndex: targetMonthIndex,
        journals: db.journals,
        schedules: db.schedules,
        classes: db.classes,
        students: db.students,
        attendances: db.attendances,
      });
    }
    const [yStr, mStr] = sourceKey.split('-');
    const y = Number(yStr);
    const mIdx = Number(mStr) - 1;
    return (db.labuEntries || [])
      .filter((e) => e.year === y && e.monthIndex === mIdx)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));
  }, [
    sourceKey,
    targetYear,
    targetMonthIndex,
    db.labuEntries,
    db.journals,
    db.schedules,
    db.classes,
    db.students,
    db.attendances,
  ]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportPreview(null);
    setImportFileName(file.name);

    try {
      const parsed = await parseLabuExcelOrCsv(file, db.classes);
      setImportPreview(parsed);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file Labu Excel/CSV.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = (jumpToTerusan: boolean) => {
    if (!importPreview) return;

    const existing = db.labuEntries || [];
    const baseEntries = importReplaceMonth
      ? existing.filter(
          (e) =>
            !(
              e.year === importPreview.detectedYear &&
              e.monthIndex === importPreview.detectedMonthIndex
            )
        )
      : [...existing];

    const nextEntries = [...baseEntries, ...importPreview.entries].sort(
      (a, b) =>
        a.year - b.year ||
        a.monthIndex - b.monthIndex ||
        a.dayOfWeek - b.dayOfWeek ||
        a.jamKe.localeCompare(b.jamKe)
    );

    const mKey = makeLabuMonthKey(importPreview.detectedYear, importPreview.detectedMonthIndex);
    const nextExtras: Record<string, LabuMonthlyExtra> = {
      ...(db.labuMonthlyExtras || {}),
      [mKey]: {
        monthKey: mKey,
        tahunAjaran: importPreview.detectedTahunAjaran,
        tugasTambahanLabel: importPreview.detectedTugasTambahanLabel,
        tugasTambahanJam: importPreview.detectedTugasTambahanJam,
      },
    };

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

    onSaveImportedLabu({
      nextEntries,
      nextExtras,
      nextClasses: importPreview.updatedClasses,
      nextMeta,
      nextKopLines: importPreview.detectedKopLines,
      focusYear: importPreview.detectedYear,
      focusMonthIndex: importPreview.detectedMonthIndex,
    });

    setSourceKey(mKey);
    const nextDt = new Date(importPreview.detectedYear, importPreview.detectedMonthIndex + 1, 1);
    setTargetYear(nextDt.getFullYear());
    setTargetMonthIndex(nextDt.getMonth());
    setExportYear(importPreview.detectedYear);
    setExportMonthIndex(importPreview.detectedMonthIndex);

    setStatusFeedback(
      `Berhasil mengimpor ${importPreview.entries.length} baris wajib mengajar Labu untuk ${
        BULAN_INDONESIA[importPreview.detectedMonthIndex]
      } ${importPreview.detectedYear}.`
    );
    setImportPreview(null);

    if (jumpToTerusan) {
      setTab('terusan');
    }
  };

  const handleExecuteTerusan = (andDownloadExcel: boolean) => {
    if (sourcePreviewEntries.length === 0) return;
    const sourceExtra =
      sourceKey !== 'auto_app' ? db.labuMonthlyExtras?.[sourceKey] : undefined;

    const result = generateLabuTerusanForMonths({
      sourceEntries: sourcePreviewEntries,
      sourceExtra,
      targetStartYear: targetYear,
      targetStartMonthIndex: targetMonthIndex,
      monthCount,
      existingLabuEntries: db.labuEntries || [],
      existingExtras: db.labuMonthlyExtras || {},
      classes: db.classes,
      students: db.students,
      attendances: db.attendances,
      overwriteTargetMonths: overwriteTarget,
      defaultAcademicYear: db.profile.academicYear || `${targetYear}/${targetYear + 1}`,
    });

    onApplyLabuTerusan({
      mergedEntries: result.mergedEntries,
      mergedExtras: result.mergedExtras,
      focusYear: targetYear,
      focusMonthIndex: targetMonthIndex,
    });

    let exportedFilename = '';
    if (andDownloadExcel) {
      exportedFilename = exportLabuMultiMonthExcel({
        months: result.monthsSummary.map((m) => ({
          year: m.year,
          monthIndex: m.monthIndex,
        })),
        entries: result.mergedEntries,
        extras: result.mergedExtras,
        meta: metaForm,
        settings: db.labuSettings,
      });
    }

    const summaryText = result.monthsSummary
      .map((s) => `${s.label} (${s.count} baris)`)
      .join(', ');

    setStatusFeedback(
      result.createdCount > 0
        ? `Terusan Labu berhasil membuat ${result.createdCount} baris untuk: ${summaryText}.${
            andDownloadExcel ? ` File Excel (${exportedFilename}) telah diunduh.` : ''
          }`
        : `Data Labu untuk bulan tujuan sudah ada.${
            andDownloadExcel ? ` File Excel (${exportedFilename}) telah diunduh.` : ' Centang opsi timpa jika ingin memperbarui.'
          }`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between gap-3 bg-emerald-950 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-800/80 border border-emerald-700 flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Terusan &amp; Impor Excel Labu (Laporan Bulanan)
              </h3>
              <p className="text-xs text-emerald-200 truncate">
                Impor format LABU MIFTAH 22 kolom, terusan otomatis antarbulan, &amp; unduh PDF/Excel resmi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-emerald-200 hover:bg-emerald-900 shrink-0"
            aria-label="Tutup modal Labu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 sm:px-6 pt-3 pb-2 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex flex-wrap gap-2">
          {[
            { id: 'terusan' as const, label: 'Terusan Bulan Berikutnya', icon: CalendarPlus },
            { id: 'import' as const, label: 'Impor Excel / CSV Labu', icon: Upload },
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

        <div className="p-5 sm:p-6 space-y-4 max-h-[72vh] overflow-y-auto">
          {statusFeedback && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-950 dark:text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed font-medium">{statusFeedback}</p>
            </div>
          )}

          {tab === 'import' && (
            <div className="space-y-4">
              <div className="rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45 p-5 text-center space-y-3">
                <FileSpreadsheet className="w-9 h-9 text-emerald-800 dark:text-emerald-300 mx-auto" />
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Unggah File Laporan Bulanan / Labu (.xlsx, .xls, .csv)
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 max-w-lg mx-auto leading-relaxed">
                    Mendukung langsung format <strong>LABU MIFTAH</strong> (Wajib Mengajar Tiap Minggu, Jumlah Murid L/P, Presentasi Guru &amp; Siswa, KET, Tugas Tambahan, dan Tanda Tangan).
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
                  Pilih File Excel / CSV Labu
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
                        Pratinjau Hasil Pembacaan Labu
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                        {BULAN_INDONESIA[importPreview.detectedMonthIndex]} {importPreview.detectedYear} · TA{' '}
                        {importPreview.detectedTahunAjaran}
                      </h4>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200 text-xs font-mono font-bold">
                      {importPreview.entries.length} Baris Wajib Mengajar
                    </span>
                  </div>

                  <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
                    {importPreview.entries.map((item) => (
                      <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {HARI_LABU[item.dayOfWeek]} · Jam {item.jamKe} ({item.jumlahJam} JP) ·{' '}
                            {item.className}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {item.subject} · Murid: {item.muridL}L + {item.muridP}P = {item.muridTotal}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 shrink-0">
                          S:{item.siswaSakit} I:{item.siswaIzin} A:{item.siswaAlpa}
                        </span>
                      </div>
                    ))}
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={importReplaceMonth}
                      onChange={(e) => setImportReplaceMonth(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300"
                    />
                    Ganti data Labu bulan{' '}
                    <strong>
                      {BULAN_INDONESIA[importPreview.detectedMonthIndex]} {importPreview.detectedYear}
                    </strong>{' '}
                    agar tidak duplikat
                  </label>

                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleConfirmImport(false)}
                      className="min-h-[42px] px-4 rounded-xl border border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 text-xs font-semibold"
                    >
                      Simpan ke Labu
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

          {tab === 'terusan' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    1. Pola Sumber Labu
                  </label>
                  <select
                    value={sourceKey}
                    onChange={(e) => setSourceKey(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-semibold"
                  >
                    {availableMonths.map((m) => {
                      const key = makeLabuMonthKey(m.year, m.monthIndex);
                      return (
                        <option key={key} value={key}>
                          {m.label} ({m.count} baris)
                        </option>
                      );
                    })}
                    <option value="auto_app">Sinkron Otomatis dari Jurnal/Jadwal</option>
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

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    Daftar Slot Wajib Mengajar ({sourcePreviewEntries.length} baris)
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    Murid L/P &amp; Absensi Siswa S/I/A diperbarui otomatis pada bulan tujuan
                  </span>
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
                  {sourcePreviewEntries.length === 0 ? (
                    <p className="p-4 text-center text-slate-500 dark:text-slate-400">
                      Belum ada slot wajib mengajar pada sumber yang dipilih.
                    </p>
                  ) : (
                    sourcePreviewEntries.map((item) => (
                      <div key={item.id} className="px-4 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-emerald-900 dark:text-emerald-200">{HARI_LABU[item.dayOfWeek]}</span> ·{' '}
                          <span className="font-mono">Jam {item.jamKe}</span> ({item.jumlahJam} JP) ·{' '}
                          <strong>{item.className}</strong> — {item.subject}
                        </div>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                          {item.muridL}L/{item.muridP}P ({item.muridTotal})
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteTarget}
                  onChange={(e) => setOverwriteTarget(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300"
                />
                Timpa data Labu yang sudah ada pada bulan tujuan
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={sourcePreviewEntries.length === 0}
                  onClick={() => handleExecuteTerusan(false)}
                  className="min-h-[46px] rounded-xl border border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 disabled:opacity-40 text-xs font-bold inline-flex items-center justify-center gap-2"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Terapkan Terusan ke Labu
                </button>
                <button
                  type="button"
                  disabled={sourcePreviewEntries.length === 0}
                  onClick={() => handleExecuteTerusan(true)}
                  className="min-h-[46px] rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  Terapkan &amp; Unduh Excel (.xlsx)
                </button>
              </div>
            </div>
          )}

          {tab === 'identitas' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                    Unduh Langsung Laporan Bulanan (Labu)
                  </p>
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300 mt-0.5">
                    Format 22 kolom persis seperti LABU MIFTAH dengan Kop Surat &amp; Tanda Tangan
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
                      const fname = exportLabuPDF({
                        year: exportYear,
                        monthIndex: exportMonthIndex,
                        entries: db.labuEntries || [],
                        extra: db.labuMonthlyExtras?.[makeLabuMonthKey(exportYear, exportMonthIndex)],
                        meta: metaForm,
                        settings: db.labuSettings,
                        branding: db.branding,
                      });
                      setStatusFeedback(`File PDF ${fname} berhasil diunduh.`);
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fname = exportLabuExcel({
                        year: exportYear,
                        monthIndex: exportMonthIndex,
                        entries: db.labuEntries || [],
                        extra: db.labuMonthlyExtras?.[makeLabuMonthKey(exportYear, exportMonthIndex)],
                        meta: metaForm,
                        settings: db.labuSettings,
                      });
                      setStatusFeedback(`File Excel ${fname} berhasil diunduh.`);
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .xlsx
                  </button>
                </div>
              </div>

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
                  { key: 'pengawasMadrasah' as const, label: 'Nama Pengawas Madrasah' },
                  { key: 'nipPengawas' as const, label: 'NIP Pengawas Madrasah' },
                  { key: 'kotaTtd' as const, label: 'Kota Tanda Tangan' },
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
                    setStatusFeedback('Identitas Guru, Madrasah, dan Tanda Tangan disimpan.');
                  }}
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold"
                >
                  Simpan Identitas Laporan
                </button>
              </div>
            </div>
          )}

          {tab === 'info' && (
            <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-4 space-y-1.5">
                <h4 className="font-bold text-emerald-950 dark:text-emerald-100 text-sm">
                  Teknis Fitur Labu (Laporan Bulanan) &amp; Terusan
                </h4>
                <p className="leading-relaxed text-emerald-950/90 dark:text-emerald-100/90">
                  Labu merekap beban mengajar mingguan per hari (HARI, JUMLAH JAM, JAM KE-, KELAS, L/P/JUMLAH, PRESENTASI GURU, PRESENTASI SISWA, KET, Tugas Tambahan, dan Jumlah) sesuai standar dokumen resmi MTsS Trubus Iman.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-slate-100">Sinkron Data Santri &amp; Absensi</p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Saat Anda klik <strong>Sinkron Jadwal &amp; Absensi</strong> atau menjalankan <strong>Terusan Otomatis</strong>, sistem otomatis menghitung jumlah santri L/P dari Data Siswa dan jumlah S/I/A dari Absensi bulan bersangkutan.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-1">
                  <p className="font-bold text-slate-900 dark:text-slate-100">Kop Gambar, Format Halaman &amp; Preview</p>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                    Gunakan tombol <strong>Pengaturan &amp; Preview</strong> di halaman Labu untuk mengimpor gambar Kop Surat, mengatur kertas A4/F4 &amp; orientasi, lalu melihat pratinjau penuh sebelum mengunduh PDF/Excel.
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
