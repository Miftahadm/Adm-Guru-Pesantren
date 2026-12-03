import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AppDatabase,
  CounselingCategory,
  StudentCounselingRecord,
} from '../types';
import {
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';
import { createDefaultReportSettings } from '../data/defaultData';

interface CounselingPageProps {
  db: AppDatabase;
  onUpdate: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

const COUNSELING_CATEGORIES: Record<
  CounselingCategory,
  { label: string; badge: string; defaultPoints: number }
> = {
  prestasi: {
    label: 'Prestasi Akademik / Non-Akademik',
    badge: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    defaultPoints: 15,
  },
  tahfidz: {
    label: 'Capaian Tahfidz & Kitab',
    badge: 'bg-indigo-50 text-indigo-900 border-indigo-200',
    defaultPoints: 10,
  },
  adab: {
    label: 'Apresiasi Adab & Keteladanan',
    badge: 'bg-amber-50 text-amber-900 border-amber-200',
    defaultPoints: 10,
  },
  pembinaan: {
    label: 'Konseling & Pembinaan',
    badge: 'bg-slate-100 text-slate-800 border-slate-300',
    defaultPoints: 0,
  },
  pelanggaran: {
    label: 'Catatan Kedisiplinan / Pelanggaran',
    badge: 'bg-rose-50 text-rose-900 border-rose-200',
    defaultPoints: -5,
  },
};

function buildWhatsAppParentUrl(params: {
  record: StudentCounselingRecord;
  teacherName: string;
  schoolName: string;
}): string {
  const { record, teacherName, schoolName } = params;
  const rawPhone = (record.parentPhone || '').replace(/[^0-9]/g, '');
  const normalizedPhone = rawPhone.startsWith('0')
    ? `62${rawPhone.slice(1)}`
    : rawPhone.startsWith('62')
      ? rawPhone
      : rawPhone
        ? `62${rawPhone}`
        : '';

  const catLabel = COUNSELING_CATEGORIES[record.category]?.label || record.category;
  const poinText =
    record.points > 0 ? `+${record.points} Poin` : record.points < 0 ? `${record.points} Poin` : '0 Poin';

  const message = [
    `Assalamu'alaikum Wr. Wb.`,
    `Yth. Bapak/Ibu Wali Santri dari ananda *${record.studentName}* (Kelas ${record.className})`,
    `${schoolName}`,
    ``,
    `Berikut kami sampaikan informasi perkembangan & catatan buku konseling/adab santri:`,
    `• Tanggal: ${record.date}`,
    `• Kategori: *${catLabel}* (${poinText})`,
    `• Judul: *${record.title}*`,
    `• Uraian: ${record.description}`,
    `• Tindak Lanjut: ${record.followUp || '-'}`,
    ``,
    `Semoga ananda senantiasa diberikan kemudahan dalam menuntut ilmu yang berkah dan berakhlakul karimah. Terima kasih atas sinergi Bapak/Ibu.`,
    `Wassalamu'alaikum Wr. Wb.`,
    `— *${teacherName}*`,
  ].join('\n');

  const encoded = encodeURIComponent(message);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export const CounselingPage: React.FC<CounselingPageProps> = ({ db, onUpdate }) => {
  const [filterCategory, setFilterCategory] = useState<'all' | CounselingCategory>('all');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentCounselingRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Form states
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedClassId, setSelectedClassId] = useState(db.classes[0]?.id || '');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [category, setCategory] = useState<CounselingCategory>('prestasi');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [points, setPoints] = useState<number>(15);
  const [parentPhone, setParentPhone] = useState('');

  const records = useMemo(
    () =>
      [...(db.counselingRecords || [])].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
      ),
    [db.counselingRecords]
  );

  const filteredRecords = useMemo(
    () =>
      records.filter((r) => {
        if (filterCategory !== 'all' && r.category !== filterCategory) return false;
        if (filterClassId !== 'all' && r.classId !== filterClassId) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const hit =
            r.studentName.toLowerCase().includes(q) ||
            r.title.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      }),
    [records, filterCategory, filterClassId, searchQuery]
  );

  const studentsInSelectedClass = useMemo(
    () => db.students.filter((s) => s.classId === selectedClassId),
    [db.students, selectedClassId]
  );

  const stats = useMemo(() => {
    const positiveCount = records.filter(
      (r) => r.category === 'prestasi' || r.category === 'tahfidz' || r.category === 'adab'
    ).length;
    const pembinaanCount = records.filter(
      (r) => r.category === 'pelanggaran' || r.category === 'pembinaan'
    ).length;
    const totalPoints = records.reduce((acc, r) => acc + (Number(r.points) || 0), 0);
    return { positiveCount, pembinaanCount, totalPoints };
  }, [records]);

  const openAdd = () => {
    setEditing(null);
    const firstClass = db.classes[0]?.id || '';
    const firstStudent = db.students.find((s) => s.classId === firstClass);
    setDate(new Date().toISOString().slice(0, 10));
    setSelectedClassId(firstClass);
    setSelectedStudentId(firstStudent?.id || '');
    setCategory('prestasi');
    setTitle('');
    setDescription('');
    setFollowUp('Apresiasi di kelas & laporan prestasi kepada Wali Santri');
    setPoints(15);
    setParentPhone('081234567890');
    setModalOpen(true);
  };

  const openEdit = (rec: StudentCounselingRecord) => {
    setEditing(rec);
    setDate(rec.date);
    setSelectedClassId(rec.classId);
    setSelectedStudentId(rec.studentId);
    setCategory(rec.category);
    setTitle(rec.title);
    setDescription(rec.description);
    setFollowUp(rec.followUp);
    setPoints(rec.points);
    setParentPhone(rec.parentPhone || '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cls = db.classes.find((c) => c.id === selectedClassId);
    const stu = db.students.find((s) => s.id === selectedStudentId);
    if (!title.trim() || !stu) return;

    onUpdate((prev) => {
      const list = [...(prev.counselingRecords || [])];
      if (editing) {
        return {
          ...prev,
          counselingRecords: list.map((item) =>
            item.id === editing.id
              ? {
                  ...item,
                  date,
                  classId: selectedClassId,
                  className: cls?.name || item.className,
                  studentId: stu.id,
                  studentName: stu.name,
                  category,
                  title: title.trim(),
                  description: description.trim(),
                  followUp: followUp.trim(),
                  points: Number(points) || 0,
                  parentPhone: parentPhone.trim(),
                }
              : item
          ),
        };
      }
      const created: StudentCounselingRecord = {
        id: `cns_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date,
        classId: selectedClassId,
        className: cls?.name || 'Kelas',
        studentId: stu.id,
        studentName: stu.name,
        category,
        title: title.trim(),
        description: description.trim(),
        followUp: followUp.trim(),
        points: Number(points) || 0,
        parentPhone: parentPhone.trim(),
        createdAt: new Date().toISOString(),
      };
      return {
        ...prev,
        counselingRecords: [created, ...list],
      };
    });

    setModalOpen(false);
    setFeedback('Catatan Konseling / Adab & Prestasi Santri berhasil disimpan.');
  };

  const handleDelete = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      counselingRecords: (prev.counselingRecords || []).filter((r) => r.id !== id),
    }));
    setFeedback('Catatan santri telah dihapus.');
  };

  const handleExportPDF = () => {
    const settings = db.journalSettings || createDefaultReportSettings('landscape');
    const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: settings.paperSize === 'f4' ? [215, 330] : 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const marginX = 12;
    let y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      'BUKU KONSELING, CATATAN ADAB, PRESTASI & TAHFIDZ SANTRI',
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 4.5;
    doc.setFontSize(9);
    doc.text(
      `GURU PEMBIMBING : ${meta.namaGuru.toUpperCase()} · TAHUN AJARAN ${db.profile.academicYear}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 6;

    const body = filteredRecords.map((r, idx) => [
      idx + 1,
      r.date,
      r.studentName,
      r.className,
      COUNSELING_CATEGORIES[r.category]?.label || r.category,
      r.points > 0 ? `+${r.points}` : String(r.points),
      `${r.title}\n${r.description}`,
      r.followUp || '-',
    ]);

    autoTable(doc, {
      startY: y,
      head: [
        [
          'No',
          'Tanggal',
          'Nama Santri',
          'Kelas',
          'Kategori',
          'Poin',
          'Judul & Uraian Kejadian / Prestasi',
          'Tindak Lanjut / Pembinaan',
        ],
      ],
      body: body.length
        ? body
        : [['1', '-', '-', '-', '-', '0', 'Belum ada catatan buku konseling.', '-']],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 2, textColor: [15, 23, 42], valign: 'top' },
      headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
      margin: { left: marginX, right: marginX },
    });

    let signY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8;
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

    doc.save(`Buku_Konseling_Adab_Santri_${(db.profile.academicYear || '2026').replace('/', '-')}.pdf`);
  };

  const handleExportExcel = () => {
    const rows = [
      ['BUKU KONSELING, CATATAN ADAB, PRESTASI & TAHFIDZ SANTRI'],
      [`Guru: ${db.profile.fullName} | Tahun Ajaran: ${db.profile.academicYear} (${db.profile.semester})`],
      [],
      ['No', 'Tanggal', 'Nama Santri', 'Kelas', 'Kategori', 'Poin', 'Judul Catatan', 'Uraian Lengkap', 'Tindak Lanjut', 'No. WA Wali Santri'],
      ...filteredRecords.map((r, i) => [
        i + 1,
        r.date,
        r.studentName,
        r.className,
        COUNSELING_CATEGORIES[r.category]?.label || r.category,
        r.points,
        r.title,
        r.description,
        r.followUp,
        r.parentPhone || '',
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Buku Konseling Santri');
    XLSX.writeFile(
      wb,
      `Buku_Konseling_Adab_Santri_${(db.profile.academicYear || '2026').replace('/', '-')}.xlsx`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
              <HeartHandshake className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                  Buku Konseling, Adab, Prestasi &amp; Tahfidz Santri
                </h2>
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                  Integrasi WA Wali Santri 1-Klik
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                Dokumentasikan prestasi akademik, setoran tahfidz/kitab, keteladanan adab, hingga pembinaan kedisiplinan santri lengkap dengan laporan langsung ke WhatsApp Wali Santri.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-rose-700" />
              Cetak PDF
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
              Tambah Catatan Santri
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
            <p className="text-[11px] text-slate-500 font-medium">Total Catatan</p>
            <p className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">{records.length}</p>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/70 p-3">
            <p className="text-[11px] text-emerald-800 font-medium">Prestasi, Tahfidz &amp; Adab</p>
            <p className="text-xl font-extrabold text-emerald-900 font-mono mt-0.5">
              {stats.positiveCount}
            </p>
          </div>
          <div className="rounded-2xl bg-rose-50/70 border border-rose-200/70 p-3">
            <p className="text-[11px] text-rose-800 font-medium">Pembinaan &amp; Kedisiplinan</p>
            <p className="text-xl font-extrabold text-rose-900 font-mono mt-0.5">
              {stats.pembinaanCount}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-3">
            <p className="text-[11px] text-amber-800 font-medium">Akumulasi Poin Karakter</p>
            <p className="text-xl font-extrabold text-amber-950 font-mono mt-0.5">
              {stats.totalPoints >= 0 ? `+${stats.totalPoints}` : stats.totalPoints} Poin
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

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'prestasi', label: 'Prestasi' },
              { id: 'tahfidz', label: 'Tahfidz & Kitab' },
              { id: 'adab', label: 'Adab & Keteladanan' },
              { id: 'pembinaan', label: 'Pembinaan' },
              { id: 'pelanggaran', label: 'Pelanggaran' },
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

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterClassId}
            onChange={(e) => setFilterClassId(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
          >
            <option value="all">Semua Kelas</option>
            {db.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama santri / catatan..."
              className="min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 bg-white text-xs focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Records List */}
      <div className="grid grid-cols-1 gap-3.5">
        {filteredRecords.length === 0 ? (
          <div className="rounded-3xl bg-white border border-slate-200/80 p-10 text-center space-y-2">
            <Award className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">Belum ada catatan konseling / prestasi santri</p>
            <p className="text-xs text-slate-500">
              Tambahkan catatan prestasi, hafalan tahfidz, atau pembinaan adab santri.
            </p>
          </div>
        ) : (
          filteredRecords.map((rec) => {
            const catMeta = COUNSELING_CATEGORIES[rec.category] || COUNSELING_CATEGORIES.prestasi;
            const waUrl = buildWhatsAppParentUrl({
              record: rec,
              teacherName: db.profile.fullName,
              schoolName: db.profile.schoolName,
            });
            return (
              <div
                key={rec.id}
                className="rounded-3xl bg-white border border-slate-200/80 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500">{rec.date}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${catMeta.badge}`}
                    >
                      {catMeta.label}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md font-mono text-[11px] font-extrabold ${
                        rec.points > 0
                          ? 'bg-emerald-100 text-emerald-900'
                          : rec.points < 0
                            ? 'bg-rose-100 text-rose-900'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {rec.points > 0 ? `+${rec.points} Poin` : `${rec.points} Poin`}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                    {rec.studentName}{' '}
                    <span className="text-xs font-semibold text-emerald-800">
                      (Kelas {rec.className})
                    </span>{' '}
                    — {rec.title}
                  </h3>
                  <p className="text-xs text-slate-700 leading-relaxed">{rec.description}</p>
                  {rec.followUp && (
                    <p className="text-[11px] text-slate-500">
                      <strong>Tindak Lanjut:</strong> {rec.followUp}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Kirim WA Wali Santri
                  </a>
                  <button
                    type="button"
                    onClick={() => openEdit(rec)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100"
                    title="Edit Catatan"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(rec.id)}
                    className="p-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50"
                    title="Hapus Catatan"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Modal Add / Edit */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editing ? 'Edit Catatan Konseling Santri' : 'Tambah Catatan Adab, Prestasi & Konseling'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-200 hover:bg-emerald-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Kelas</label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => {
                      const nextCls = e.target.value;
                      setSelectedClassId(nextCls);
                      const firstStu = db.students.find((s) => s.classId === nextCls);
                      setSelectedStudentId(firstStu?.id || '');
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  >
                    {db.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Nama Santri</label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  >
                    {studentsInSelectedClass.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Kategori Catatan
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value as CounselingCategory;
                      setCategory(nextCat);
                      setPoints(COUNSELING_CATEGORIES[nextCat].defaultPoints);
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                  >
                    {Object.entries(COUNSELING_CATEGORIES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Bobot Poin (+/-)
                  </label>
                  <input
                    type="number"
                    value={points}
                    onChange={(e) => setPoints(Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Judul Prestasi / Hafalan / Pembinaan
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Mumtaz Tasmi' Juz 30 / Juara 1 Pidato Bahasa Arab"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Uraian Lengkap
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detail capaian, adab, atau evaluasi pembinaan santri..."
                  className="w-full rounded-xl border border-slate-200 p-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tindak Lanjut / Rekomendasi Guru
                  </label>
                  <input
                    type="text"
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    placeholder="Contoh: Pemberian piagam & apresiasi"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    No. WhatsApp Wali Santri (Opsional)
                  </label>
                  <input
                    type="tel"
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs font-mono"
                  />
                </div>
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
                  Simpan Catatan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
