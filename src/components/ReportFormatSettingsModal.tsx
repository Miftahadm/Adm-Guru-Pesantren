import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  RotateCcw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  JournalCategory,
  LabuEntry,
  PageOrientation,
  PaperSize,
  ReportPageSettings,
} from '../types';
import { DEFAULT_KOP_LINES, createDefaultReportSettings } from '../data/defaultData';
import {
  BULAN_INDONESIA,
  buildEffectiveReportMeta,
  buildTerusanJournalPreviewRows,
  exportTerusanLaporanExcel,
  exportTerusanLaporanPDF,
  readKopImageFile,
  readSignatureImageFile,
} from '../utils/journalTerusan';
import {
  HARI_LABU,
  exportLabuExcel,
  exportLabuPDF,
  formatLabuPct,
  makeLabuMonthKey,
} from '../utils/labuUtils';
import { BrandLogo } from './BrandLogo';

interface ReportFormatSettingsModalProps {
  open: boolean;
  mode: 'journal' | 'labu';
  initialTab?: 'settings' | 'preview';
  year: number;
  monthIndex: number;
  categoryFilter?: 'all' | JournalCategory;
  db: AppDatabase;
  onClose: () => void;
  onSaveSettings: (next: ReportPageSettings) => void;
}

export const ReportFormatSettingsModal: React.FC<ReportFormatSettingsModalProps> = ({
  open,
  mode,
  initialTab = 'settings',
  year,
  monthIndex,
  categoryFilter = 'all',
  db,
  onClose,
  onSaveSettings,
}) => {
  const [tab, setTab] = useState<'settings' | 'preview'>(initialTab);
  const [previewYear, setPreviewYear] = useState(year);
  const [previewMonthIndex, setPreviewMonthIndex] = useState(monthIndex);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [kopError, setKopError] = useState<string | null>(null);
  const kopFileRef = useRef<HTMLInputElement | null>(null);

  const currentSettings = useMemo<ReportPageSettings>(() => {
    const raw = mode === 'journal' ? db.journalSettings : db.labuSettings;
    return raw ? { ...createDefaultReportSettings('landscape'), ...raw } : createDefaultReportSettings('landscape');
  }, [mode, db.journalSettings, db.labuSettings]);

  const [form, setForm] = useState<ReportPageSettings>(currentSettings);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setPreviewYear(year);
    setPreviewMonthIndex(monthIndex);
    setForm(currentSettings);
    setFeedback(null);
    setKopError(null);
  }, [open, initialTab, year, monthIndex, currentSettings]);

  const meta = useMemo(
    () => buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding),
    [db.journalReportMeta, db.profile, db.branding]
  );

  const journalPreviewRows = useMemo(
    () =>
      mode === 'journal'
        ? buildTerusanJournalPreviewRows({
            year: previewYear,
            monthIndex: previewMonthIndex,
            journals: db.journals,
            attendances: db.attendances,
            categoryFilter,
          })
        : [],
    [mode, previewYear, previewMonthIndex, db.journals, db.attendances, categoryFilter]
  );

  const labuMonthEntries = useMemo<LabuEntry[]>(() => {
    if (mode !== 'labu') return [];
    return (db.labuEntries || [])
      .filter((e) => e.year === previewYear && e.monthIndex === previewMonthIndex)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));
  }, [mode, db.labuEntries, previewYear, previewMonthIndex]);

  const labuExtra = useMemo(() => {
    const mKey = makeLabuMonthKey(previewYear, previewMonthIndex);
    return (
      db.labuMonthlyExtras?.[mKey] || {
        monthKey: mKey,
        tahunAjaran: db.profile.academicYear || `${previewYear}/${previewYear + 1}`,
        tugasTambahanLabel: '-',
        tugasTambahanJam: 0,
      }
    );
  }, [db.labuMonthlyExtras, db.profile.academicYear, previewYear, previewMonthIndex]);

  if (!open) return null;

  const handleKopImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setKopError(null);
    try {
      const dataUrl = await readKopImageFile(file);
      const updated: ReportPageSettings = {
        ...form,
        kopMode: 'image',
        kopImageDataUrl: dataUrl,
      };
      setForm(updated);
      onSaveSettings(updated);
      setFeedback('Gambar Kop Surat berhasil diimpor dan otomatis diaktifkan.');
    } catch (err) {
      setKopError(err instanceof Error ? err.message : 'Gagal membaca file gambar kop.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSignatureUpload = async (
    field: 'guruSignatureDataUrl' | 'kepalaSignatureDataUrl' | 'pengawasSignatureDataUrl' | 'stempelDataUrl',
    label: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setKopError(null);
    try {
      const dataUrl = await readSignatureImageFile(file);
      const updated: ReportPageSettings = {
        ...form,
        [field]: dataUrl,
      };
      setForm(updated);
      onSaveSettings(updated);
      setFeedback(`${label} berhasil diunggah dan siap dicetak pada PDF.`);
    } catch (err) {
      setKopError(err instanceof Error ? err.message : `Gagal membaca gambar ${label}.`);
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = () => {
    onSaveSettings(form);
    setFeedback(
      `Pengaturan format ${mode === 'journal' ? 'Jurnal Mengajar' : 'Labu (Laporan Bulanan)'} berhasil disimpan.`
    );
  };

  const handleDownloadPDF = () => {
    onSaveSettings(form);
    if (mode === 'journal') {
      const fname = exportTerusanLaporanPDF({
        year: previewYear,
        monthIndex: previewMonthIndex,
        journals: db.journals,
        meta,
        attendances: db.attendances,
        settings: form,
        branding: db.branding,
        categoryFilter,
      });
      setFeedback(`File PDF ${fname} berhasil diunduh.`);
    } else {
      const fname = exportLabuPDF({
        year: previewYear,
        monthIndex: previewMonthIndex,
        entries: db.labuEntries || [],
        extra: labuExtra,
        meta,
        settings: form,
        branding: db.branding,
      });
      setFeedback(`File PDF ${fname} berhasil diunduh.`);
    }
  };

  const handleDownloadExcel = () => {
    onSaveSettings(form);
    if (mode === 'journal') {
      const fname = exportTerusanLaporanExcel({
        year: previewYear,
        monthIndex: previewMonthIndex,
        journals: db.journals,
        meta,
        attendances: db.attendances,
        settings: form,
      });
      setFeedback(`File Excel ${fname} berhasil diunduh.`);
    } else {
      const fname = exportLabuExcel({
        year: previewYear,
        monthIndex: previewMonthIndex,
        entries: db.labuEntries || [],
        extra: labuExtra,
        meta,
        settings: form,
      });
      setFeedback(`File Excel ${fname} berhasil diunduh.`);
    }
  };

  const monthName = BULAN_INDONESIA[previewMonthIndex] || 'Bulan';
  const lastDay = new Date(previewYear, previewMonthIndex + 1, 0).getDate();
  const totalLabuJam =
    (labuExtra.tugasTambahanJam || 0) +
    labuMonthEntries.reduce((acc, item) => acc + (Number(item.jumlahJam) || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-emerald-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-800/80 border border-emerald-700 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">
                Pengaturan Format &amp; Preview{' '}
                {mode === 'journal' ? 'Jurnal Mengajar' : 'Labu (Laporan Bulanan)'}
              </h3>
              <p className="text-xs text-emerald-200 truncate">
                Atur gambar Kop Surat kustom, ukuran kertas (A4/F4), orientasi halaman, dan pratinjau sebelum unduh PDF/Excel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-emerald-200 hover:bg-emerald-900 shrink-0"
            aria-label="Tutup pengaturan format"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="px-5 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'settings'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              Kop Surat &amp; Format Halaman
            </button>
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                tab === 'preview'
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Pratinjau &amp; Unduh PDF / Excel
            </button>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 glass:bg-white/68 border border-slate-200 dark:border-slate-700 glass:border-white/75 uppercase">
              {form.paperSize} · {form.orientation === 'landscape' ? 'Lanskap' : 'Potret'}
            </span>
            <span className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 glass:bg-white/68 border border-slate-200 dark:border-slate-700 glass:border-white/75">
              {form.kopMode === 'image' && form.kopImageDataUrl ? 'Kop Gambar' : 'Kop Teks'}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[76vh] overflow-y-auto">
          {feedback && (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 flex items-center gap-2 text-xs text-emerald-950 dark:text-emerald-100 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {tab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Kop Surat Configuration */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">1. Sumber Kop Surat Resmi</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Pilih menggunakan Gambar Banner Kop Surat hasil scan/desain sekolah, atau Kop Teks 5 baris + Logo Pesantren.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52">
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, kopMode: 'image' }))}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                        form.kopMode === 'image'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      Gambar Kop Kustom
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, kopMode: 'text' }))}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                        form.kopMode === 'text'
                          ? 'bg-emerald-800 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                      }`}
                    >
                      Kop Teks 5 Baris + Logo
                    </button>
                  </div>

                  {form.kopMode === 'image' ? (
                    <div className="space-y-3">
                      <input
                        ref={kopFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleKopImageUpload}
                        className="hidden"
                      />

                      {form.kopImageDataUrl ? (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 space-y-3">
                          <img
                            src={form.kopImageDataUrl}
                            alt="Preview Gambar Kop Surat"
                            className="w-full max-h-36 object-contain rounded-lg bg-white dark:bg-slate-900 glass:bg-white/68 border border-slate-200 dark:border-slate-700 glass:border-white/75"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => kopFileRef.current?.click()}
                              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <ImagePlus className="w-3.5 h-3.5" />
                              Ganti Gambar Kop
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  kopImageDataUrl: null,
                                  kopMode: 'text',
                                }))
                              }
                              className="min-h-[38px] px-3 rounded-xl border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 text-rose-800 dark:text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus Gambar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border-2 border-dashed border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45 p-5 text-center space-y-2.5">
                          <ImagePlus className="w-8 h-8 text-emerald-800 dark:text-emerald-300 mx-auto" />
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                            Belum ada gambar kop tersimpan
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                            Unggah file PNG/JPG lebar penuh (disarankan rasio memanjang mis. 1400×240 px) agar langsung tercetak sebagai kop resmi PDF.
                          </p>
                          <button
                            type="button"
                            onClick={() => kopFileRef.current?.click()}
                            className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <ImagePlus className="w-4 h-4" />
                            Impor Gambar Kop (.png / .jpg)
                          </button>
                        </div>
                      )}
                      {kopError && <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{kopError}</p>}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Baris Teks Kop Surat (digunakan pada PDF &amp; Excel)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({ ...prev, kopLines: [...DEFAULT_KOP_LINES] }))
                          }
                          className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Reset Default
                        </button>
                      </div>
                      {[0, 1, 2, 3, 4].map((idx) => (
                        <input
                          key={idx}
                          type="text"
                          value={form.kopLines[idx] ?? ''}
                          onChange={(e) => {
                            const nextLines = [...(form.kopLines || DEFAULT_KOP_LINES)];
                            while (nextLines.length <= idx) nextLines.push('');
                            nextLines[idx] = e.target.value;
                            setForm((prev) => ({ ...prev, kopLines: nextLines }));
                          }}
                          placeholder={`Baris Kop ${idx + 1}`}
                          className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Section 3: Digital Signatures & Stamp */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 space-y-3.5">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      3. Tanda Tangan Digital &amp; Stempel Transparan (PNG/JPG)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Unggah tanda tangan transparan (.png) dan stempel madrasah agar dokumen PDF siap kirim tanpa perlu cetak fisik.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          field: 'guruSignatureDataUrl' as const,
                          label: 'TTD Guru Mapel',
                          sub: meta.namaGuru,
                        },
                        {
                          field: 'kepalaSignatureDataUrl' as const,
                          label: 'TTD Kepala Madrasah',
                          sub: meta.kepalaMadrasah,
                        },
                        {
                          field: 'pengawasSignatureDataUrl' as const,
                          label: 'TTD Pengawas Madrasah',
                          sub: meta.pengawasMadrasah || 'Opsional',
                        },
                        {
                          field: 'stempelDataUrl' as const,
                          label: 'Stempel Madrasah',
                          sub: 'Tercetak di sisi Kepala Madrasah',
                        },
                      ] as const
                    ).map((slot) => {
                      const val = form[slot.field];
                      return (
                        <div
                          key={slot.field}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50/70 dark:bg-slate-800/60 glass:bg-white/40 p-3 flex flex-col justify-between gap-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">{slot.label}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{slot.sub}</p>
                            </div>
                            {val && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = { ...form, [slot.field]: null };
                                  setForm(updated);
                                  onSaveSettings(updated);
                                }}
                                className="p-1.5 rounded-lg text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/70"
                                title={`Hapus ${slot.label}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {val ? (
                            <div className="h-14 rounded-lg bg-white dark:bg-slate-900 glass:bg-white/68 border border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-center p-1">
                              <img
                                src={val}
                                alt={slot.label}
                                className="max-h-12 max-w-full object-contain"
                              />
                            </div>
                          ) : (
                            <div className="h-14 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 glass:border-white/80 bg-white/60 flex items-center justify-center text-[11px] text-slate-400 dark:text-slate-500">
                              Belum ada gambar
                            </div>
                          )}

                          <label className="min-h-[34px] px-3 rounded-lg bg-white dark:bg-slate-900 glass:bg-white/68 border border-slate-200 dark:border-slate-700 glass:border-white/75 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 hover:border-emerald-300 dark:hover:border-emerald-600 text-slate-700 dark:text-slate-300 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                            <ImagePlus className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-300" />
                            <span>{val ? 'Ganti Gambar' : 'Unggah PNG/JPG'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) => handleSignatureUpload(slot.field, slot.label, e)}
                              className="hidden"
                            />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right: Page Format Settings */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 space-y-4">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">2. Format Kertas &amp; Tata Letak</h4>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Ukuran Kertas PDF
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['a4', 'f4'] as PaperSize[]).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, paperSize: sz }))}
                          className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                            form.paperSize === sz
                              ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {sz === 'f4' ? 'F4 / Folio (215×330)' : 'A4 (210×297)'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Orientasi Halaman
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        { id: 'landscape', label: 'Lanskap (Mendatar)' },
                        { id: 'portrait', label: 'Potret (Tegak)' },
                      ] as Array<{ id: PageOrientation; label: string }>).map((o) => (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, orientation: o.id }))}
                          className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                            form.orientation === o.id
                              ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                      Ukuran Teks Tabel PDF
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {[
                        { id: 'compact' as const, label: 'Ringkas (Muat 1 Halaman)' },
                        { id: 'normal' as const, label: 'Normal (Lebih Lega)' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, fontSize: f.id }))}
                          className={`min-h-[40px] rounded-xl border text-xs font-semibold px-2 ${
                            form.fontSize === f.id
                              ? 'border-emerald-800 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.includeSignature}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, includeSignature: e.target.checked }))
                        }
                        className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300"
                      />
                      Sertakan Blok Tanda Tangan di bagian bawah laporan
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.includePengawas}
                        disabled={!form.includeSignature}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, includePengawas: e.target.checked }))
                        }
                        className="rounded border-slate-300 dark:border-slate-600 glass:border-white/80 text-emerald-800 dark:text-emerald-300 disabled:opacity-40"
                      />
                      Tampilkan kolom Pengawas Madrasah pada tanda tangan
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2">
                    <button
                      type="button"
                      onClick={handleSave}
                      className="min-h-[44px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
                    >
                      Simpan Format
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSaveSettings(form);
                        setTab('preview');
                      }}
                      className="min-h-[44px] rounded-xl border border-emerald-800 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <Eye className="w-4 h-4" />
                      Lihat Preview
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'preview' && (
            <div className="space-y-4">
              {/* Preview Controls */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Periode Pratinjau:</span>
                  <select
                    value={previewMonthIndex}
                    onChange={(e) => setPreviewMonthIndex(Number(e.target.value))}
                    className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-semibold"
                  >
                    {BULAN_INDONESIA.map((b, i) => (
                      <option key={b} value={i}>
                        {b}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={2024}
                    max={2035}
                    value={previewYear}
                    onChange={(e) => setPreviewYear(Number(e.target.value) || 2026)}
                    className="w-20 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-mono font-semibold"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    className="min-h-[40px] px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <FileText className="w-4 h-4" />
                    Unduh PDF ({form.paperSize.toUpperCase()})
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadExcel}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Unduh Excel (.xlsx)
                  </button>
                </div>
              </div>

              {/* Paper Sheet Preview */}
              <div className="bg-slate-200/70 rounded-2xl p-3 sm:p-5 overflow-x-auto">
                <div
                  className={`mx-auto bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-300 dark:border-slate-600 glass:border-white/80 shadow-md p-5 sm:p-7 text-slate-900 dark:text-slate-100 space-y-4 ${
                    form.orientation === 'landscape' ? 'min-w-[820px] max-w-[960px]' : 'min-w-[600px] max-w-[680px]'
                  }`}
                >
                  {/* Kop Preview */}
                  {form.kopMode === 'image' && form.kopImageDataUrl ? (
                    <div className="pb-2 border-b-2 border-emerald-900">
                      <img
                        src={form.kopImageDataUrl}
                        alt="Kop Surat Dokumen"
                        className="w-full max-h-28 object-contain mx-auto"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-4 pb-3 border-b-2 border-emerald-900">
                      <BrandLogo logoDataUrl={db.branding.logoDataUrl} size="lg" />
                      <div className="flex-1 text-center leading-snug">
                        {(form.kopLines.length ? form.kopLines : DEFAULT_KOP_LINES).map((line, i) => (
                          <p
                            key={i}
                            className={
                              i === 2
                                ? 'text-sm font-extrabold text-emerald-900 dark:text-emerald-200 uppercase'
                                : i < 2
                                  ? 'text-xs font-bold text-slate-800 dark:text-slate-200 uppercase'
                                  : 'text-[10px] text-slate-600 dark:text-slate-300'
                            }
                          >
                            {line}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Document Title */}
                  <div className="text-center">
                    <h4 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide">
                      {mode === 'journal'
                        ? 'JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN'
                        : `LAPORAN BULANAN TAHUN AJARAN ${(
                            labuExtra.tahunAjaran || `${previewYear}/${previewYear + 1}`
                          ).replace('/', '-')}`}
                    </h4>
                    <p className="text-xs font-bold mt-0.5">
                      BULAN : {monthName.toUpperCase()} {previewYear}
                    </p>
                  </div>

                  {/* Identitas 2 Kolom */}
                  <div className="grid grid-cols-2 gap-4 text-[10px] bg-slate-50/70 dark:bg-slate-800/60 glass:bg-white/40 rounded-xl p-3 border border-slate-200 dark:border-slate-700 glass:border-white/75">
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-800 dark:text-slate-200 mb-1">IDENTITAS GURU</p>
                      <p>Nama Guru : <strong>{meta.namaGuru}</strong></p>
                      <p>NPK / PEG ID : {meta.npk} / {meta.pegIdGuru}</p>
                      <p>No. Sertifikasi : {meta.noSertifikasi}</p>
                      <p>Pangkat/Gol : {meta.pangkatGol} · {meta.pendidikan}</p>
                      <p>Status Guru : {meta.statusGuru}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-800 dark:text-slate-200 mb-1">IDENTITAS MADRASAH</p>
                      <p>Nama Madrasah : <strong>{meta.namaMadrasah}</strong></p>
                      <p>Alamat : {meta.alamatMadrasah}</p>
                      <p>Jumlah Ruang Kelas : {meta.jumlahRuangKelas}</p>
                      <p>Status Madrasah : {meta.statusMadrasah}</p>
                      <p>Internet : {meta.internet}</p>
                    </div>
                  </div>

                  {/* Table Preview */}
                  {mode === 'journal' ? (
                    <div className="overflow-x-auto border border-slate-300 dark:border-slate-600 glass:border-white/80 rounded">
                      <table className="w-full border-collapse text-[9.5px]">
                        <thead>
                          <tr className="bg-emerald-900 text-white text-center">
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">No</th>
                            <th colSpan={4} className="border border-emerald-700 px-1.5 py-1">HARI / Tanggal</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Jam Ke-</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Kelas</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Mata Pelajaran</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Kegiatan / Materi</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Hasil</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Vol</th>
                            <th colSpan={3} className="border border-emerald-700 px-1.5 py-1">Absensi</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1.5 py-1">Ket</th>
                          </tr>
                          <tr className="bg-emerald-800 text-white text-center">
                            <th className="border border-emerald-700 px-1 py-0.5">Hari</th>
                            <th className="border border-emerald-700 px-1 py-0.5">Tgl</th>
                            <th className="border border-emerald-700 px-1 py-0.5">Bulan</th>
                            <th className="border border-emerald-700 px-1 py-0.5">Tahun</th>
                            <th className="border border-emerald-700 px-1 py-0.5">S</th>
                            <th className="border border-emerald-700 px-1 py-0.5">I</th>
                            <th className="border border-emerald-700 px-1 py-0.5">A</th>
                          </tr>
                        </thead>
                        <tbody>
                          {journalPreviewRows.length === 0 ? (
                            <tr>
                              <td colSpan={15} className="p-4 text-center text-slate-500 dark:text-slate-400">
                                Belum ada catatan jurnal pada {monthName} {previewYear}.
                              </td>
                            </tr>
                          ) : (
                            journalPreviewRows.slice(0, 25).map((r, i) => (
                              <tr key={i} className={i % 2 === 1 ? 'bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45' : ''}>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.no}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">{r.hari}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.tgl}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">{r.bulan}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.tahun}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center font-mono">{r.jamKe}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.kelas}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">{r.mapel}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1.5 py-1">{r.kegiatan}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.hasil}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.vol}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.s}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.i}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{r.a}</td>
                                <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">{r.ket}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                      {journalPreviewRows.length > 25 && (
                        <p className="px-3 py-1.5 text-[10px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-t border-slate-200 dark:border-slate-700 glass:border-white/75">
                          Menampilkan 25 dari {journalPreviewRows.length} baris jurnal. Seluruh baris lengkap akan tercetak di PDF &amp; Excel.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-300 dark:border-slate-600 glass:border-white/80 rounded">
                      <table className="w-full border-collapse text-[8.5px]">
                        <thead>
                          <tr className="bg-emerald-900 text-white text-center">
                            <th colSpan={4} className="border border-emerald-700 px-1 py-1">WAJIB MENGAJAR TIAP MINGGU</th>
                            <th colSpan={3} className="border border-emerald-700 px-1 py-1">JUMLAH MURID</th>
                            <th colSpan={6} className="border border-emerald-700 px-1 py-1">PRESENTASI GURU</th>
                            <th colSpan={6} className="border border-emerald-700 px-1 py-1">PRESENTASI SISWA</th>
                            <th rowSpan={3} className="border border-emerald-700 px-1.5 py-1">KET</th>
                          </tr>
                          <tr className="bg-emerald-800 text-white text-center">
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">HARI</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">JAM</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">JAM KE-</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">KELAS</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">L</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">P</th>
                            <th rowSpan={2} className="border border-emerald-700 px-1 py-0.5">JML</th>
                            <th colSpan={2} className="border border-emerald-700 px-1 py-0.5">Sakit</th>
                            <th colSpan={2} className="border border-emerald-700 px-1 py-0.5">Izin</th>
                            <th colSpan={2} className="border border-emerald-700 px-1 py-0.5">Alpa</th>
                            <th colSpan={2} className="border border-emerald-700 px-1 py-0.5">Sakit</th>
                            <th colSpan={2} className="border border-emerald-700 px-1 py-0.5">Izin</th>
                            <th colSpan={2} className="border border-emerald-700 px-1 py-0.5">Alpa</th>
                          </tr>
                          <tr className="bg-emerald-800 text-white text-center">
                            <th className="border border-emerald-700 px-1">JML</th>
                            <th className="border border-emerald-700 px-1">%</th>
                            <th className="border border-emerald-700 px-1">JML</th>
                            <th className="border border-emerald-700 px-1">%</th>
                            <th className="border border-emerald-700 px-1">JML</th>
                            <th className="border border-emerald-700 px-1">%</th>
                            <th className="border border-emerald-700 px-1">JML</th>
                            <th className="border border-emerald-700 px-1">%</th>
                            <th className="border border-emerald-700 px-1">JML</th>
                            <th className="border border-emerald-700 px-1">%</th>
                            <th className="border border-emerald-700 px-1">JML</th>
                            <th className="border border-emerald-700 px-1">%</th>
                          </tr>
                        </thead>
                        <tbody>
                          {labuMonthEntries.length === 0 ? (
                            <tr>
                              <td colSpan={20} className="p-4 text-center text-slate-500 dark:text-slate-400">
                                Belum ada data Labu untuk {monthName} {previewYear}.
                              </td>
                            </tr>
                          ) : (
                            labuMonthEntries.map((item, idx) => {
                              const prevDow = idx > 0 ? labuMonthEntries[idx - 1].dayOfWeek : null;
                              const guruDenom = Math.max(1, (Number(item.jumlahJam) || 1) * 4);
                              const siswaDenom = Math.max(1, item.muridTotal || item.muridL + item.muridP);
                              return (
                                <tr key={item.id} className={idx % 2 === 1 ? 'bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45' : ''}>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 font-bold">
                                    {item.dayOfWeek !== prevDow ? HARI_LABU[item.dayOfWeek] : ''}
                                  </td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.jumlahJam}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.jamKe}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.className}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.muridL}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.muridP}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center font-semibold">{item.muridTotal}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.guruSakit}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{formatLabuPct(item.guruSakit, guruDenom)}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.guruIzin}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{formatLabuPct(item.guruIzin, guruDenom)}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.guruAlpa}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{formatLabuPct(item.guruAlpa, guruDenom)}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.siswaSakit}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{formatLabuPct(item.siswaSakit, siswaDenom)}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.siswaIzin}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{formatLabuPct(item.siswaIzin, siswaDenom)}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{item.siswaAlpa}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{formatLabuPct(item.siswaAlpa, siswaDenom)}</td>
                                  <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">{item.subject}</td>
                                </tr>
                              );
                            })
                          )}
                          <tr className="bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 font-semibold">
                            <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">Tugas Tambahan</td>
                            <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">
                              {labuExtra.tugasTambahanJam || labuExtra.tugasTambahanLabel || '-'}
                            </td>
                            <td colSpan={18} className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">
                              {labuExtra.tugasTambahanJam && labuExtra.tugasTambahanLabel !== '-'
                                ? labuExtra.tugasTambahanLabel
                                : ''}
                            </td>
                          </tr>
                          <tr className="bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 font-bold">
                            <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1">Jumlah</td>
                            <td className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1 text-center">{totalLabuJam}</td>
                            <td colSpan={18} className="border border-slate-200 dark:border-slate-700 glass:border-white/75 px-1 py-1" />
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Signature Preview */}
                  {form.includeSignature && (
                    <div
                      className={`pt-4 grid gap-4 text-[10px] text-slate-800 dark:text-slate-200 ${
                        form.includePengawas && meta.pengawasMadrasah ? 'grid-cols-3' : 'grid-cols-2'
                      }`}
                    >
                      <div className="relative">
                        <p>Mengetahui,</p>
                        <p>{form.includePengawas && meta.pengawasMadrasah ? 'Pengawas Madrasah,' : 'Kepala Madrasah,'}</p>
                        <div className="h-12 flex items-center relative my-1">
                          {!(form.includePengawas && meta.pengawasMadrasah) && form.stempelDataUrl && (
                            <img
                              src={form.stempelDataUrl}
                              alt="Stempel"
                              className="h-12 w-12 object-contain opacity-85 -ml-2 mr-1"
                            />
                          )}
                          {(form.includePengawas && meta.pengawasMadrasah
                            ? form.pengawasSignatureDataUrl
                            : form.kepalaSignatureDataUrl) && (
                            <img
                              src={
                                (form.includePengawas && meta.pengawasMadrasah
                                  ? form.pengawasSignatureDataUrl
                                  : form.kepalaSignatureDataUrl) || ''
                              }
                              alt="TTD"
                              className="h-11 object-contain"
                            />
                          )}
                        </div>
                        <p className="font-bold">
                          {form.includePengawas && meta.pengawasMadrasah
                            ? meta.pengawasMadrasah
                            : meta.kepalaMadrasah}
                        </p>
                        <p className="text-[9px] text-slate-500 dark:text-slate-400">
                          {form.includePengawas && meta.pengawasMadrasah
                            ? meta.nipPengawas
                            : meta.pegIdKepala}
                        </p>
                      </div>

                      {form.includePengawas && meta.pengawasMadrasah && (
                        <div className="relative">
                          <p>&nbsp;</p>
                          <p>Kepala Madrasah,</p>
                          <div className="h-12 flex items-center relative my-1">
                            {form.stempelDataUrl && (
                              <img
                                src={form.stempelDataUrl}
                                alt="Stempel"
                                className="h-12 w-12 object-contain opacity-85 -ml-2 mr-1"
                              />
                            )}
                            {form.kepalaSignatureDataUrl && (
                              <img
                                src={form.kepalaSignatureDataUrl}
                                alt="TTD Kepala"
                                className="h-11 object-contain"
                              />
                            )}
                          </div>
                          <p className="font-bold">{meta.kepalaMadrasah}</p>
                          <p className="text-[9px] text-slate-500 dark:text-slate-400">{meta.pegIdKepala}</p>
                        </div>
                      )}

                      <div className="text-right">
                        <p>
                          {meta.kotaTtd || 'Paser'}, {lastDay} {monthName} {previewYear}
                        </p>
                        <p>Guru Mata Pelajaran,</p>
                        <div className="h-12 flex items-center justify-end my-1">
                          {form.guruSignatureDataUrl && (
                            <img
                              src={form.guruSignatureDataUrl}
                              alt="TTD Guru"
                              className="h-11 object-contain"
                            />
                          )}
                        </div>
                        <p className="font-bold">{meta.namaGuru}</p>
                        <p className="text-[9px] text-slate-500 dark:text-slate-400">{meta.pegIdGuru}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
