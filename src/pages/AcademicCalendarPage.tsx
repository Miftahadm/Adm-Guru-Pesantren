import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  FileUp,
  Layers,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AcademicCalendarEvent,
  AcademicEventCategory,
  AppDatabase,
} from '../types';
import {
  BULAN_INDONESIA,
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';
import { createDefaultReportSettings } from '../data/defaultData';
import {
  KALDIK_PONDOK_PDF_URL,
  downloadKaldikPondokExcelTemplate,
  getKaldikEventsForDate,
  parseBundledKaldikPondokPDF,
  parseKaldikPondokExcel,
  parseKaldikPondokPDF,
} from '../utils/kaldikPondok';

interface AcademicCalendarPageProps {
  db: AppDatabase;
  onUpdate: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

const CATEGORY_LABELS: Record<AcademicEventCategory, { label: string; badge: string; cellBg: string }> = {
  libur_nasional: {
    label: 'Libur Nasional',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    cellBg: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  libur_pesantren: {
    label: 'Libur Pondok / Pesantren',
    badge: 'bg-rose-50 text-rose-900 border-rose-200',
    cellBg: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  ujian: {
    label: 'Pekan Ujian / Evaluasi',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    cellBg: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
  agenda: {
    label: 'Agenda Pondok',
    badge: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    cellBg: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
};

export const AcademicCalendarPage: React.FC<AcademicCalendarPageProps> = ({ db, onUpdate }) => {
  const [viewLayout, setViewLayout] = useState<'table' | 'calendar'>('table');
  const [filterCategory, setFilterCategory] = useState<'all' | AcademicEventCategory>('all');
  const [filterMonthKey, setFilterMonthKey] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Calendar grid navigation state
  const [calYear, setCalYear] = useState<number>(2027);
  const [calMonth, setCalMonth] = useState<number>(0);

  // Add/Edit Single Event Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicCalendarEvent | null>(null);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('2027-01-02');
  const [endDate, setEndDate] = useState('2027-01-02');
  const [category, setCategory] = useState<AcademicEventCategory>('agenda');
  const [skipInTerusan, setSkipInTerusan] = useState(false);
  const [notes, setNotes] = useState('');

  // Partial selection & bulk delete / delete all confirmation state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<'none' | 'partial' | 'filtered' | 'all'>('none');
  const [bulkCategoryValue, setBulkCategoryValue] = useState<AcademicEventCategory>('libur_pesantren');

  // PDF/Excel Import Preview Modal state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSourceLabel, setImportSourceLabel] = useState('');
  const [importRows, setImportRows] = useState<Array<AcademicCalendarEvent & { selected: boolean }>>([]);
  const [importStrategy, setImportStrategy] = useState<'merge' | 'replace'>('merge');
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Official PDF Preview Modal
  const [pdfPreviewModalOpen, setPdfPreviewModalOpen] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);

  const events = useMemo(
    () =>
      [...(db.academicCalendar || [])].sort(
        (a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)
      ),
    [db.academicCalendar]
  );

  // Available YYYY-MM months from current events
  const monthOptions = useMemo(() => {
    const map = new Map<string, string>();
    events.forEach((ev) => {
      if (!ev.startDate) return;
      const key = ev.startDate.slice(0, 7);
      const [y, m] = key.split('-').map(Number);
      if (y && m >= 1 && m <= 12) {
        map.set(key, `${BULAN_INDONESIA[m - 1]} ${y}`);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((e) => {
      if (filterCategory !== 'all' && e.category !== filterCategory) return false;
      if (filterMonthKey !== 'all') {
        const startYm = e.startDate.slice(0, 7);
        const endYm = (e.endDate || e.startDate).slice(0, 7);
        if (!(filterMonthKey >= startYm && filterMonthKey <= endYm)) return false;
      }
      if (q) {
        const hit =
          e.title.toLowerCase().includes(q) ||
          (e.notes || '').toLowerCase().includes(q) ||
          e.startDate.includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [events, filterCategory, filterMonthKey, searchQuery]);

  const activeSkipCount = useMemo(
    () => events.filter((e) => e.skipInTerusan).length,
    [events]
  );

  const allFilteredSelected =
    filteredEvents.length > 0 && filteredEvents.every((ev) => selectedIds.has(ev.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredEvents.forEach((ev) => next.delete(ev.id));
      } else {
        filteredEvents.forEach((ev) => next.add(ev.id));
      }
      return next;
    });
  };

  const openAdd = () => {
    setEditing(null);
    const today = new Date().toISOString().slice(0, 10);
    setTitle('');
    setStartDate(today);
    setEndDate(today);
    setCategory('libur_pesantren');
    setSkipInTerusan(true);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (ev: AcademicCalendarEvent) => {
    setEditing(ev);
    setTitle(ev.title);
    setStartDate(ev.startDate);
    setEndDate(ev.endDate || ev.startDate);
    setCategory(ev.category);
    setSkipInTerusan(ev.skipInTerusan);
    setNotes(ev.notes || '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startDate) return;
    const safeEnd = endDate && endDate >= startDate ? endDate : startDate;

    onUpdate((prev) => {
      const list = [...(prev.academicCalendar || [])];
      if (editing) {
        return {
          ...prev,
          academicCalendar: list.map((item) =>
            item.id === editing.id
              ? {
                  ...item,
                  title: title.trim(),
                  startDate,
                  endDate: safeEnd,
                  category,
                  skipInTerusan,
                  notes: notes.trim(),
                }
              : item
          ),
        };
      }
      const created: AcademicCalendarEvent = {
        id: `kaldik_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim(),
        startDate,
        endDate: safeEnd,
        category,
        skipInTerusan,
        notes: notes.trim(),
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        academicCalendar: [...list, created],
      };
    });

    setModalOpen(false);
    setFeedback('Agenda Kaldik Pondok berhasil disimpan dan langsung menjadi rujukan seluruh fitur aplikasi.');
  };

  const handleToggleSkip = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      academicCalendar: (prev.academicCalendar || []).map((ev) =>
        ev.id === id ? { ...ev, skipInTerusan: !ev.skipInTerusan } : ev
      ),
    }));
  };

  const handleDeleteSingle = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      academicCalendar: (prev.academicCalendar || []).filter((ev) => ev.id !== id),
    }));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setFeedback('1 agenda Kaldik Pondok telah dihapus.');
  };

  // Partial & Bulk Update Actions
  const handleBulkToggleSkip = (skipVal: boolean) => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    onUpdate((prev) => ({
      ...prev,
      academicCalendar: (prev.academicCalendar || []).map((ev) =>
        selectedIds.has(ev.id) ? { ...ev, skipInTerusan: skipVal } : ev
      ),
    }));
    setFeedback(
      `${count} agenda terpilih diperbarui status KBM-nya (${
        skipVal ? 'Libur / Dilewati Terusan' : 'KBM Tetap Aktif'
      }).`
    );
  };

  const handleBulkChangeCategory = () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    onUpdate((prev) => ({
      ...prev,
      academicCalendar: (prev.academicCalendar || []).map((ev) =>
        selectedIds.has(ev.id)
          ? {
              ...ev,
              category: bulkCategoryValue,
              skipInTerusan:
                bulkCategoryValue === 'libur_nasional' || bulkCategoryValue === 'libur_pesantren'
                  ? true
                  : ev.skipInTerusan,
            }
          : ev
      ),
    }));
    setFeedback(`Kategori ${count} agenda terpilih berhasil diubah menjadi ${CATEGORY_LABELS[bulkCategoryValue].label}.`);
  };

  const executeConfirmedDelete = () => {
    if (confirmDeleteMode === 'partial') {
      const count = selectedIds.size;
      onUpdate((prev) => ({
        ...prev,
        academicCalendar: (prev.academicCalendar || []).filter((ev) => !selectedIds.has(ev.id)),
      }));
      setSelectedIds(new Set());
      setFeedback(`${count} agenda Kaldik Pondok yang dipilih berhasil dihapus.`);
    } else if (confirmDeleteMode === 'filtered') {
      const filteredSet = new Set(filteredEvents.map((e) => e.id));
      const count = filteredSet.size;
      onUpdate((prev) => ({
        ...prev,
        academicCalendar: (prev.academicCalendar || []).filter((ev) => !filteredSet.has(ev.id)),
      }));
      setSelectedIds(new Set());
      setFeedback(`${count} agenda Kaldik Pondok pada filter saat ini berhasil dihapus.`);
    } else if (confirmDeleteMode === 'all') {
      onUpdate((prev) => ({
        ...prev,
        academicCalendar: [],
      }));
      setSelectedIds(new Set());
      setFeedback('Seluruh data Kaldik Pondok telah dihapus bersih (0 agenda). Anda dapat mengimpor file PDF/Excel baru kapan saja.');
    }
    setConfirmDeleteMode('none');
  };

  // PDF & Excel Importers
  const handlePdfFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImporting(true);
    setImportError(null);
    try {
      const parsed = await parseKaldikPondokPDF(file);
      setImportSourceLabel(`PDF: ${file.name}`);
      setImportRows(parsed.map((item) => ({ ...item, selected: true })));
      setImportStrategy(events.length === 0 ? 'replace' : 'merge');
      setImportModalOpen(true);
    } catch (err) {
      setFeedback(null);
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file PDF Kaldik Pondok.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImporting(true);
    setImportError(null);
    try {
      const parsed = await parseKaldikPondokExcel(file);
      setImportSourceLabel(`Excel: ${file.name}`);
      setImportRows(parsed.map((item) => ({ ...item, selected: true })));
      setImportStrategy(events.length === 0 ? 'replace' : 'merge');
      setImportModalOpen(true);
    } catch (err) {
      setFeedback(null);
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file Excel Kaldik Pondok.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleLoadBundledPonpesPdf = async () => {
    setIsImporting(true);
    setImportError(null);
    try {
      const parsed = await parseBundledKaldikPondokPDF();
      setImportSourceLabel('PDF Resmi: KALDIK PONPES TRUBUS IMAN SEMESTER GENAP 2027');
      setImportRows(parsed.map((item) => ({ ...item, selected: true })));
      setImportStrategy('merge');
      setImportModalOpen(true);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Gagal memuat PDF Kaldik Ponpes Trubus Iman 2027.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleConfirmApplyImport = () => {
    const chosen = importRows
      .filter((r) => r.selected && r.title.trim())
      .map(({ selected: _sel, ...rest }) => rest);

    if (chosen.length === 0) return;

    onUpdate((prev) => {
      if (importStrategy === 'replace') {
        return {
          ...prev,
          academicCalendar: chosen,
        };
      }
      // Merge cleanly avoiding exact duplicate startDate+endDate+title
      const existing = [...(prev.academicCalendar || [])];
      const existingKeys = new Set(
        existing.map(
          (item) => `${item.startDate}_${item.endDate}_${item.title.toLowerCase().trim()}`
        )
      );
      const added = chosen.filter(
        (item) =>
          !existingKeys.has(
            `${item.startDate}_${item.endDate}_${item.title.toLowerCase().trim()}`
          )
      );
      return {
        ...prev,
        academicCalendar: [...existing, ...added],
      };
    });

    // Jump calendar preview to the first imported event's month
    if (chosen[0]?.startDate) {
      const [yr, mo] = chosen[0].startDate.split('-').map(Number);
      if (yr && mo >= 1 && mo <= 12) {
        setCalYear(yr);
        setCalMonth(mo - 1);
      }
    }

    setImportModalOpen(false);
    setFeedback(
      importStrategy === 'replace'
        ? `Seluruh Kaldik Pondok berhasil diganti dengan ${chosen.length} agenda dari ${importSourceLabel} dan menjadi rujukan semua fitur.`
        : `${chosen.length} agenda dari ${importSourceLabel} berhasil digabungkan ke Kaldik Pondok sebagai rujukan semua fitur.`
    );
  };

  // Monthly visual calendar cells for Kaldik Pondok Calendar View
  const monthlyCalendarCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startWeekday = (first.getDay() + 6) % 7; // 0 = Senin ... 6 = Ahad
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ iso: null, day: null });
    for (let d = 1; d <= totalDays; d++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const handleExportPDF = () => {
    const settings = db.journalSettings || createDefaultReportSettings('portrait');
    const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: settings.paperSize === 'f4' ? [215, 330] : 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 12;
    let y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('KALDIK PONDOK (KALENDER AKADEMIK PONDOK PESANTREN)', pageWidth / 2, y, {
      align: 'center',
    });
    y += 4.5;
    doc.setFontSize(9);
    doc.text(
      `TAHUN AJARAN ${db.profile.academicYear || '2026/2027'} · ${db.profile.semester || 'Ganjil'}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 6;

    const body = filteredEvents.map((ev, idx) => [
      idx + 1,
      ev.startDate === ev.endDate ? ev.startDate : `${ev.startDate} s/d ${ev.endDate}`,
      ev.title,
      CATEGORY_LABELS[ev.category]?.label || ev.category,
      ev.skipInTerusan ? 'Libur KBM (Dilewati Terusan)' : 'KBM / Agenda Aktif',
      ev.notes || '-',
    ]);

    autoTable(doc, {
      startY: y,
      head: [['No', 'Tanggal', 'Nama Agenda / Hari Libur', 'Kategori', 'Status Rujukan KBM', 'Keterangan']],
      body: body.length ? body : [['1', '-', 'Belum ada agenda Kaldik Pondok.', '-', '-', '-']],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
      margin: { left: marginX, right: marginX },
    });

    let signY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 10;
    if (signY + 34 > doc.internal.pageSize.getHeight() - 10) {
      doc.addPage();
      signY = 18;
    }
    const col1X = marginX + 6;
    const col3X = pageWidth - marginX - 58;
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${meta.kotaTtd || 'Paser'}, ${new Date().toLocaleDateString('id-ID')}`, col3X, signY);
    doc.text('Mengetahui,', col1X, signY + 4);
    doc.text('Kepala Madrasah,', col1X, signY + 8);
    doc.text('Guru Mata Pelajaran,', col3X, signY + 8);

    renderPdfSignatureImages({
      doc,
      settings,
      signY,
      kepalaX: col1X,
      guruX: col3X,
      hasPengawas: false,
    });

    doc.setFont('helvetica', 'bold');
    doc.text(meta.kepalaMadrasah || '', col1X, signY + 24);
    doc.text(meta.namaGuru || '', col3X, signY + 24);

    doc.save(`Kaldik_Pondok_${(db.profile.academicYear || '2026').replace('/', '-')}.pdf`);
  };

  const handleExportExcel = () => {
    const rows = [
      ['KALDIK PONDOK PESANTREN TRUBUS IMAN'],
      [`Tahun Ajaran: ${db.profile.academicYear} (${db.profile.semester})`],
      [],
      ['No', 'Tanggal Mulai', 'Tanggal Selesai', 'Agenda / Hari Libur', 'Kategori', 'Lewati di Terusan Jurnal', 'Keterangan'],
      ...filteredEvents.map((ev, i) => [
        i + 1,
        ev.startDate,
        ev.endDate,
        ev.title,
        CATEGORY_LABELS[ev.category]?.label || ev.category,
        ev.skipInTerusan ? 'YA' : 'TIDAK',
        ev.notes || '',
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 },
      { wch: 14 },
      { wch: 14 },
      { wch: 46 },
      { wch: 24 },
      { wch: 20 },
      { wch: 36 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Kaldik Pondok');
    XLSX.writeFile(wb, `Kaldik_Pondok_${(db.profile.academicYear || '2026').replace('/', '-')}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Hidden File Inputs for PDF and Excel Import */}
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handlePdfFileSelected}
        className="hidden"
      />
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleExcelFileSelected}
        className="hidden"
      />

      {/* Header & Impor PDF/Excel Card */}
      <div className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Kaldik Pondok (Kalender Akademik Pesantren)
                </h2>
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                  Kalender Rujukan Semua Data Aplikasi
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-3xl leading-relaxed">
                Impor dari <strong>File PDF</strong> maupun <strong>File Excel</strong> untuk menjadi kalender
                rujukan terpadu pada <strong>Beranda, Jadwal, Absensi, Jurnal Mengajar, Terusan Otomatis, Labu, Perangkat Ajar, dan Portofolio</strong>.
                Seluruh data dapat diedit, ditambah, serta dihapus sebagian maupun menyeluruh.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Tambah Agenda / Libur
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-rose-700" />
              Ekspor PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
              Ekspor Excel
            </button>
          </div>
        </div>

        {/* Dedicated Import PDF / Excel Strip */}
        <div className="rounded-2xl bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 text-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <FileUp className="w-4 h-4" />
              <span>Impor Kaldik Pondok dari PDF atau Excel</span>
            </div>
            <p className="text-[11px] sm:text-xs text-emerald-100/90">
              Unggah PDF Kaldik Pondok, file Excel (.xlsx/.csv), atau muat langsung PDF resmi Kaldik Pondok Pesantren Trubus Iman Semester Genap 2027.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isImporting}
              onClick={handleLoadBundledPonpesPdf}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isImporting ? 'Memproses...' : 'Impor PDF Kaldik Ponpes Genap 2027'}
            </button>

            <button
              type="button"
              disabled={isImporting}
              onClick={() => pdfInputRef.current?.click()}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 text-amber-300" />
              Unggah PDF Lain
            </button>

            <button
              type="button"
              disabled={isImporting}
              onClick={() => excelInputRef.current?.click()}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
              Impor Excel
            </button>

            <button
              type="button"
              onClick={() => downloadKaldikPondokExcelTemplate(events)}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-950/60 hover:bg-emerald-950 border border-emerald-700 text-emerald-100 text-xs font-semibold inline-flex items-center gap-1.5"
              title="Unduh template Excel untuk diisi dan diimpor kembali"
            >
              <Download className="w-3.5 h-3.5" />
              Template Excel
            </button>

            <button
              type="button"
              onClick={() => setPdfPreviewModalOpen(true)}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-950/60 hover:bg-emerald-950 border border-emerald-700 text-emerald-100 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              Lihat PDF Asli
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
            <p className="text-[11px] text-slate-500 font-medium">Total Agenda Kaldik Pondok</p>
            <p className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">{events.length}</p>
          </div>
          <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 p-3">
            <p className="text-[11px] text-rose-800 font-medium">Hari Libur (Dilewati Terusan)</p>
            <p className="text-xl font-extrabold text-rose-900 font-mono mt-0.5">{activeSkipCount} Agenda</p>
          </div>
          <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/70 p-3">
            <p className="text-[11px] text-indigo-800 font-medium">Pekan Ujian / Asesmen</p>
            <p className="text-xl font-extrabold text-indigo-900 font-mono mt-0.5">
              {events.filter((e) => e.category === 'ujian').length} Agenda
            </p>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-3">
            <p className="text-[11px] text-emerald-800 font-medium">Rujukan Lintas Fitur</p>
            <p className="text-xs font-extrabold text-emerald-950 mt-1 leading-snug">
              Beranda · Jadwal · Absensi · Jurnal · Terusan · Labu · RPP
            </p>
          </div>
        </div>
      </div>

      {/* Feedback / Error Banners */}
      {feedback && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-950 font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-800 hover:underline text-[11px] font-bold"
          >
            Tutup
          </button>
        </div>
      )}

      {importError && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-center justify-between gap-2 text-xs text-rose-900 font-medium">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{importError}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="text-rose-800 hover:underline text-[11px] font-bold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter, Search, View Switcher & Delete Controls */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'libur_pesantren', label: 'Libur Pondok' },
                { id: 'libur_nasional', label: 'Libur Nasional' },
                { id: 'ujian', label: 'Pekan Ujian' },
                { id: 'agenda', label: 'Agenda Pondok' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterCategory(t.id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors ${
                  filterCategory === t.id
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Search, Month Filter, View Mode & Global Delete */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari agenda..."
                className="min-h-[36px] pl-8 pr-3 rounded-xl border border-slate-200 text-xs w-44 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <select
              value={filterMonthKey}
              onChange={(e) => setFilterMonthKey(e.target.value)}
              className="min-h-[36px] rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 bg-white"
            >
              <option value="all">Semua Bulan ({events.length})</option>
              {monthOptions.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setViewLayout('table')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  viewLayout === 'table' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Tabel Edit
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('calendar')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  viewLayout === 'calendar' ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Kalender Bulanan
              </button>
            </div>

            {events.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmDeleteMode('all')}
                className="min-h-[36px] px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold inline-flex items-center gap-1.5"
                title="Hapus seluruh data Kaldik Pondok"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Menyeluruh
              </button>
            )}
          </div>
        </div>

        {/* Partial Selection Bulk Toolbar */}
        {selectedIds.size > 0 && viewLayout === 'table' && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-950">
              <Layers className="w-4 h-4 text-amber-700" />
              <span>{selectedIds.size} agenda Kaldik Pondok dipilih</span>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-[11px] underline font-semibold text-amber-800 ml-1"
              >
                Batal pilih
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleBulkToggleSkip(true)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-rose-800 text-[11px] font-bold hover:bg-rose-50"
              >
                Tandai Libur KBM
              </button>
              <button
                type="button"
                onClick={() => handleBulkToggleSkip(false)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-emerald-900 text-[11px] font-bold hover:bg-emerald-50"
              >
                Tandai KBM Aktif
              </button>

              <div className="inline-flex items-center gap-1">
                <select
                  value={bulkCategoryValue}
                  onChange={(e) => setBulkCategoryValue(e.target.value as AcademicEventCategory)}
                  className="rounded-lg border border-amber-300 bg-white px-2 py-1 text-[11px] font-semibold"
                >
                  <option value="libur_pesantren">Libur Pondok</option>
                  <option value="libur_nasional">Libur Nasional</option>
                  <option value="ujian">Pekan Ujian</option>
                  <option value="agenda">Agenda Pondok</option>
                </select>
                <button
                  type="button"
                  onClick={handleBulkChangeCategory}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-700 text-white text-[11px] font-bold hover:bg-amber-800"
                >
                  Ubah Kategori
                </button>
              </div>

              <button
                type="button"
                onClick={() => setConfirmDeleteMode('partial')}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus Sebagian ({selectedIds.size})
              </button>
            </div>
          </div>
        )}

        {/* Inline Confirmation Box for Partial / Filtered / Complete Deletion */}
        {confirmDeleteMode !== 'none' && (
          <div className="rounded-xl bg-rose-50 border border-rose-300 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-rose-950">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  {confirmDeleteMode === 'all'
                    ? `Hapus MENYELURUH seluruh ${events.length} agenda Kaldik Pondok?`
                    : confirmDeleteMode === 'filtered'
                      ? `Hapus ${filteredEvents.length} agenda pada filter tampilan saat ini?`
                      : `Hapus SEBAGIAN (${selectedIds.size} agenda terpilih) dari Kaldik Pondok?`}
                </p>
                <p className="text-[11px] text-rose-800 mt-0.5">
                  Perubahan ini akan langsung memperbarui kalender rujukan di Beranda, Absensi, Jurnal &amp; Terusan Otomatis.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDeleteMode('none')}
                className="px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeConfirmedDelete}
                className="px-3.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold"
              >
                Ya, Hapus Sekarang
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Content: Table View or Monthly Calendar View */}
      {viewLayout === 'table' ? (
        <div className="rounded-3xl bg-white border border-slate-200/80 overflow-hidden shadow-xs">
          {filteredEvents.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                Belum ada data Kaldik Pondok pada filter ini
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Klik <strong>Impor PDF Kaldik Ponpes Genap 2027</strong>, unggah file PDF/Excel Kaldik Anda, atau klik <strong>Tambah Agenda</strong>.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    <th className="py-3 px-3 w-10 text-center">
                      <button
                        type="button"
                        onClick={toggleSelectAllFiltered}
                        className="p-1 rounded hover:bg-slate-200 text-slate-700"
                        title={allFilteredSelected ? 'Batal pilih semua' : 'Pilih semua yang tampil'}
                      >
                        {allFilteredSelected ? (
                          <CheckSquare className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <Square className="w-4 h-4" />
                        )}
                      </button>
                    </th>
                    <th className="py-3 px-3">Rentang Tanggal</th>
                    <th className="py-3 px-3">Agenda / Kegiatan Kaldik Pondok</th>
                    <th className="py-3 px-3">Kategori</th>
                    <th className="py-3 px-3 text-center">Rujukan KBM / Terusan Jurnal</th>
                    <th className="py-3 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredEvents.map((ev) => {
                    const cat = CATEGORY_LABELS[ev.category] || CATEGORY_LABELS.agenda;
                    const checked = selectedIds.has(ev.id);
                    return (
                      <tr
                        key={ev.id}
                        className={`transition-colors ${
                          checked ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleSelectOne(ev.id)}
                            className="p-1 rounded hover:bg-slate-200/70"
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-emerald-700" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {ev.startDate === ev.endDate
                            ? ev.startDate
                            : `${ev.startDate} → ${ev.endDate}`}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-slate-900">{ev.title}</p>
                          {ev.notes && <p className="text-[11px] text-slate-500 mt-0.5">{ev.notes}</p>}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap ${cat.badge}`}
                          >
                            {cat.label}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleSkip(ev.id)}
                            className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold border transition-colors whitespace-nowrap ${
                              ev.skipInTerusan
                                ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                            }`}
                          >
                            {ev.skipInTerusan ? 'Libur · Dilewati Terusan' : 'KBM / Agenda Aktif'}
                          </button>
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(ev)}
                              className="p-2 rounded-xl text-slate-600 hover:bg-slate-100"
                              title="Edit Agenda"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSingle(ev.id)}
                              className="p-2 rounded-xl text-rose-600 hover:bg-rose-50"
                              title="Hapus Agenda"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {filteredEvents.length > 0 && (filterCategory !== 'all' || filterMonthKey !== 'all' || searchQuery) && (
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
              <span className="text-slate-600">
                Menampilkan <strong>{filteredEvents.length}</strong> dari <strong>{events.length}</strong> total agenda Kaldik Pondok
              </span>
              <button
                type="button"
                onClick={() => setConfirmDeleteMode('filtered')}
                className="text-rose-700 hover:underline font-bold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus {filteredEvents.length} Data Filter Ini
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Monthly Visual Calendar View matching Pondok Kaldik style */
        <div className="rounded-3xl bg-white border border-slate-200/80 p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const d = new Date(calYear, calMonth - 1, 1);
                  setCalYear(d.getFullYear());
                  setCalMonth(d.getMonth());
                }}
                className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className="text-base font-extrabold text-slate-900 min-w-[150px] text-center">
                {BULAN_INDONESIA[calMonth]} {calYear}
              </h3>
              <button
                type="button"
                onClick={() => {
                  const d = new Date(calYear, calMonth + 1, 1);
                  setCalYear(d.getFullYear());
                  setCalMonth(d.getMonth());
                }}
                className="w-9 h-9 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 text-rose-800">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Libur / Dilewati Terusan
              </span>
              <span className="inline-flex items-center gap-1.5 text-indigo-800">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /> Pekan Ujian
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-800">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Agenda Pondok
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-slate-500">
            {['SENIN', 'SELASA', 'RABU', 'KAMIS', "JUM'AT", 'SABTU', 'AHAD'].map((dayLabel) => (
              <div key={dayLabel} className="py-1.5 bg-emerald-900 text-white rounded-lg">
                {dayLabel}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {monthlyCalendarCells.map((cell, idx) => {
              if (!cell.iso || !cell.day) {
                return <div key={`empty_${idx}`} className="min-h-[82px] rounded-xl bg-slate-50/50" />;
              }
              const dayEvents = getKaldikEventsForDate(events, cell.iso);
              const hasHoliday = dayEvents.some((e) => e.skipInTerusan);
              const hasUjian = dayEvents.some((e) => e.category === 'ujian');
              const bgClass = hasHoliday
                ? 'bg-rose-50 border-rose-200'
                : hasUjian
                  ? 'bg-indigo-50 border-indigo-200'
                  : dayEvents.length > 0
                    ? 'bg-emerald-50 border-emerald-200'
                    : 'bg-white border-slate-200';

              return (
                <div
                  key={cell.iso}
                  className={`min-h-[82px] rounded-xl border p-1.5 flex flex-col gap-1 transition hover:shadow-xs ${bgClass}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold font-mono text-slate-800">
                      {cell.day}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        setTitle('');
                        setStartDate(cell.iso!);
                        setEndDate(cell.iso!);
                        setCategory('agenda');
                        setSkipInTerusan(false);
                        setNotes('');
                        setModalOpen(true);
                      }}
                      className="text-[10px] text-slate-400 hover:text-emerald-800 font-bold"
                      title="Tambah agenda di tanggal ini"
                    >
                      +
                    </button>
                  </div>
                  <div className="space-y-0.5 overflow-hidden">
                    {dayEvents.slice(0, 2).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => openEdit(ev)}
                        className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] font-semibold truncate border ${
                          CATEGORY_LABELS[ev.category]?.cellBg || 'bg-emerald-100 text-emerald-900'
                        }`}
                        title={`${ev.title} (Klik untuk edit)`}
                      >
                        {ev.title}
                      </button>
                    ))}
                    {dayEvents.length > 2 && (
                      <span className="text-[9px] font-bold text-slate-500 block px-1">
                        +{dayEvents.length - 2} agenda lagi
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Add / Edit Single Kaldik Item */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editing ? 'Edit Agenda Kaldik Pondok' : 'Tambah Agenda / Libur Kaldik Pondok'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-200 hover:bg-emerald-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nama Agenda / Hari Libur Kaldik Pondok
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Rentang Libur Hari Raya Idul Fitri"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 text-xs focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (endDate < e.target.value) setEndDate(e.target.value);
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Selesai
                  </label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Kategori</label>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as AcademicEventCategory;
                    setCategory(nextCat);
                    if (nextCat === 'libur_nasional' || nextCat === 'libur_pesantren') {
                      setSkipInTerusan(true);
                    }
                  }}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                >
                  <option value="libur_pesantren">Libur Pondok / Pesantren</option>
                  <option value="libur_nasional">Libur Nasional</option>
                  <option value="ujian">Pekan Ujian / Asesmen / Evaluasi</option>
                  <option value="agenda">Agenda Pondok Pesantren</option>
                </select>
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipInTerusan}
                  onChange={(e) => setSkipInTerusan(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-400 text-emerald-800"
                />
                <div className="text-xs">
                  <p className="font-bold text-emerald-950">
                    Tandai sebagai Hari Libur KBM (Otomatis dilewati pada Terusan Jurnal &amp; penanda Absensi)
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-0.5">
                    Jika dicentang, tanggal ini menjadi rujukan libur KBM di seluruh aplikasi.
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Keterangan Tambahan (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan Kaldik atau instruksi kegiatan..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
                >
                  Simpan Agenda
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Preview & Edit Before Importing PDF / Excel Kaldik */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">Pratinjau &amp; Konfirmasi Impor Kaldik Pondok</h3>
                <p className="text-xs text-emerald-200 mt-0.5">{importSourceLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-200 hover:bg-emerald-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Strategy Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setImportStrategy('merge')}
                  className={`p-3.5 rounded-2xl border text-left transition ${
                    importStrategy === 'merge'
                      ? 'bg-emerald-50 border-emerald-600 ring-2 ring-emerald-500/20'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <p className="text-xs font-extrabold text-slate-900">
                    Gabungkan / Tambahkan ke Data Kaldik yang Ada
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Mempertahankan agenda lama dan hanya menambahkan agenda baru dari file impor.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setImportStrategy('replace')}
                  className={`p-3.5 rounded-2xl border text-left transition ${
                    importStrategy === 'replace'
                      ? 'bg-amber-50 border-amber-600 ring-2 ring-amber-500/20'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <p className="text-xs font-extrabold text-slate-900">
                    Ganti Menyeluruh Data Kaldik Pondok
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Mengganti seluruh Kaldik saat ini agar 100% mengikuti file Kaldik yang baru diimpor.
                  </p>
                </button>
              </div>

              <div className="text-xs text-slate-600 flex items-center justify-between">
                <span>
                  Terbaca <strong>{importRows.length}</strong> agenda · Dipilih:{' '}
                  <strong>{importRows.filter((r) => r.selected).length}</strong> agenda (Anda dapat langsung mengedit teks/tanggal sebelum menyimpan).
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allChecked = importRows.every((r) => r.selected);
                    setImportRows((prev) => prev.map((r) => ({ ...r, selected: !allChecked })));
                  }}
                  className="text-emerald-800 font-bold hover:underline"
                >
                  {importRows.every((r) => r.selected) ? 'Batal Centang Semua' : 'Centang Semua'}
                </button>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700">
                      <th className="p-2.5 text-center w-10">Pilih</th>
                      <th className="p-2.5">Mulai</th>
                      <th className="p-2.5">Selesai</th>
                      <th className="p-2.5">Nama Agenda Kaldik</th>
                      <th className="p-2.5">Kategori</th>
                      <th className="p-2.5 text-center">Libur KBM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.map((row, idx) => (
                      <tr key={row.id} className={row.selected ? 'bg-white' : 'bg-slate-50 opacity-60'}>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, selected: e.target.checked } : r
                                )
                              )
                            }
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="date"
                            value={row.startDate}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, startDate: e.target.value } : r
                                )
                              )
                            }
                            className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-mono"
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="date"
                            value={row.endDate}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, endDate: e.target.value } : r
                                )
                              )
                            }
                            className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-mono"
                          />
                        </td>
                        <td className="p-2 min-w-[220px]">
                          <input
                            type="text"
                            value={row.title}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, title: e.target.value } : r
                                )
                              )
                            }
                            className="w-full border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-semibold"
                          />
                        </td>
                        <td className="p-2">
                          <select
                            value={row.category}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? { ...r, category: e.target.value as AcademicEventCategory }
                                    : r
                                )
                              )
                            }
                            className="border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-semibold"
                          >
                            <option value="agenda">Agenda Pondok</option>
                            <option value="libur_pesantren">Libur Pondok</option>
                            <option value="libur_nasional">Libur Nasional</option>
                            <option value="ujian">Pekan Ujian</option>
                          </select>
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.skipInTerusan}
                            onChange={(e) =>
                              setImportRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, skipInTerusan: e.target.checked } : r
                                )
                              )
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmApplyImport}
                disabled={importRows.filter((r) => r.selected).length === 0}
                className="min-h-[40px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold disabled:opacity-50"
              >
                Simpan {importRows.filter((r) => r.selected).length} Agenda ke Kaldik Pondok
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official PDF Viewer Modal */}
      {pdfPreviewModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl h-[88vh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-bold">
                  Dokumen PDF Kaldik Ponpes Trubus Iman Semester Genap 2027
                </h3>
                <p className="text-xs text-emerald-200">
                  Dokumen rujukan resmi Pondok Pesantren Trubus Iman
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={KALDIK_PONDOK_PDF_URL}
                  download="KALDIK_PONPES_TRUBUS_IMAN_SEMESTER_GENAP_2027.pdf"
                  className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh PDF
                </a>
                <button
                  type="button"
                  onClick={() => setPdfPreviewModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-200 hover:bg-emerald-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100">
              <iframe
                src={KALDIK_PONDOK_PDF_URL}
                title="PDF Kaldik Pondok Pesantren Trubus Iman"
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
