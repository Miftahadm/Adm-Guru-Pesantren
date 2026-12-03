import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  Sparkles,
  Trash2,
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
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';
import { createDefaultReportSettings } from '../data/defaultData';

interface AcademicCalendarPageProps {
  db: AppDatabase;
  onUpdate: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

const CATEGORY_LABELS: Record<AcademicEventCategory, { label: string; badge: string }> = {
  libur_nasional: {
    label: 'Libur Nasional',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  libur_pesantren: {
    label: 'Libur Madrasah / Pesantren',
    badge: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  ujian: {
    label: 'Pekan Ujian / Evaluasi',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  agenda: {
    label: 'Agenda Akademik',
    badge: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  },
};

export const AcademicCalendarPage: React.FC<AcademicCalendarPageProps> = ({ db, onUpdate }) => {
  const [filterCategory, setFilterCategory] = useState<'all' | AcademicEventCategory>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AcademicCalendarEvent | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState('2026-10-15');
  const [endDate, setEndDate] = useState('2026-10-15');
  const [category, setCategory] = useState<AcademicEventCategory>('libur_pesantren');
  const [skipInTerusan, setSkipInTerusan] = useState(true);
  const [notes, setNotes] = useState('');

  const events = useMemo(
    () =>
      [...(db.academicCalendar || [])].sort(
        (a, b) => a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title)
      ),
    [db.academicCalendar]
  );

  const filteredEvents = useMemo(
    () =>
      filterCategory === 'all'
        ? events
        : events.filter((e) => e.category === filterCategory),
    [events, filterCategory]
  );

  const activeSkipCount = useMemo(
    () => events.filter((e) => e.skipInTerusan).length,
    [events]
  );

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
    setEndDate(ev.endDate);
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
        id: `cal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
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
    setFeedback('Agenda Kalender Akademik berhasil disimpan dan disinkronkan ke Terusan Jurnal.');
  };

  const handleToggleSkip = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      academicCalendar: (prev.academicCalendar || []).map((ev) =>
        ev.id === id ? { ...ev, skipInTerusan: !ev.skipInTerusan } : ev
      ),
    }));
  };

  const handleDelete = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      academicCalendar: (prev.academicCalendar || []).filter((ev) => ev.id !== id),
    }));
    setFeedback('Agenda kalender akademik telah dihapus.');
  };

  const handleAddPresetIslamicCalendar = () => {
    const presets: Omit<AcademicCalendarEvent, 'id' | 'createdAt'>[] = [
      {
        title: 'Hari Santri Nasional & Apel Akbar Pesantren',
        startDate: '2026-10-22',
        endDate: '2026-10-22',
        category: 'agenda',
        skipInTerusan: false,
        notes: 'Apel Hari Santri Nasional di lapangan utama Pondok Pesantren Trubus Iman',
      },
      {
        title: 'Pekan Ujian Syafahi & Tahriri Pesantren',
        startDate: '2026-11-30',
        endDate: '2026-12-05',
        category: 'ujian',
        skipInTerusan: false,
        notes: 'Evaluasi lisan dan tulis kitab/mapel pondok',
      },
      {
        title: 'Libur Hari Raya & Mudik Santri',
        startDate: '2027-03-15',
        endDate: '2027-03-28',
        category: 'libur_pesantren',
        skipInTerusan: true,
        notes: 'Libur resmi pesantren (otomatis dilewati pada Terusan Jurnal)',
      },
    ];

    onUpdate((prev) => {
      const existing = [...(prev.academicCalendar || [])];
      const existingTitles = new Set(existing.map((e) => e.title.toLowerCase()));
      const now = new Date().toISOString();
      const added = presets
        .filter((p) => !existingTitles.has(p.title.toLowerCase()))
        .map((p, idx) => ({
          ...p,
          id: `cal_preset_${Date.now()}_${idx}`,
          createdAt: now,
        }));
      return {
        ...prev,
        academicCalendar: [...existing, ...added],
      };
    });
    setFeedback('Template Agenda & Libur Pesantren berhasil ditambahkan.');
  };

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
    doc.text('KALENDER AKADEMIK & HARI LIBUR MADRASAH / PESANTREN', pageWidth / 2, y, {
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
      head: [['No', 'Tanggal', 'Nama Agenda / Hari Libur', 'Kategori', 'Status KBM', 'Keterangan']],
      body: body.length ? body : [['1', '-', 'Belum ada agenda kalender akademik.', '-', '-', '-']],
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

    doc.save(`Kalender_Akademik_${(db.profile.academicYear || '2026').replace('/', '-')}.pdf`);
  };

  const handleExportExcel = () => {
    const rows = [
      ['KALENDER AKADEMIK & HARI LIBUR MADRASAH / PESANTREN'],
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
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Kalender Akademik');
    XLSX.writeFile(wb, `Kalender_Akademik_${(db.profile.academicYear || '2026').replace('/', '-')}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
              <Calendar className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Kalender Akademik &amp; Hari Libur Pesantren
                </h2>
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                  Tersinkron ke Terusan Jurnal
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Atur jadwal libur nasional, libur pondok pesantren, dan pekan ujian. Tanggal dengan tanda{' '}
                <strong>Lewati di Terusan</strong> akan otomatis dilewati saat men-generate Jurnal Mengajar bulanan.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAddPresetIslamicCalendar}
              className="min-h-[42px] px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-amber-700" />
              Muat Preset Agenda Pesantren
            </button>
            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-rose-700" />
              PDF Resmi
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
              Excel
            </button>
            <button
              type="button"
              onClick={openAdd}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Tambah Agenda / Libur
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
            <p className="text-[11px] text-slate-500 font-medium">Total Agenda Terdaftar</p>
            <p className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">{events.length}</p>
          </div>
          <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 p-3">
            <p className="text-[11px] text-rose-800 font-medium">Otomatis Dilewati Terusan</p>
            <p className="text-xl font-extrabold text-rose-900 font-mono mt-0.5">{activeSkipCount} Agenda</p>
          </div>
          <div className="rounded-2xl bg-indigo-50/70 border border-indigo-200/70 p-3">
            <p className="text-[11px] text-indigo-800 font-medium">Pekan Ujian / PAS / PAT</p>
            <p className="text-xl font-extrabold text-indigo-900 font-mono mt-0.5">
              {events.filter((e) => e.category === 'ujian').length}
            </p>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-3">
            <p className="text-[11px] text-emerald-800 font-medium">Tahun Ajaran Aktif</p>
            <p className="text-sm font-extrabold text-emerald-950 mt-1">
              {db.profile.academicYear} · {db.profile.semester}
            </p>
          </div>
        </div>
      </div>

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

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'Semua Agenda' },
            { id: 'libur_pesantren', label: 'Libur Madrasah/Pesantren' },
            { id: 'libur_nasional', label: 'Libur Nasional' },
            { id: 'ujian', label: 'Pekan Ujian' },
            { id: 'agenda', label: 'Agenda Akademik' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilterCategory(t.id)}
            className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
              filterCategory === t.id
                ? 'bg-emerald-800 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Table / List */}
      <div className="rounded-3xl bg-white border border-slate-200/80 overflow-hidden shadow-xs">
        {filteredEvents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Belum ada agenda pada kategori ini</p>
            <p className="text-xs text-slate-500">
              Tambahkan jadwal libur atau agenda ujian agar otomatis terhubung dengan Terusan Jurnal Mengajar.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                  <th className="py-3 px-4">Rentang Tanggal</th>
                  <th className="py-3 px-4">Agenda / Hari Libur</th>
                  <th className="py-3 px-4">Kategori</th>
                  <th className="py-3 px-4 text-center">Lewati Otomatis di Terusan Jurnal</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredEvents.map((ev) => {
                  const cat = CATEGORY_LABELS[ev.category] || CATEGORY_LABELS.agenda;
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/80">
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {ev.startDate === ev.endDate
                          ? ev.startDate
                          : `${ev.startDate} → ${ev.endDate}`}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900">{ev.title}</p>
                        {ev.notes && <p className="text-[11px] text-slate-500 mt-0.5">{ev.notes}</p>}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-semibold ${cat.badge}`}
                        >
                          {cat.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSkip(ev.id)}
                          className={`min-h-[32px] px-3 rounded-lg text-[11px] font-bold border transition-colors ${
                            ev.skipInTerusan
                              ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                              : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {ev.skipInTerusan ? 'Ya · Dilewati Terusan' : 'Tidak · KBM Tetap Jalan'}
                        </button>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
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
                            onClick={() => handleDelete(ev.id)}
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
      </div>

      {/* Modal Add / Edit */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editing ? 'Edit Agenda Kalender Akademik' : 'Tambah Agenda / Hari Libur Baru'}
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
                  Nama Agenda / Hari Libur
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Libur Maulid Nabi / Pekan PAS Ganjil"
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
                  <option value="libur_pesantren">Libur Madrasah / Pesantren</option>
                  <option value="libur_nasional">Libur Nasional</option>
                  <option value="ujian">Pekan Ujian / Evaluasi (PAS / PAT)</option>
                  <option value="agenda">Agenda Akademik Pesantren</option>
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
                    Lewati tanggal ini secara otomatis pada Terusan Jurnal Mengajar
                  </p>
                  <p className="text-[11px] text-emerald-800 mt-0.5">
                    Jika dicentang, generator Terusan Jurnal bulanan tidak akan membuat entri KBM pada rentang tanggal di atas.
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
                  placeholder="Catatan SK libur atau instruksi kegiatan..."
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
    </div>
  );
};
