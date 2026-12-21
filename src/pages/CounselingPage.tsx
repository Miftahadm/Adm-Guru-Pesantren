import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  Lock,
  MessageCircle,
  Plus,
  RotateCcw,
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
    badge: 'bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80',
    defaultPoints: 15,
  },
  tahfidz: {
    label: 'Capaian Tahfidz & Kitab',
    badge: 'bg-indigo-50 dark:bg-indigo-950/50 glass:bg-indigo-50/65 text-indigo-900 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/70',
    defaultPoints: 10,
  },
  adab: {
    label: 'Apresiasi Adab & Keteladanan',
    badge: 'bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80',
    defaultPoints: 10,
  },
  pembinaan: {
    label: 'Konseling & Pembinaan',
    badge: 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-800 dark:text-slate-200 border-slate-300 dark:border-slate-600 glass:border-white/80',
    defaultPoints: 0,
  },
  pelanggaran: {
    label: 'Catatan Kedisiplinan / Pelanggaran',
    badge: 'bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80',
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
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState('');
  const [showRecap, setShowRecap] = useState(false);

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

  const studentLookup = useMemo(
    () => new Map(db.students.map((s) => [s.id, s])),
    [db.students]
  );

  const filteredRecords = useMemo(
    () =>
      records.filter((r) => {
        if (filterCategory !== 'all' && r.category !== filterCategory) return false;
        if (filterClassId !== 'all' && r.classId !== filterClassId) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.trim().toLowerCase();
          const stu = studentLookup.get(r.studentId);
          const catLabel = (COUNSELING_CATEGORIES[r.category]?.label || '').toLowerCase();
          const hit =
            r.studentName.toLowerCase().includes(q) ||
            r.className.toLowerCase().includes(q) ||
            (stu?.nis || '').toLowerCase().includes(q) ||
            catLabel.includes(q) ||
            r.title.toLowerCase().includes(q) ||
            r.description.toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      }),
    [records, filterCategory, filterClassId, searchQuery, studentLookup]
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

  const studentRecapList = useMemo(() => {
    const map = new Map<
      string,
      { key: string; studentName: string; className: string; totalPoints: number; count: number }
    >();
    for (const r of filteredRecords) {
      const key = r.studentId || `${r.className}::${r.studentName.toLowerCase()}`;
      const existing = map.get(key);
      if (existing) {
        existing.totalPoints += Number(r.points) || 0;
        existing.count += 1;
      } else {
        map.set(key, {
          key,
          studentName: r.studentName,
          className: r.className,
          totalPoints: Number(r.points) || 0,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.totalPoints - a.totalPoints || a.studentName.localeCompare(b.studentName)
    );
  }, [filteredRecords]);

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

  const handleExportJsonDisiplin = () => {
    const studentLookup = new Map(db.students.map((s) => [s.id, s]));
    const studentGroups = new Map<
      string,
      {
        studentId: string;
        nis: string;
        studentName: string;
        classId: string;
        className: string;
        gender: string;
        bsiAccount?: string;
        totalPoints: number;
        prestasiCount: number;
        tahfidzCount: number;
        adabCount: number;
        pembinaanCount: number;
        pelanggaranCount: number;
        recordsCount: number;
        records: StudentCounselingRecord[];
      }
    >();

    for (const rec of filteredRecords) {
      const stu = studentLookup.get(rec.studentId);
      const key = rec.studentId || `${rec.className}::${rec.studentName.toLowerCase()}`;
      let entry = studentGroups.get(key);
      if (!entry) {
        entry = {
          studentId: rec.studentId,
          nis: stu?.nis || '',
          studentName: rec.studentName,
          classId: rec.classId,
          className: rec.className,
          gender: stu?.gender || '',
          ...(stu?.bsiAccount ? { bsiAccount: stu.bsiAccount } : {}),
          totalPoints: 0,
          prestasiCount: 0,
          tahfidzCount: 0,
          adabCount: 0,
          pembinaanCount: 0,
          pelanggaranCount: 0,
          recordsCount: 0,
          records: [],
        };
        studentGroups.set(key, entry);
      }
      entry.totalPoints += Number(rec.points) || 0;
      entry.recordsCount += 1;
      if (rec.category === 'prestasi') entry.prestasiCount += 1;
      else if (rec.category === 'tahfidz') entry.tahfidzCount += 1;
      else if (rec.category === 'adab') entry.adabCount += 1;
      else if (rec.category === 'pembinaan') entry.pembinaanCount += 1;
      else if (rec.category === 'pelanggaran') entry.pelanggaranCount += 1;
      entry.records.push(rec);
    }

    const studentsSummary = Array.from(studentGroups.values()).sort(
      (a, b) => a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName)
    );

    const payload = {
      type: 'adm_ngajar_json_disiplin',
      version: '1.0',
      title: 'Buku Konseling, Adab, Prestasi & Tahfidz Santri',
      exportedAt: new Date().toISOString(),
      schoolName: db.profile.schoolName,
      academicYear: db.profile.academicYear,
      semester: db.profile.semester,
      teacherName: db.profile.fullName,
      teacherNip: db.profile.nipNiy,
      filterApplied: {
        category: filterCategory,
        classId: filterClassId,
        searchQuery: searchQuery.trim(),
      },
      summary: {
        totalRecords: filteredRecords.length,
        totalStudentsWithRecords: studentsSummary.length,
        prestasiCount: filteredRecords.filter((r) => r.category === 'prestasi').length,
        tahfidzCount: filteredRecords.filter((r) => r.category === 'tahfidz').length,
        adabCount: filteredRecords.filter((r) => r.category === 'adab').length,
        pembinaanCount: filteredRecords.filter((r) => r.category === 'pembinaan').length,
        pelanggaranCount: filteredRecords.filter((r) => r.category === 'pelanggaran').length,
        totalPoints: filteredRecords.reduce((acc, r) => acc + (Number(r.points) || 0), 0),
      },
      studentsSummary,
      records: filteredRecords.map((r) => {
        const stu = studentLookup.get(r.studentId);
        return {
          ...r,
          nis: stu?.nis || '',
          gender: stu?.gender || '',
          ...(stu?.bsiAccount ? { bsiAccount: stu.bsiAccount } : {}),
          categoryLabel: COUNSELING_CATEGORIES[r.category]?.label || r.category,
        };
      }),
    };

    const dateStamp = new Date().toISOString().slice(0, 10);
    const yearStamp = (db.profile.academicYear || '2026').replace(/[\/\s]+/g, '-');
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `JSON_Disiplin_${yearStamp}_${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setFeedback(
      `Berhasil mengekspor JSON Disiplin (${filteredRecords.length} catatan dari ${studentsSummary.length} santri).`
    );
  };

  const openResetModal = () => {
    setResetPassword('');
    setShowResetPassword(false);
    setResetError('');
    setResetModalOpen(true);
  };

  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (resetPassword !== '123456') {
      setResetError('Password reset salah. Silakan periksa kembali.');
      return;
    }
    onUpdate((prev) => ({
      ...prev,
      counselingRecords: [],
    }));
    setResetModalOpen(false);
    setResetPassword('');
    setResetError('');
    setFeedback('Seluruh data Buku Konseling, Adab, Prestasi & Tahfidz Santri berhasil direset.');
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
              <HeartHandshake className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  Buku Konseling, Adab, Prestasi &amp; Tahfidz Santri
                </h2>
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                  Integrasi WA Wali Santri 1-Klik
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Dokumentasikan prestasi akademik, setoran tahfidz/kitab, keteladanan adab, hingga pembinaan kedisiplinan santri lengkap dengan laporan langsung ke WhatsApp Wali Santri.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 hover:bg-rose-100 dark:hover:bg-rose-900/70 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-rose-700 dark:text-rose-300" />
              Cetak PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
              Excel
            </button>
            <button
              type="button"
              onClick={handleExportJsonDisiplin}
              className="min-h-[42px] px-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 glass:bg-teal-50/65 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-900 dark:text-teal-200 border border-teal-200 dark:border-teal-800/70 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileJson className="w-4 h-4 text-teal-800 dark:text-teal-300" />
              JSON Disiplin
            </button>
            <button
              type="button"
              onClick={openResetModal}
              disabled={records.length === 0}
              className="min-h-[42px] px-3.5 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 disabled:opacity-40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-xs font-bold inline-flex items-center gap-1.5"
              title="Reset data dengan password"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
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
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200/70 dark:border-slate-800/80 glass:border-white/65 p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Total Catatan</p>
            <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-0.5">{records.length}</p>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/45 glass:bg-emerald-50/55 border border-emerald-200/70 dark:border-emerald-800/60 glass:border-emerald-200/70 p-3">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">Prestasi, Tahfidz &amp; Adab</p>
            <p className="text-xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono mt-0.5">
              {stats.positiveCount}
            </p>
          </div>
          <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/40 glass:bg-rose-50/55 border border-rose-200/70 p-3">
            <p className="text-[11px] text-rose-800 dark:text-rose-200 font-medium">Pembinaan &amp; Kedisiplinan</p>
            <p className="text-xl font-extrabold text-rose-900 dark:text-rose-200 font-mono mt-0.5">
              {stats.pembinaanCount}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 glass:bg-amber-50/55 border border-amber-200/70 p-3">
            <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">Akumulasi Poin Karakter</p>
            <p className="text-xl font-extrabold text-amber-950 dark:text-amber-100 font-mono mt-0.5">
              {stats.totalPoints >= 0 ? `+${stats.totalPoints}` : stats.totalPoints} Poin
            </p>
          </div>
        </div>
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-950 dark:text-emerald-100 font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-800 dark:text-emerald-300 hover:underline text-[11px] font-bold"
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
                  : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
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
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-semibold"
          >
            <option value="all">Semua Kelas</option>
            {db.classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari santri, NIS, kelas, catatan..."
              className="min-h-[38px] pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowRecap((v) => !v)}
            disabled={studentRecapList.length === 0}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-bold transition-colors disabled:opacity-40 ${
              showRecap
                ? 'bg-amber-100 border-amber-300 text-amber-950'
                : 'bg-white dark:bg-slate-900 glass:bg-white/70 border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
            }`}
          >
            Rekap Poin ({studentRecapList.length})
          </button>
        </div>
      </div>

      {/* Collapsible Per-Student Point Recap */}
      {showRecap && studentRecapList.length > 0 && (
        <div className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-amber-200/80 dark:border-amber-800/65 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
              Rekap Akumulasi Poin per Santri (sesuai filter)
            </h3>
            <button
              type="button"
              onClick={() => setShowRecap(false)}
              className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800"
            >
              Sembunyikan
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {studentRecapList.map((item) => (
              <div
                key={item.key}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 bg-slate-50/70 dark:bg-slate-800/60 glass:bg-white/40 px-3.5 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{item.studentName}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.className} · {item.count} catatan
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[11px] font-extrabold shrink-0 tabular-nums ${
                    item.totalPoints > 0
                      ? 'bg-emerald-100 text-emerald-900 dark:text-emerald-200'
                      : item.totalPoints < 0
                        ? 'bg-rose-100 text-rose-900'
                        : 'bg-slate-200 dark:bg-slate-700 glass:bg-white/60 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.totalPoints > 0 ? `+${item.totalPoints}` : item.totalPoints}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Records List */}
      <div className="grid grid-cols-1 gap-3.5">
        {filteredRecords.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-10 text-center space-y-2">
            <Award className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Belum ada catatan konseling / prestasi santri</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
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
                className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">{rec.date}</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${catMeta.badge}`}
                    >
                      {catMeta.label}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md font-mono text-[11px] font-extrabold ${
                        rec.points > 0
                          ? 'bg-emerald-100 text-emerald-900 dark:text-emerald-200'
                          : rec.points < 0
                            ? 'bg-rose-100 text-rose-900'
                            : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {rec.points > 0 ? `+${rec.points} Poin` : `${rec.points} Poin`}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100">
                    {rec.studentName}{' '}
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                      (Kelas {rec.className})
                    </span>{' '}
                    — {rec.title}
                  </h3>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{rec.description}</p>
                  {rec.followUp && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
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
                    className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
                    title="Edit Catatan"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(rec.id)}
                    className="p-2 rounded-xl border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80"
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
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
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
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Tanggal</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Kelas</label>
                  <select
                    value={selectedClassId}
                    onChange={(e) => {
                      const nextCls = e.target.value;
                      setSelectedClassId(nextCls);
                      const firstStu = db.students.find((s) => s.classId === nextCls);
                      setSelectedStudentId(firstStu?.id || '');
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    {db.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Nama Santri</label>
                  <select
                    value={selectedStudentId}
                    onChange={(e) => setSelectedStudentId(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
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
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Catatan
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      const nextCat = e.target.value as CounselingCategory;
                      setCategory(nextCat);
                      setPoints(COUNSELING_CATEGORIES[nextCat].defaultPoints);
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    {Object.entries(COUNSELING_CATEGORIES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Bobot Poin (+/-)
                  </label>
                  <input
                    type="number"
                    value={points}
                    onChange={(e) => setPoints(Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Judul Prestasi / Hafalan / Pembinaan
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Mumtaz Tasmi' Juz 30 / Juara 1 Pidato Bahasa Arab"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Uraian Lengkap
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detail capaian, adab, atau evaluasi pembinaan santri..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tindak Lanjut / Rekomendasi Guru
                  </label>
                  <input
                    type="text"
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    placeholder="Contoh: Pemberian piagam & apresiasi"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    No. WhatsApp Wali Santri (Opsional)
                  </label>
                  <input
                    type="tel"
                    value={parentPhone}
                    onChange={(e) => setParentPhone(e.target.value)}
                    placeholder="Contoh: 081234567890"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs font-semibold text-slate-600 dark:text-slate-300"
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

      {/* Modal Konfirmasi Reset (dengan Password) */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reset Data Buku Konseling Santri"
        >
          <form
            onSubmit={handleConfirmReset}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/55 glass:bg-rose-100/72 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Reset Buku Konseling Santri
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Menghapus seluruh {records.length} catatan adab, prestasi, tahfidz &amp; kedisiplinan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                Masukkan Password Reset
              </label>
              <div className="relative">
                <input
                  type={showResetPassword ? 'text' : 'password'}
                  required
                  autoFocus
                  value={resetPassword}
                  onChange={(e) => {
                    setResetPassword(e.target.value);
                    if (resetError) setResetError('');
                  }}
                  placeholder="Masukkan password..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 pl-3.5 pr-10 text-sm focus:border-rose-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700"
                  aria-label={showResetPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {resetError && (
                <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 mt-1.5">{resetError}</p>
              )}
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Saran: ekspor <strong>JSON Disiplin</strong> terlebih dahulu sebagai arsip cadangan sebelum mereset data.
            </p>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!resetPassword}
                className="min-h-[42px] px-5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                Reset Semua Data
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
