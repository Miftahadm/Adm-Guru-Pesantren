import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Eye,
  FileBadge,
  FileSpreadsheet,
  FolderArchive,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AppDatabase,
  ArchiveDocumentCategory,
  NavTab,
  TeacherArchiveItem,
} from '../types';
import { createDefaultReportSettings, formatLocalDateISO } from '../data/defaultData';
import {
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';

export interface SupervisionChecklistItem {
  id: string;
  order: number;
  aspect: string;
  title: string;
  evidenceSummary: string;
  score: number;
  maxScore: number;
  status: 'lengkap' | 'sebagian' | 'belum';
  targetTab: NavTab;
}

export function evaluateSupervisionReadiness(db: AppDatabase): {
  items: SupervisionChecklistItem[];
  totalScore: number;
  maxScore: number;
  readinessPct: number;
  predikat: string;
  completedCount: number;
} {
  const hasPhoto = Boolean(db.profile.photoDataUrl);
  const kaldikCount = (db.academicCalendar || []).length;
  const scheduleCount = db.schedules.length;
  const perangkatCount = (db.perangkatAjar || []).length;
  const qBankCount = (db.questionBank || []).length;
  const studentCount = db.students.length;
  const attendanceCount = db.attendances.length;
  const gradeSheetCount = db.gradeSheets.length;
  const remedialCount = (db.remedialRecords || []).length;
  const journalCount = db.journals.length;
  const photoJournalCount = db.journals.filter((j) => Boolean(j.photoDataUrl)).length;
  const labuCount = (db.labuEntries || []).length;
  const archiveCount = (db.teacherArchives || []).length;

  const items: SupervisionChecklistItem[] = [
    {
      id: 'pkg_1',
      order: 1,
      aspect: 'I. Identitas & Legalitas Guru',
      title: 'Biodata Guru, NIP/NIY & Foto Profil Resmi',
      evidenceSummary: `${db.profile.fullName} (NIP/NIY: ${db.profile.nipNiy || '-'}) · ${
        hasPhoto ? 'Foto profil sudah terpasang' : 'Foto profil belum diunggah'
      }`,
      score: db.profile.fullName ? (hasPhoto ? 10 : 8) : 0,
      maxScore: 10,
      status: hasPhoto ? 'lengkap' : 'sebagian',
      targetTab: 'dashboard',
    },
    {
      id: 'pkg_2',
      order: 2,
      aspect: 'I. Identitas & Legalitas Guru',
      title: 'Arsip SK Pembagian Tugas Mengajar, Surat Tugas & Sertifikat Diklat',
      evidenceSummary: `${archiveCount} dokumen SK / Sertifikat tersimpan di Brankas Arsip Guru`,
      score: archiveCount >= 2 ? 10 : archiveCount === 1 ? 7 : 0,
      maxScore: 10,
      status: archiveCount >= 1 ? 'lengkap' : 'belum',
      targetTab: 'supervisi',
    },
    {
      id: 'pkg_3',
      order: 3,
      aspect: 'II. Perencanaan Pembelajaran',
      title: 'Kaldik Pondok Rujukan Semester (PDF/Excel)',
      evidenceSummary: `${kaldikCount} agenda & hari efektif/libur Kaldik Pondok terdaftar`,
      score: kaldikCount >= 5 ? 10 : kaldikCount > 0 ? 7 : 0,
      maxScore: 10,
      status: kaldikCount > 0 ? 'lengkap' : 'belum',
      targetTab: 'kalender',
    },
    {
      id: 'pkg_4',
      order: 4,
      aspect: 'II. Perencanaan Pembelajaran',
      title: 'Jadwal Mengajar Mingguan & Pengingat Alarm Suara',
      evidenceSummary: `${scheduleCount} sesi jadwal mingguan di ${db.classes.length} kelas`,
      score: scheduleCount >= 3 ? 10 : scheduleCount > 0 ? 7 : 0,
      maxScore: 10,
      status: scheduleCount > 0 ? 'lengkap' : 'belum',
      targetTab: 'schedule',
    },
    {
      id: 'pkg_5',
      order: 5,
      aspect: 'II. Perencanaan Pembelajaran',
      title: 'Perangkat Ajar (Prota, Promes & Modul Ajar / RPP 1 Halaman)',
      evidenceSummary: `${perangkatCount} dokumen kurikulum tersusun & terhubung ke Jurnal`,
      score: perangkatCount >= 3 ? 10 : perangkatCount > 0 ? 7 : 0,
      maxScore: 10,
      status: perangkatCount >= 2 ? 'lengkap' : perangkatCount > 0 ? 'sebagian' : 'belum',
      targetTab: 'perangkat',
    },
    {
      id: 'pkg_6',
      order: 6,
      aspect: 'III. Pelaksanaan & Bukti KBM',
      title: 'Database Santri (L/P) & Presensi Kehadiran Harian/Mapel',
      evidenceSummary: `${studentCount} santri terdata · ${attendanceCount} sesi rekap absensi tercatat`,
      score: studentCount > 0 ? (attendanceCount > 0 ? 10 : 7) : 0,
      maxScore: 10,
      status: studentCount > 0 && attendanceCount > 0 ? 'lengkap' : 'sebagian',
      targetTab: 'attendance',
    },
    {
      id: 'pkg_7',
      order: 7,
      aspect: 'III. Pelaksanaan & Bukti KBM',
      title: 'Jurnal Mengajar (Di Kelas & Non Kelas) + Bukti Fisik Foto',
      evidenceSummary: `${journalCount} entri jurnal tercatat (${photoJournalCount} dilengkapi foto bukti fisik)`,
      score: journalCount > 0 ? (photoJournalCount > 0 ? 10 : 8) : 0,
      maxScore: 10,
      status: journalCount > 0 ? 'lengkap' : 'belum',
      targetTab: 'journal',
    },
    {
      id: 'pkg_8',
      order: 8,
      aspect: 'III. Pelaksanaan & Bukti KBM',
      title: 'Laporan Bulanan (LABU) Tersinkron 2 Arah',
      evidenceSummary: `${labuCount} baris rekap wajib mengajar & tugas tambahan di Labu`,
      score: labuCount > 0 ? 10 : 0,
      maxScore: 10,
      status: labuCount > 0 ? 'lengkap' : 'belum',
      targetTab: 'labu',
    },
    {
      id: 'pkg_9',
      order: 9,
      aspect: 'IV. Penilaian & Tindak Lanjut',
      title: 'Bank Soal, Kisi-Kisi & Kartu Soal Ujian (UH/PTS/PAS - HOTS)',
      evidenceSummary: `${qBankCount} butir soal & kisi-kisi tersimpan di Bank Soal`,
      score: qBankCount >= 2 ? 10 : qBankCount === 1 ? 7 : 0,
      maxScore: 10,
      status: qBankCount > 0 ? 'lengkap' : 'belum',
      targetTab: 'banksoal',
    },
    {
      id: 'pkg_10',
      order: 10,
      aspect: 'IV. Penilaian & Tindak Lanjut',
      title: 'Daftar Nilai, Analisis KKM & Berita Acara Remedial/Pengayaan',
      evidenceSummary: `${gradeSheetCount} leger nilai · ${remedialCount} catatan tindak lanjut Remedial/Pengayaan`,
      score: gradeSheetCount > 0 ? (remedialCount > 0 ? 10 : 7) : 0,
      maxScore: 10,
      status: gradeSheetCount > 0 && remedialCount > 0 ? 'lengkap' : 'sebagian',
      targetTab: 'grades',
    },
  ];

  const totalScore = items.reduce((acc, i) => acc + i.score, 0);
  const maxScore = items.reduce((acc, i) => acc + i.maxScore, 0);
  const readinessPct = Math.round((totalScore / maxScore) * 100);
  const completedCount = items.filter((i) => i.status === 'lengkap').length;

  let predikat = 'Cukup';
  if (readinessPct >= 91) predikat = 'Amat Baik (Siap Supervisi & Akreditasi)';
  else if (readinessPct >= 76) predikat = 'Baik (Layak Supervisi)';

  return {
    items,
    totalScore,
    maxScore,
    readinessPct,
    predikat,
    completedCount,
  };
}

interface SupervisionArchivePageProps {
  db: AppDatabase;
  onUpdate: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onNavigate: (tab: NavTab) => void;
}

const ARCHIVE_CATEGORIES: ArchiveDocumentCategory[] = [
  'SK Mengajar',
  'Surat Tugas',
  'Sertifikat Diklat',
  'Piagam / Penghargaan',
  'Dokumen Supervisi',
];

export const SupervisionArchivePage: React.FC<SupervisionArchivePageProps> = ({
  db,
  onUpdate,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<'supervisi' | 'arsip'>('supervisi');
  const [filterCat, setFilterCat] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<TeacherArchiveItem | null>(null);

  // Archive Form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ArchiveDocumentCategory>('SK Mengajar');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issuedBy, setIssuedBy] = useState('Yayasan Sosial dan Pendidikan Islam Trubus Iman');
  const [issueDate, setIssueDate] = useState(formatLocalDateISO());
  const [validUntil, setValidUntil] = useState('');
  const [academicYear, setAcademicYear] = useState(db.profile.academicYear);
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(db.profile.semester);
  const [fileName, setFileName] = useState('');
  const [fileType, setFileType] = useState<'image' | 'pdf' | 'none'>('none');
  const [fileDataUrl, setFileDataUrl] = useState<string | null>(null);
  const [notes, setNotes] = useState('');

  const readiness = useMemo(() => evaluateSupervisionReadiness(db), [db]);
  const archives = db.teacherArchives || [];
  const filteredArchives = useMemo(() => {
    return archives
      .filter((a) => filterCat === 'ALL' || a.category === filterCat)
      .sort((a, b) => b.issueDate.localeCompare(a.issueDate));
  }, [archives, filterCat]);

  const openNewArchiveModal = () => {
    setEditingId(null);
    setTitle('');
    setCategory('SK Mengajar');
    setDocumentNumber('');
    setIssuedBy('Yayasan Sosial dan Pendidikan Islam Trubus Iman');
    setIssueDate(formatLocalDateISO());
    setValidUntil('');
    setAcademicYear(db.profile.academicYear);
    setSemester(db.profile.semester);
    setFileName('');
    setFileType('none');
    setFileDataUrl(null);
    setNotes('');
    setModalOpen(true);
  };

  const openEditArchiveModal = (item: TeacherArchiveItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setDocumentNumber(item.documentNumber);
    setIssuedBy(item.issuedBy);
    setIssueDate(item.issueDate);
    setValidUntil(item.validUntil || '');
    setAcademicYear(item.academicYear);
    setSemester(item.semester);
    setFileName(item.fileName || '');
    setFileType(item.fileType || 'none');
    setFileDataUrl(item.fileDataUrl || null);
    setNotes(item.notes);
    setModalOpen(true);
  };

  const handleArchiveFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);

    if (file.type.startsWith('image/')) {
      setFileType('image');
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxW = 900;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            setFileDataUrl(canvas.toDataURL('image/jpeg', 0.8));
          } else {
            setFileDataUrl(reader.result as string);
          }
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    } else if (file.type === 'application/pdf') {
      setFileType('pdf');
      const reader = new FileReader();
      reader.onload = () => {
        setFileDataUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleSaveArchive = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: TeacherArchiveItem = {
      id: editingId || `arc_${Date.now()}`,
      title: title.trim() || 'Dokumen SK / Sertifikat Guru',
      category,
      documentNumber: documentNumber.trim() || '-',
      issuedBy: issuedBy.trim() || '-',
      issueDate: issueDate || formatLocalDateISO(),
      validUntil: validUntil || undefined,
      academicYear,
      semester,
      fileName: fileName || undefined,
      fileType,
      fileDataUrl,
      notes: notes.trim(),
      updatedAt: new Date().toISOString(),
    };

    onUpdate((prev) => {
      const cur = prev.teacherArchives || [];
      const next = editingId
        ? cur.map((a) => (a.id === editingId ? payload : a))
        : [payload, ...cur];
      return {
        ...prev,
        teacherArchives: next,
      };
    });
    setModalOpen(false);
  };

  const handleDeleteArchive = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      teacherArchives: (prev.teacherArchives || []).filter((a) => a.id !== id),
    }));
  };

  const handleSupervisionNoteChange = (itemId: string, note: string) => {
    onUpdate((prev) => ({
      ...prev,
      supervisionNotes: {
        ...(prev.supervisionNotes || {}),
        [itemId]: note,
      },
    }));
  };

  const handleExportSupervisionPDF = () => {
    const settings = db.journalSettings || createDefaultReportSettings('portrait');
    const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: settings.paperSize === 'f4' ? [215, 330] : 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 12;
    let y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      'INSTRUMEN SUPERVISI AKADEMIK & PENILAIAN KINERJA GURU (PKG)',
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Nama Guru: ${meta.namaGuru}   |   NIP/NIY: ${meta.pegIdGuru}   |   Skor Kesiapan: ${readiness.totalScore}/${readiness.maxScore} (${readiness.predikat})`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 5;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [
        [
          'No',
          'Aspek Supervisi',
          'Komponen Administrasi Guru',
          'Bukti Fisik & Rekam Data Aplikasi',
          'Skor',
          'Catatan Supervisi / Tindak Lanjut',
        ],
      ],
      body: readiness.items.map((it) => [
        String(it.order),
        it.aspect,
        it.title,
        it.evidenceSummary,
        `${it.score} / ${it.maxScore}`,
        db.supervisionNotes?.[it.id] || 'Lengkap & Terverifikasi',
      ]),
      theme: 'grid',
      styles: {
        fontSize: 8,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [148, 163, 184],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [6, 95, 70],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    let sigY = (lastAutoTable?.finalY ?? y + 40) + 8;

    // Also append table of Teacher Archives (SK & Sertifikat)
    if (archives.length > 0 && sigY + 45 < pageHeight - 20) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text('DAFTAR ARSIP SK PEMBAGIAN TUGAS, SURAT TUGAS & SERTIFIKAT GURU', marginX, sigY);
      sigY += 3;
      autoTable(doc, {
        startY: sigY,
        margin: { left: marginX, right: marginX },
        head: [['No', 'Kategori', 'Nama Dokumen / SK', 'Nomor SK / Sertifikat', 'Penerbit', 'Tanggal']],
        body: archives.map((a, idx) => [
          String(idx + 1),
          a.category,
          a.title,
          a.documentNumber,
          a.issuedBy,
          a.issueDate,
        ]),
        theme: 'grid',
        styles: { fontSize: 7.5, cellPadding: 1.8 },
        headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      });
      const afterArc = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
      sigY = (afterArc?.finalY ?? sigY + 25) + 8;
    }

    if (sigY + 35 > pageHeight - 10) {
      doc.addPage();
      sigY = 18;
    }

    const colLeftX = marginX + 4;
    const colMidX = pageWidth / 2 - 22;
    const colRightX = pageWidth - marginX - 58;
    doc.setFontSize(8.5);
    doc.text('Mengetahui,', colLeftX, sigY);
    doc.text('Supervisor / Pengawas,', colMidX, sigY);
    doc.text(`${meta.kotaTtd}, ${formatLocalDateISO()}`, colRightX, sigY);
    sigY += 4;
    doc.text('Kepala Madrasah,', colLeftX, sigY);
    doc.text('Pengawas Madrasah,', colMidX, sigY);
    doc.text('Guru yang Disupervisi,', colRightX, sigY);

    renderPdfSignatureImages({
      doc,
      settings,
      signY: sigY - 4,
      kepalaX: colLeftX,
      pengawasX: colMidX,
      guruX: colRightX,
      hasPengawas: true,
    });

    sigY += 18;
    doc.setFont('helvetica', 'bold');
    doc.text(meta.kepalaMadrasah, colLeftX, sigY);
    doc.text(meta.pengawasMadrasah, colMidX, sigY);
    doc.text(meta.namaGuru, colRightX, sigY);
    sigY += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP/NIY. ${meta.pegIdKepala}`, colLeftX, sigY);
    doc.text(`NIP. ${meta.nipPengawas}`, colMidX, sigY);
    doc.text(`NIP/NIY. ${meta.pegIdGuru}`, colRightX, sigY);

    doc.save(`Instrumen_Supervisi_PKG_dan_Arsip_SK_${formatLocalDateISO()}.pdf`);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const pkgRows = [
      ['INSTRUMEN SUPERVISI AKADEMIK & PENILAIAN KINERJA GURU (PKG)'],
      [`Nama Guru: ${db.profile.fullName}`, `Skor: ${readiness.totalScore}/${readiness.maxScore} (${readiness.predikat})`],
      [],
      ['No', 'Aspek', 'Komponen Administrasi', 'Bukti Fisik di Aplikasi', 'Skor', 'Skor Maks', 'Catatan Supervisi'],
      ...readiness.items.map((it) => [
        it.order,
        it.aspect,
        it.title,
        it.evidenceSummary,
        it.score,
        it.maxScore,
        db.supervisionNotes?.[it.id] || 'Lengkap & Terverifikasi',
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pkgRows), 'Instrumen_Supervisi_PKG');

    const arcRows = [
      ['DAFTAR ARSIP SK MENGAJAR, SURAT TUGAS & SERTIFIKAT GURU'],
      [],
      ['No', 'Kategori', 'Judul Dokumen', 'Nomor SK / Sertifikat', 'Penerbit', 'Tanggal Terbit', 'Masa Berlaku', 'Keterangan'],
      ...archives.map((a, idx) => [
        idx + 1,
        a.category,
        a.title,
        a.documentNumber,
        a.issuedBy,
        a.issueDate,
        a.validUntil || '-',
        a.notes || '-',
      ]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(arcRows), 'Arsip_SK_dan_Sertifikat');
    XLSX.writeFile(wb, `Supervisi_PKG_dan_Arsip_SK_${formatLocalDateISO()}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 glass:bg-emerald-100/72 text-emerald-900 dark:text-emerald-200 text-xs font-bold mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Kesiapan Supervisi Kepala Madrasah, Pengawas &amp; Akreditasi</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Supervisi PKG Mandiri &amp; Brankas Arsip SK / Sertifikat Guru
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Otomatis memeriksa kelengkapan 10 komponen administrasi guru &amp; menyimpan dokumen SK resmi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportSupervisionPDF}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
          >
            <Printer className="w-4 h-4" />
            Cetak Instrumen Supervisi &amp; SK (PDF)
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[40px] px-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 glass:bg-teal-50/65 hover:bg-teal-100 dark:hover:bg-teal-900/70 border border-teal-200 dark:border-teal-800/70 text-teal-950 dark:text-teal-100 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-800 dark:text-teal-300" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* Readiness Score Hero Banner */}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 text-white p-5 shadow-md border border-emerald-700/60">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Skor Kesiapan Administrasi &amp; Penilaian Kinerja Guru (PKG)
            </span>
            <div className="flex items-baseline gap-3">
              <span className="text-3xl sm:text-4xl font-black font-mono text-white">
                {readiness.readinessPct}%
              </span>
              <span className="text-sm sm:text-base font-bold text-emerald-200">
                ({readiness.totalScore} / {readiness.maxScore} Poin) — {readiness.predikat}
              </span>
            </div>
            <p className="text-xs text-emerald-100/90">
              {readiness.completedCount} dari 10 komponen utama telah terverifikasi lengkap di perangkat
              Anda.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setActiveTab('supervisi')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                activeTab === 'supervisi'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'bg-emerald-950/60 text-emerald-100 border border-emerald-600/50'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" />
              Checklist Supervisi PKG (10 Komponen)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('arsip')}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition ${
                activeTab === 'arsip'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'bg-emerald-950/60 text-emerald-100 border border-emerald-600/50'
              }`}
            >
              <FolderArchive className="w-4 h-4" />
              Brankas Arsip SK &amp; Sertifikat ({archives.length})
            </button>
          </div>
        </div>

        <div className="mt-4 h-2.5 w-full rounded-full bg-emerald-950/80 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-emerald-300 transition-all duration-300"
            style={{ width: `${readiness.readinessPct}%` }}
          />
        </div>
      </div>

      {activeTab === 'supervisi' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[800px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 text-xs font-bold text-slate-700 dark:text-slate-300">
                <th className="py-3 px-4 w-12 text-center">No</th>
                <th className="py-3 px-4">Aspek &amp; Komponen Administrasi</th>
                <th className="py-3 px-4">Bukti Fisik Otomatis di Aplikasi</th>
                <th className="py-3 px-4 text-center">Status &amp; Skor</th>
                <th className="py-3 px-4">Catatan Supervisi / Pengawas</th>
                <th className="py-3 px-4 text-right">Pintasan Modul</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
              {readiness.items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70 glass:hover:bg-white/60">
                  <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                    {item.order}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300 block">
                      {item.aspect}
                    </span>
                    <p className="font-bold text-slate-900 dark:text-slate-100 mt-0.5">{item.title}</p>
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300 max-w-[260px]">
                    {item.evidenceSummary}
                  </td>
                  <td className="py-3.5 px-4 text-center">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                        item.status === 'lengkap'
                          ? 'bg-emerald-50 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200'
                          : item.status === 'sebagian'
                            ? 'bg-amber-50 border border-amber-200 text-amber-900'
                            : 'bg-rose-50 border border-rose-200 text-rose-900'
                      }`}
                    >
                      {item.status === 'lengkap' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5" />
                      )}
                      {item.score}/{item.maxScore}
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <input
                      type="text"
                      value={db.supervisionNotes?.[item.id] || ''}
                      onChange={(e) => handleSupervisionNoteChange(item.id, e.target.value)}
                      placeholder="Ketik catatan refleksi / supervisi..."
                      className="w-full min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-xs"
                    />
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (item.targetTab === 'supervisi') {
                          setActiveTab('arsip');
                        } else {
                          onNavigate(item.targetTab);
                        }
                      }}
                      className="min-h-[34px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 hover:text-emerald-900 text-slate-700 dark:text-slate-300 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <span>Buka</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Toolbar Arsip SK */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {['ALL', ...ARCHIVE_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCat(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    filterCat === cat
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600 glass:hover:bg-white/80'
                  }`}
                >
                  {cat === 'ALL' ? 'Semua Dokumen' : cat}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={openNewArchiveModal}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              Tambah SK / Sertifikat Baru
            </button>
          </div>

          {filteredArchives.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-10 text-center space-y-2">
              <FileBadge className="w-10 h-10 text-emerald-700 dark:text-emerald-400 mx-auto" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Belum Ada Dokumen Arsip pada Kategori Ini
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Simpan SK Pembagian Tugas Mengajar, Surat Tugas, atau Sertifikat Diklat beserta
                lampiran gambarnya agar terdaftar otomatis di Bundel Portofolio.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredArchives.map((arc) => (
                <div
                  key={arc.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold">
                        <Award className="w-3 h-3" />
                        {arc.category}
                      </span>
                      <div className="flex items-center gap-1">
                        {arc.fileDataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(arc)}
                            className="p-1.5 rounded-lg text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80"
                            title="Lihat Lampiran"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditArchiveModal(arc)}
                          className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteArchive(arc.id)}
                          className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80"
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                      {arc.title}
                    </h3>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800/80 glass:border-white/65">
                      <div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase block">
                          Nomor Dokumen / SK
                        </span>
                        <p className="font-mono font-bold text-slate-800 dark:text-slate-200 truncate">
                          {arc.documentNumber}
                        </p>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase block">
                          Tanggal Terbit
                        </span>
                        <p className="font-mono text-slate-800 dark:text-slate-200">{arc.issueDate}</p>
                      </div>
                      <div className="col-span-2">
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold uppercase block">
                          Penerbit / Instansi
                        </span>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">{arc.issuedBy}</p>
                      </div>
                    </div>

                    {arc.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{arc.notes}</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 glass:border-white/60 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      TA {arc.academicYear} ({arc.semester})
                    </span>
                    {arc.fileDataUrl ? (
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(arc)}
                        className="text-emerald-800 dark:text-emerald-300 font-bold hover:underline inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Lihat Lampiran Berkas
                      </button>
                    ) : (
                      <span>Tanpa lampiran gambar</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal Tambah / Edit Arsip SK & Sertifikat */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveArchive}
            className="bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 space-y-4 my-8"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700 glass:border-white/75">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Dokumen SK / Sertifikat' : 'Tambah Arsip SK / Sertifikat Guru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Kategori Dokumen
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ArchiveDocumentCategory)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 font-semibold"
                >
                  {ARCHIVE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Judul / Nama Dokumen
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: SK Pembagian Tugas Mengajar Semester Ganjil 2026/2027"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Nomor SK / Surat / Sertifikat
                  </label>
                  <input
                    type="text"
                    required
                    value={documentNumber}
                    onChange={(e) => setDocumentNumber(e.target.value)}
                    placeholder="Contoh: SK/014/YSPITI/VII/2026"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Instansi Penerbit
                  </label>
                  <input
                    type="text"
                    required
                    value={issuedBy}
                    onChange={(e) => setIssuedBy(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Tanggal Terbit
                  </label>
                  <input
                    type="date"
                    required
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Berlaku Sampai (Opsional)
                  </label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Catatan / Ringkasan Isi SK
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Beban kerja 24 JP per minggu + Pembina Ekstrakurikuler KIR"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3"
                />
              </div>

              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/45 glass:bg-emerald-50/55 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-950 dark:text-emerald-100">
                    Lampiran Scan Gambar / PDF Dokumen (Opsional)
                  </span>
                  <label className="px-3 py-1.5 rounded-xl bg-emerald-800 text-white font-bold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Pilih File</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={handleArchiveFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
                {fileDataUrl && (
                  <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">
                    Berkas terlampir: {fileName || 'Dokumen tersimpan'}
                  </p>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
              >
                Simpan Dokumen
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Preview Lampiran SK / Sertifikat */}
      {previewDoc && previewDoc.fileDataUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl rounded-2xl max-w-2xl w-full p-4 sm:p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase text-emerald-800 dark:text-emerald-300 block">
                  {previewDoc.category} • {previewDoc.documentNumber}
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{previewDoc.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewDoc.fileType === 'image' ? (
              <img
                src={previewDoc.fileDataUrl}
                alt={previewDoc.title}
                className="w-full max-h-[70vh] object-contain rounded-xl bg-slate-950"
              />
            ) : (
              <iframe
                src={previewDoc.fileDataUrl}
                title={previewDoc.title}
                className="w-full h-[70vh] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
