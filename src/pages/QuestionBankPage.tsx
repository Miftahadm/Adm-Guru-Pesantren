import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  ListChecks,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AppDatabase,
  CognitiveLevel,
  ExamCategory,
  QuestionBankItem,
  QuestionForm,
} from '../types';
import { createDefaultReportSettings, formatLocalDateISO } from '../data/defaultData';
import {
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';

interface QuestionBankPageProps {
  db: AppDatabase;
  onUpdate: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

const EXAM_CATEGORIES: ExamCategory[] = ['UH', 'PTS', 'PAS', 'Latihan'];
const COGNITIVE_LEVELS: CognitiveLevel[] = [
  'C1 (Mengingat)',
  'C2 (Memahami)',
  'C3 (Menerapkan)',
  'C4 (Analisis - HOTS)',
  'C5 (Evaluasi - HOTS)',
  'C6 (Kreasi - HOTS)',
];
const QUESTION_FORMS: QuestionForm[] = ['Pilihan Ganda', 'Uraian', 'Isian Singkat'];

type ViewMode = 'kisi_kisi' | 'kartu_soal' | 'naskah_ujian';

export const QuestionBankPage: React.FC<QuestionBankPageProps> = ({ db, onUpdate }) => {
  const items = db.questionBank || [];
  const perangkatList = db.perangkatAjar || [];

  const [viewMode, setViewMode] = useState<ViewMode>('kisi_kisi');
  const [filterClass, setFilterClass] = useState<string>('ALL');
  const [filterSubject, setFilterSubject] = useState<string>('ALL');
  const [filterExamType, setFilterExamType] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form states
  const defaultClass = db.classes[0];
  const [questionNumber, setQuestionNumber] = useState<number>(items.length + 1);
  const [className, setClassName] = useState<string>(defaultClass?.name || 'Kelas 7A');
  const [subject, setSubject] = useState<string>(defaultClass?.subjects[0] || 'IPA');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(db.profile.semester);
  const [academicYear, setAcademicYear] = useState<string>(db.profile.academicYear);
  const [examType, setExamType] = useState<ExamCategory>('UH');
  const [babOrKompetensi, setBabOrKompetensi] = useState<string>('');
  const [topic, setTopic] = useState<string>('');
  const [indicator, setIndicator] = useState<string>('');
  const [cognitiveLevel, setCognitiveLevel] = useState<CognitiveLevel>('C3 (Menerapkan)');
  const [questionForm, setQuestionForm] = useState<QuestionForm>('Pilihan Ganda');
  const [stimulus, setStimulus] = useState<string>('');
  const [questionText, setQuestionText] = useState<string>('');
  const [optionA, setOptionA] = useState<string>('');
  const [optionB, setOptionB] = useState<string>('');
  const [optionC, setOptionC] = useState<string>('');
  const [optionD, setOptionD] = useState<string>('');
  const [answerKey, setAnswerKey] = useState<string>('A');
  const [scoreWeight, setScoreWeight] = useState<number>(10);

  const allSubjects = useMemo(() => {
    const s = new Set<string>();
    db.classes.forEach((c) => c.subjects.forEach((sub) => s.add(sub)));
    items.forEach((it) => s.add(it.subject));
    return Array.from(s);
  }, [db.classes, items]);

  const filteredItems = useMemo(() => {
    return items
      .filter((it) => {
        if (filterClass !== 'ALL' && it.className !== filterClass) return false;
        if (filterSubject !== 'ALL' && it.subject !== filterSubject) return false;
        if (filterExamType !== 'ALL' && it.examType !== filterExamType) return false;
        return true;
      })
      .sort((a, b) => a.questionNumber - b.questionNumber);
  }, [items, filterClass, filterSubject, filterExamType]);

  const stats = useMemo(() => {
    const total = filteredItems.length;
    const hotsCount = filteredItems.filter(
      (i) =>
        i.cognitiveLevel.startsWith('C4') ||
        i.cognitiveLevel.startsWith('C5') ||
        i.cognitiveLevel.startsWith('C6')
    ).length;
    const pgCount = filteredItems.filter((i) => i.questionForm === 'Pilihan Ganda').length;
    const uraianCount = filteredItems.filter((i) => i.questionForm !== 'Pilihan Ganda').length;
    const totalScore = filteredItems.reduce((acc, i) => acc + (Number(i.scoreWeight) || 0), 0);
    const hotsPct = total > 0 ? Math.round((hotsCount / total) * 100) : 0;
    return { total, hotsCount, pgCount, uraianCount, totalScore, hotsPct };
  }, [filteredItems]);

  const openNewModal = () => {
    setEditingId(null);
    setQuestionNumber(filteredItems.length + 1);
    setClassName(filterClass !== 'ALL' ? filterClass : defaultClass?.name || 'Kelas 7A');
    setSubject(filterSubject !== 'ALL' ? filterSubject : defaultClass?.subjects[0] || 'IPA');
    setSemester(db.profile.semester);
    setAcademicYear(db.profile.academicYear);
    setExamType(filterExamType !== 'ALL' ? (filterExamType as ExamCategory) : 'UH');
    setBabOrKompetensi('');
    setTopic('');
    setIndicator('');
    setCognitiveLevel('C4 (Analisis - HOTS)');
    setQuestionForm('Pilihan Ganda');
    setStimulus('');
    setQuestionText('');
    setOptionA('');
    setOptionB('');
    setOptionC('');
    setOptionD('');
    setAnswerKey('A');
    setScoreWeight(10);
    setModalOpen(true);
  };

  const openEditModal = (item: QuestionBankItem) => {
    setEditingId(item.id);
    setQuestionNumber(item.questionNumber);
    setClassName(item.className);
    setSubject(item.subject);
    setSemester(item.semester);
    setAcademicYear(item.academicYear);
    setExamType(item.examType);
    setBabOrKompetensi(item.babOrKompetensi);
    setTopic(item.topic);
    setIndicator(item.indicator);
    setCognitiveLevel(item.cognitiveLevel);
    setQuestionForm(item.questionForm);
    setStimulus(item.stimulus || '');
    setQuestionText(item.questionText);
    setOptionA(item.optionA || '');
    setOptionB(item.optionB || '');
    setOptionC(item.optionC || '');
    setOptionD(item.optionD || '');
    setAnswerKey(item.answerKey);
    setScoreWeight(item.scoreWeight);
    setModalOpen(true);
  };

  const handleApplyFromPerangkat = (perangkatId: string) => {
    const found = perangkatList.find((p) => p.id === perangkatId);
    if (!found) return;
    setClassName(found.className);
    setSubject(found.subject);
    setBabOrKompetensi(found.babOrKompetensi);
    setTopic(found.topic);
    if (!indicator.trim() && found.tujuanPembelajaran) {
      setIndicator(
        `Disajikan permasalahan terkait ${found.topic},${' '}santri mampu mencapai tujuan: ${found.tujuanPembelajaran}`
      );
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedClass = db.classes.find((c) => c.name === className);
    const payload: QuestionBankItem = {
      id: editingId || `qb_${Date.now()}`,
      questionNumber: Math.max(1, Number(questionNumber) || 1),
      classId: matchedClass?.id,
      className: className.trim() || 'Kelas 7A',
      subject: subject.trim() || 'IPA',
      semester,
      academicYear,
      examType,
      babOrKompetensi: babOrKompetensi.trim() || 'Kompetensi Dasar / CP',
      topic: topic.trim() || 'Materi Pokok',
      indicator: indicator.trim() || 'Santri dapat menyelesaikan soal dengan tepat.',
      cognitiveLevel,
      questionForm,
      stimulus: stimulus.trim() || undefined,
      questionText: questionText.trim() || 'Tuliskan jawaban yang benar!',
      optionA: questionForm === 'Pilihan Ganda' ? optionA.trim() : undefined,
      optionB: questionForm === 'Pilihan Ganda' ? optionB.trim() : undefined,
      optionC: questionForm === 'Pilihan Ganda' ? optionC.trim() : undefined,
      optionD: questionForm === 'Pilihan Ganda' ? optionD.trim() : undefined,
      answerKey: answerKey.trim() || '-',
      scoreWeight: Math.max(1, Number(scoreWeight) || 10),
      updatedAt: new Date().toISOString(),
    };

    onUpdate((prev) => {
      const current = prev.questionBank || [];
      const next = editingId
        ? current.map((it) => (it.id === editingId ? payload : it))
        : [...current, payload];
      return {
        ...prev,
        questionBank: next,
      };
    });
    setModalOpen(false);
  };

  const handleDelete = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      questionBank: (prev.questionBank || []).filter((it) => it.id !== id),
    }));
  };

  const handleExportKisiAndKartuPDF = () => {
    const settings = db.journalSettings || createDefaultReportSettings('landscape');
    const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: settings.paperSize === 'f4' ? [330, 215] : 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 12;
    let y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(
      'KISI-KISI PENULISAN SOAL, KARTU SOAL & PEDOMAN PENSKORAN (HOTS)',
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Guru Pengampu: ${meta.namaGuru}   |   Semester: ${db.profile.semester} (${db.profile.academicYear})   |   Komposisi HOTS: ${stats.hotsPct}%`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 4;

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [
        [
          'No',
          'Kelas / Mapel',
          'Ujian',
          'Bab / Kompetensi (CP/TP)',
          'Materi Pokok',
          'Indikator Soal',
          'Level Kognitif',
          'Bentuk',
          'Rumusan Butir Soal & Opsi',
          'Kunci',
          'Skor',
        ],
      ],
      body: filteredItems.map((it) => {
        const optionsStr =
          it.questionForm === 'Pilihan Ganda'
            ? `\nA. ${it.optionA || '-'}\nB. ${it.optionB || '-'}\nC. ${it.optionC || '-'}\nD. ${it.optionD || '-'}`
            : '';
        const fullQ = `${it.stimulus ? `[Stimulus: ${it.stimulus}]\n` : ''}${it.questionText}${optionsStr}`;
        return [
          String(it.questionNumber),
          `${it.className}\n${it.subject}`,
          it.examType,
          it.babOrKompetensi,
          it.topic,
          it.indicator,
          it.cognitiveLevel,
          it.questionForm,
          fullQ,
          it.answerKey,
          String(it.scoreWeight),
        ];
      }),
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: 1.8,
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
    let sigY = (lastAutoTable?.finalY ?? y + 30) + 7;
    if (sigY + 35 > pageHeight - 10) {
      doc.addPage();
      sigY = 18;
    }

    const colRightX = pageWidth - marginX - 65;
    const colLeftX = marginX + 6;
    doc.setFontSize(8.5);
    doc.text('Mengetahui,', colLeftX, sigY);
    doc.text(`${meta.kotaTtd}, ${formatLocalDateISO()}`, colRightX, sigY);
    sigY += 4;
    doc.text('Kepala Madrasah,', colLeftX, sigY);
    doc.text('Guru Mata Pelajaran,', colRightX, sigY);

    renderPdfSignatureImages({
      doc,
      settings,
      signY: sigY - 4,
      kepalaX: colLeftX,
      guruX: colRightX,
      hasPengawas: false,
    });

    sigY += 18;
    doc.setFont('helvetica', 'bold');
    doc.text(meta.kepalaMadrasah, colLeftX, sigY);
    doc.text(meta.namaGuru, colRightX, sigY);
    sigY += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP/NIY. ${meta.pegIdKepala}`, colLeftX, sigY);
    doc.text(`NIP/NIY. ${meta.pegIdGuru}`, colRightX, sigY);

    doc.save(`Kisi_Kisi_dan_Kartu_Soal_${formatLocalDateISO()}.pdf`);
  };

  const handleExportExamSheetPDF = () => {
    const settings = db.journalSettings || createDefaultReportSettings('portrait');
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: settings.paperSize === 'f4' ? [215, 330] : 'a4',
    });

    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 14;
    let y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('NASKAH SOAL PENILAIAN AKADEMIK SANTRI', pageWidth / 2, y, {
      align: 'center',
    });
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const sample = filteredItems[0];
    doc.text(
      `Mata Pelajaran: ${sample?.subject || 'Semua Mapel'}   |   Kelas: ${sample?.className || 'Semua Kelas'}   |   Jenis: ${sample?.examType || 'Ujian'}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 7;

    filteredItems.forEach((it, idx) => {
      if (y > pageHeight - 35) {
        doc.addPage();
        y = 18;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(`${idx + 1}. (${it.questionForm} · Skor ${it.scoreWeight})`, marginX, y);
      y += 4.5;

      doc.setFont('helvetica', 'normal');
      if (it.stimulus) {
        const stimLines = doc.splitTextToSize(`Stimulus: ${it.stimulus}`, pageWidth - marginX * 2 - 4);
        doc.text(stimLines, marginX + 4, y);
        y += stimLines.length * 4.2 + 1;
      }

      const qLines = doc.splitTextToSize(it.questionText, pageWidth - marginX * 2 - 4);
      doc.text(qLines, marginX + 4, y);
      y += qLines.length * 4.2 + 1.5;

      if (it.questionForm === 'Pilihan Ganda') {
        const opts = [
          `A. ${it.optionA || '-'}`,
          `B. ${it.optionB || '-'}`,
          `C. ${it.optionC || '-'}`,
          `D. ${it.optionD || '-'}`,
        ];
        opts.forEach((opt) => {
          doc.text(opt, marginX + 7, y);
          y += 4.2;
        });
      } else {
        y += 6;
      }
      y += 2.5;
    });

    doc.save(`Naskah_Soal_Ujian_${formatLocalDateISO()}.pdf`);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const kisiRows = [
      ['KISI-KISI PENULISAN SOAL & KARTU SOAL - PESANTREN TRUBUS IMAN'],
      [`Guru: ${db.profile.fullName}`, `Tahun Ajaran: ${db.profile.academicYear} (${db.profile.semester})`],
      [],
      [
        'No Soal',
        'Kelas',
        'Mata Pelajaran',
        'Jenis Ujian',
        'Bab / Kompetensi',
        'Materi Pokok',
        'Indikator Soal',
        'Level Kognitif',
        'Bentuk Soal',
        'Stimulus',
        'Butir Soal',
        'Opsi A',
        'Opsi B',
        'Opsi C',
        'Opsi D',
        'Kunci Jawaban',
        'Bobot Skor',
      ],
      ...filteredItems.map((it) => [
        it.questionNumber,
        it.className,
        it.subject,
        it.examType,
        it.babOrKompetensi,
        it.topic,
        it.indicator,
        it.cognitiveLevel,
        it.questionForm,
        it.stimulus || '-',
        it.questionText,
        it.optionA || '-',
        it.optionB || '-',
        it.optionC || '-',
        it.optionD || '-',
        it.answerKey,
        it.scoreWeight,
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(kisiRows);
    XLSX.utils.book_append_sheet(wb, ws, 'Kisi_Kisi_Bank_Soal');
    XLSX.writeFile(wb, `Bank_Soal_dan_Kisi_Kisi_${formatLocalDateISO()}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 glass:bg-emerald-100/72 text-emerald-900 dark:text-emerald-200 text-xs font-bold mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Standar Supervisi Kemenag &amp; HOTS (C1–C6)</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Bank Soal, Kisi-Kisi &amp; Kartu Soal Ujian
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Terhubung langsung dengan kompetensi di Perangkat Ajar (Prota, Promes &amp; RPP 1 Halaman)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportKisiAndKartuPDF}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-950 dark:text-emerald-100 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
            PDF Kisi-Kisi &amp; Kartu
          </button>
          <button
            type="button"
            onClick={handleExportExamSheetPDF}
            className="min-h-[40px] px-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 glass:bg-indigo-50/65 hover:bg-indigo-100 border border-indigo-200 dark:border-indigo-800/70 text-indigo-950 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-indigo-800 dark:text-indigo-300" />
            PDF Naskah Soal
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="min-h-[40px] px-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 glass:bg-teal-50/65 hover:bg-teal-100 dark:hover:bg-teal-900/70 border border-teal-200 dark:border-teal-800/70 text-teal-950 dark:text-teal-100 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4 text-teal-800 dark:text-teal-300" />
            Excel
          </button>
          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            Tambah Butir Soal
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-3.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Butir Soal</p>
          <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
            {stats.total} Soal
          </p>
        </div>
        <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 glass:bg-amber-50/55 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 p-3.5">
          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">Soal HOTS (C4–C6)</p>
          <p className="text-xl font-extrabold text-amber-950 dark:text-amber-100 mt-0.5 tabular-nums">
            {stats.hotsCount} ({stats.hotsPct}%)
          </p>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/45 glass:bg-emerald-50/55 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-3.5">
          <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Pilihan Ganda</p>
          <p className="text-xl font-extrabold text-emerald-950 dark:text-emerald-100 mt-0.5 tabular-nums">
            {stats.pgCount} Soal
          </p>
        </div>
        <div className="rounded-2xl bg-sky-50/70 border border-sky-200 dark:border-sky-800/70 p-3.5">
          <p className="text-[11px] font-semibold text-sky-800 dark:text-sky-300">Uraian / Isian</p>
          <p className="text-xl font-extrabold text-sky-950 dark:text-sky-100 mt-0.5 tabular-nums">
            {stats.uraianCount} Soal
          </p>
        </div>
        <div className="rounded-2xl bg-slate-900 text-white p-3.5 col-span-2 sm:col-span-1">
          <p className="text-[11px] font-semibold text-emerald-300">Total Bobot Skor</p>
          <p className="text-xl font-extrabold text-white mt-0.5 tabular-nums">
            {stats.totalScore} Poin
          </p>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl"
          >
            <option value="ALL">Semua Kelas</option>
            {db.classes.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filterSubject}
            onChange={(e) => setFilterSubject(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl"
          >
            <option value="ALL">Semua Mata Pelajaran</option>
            {allSubjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>

          <select
            value={filterExamType}
            onChange={(e) => setFilterExamType(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl"
          >
            <option value="ALL">Semua Jenis Ujian (UH/PTS/PAS)</option>
            {EXAM_CATEGORIES.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52 p-1 border border-slate-200 dark:border-slate-700 glass:border-white/75 self-start lg:self-auto">
          {[
            { id: 'kisi_kisi' as ViewMode, label: '1. Tabel Kisi-Kisi', icon: ListChecks },
            { id: 'kartu_soal' as ViewMode, label: '2. Kartu Soal Resmi', icon: Layers },
            { id: 'naskah_ujian' as ViewMode, label: '3. Naskah & Kunci', icon: FileText },
          ].map((v) => {
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                  viewMode === v.id
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content View */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-10 text-center space-y-3">
          <BookMarked className="w-10 h-10 text-emerald-700 dark:text-emerald-400 mx-auto" />
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Belum Ada Butir Soal pada Filter Ini
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Tambahkan butir soal ujian (UH, PTS, atau PAS) dengan menarik kompetensi langsung dari
            Perangkat Ajar yang sudah Anda susun.
          </p>
          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Buat Butir Soal Pertama
          </button>
        </div>
      ) : viewMode === 'kisi_kisi' ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 text-xs font-bold text-slate-700 dark:text-slate-300">
                <th className="py-3 px-3.5 w-14 text-center">No</th>
                <th className="py-3 px-3.5">Kelas &amp; Mapel</th>
                <th className="py-3 px-3.5">Bab / Kompetensi &amp; Materi</th>
                <th className="py-3 px-3.5">Indikator Soal</th>
                <th className="py-3 px-3.5 text-center">Level Kognitif</th>
                <th className="py-3 px-3.5 text-center">Bentuk &amp; Kunci</th>
                <th className="py-3 px-3.5 text-center">Skor</th>
                <th className="py-3 px-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
              {filteredItems.map((it) => {
                const isHots =
                  it.cognitiveLevel.startsWith('C4') ||
                  it.cognitiveLevel.startsWith('C5') ||
                  it.cognitiveLevel.startsWith('C6');
                return (
                  <tr key={it.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70 glass:hover:bg-white/60">
                    <td className="py-3 px-3.5 text-center font-mono font-extrabold text-slate-900 dark:text-slate-100">
                      {it.questionNumber}
                    </td>
                    <td className="py-3 px-3.5">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 font-bold text-[10px] mb-1">
                        {it.examType}
                      </span>
                      <p className="font-bold text-slate-900 dark:text-slate-100">{it.className}</p>
                      <p className="text-slate-500 dark:text-slate-400">{it.subject}</p>
                    </td>
                    <td className="py-3 px-3.5 max-w-[210px]">
                      <p className="font-bold text-slate-900 dark:text-slate-100">{it.babOrKompetensi}</p>
                      <p className="text-emerald-800 dark:text-emerald-300 font-medium mt-0.5">{it.topic}</p>
                    </td>
                    <td className="py-3 px-3.5 max-w-[260px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {it.indicator}
                    </td>
                    <td className="py-3 px-3.5 text-center">
                      <span
                        className={`inline-flex px-2.5 py-1 rounded-lg font-bold text-[11px] ${
                          isHots
                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                            : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {it.cognitiveLevel}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-center">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">{it.questionForm}</p>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-bold mt-0.5">
                        Kunci: {it.answerKey}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 text-center font-mono font-bold text-slate-900 dark:text-slate-100">
                      {it.scoreWeight}
                    </td>
                    <td className="py-3 px-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(it)}
                        className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
                        title="Edit Soal"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(it.id)}
                        className="p-2 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80"
                        title="Hapus Soal"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : viewMode === 'kartu_soal' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredItems.map((it) => (
            <div
              key={it.id}
              className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border-2 border-slate-200 dark:border-slate-700 glass:border-white/75 overflow-hidden shadow-xs"
            >
              <div className="bg-emerald-900 text-white px-4 py-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase tracking-wider text-amber-300 font-bold block">
                    Kartu Soal Standar Madrasah / Pesantren • {it.examType}
                  </span>
                  <h3 className="text-sm font-bold">
                    Butir Soal Nomor {it.questionNumber} · {it.subject} ({it.className})
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-800 text-amber-300 text-xs font-bold">
                    {it.cognitiveLevel}
                  </span>
                  <button
                    type="button"
                    onClick={() => openEditModal(it)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">
                      Bab / Kompetensi
                    </span>
                    <p className="font-bold text-slate-900 dark:text-slate-100">{it.babOrKompetensi}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">
                      Materi Pokok
                    </span>
                    <p className="font-bold text-emerald-900 dark:text-emerald-200">{it.topic}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">
                      Indikator Soal
                    </span>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{it.indicator}</p>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  {it.stimulus && (
                    <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/80 dark:border-amber-800/65 text-slate-700 dark:text-slate-300 italic">
                      <strong>Stimulus:</strong> {it.stimulus}
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block mb-1">
                      Rumusan Butir Soal ({it.questionForm})
                    </span>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                      {it.questionText}
                    </p>
                  </div>

                  {it.questionForm === 'Pilihan Ganda' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {[
                        { key: 'A', val: it.optionA },
                        { key: 'B', val: it.optionB },
                        { key: 'C', val: it.optionC },
                        { key: 'D', val: it.optionD },
                      ].map((op) => {
                        const isCorrect =
                          it.answerKey.trim().toUpperCase() === op.key;
                        return (
                          <div
                            key={op.key}
                            className={`px-3 py-2 rounded-xl border flex items-center gap-2 ${
                              isCorrect
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold'
                                : 'bg-white dark:bg-slate-900 glass:bg-white/70 border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            <span className="w-5 h-5 rounded-md bg-slate-200/80 flex items-center justify-center font-mono text-[11px] font-bold">
                              {op.key}
                            </span>
                            <span className="flex-1">{op.val || '-'}</span>
                            {isCorrect && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 glass:border-white/60 flex items-center justify-between text-xs">
                  <span>
                    Kunci Jawaban:{' '}
                    <strong className="text-emerald-800 dark:text-emerald-300">{it.answerKey}</strong>
                  </span>
                  <span>
                    Bobot Skor: <strong className="font-mono">{it.scoreWeight} Poin</strong>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-6 space-y-6">
          <div className="border-b-2 border-slate-900 pb-4 text-center space-y-1">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-800 dark:text-emerald-300">
              {db.branding.foundationName}
            </p>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              {db.branding.institutionName}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              NASKAH SOAL PENILAIAN AKADEMIK · TAHUN AJARAN {db.profile.academicYear}
            </p>
          </div>

          <div className="space-y-5">
            {filteredItems.map((it, idx) => (
              <div key={it.id} className="pb-4 border-b border-slate-100 dark:border-slate-800 glass:border-white/60 last:border-b-0">
                <div className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-lg bg-slate-900 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <div className="flex-1 space-y-2">
                    {it.stimulus && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 rounded-xl border border-slate-200/70 dark:border-slate-800/80 glass:border-white/65 italic">
                        {it.stimulus}
                      </p>
                    )}
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-relaxed">
                      {it.questionText}
                    </p>
                    {it.questionForm === 'Pilihan Ganda' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs text-slate-800 dark:text-slate-200">
                        <div>A. {it.optionA}</div>
                        <div>B. {it.optionB}</div>
                        <div>C. {it.optionC}</div>
                        <div>D. {it.optionD}</div>
                      </div>
                    )}
                    <div className="pt-1 flex items-center gap-3 text-[11px] text-emerald-800 dark:text-emerald-300 font-semibold">
                      <span>Kunci: {it.answerKey}</span>
                      <span>•</span>
                      <span>Skor Maksimal: {it.scoreWeight}</span>
                      <span>•</span>
                      <span>{it.cognitiveLevel}</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Butir Soal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700 glass:border-white/75">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {editingId ? 'Edit Butir & Kartu Soal' : 'Tambah Butir & Kartu Soal Baru'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tarik kompetensi otomatis dari Perangkat Ajar atau isi manual
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4 text-xs sm:text-sm">
              {/* Auto-pull from Perangkat Ajar */}
              {perangkatList.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/50 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 space-y-1.5">
                  <label className="text-xs font-bold text-emerald-950 dark:text-emerald-100 block">
                    Tarik Kompetensi &amp; Materi Otomatis dari Perangkat Ajar (Prota/Promes/RPP):
                  </label>
                  <select
                    onChange={(e) => handleApplyFromPerangkat(e.target.value)}
                    defaultValue=""
                    className="w-full min-h-[38px] rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    <option value="">-- Pilih Topik dari Perangkat Ajar untuk Mengisi Otomatis --</option>
                    {perangkatList.map((p) => (
                      <option key={p.id} value={p.id}>
                        [{p.type.toUpperCase()}] {p.className} · {p.subject} — {p.topic}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    No. Soal
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={questionNumber}
                    onChange={(e) => setQuestionNumber(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Kelas
                  </label>
                  <select
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    {db.classes.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Jenis Ujian
                  </label>
                  <select
                    value={examType}
                    onChange={(e) => setExamType(e.target.value as ExamCategory)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    {EXAM_CATEGORIES.map((ex) => (
                      <option key={ex} value={ex}>
                        {ex}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Bab / Kompetensi Dasar / CP
                  </label>
                  <input
                    type="text"
                    value={babOrKompetensi}
                    onChange={(e) => setBabOrKompetensi(e.target.value)}
                    placeholder="Contoh: Bab 1 · Hakikat Ilmu Sains"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Materi Pokok
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Contoh: Pengukuran Besaran Pokok"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Indikator Soal (Kisi-Kisi)
                </label>
                <textarea
                  rows={2}
                  value={indicator}
                  onChange={(e) => setIndicator(e.target.value)}
                  placeholder="Contoh: Disajikan data hasil pengukuran jangka sorong, santri dapat menentukan hasil pengukuran dengan tepat."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Level Kognitif (Taksonomi)
                  </label>
                  <select
                    value={cognitiveLevel}
                    onChange={(e) => setCognitiveLevel(e.target.value as CognitiveLevel)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    {COGNITIVE_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Bentuk Soal
                  </label>
                  <select
                    value={questionForm}
                    onChange={(e) => setQuestionForm(e.target.value as QuestionForm)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    {QUESTION_FORMS.map((qf) => (
                      <option key={qf} value={qf}>
                        {qf}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                    Bobot Skor
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={scoreWeight}
                    onChange={(e) => setScoreWeight(Number(e.target.value))}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Stimulus / Pengantar Kasus (Opsional — Direkomendasikan untuk Soal HOTS)
                </label>
                <textarea
                  rows={2}
                  value={stimulus}
                  onChange={(e) => setStimulus(e.target.value)}
                  placeholder="Tuliskan bacaan singkat, studi kasus pesantren, atau data pengamatan sebagai pengantar soal..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Rumusan Butir Pertanyaan
                </label>
                <textarea
                  rows={3}
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="Tuliskan pertanyaan soal secara jelas..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs"
                  required
                />
              </div>

              {questionForm === 'Pilihan Ganda' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Pilihan A
                    </label>
                    <input
                      type="text"
                      value={optionA}
                      onChange={(e) => setOptionA(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Pilihan B
                    </label>
                    <input
                      type="text"
                      value={optionB}
                      onChange={(e) => setOptionB(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Pilihan C
                    </label>
                    <input
                      type="text"
                      value={optionC}
                      onChange={(e) => setOptionC(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      Pilihan D
                    </label>
                    <input
                      type="text"
                      value={optionD}
                      onChange={(e) => setOptionD(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                  Kunci Jawaban / Pedoman Penskoran
                </label>
                <input
                  type="text"
                  value={answerKey}
                  onChange={(e) => setAnswerKey(e.target.value)}
                  placeholder={
                    questionForm === 'Pilihan Ganda'
                      ? 'Contoh: B'
                      : 'Tuliskan poin-poin jawaban kunci...'
                  }
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  required
                />
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold"
                >
                  Simpan Butir Soal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
