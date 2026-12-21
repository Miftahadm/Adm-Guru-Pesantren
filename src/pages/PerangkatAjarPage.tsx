import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  FileText,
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
  PerangkatAjarItem,
  PerangkatAjarType,
} from '../types';
import {
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';
import { createDefaultReportSettings } from '../data/defaultData';

interface PerangkatAjarPageProps {
  db: AppDatabase;
  onUpdate: (updater: (prev: AppDatabase) => AppDatabase) => void;
}

const TYPE_META: Record<PerangkatAjarType, { label: string; short: string; badge: string }> = {
  prota: {
    label: 'Program Tahunan (Prota)',
    short: 'PROTA',
    badge: 'bg-indigo-50 dark:bg-indigo-950/50 glass:bg-indigo-50/65 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800/70',
  },
  promes: {
    label: 'Program Semester (Promes)',
    short: 'PROMES',
    badge: 'bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80',
  },
  modul: {
    label: 'Modul Ajar / RPP 1 Halaman',
    short: 'MODUL / RPP',
    badge: 'bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80',
  },
};

export const PerangkatAjarPage: React.FC<PerangkatAjarPageProps> = ({ db, onUpdate }) => {
  const [filterType, setFilterType] = useState<'all' | PerangkatAjarType>('all');
  const [filterClass, setFilterClass] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PerangkatAjarItem | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const defaultMapel = db.classes[0]?.subjects?.[0] || 'Al-Quran Hadis';
  // Form states
  const [type, setType] = useState<PerangkatAjarType>('modul');
  const [subject, setSubject] = useState(defaultMapel);
  const [className, setClassName] = useState(db.classes[0]?.name || 'Kelas 7A');
  const [semester, setSemester] = useState(db.profile.semester || 'Ganjil');
  const [academicYear, setAcademicYear] = useState(db.profile.academicYear || '2026/2027');
  const [babOrKompetensi, setBabOrKompetensi] = useState('');
  const [topic, setTopic] = useState('');
  const [alokasiJp, setAlokasiJp] = useState<number>(2);
  const [pekanKe, setPekanKe] = useState('Pekan 1-2');
  const [tujuanPembelajaran, setTujuanPembelajaran] = useState('');
  const [langkahKegiatan, setLangkahKegiatan] = useState('');
  const [asesmen, setAsesmen] = useState('');
  const [profilPelajar, setProfilPelajar] = useState(
    'Beriman & Bertakwa, Berakhlak Mulia, Bernalar Kritis (Rahmatan lil Alamin)'
  );

  const items = useMemo(() => [...(db.perangkatAjar || [])], [db.perangkatAjar]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    db.classes.forEach((c) => set.add(c.name));
    items.forEach((it) => {
      if (it.className) set.add(it.className);
    });
    return Array.from(set);
  }, [db.classes, items]);

  const filteredItems = useMemo(
    () =>
      items.filter((it) => {
        if (filterType !== 'all' && it.type !== filterType) return false;
        if (filterClass !== 'all' && it.className !== filterClass) return false;
        return true;
      }),
    [items, filterType, filterClass]
  );

  const totalJp = useMemo(
    () => filteredItems.reduce((sum, it) => sum + (Number(it.alokasiJam ?? it.alokasiJp) || 0), 0),
    [filteredItems]
  );

  const openAdd = (defaultType: PerangkatAjarType = 'modul') => {
    setEditing(null);
    setType(defaultType);
    setSubject(defaultMapel);
    setClassName(db.classes[0]?.name || 'Kelas 7A');
    setSemester(db.profile.semester || 'Ganjil');
    setAcademicYear(db.profile.academicYear || '2026/2027');
    setBabOrKompetensi('Bab 1 — Kompetensi Inti & Adab Keilmuan');
    setTopic('');
    setAlokasiJp(defaultType === 'prota' ? 36 : defaultType === 'promes' ? 6 : 2);
    setPekanKe('Pekan 1-2');
    setTujuanPembelajaran(
      'Santri mampu memahami konsep dasar materi, membaca dalil dengan fasih, serta mengamalkan nilai adab dalam keseharian di pesantren.'
    );
    setLangkahKegiatan(
      '1. Pendahuluan (10m): Salam, doa, murojaah singkat, dan apersepsi.\n2. Kegiatan Inti (60m): Telaah teks/kitab, diskusi kelompok, dan tanya jawab kontekstual.\n3. Penutup (10m): Refleksi adab, kesimpulan materi, dan doa.'
    );
    setAsesmen('Tes Lisan (Syafahi), Observasi Adab, & Penugasan Terstruktur');
    setProfilPelajar('Beriman & Bertakwa, Berakhlak Mulia, Bernalar Kritis (Rahmatan lil Alamin)');
    setModalOpen(true);
  };

  const openEdit = (item: PerangkatAjarItem) => {
    setEditing(item);
    setType(item.type);
    setSubject(item.subject);
    setClassName(item.className);
    setSemester(item.semester);
    setAcademicYear(item.academicYear);
    setBabOrKompetensi(item.babOrKompetensi);
    setTopic(item.topic);
    setAlokasiJp(item.alokasiJam ?? item.alokasiJp ?? 2);
    setPekanKe(item.pekanKe || (item.targetMinggu ? `Minggu ke-${item.targetMinggu}` : 'Pekan 1-2'));
    setTujuanPembelajaran(item.tujuanPembelajaran);
    setLangkahKegiatan(item.langkahKegiatan);
    setAsesmen(item.asesmen);
    setProfilPelajar(item.profilPelajar);
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || !babOrKompetensi.trim()) return;
    const now = new Date().toISOString();
    const jpVal = Number(alokasiJp) || 2;

    onUpdate((prev) => {
      const list = [...(prev.perangkatAjar || [])];
      if (editing) {
        return {
          ...prev,
          perangkatAjar: list.map((it) =>
            it.id === editing.id
              ? {
                  ...it,
                  type,
                  subject: subject.trim(),
                  className: className.trim(),
                  semester,
                  academicYear,
                  babOrKompetensi: babOrKompetensi.trim(),
                  topic: topic.trim(),
                  alokasiJam: jpVal,
                  alokasiJp: jpVal,
                  pekanKe: pekanKe.trim(),
                  tujuanPembelajaran: tujuanPembelajaran.trim(),
                  langkahKegiatan: langkahKegiatan.trim(),
                  asesmen: asesmen.trim(),
                  profilPelajar: profilPelajar.trim(),
                  updatedAt: now,
                }
              : it
          ),
        };
      }
      const created: PerangkatAjarItem = {
        id: `pa_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type,
        subject: subject.trim(),
        className: className.trim(),
        semester,
        academicYear,
        babOrKompetensi: babOrKompetensi.trim(),
        topic: topic.trim(),
        alokasiJam: jpVal,
        alokasiJp: jpVal,
        pekanKe: pekanKe.trim(),
        tujuanPembelajaran: tujuanPembelajaran.trim(),
        langkahKegiatan: langkahKegiatan.trim(),
        asesmen: asesmen.trim(),
        profilPelajar: profilPelajar.trim(),
        updatedAt: now,
      };
      return {
        ...prev,
        perangkatAjar: [created, ...list],
      };
    });

    setModalOpen(false);
    setFeedback(
      'Perangkat Ajar berhasil disimpan dan otomatis terhubung sebagai saran materi di Jurnal Mengajar.'
    );
  };

  const handleDelete = (id: string) => {
    onUpdate((prev) => ({
      ...prev,
      perangkatAjar: (prev.perangkatAjar || []).filter((it) => it.id !== id),
    }));
    setFeedback('Item Perangkat Ajar telah dihapus.');
  };

  const handleGenerateSmartBundle = () => {
    const defaultSubj = defaultMapel;
    const defaultCls = db.classes[0]?.name || 'Kelas 7A';
    const now = new Date().toISOString();
    const templates: PerangkatAjarItem[] = [
      {
        id: `pa_gen_1_${Date.now()}`,
        type: 'modul',
        subject: defaultSubj,
        className: defaultCls,
        semester: db.profile.semester || 'Ganjil',
        academicYear: db.profile.academicYear || '2026/2027',
        babOrKompetensi: 'Bab 2 — Taharah & Bersuci sesuai Syariat',
        topic: 'Klasifikasi Air, Istinja, Wudhu, dan Tayammum beserta Hikmahnya',
        alokasiJam: 4,
        alokasiJp: 4,
        pekanKe: 'Pekan 3-4 Oktober',
        tujuanPembelajaran:
          'Santri mampu mempraktikkan tata cara bersuci (wudhu & tayammum) secara sah sesuai rukun dan sunnah.',
        langkahKegiatan:
          '1. Apersepsi dalil QS. Al-Maidah: 6.\n2. Demonstrasi praktik wudhu & tayammum.\n3. Evaluasi praktik berpasangan.',
        asesmen: 'Unjuk Kerja (Praktik Ibadah) & Tes Lisan',
        profilPelajar: 'Beriman, Bertakwa, Berakhlak Mulia, Mandiri',
        updatedAt: now,
      },
      {
        id: `pa_gen_2_${Date.now()}`,
        type: 'promes',
        subject: defaultSubj,
        className: defaultCls,
        semester: db.profile.semester || 'Ganjil',
        academicYear: db.profile.academicYear || '2026/2027',
        babOrKompetensi: 'CP Semester Ganjil — Fiqih Ibadah & Muamalah Dasar',
        topic: 'Distribusi Alokasi Waktu 18 Pekan Efektif & Evaluasi Sumatif',
        alokasiJam: 36,
        alokasiJp: 36,
        pekanKe: 'Juli – Desember',
        tujuanPembelajaran:
          'Ketuntasan seluruh Capaian Pembelajaran (CP) semester ganjil secara terukur dan sistematis.',
        langkahKegiatan:
          'Tatap muka KBM mingguan, diskusi bahtsul masail santri, penilaian harian, dan PAS.',
        asesmen: 'PH, Penugasan Kitab, UTS & PAS',
        profilPelajar: 'Bernalar Kritis, Gotong Royong, Rahmatan lil Alamin',
        updatedAt: now,
      },
    ];

    onUpdate((prev) => ({
      ...prev,
      perangkatAjar: [...templates, ...(prev.perangkatAjar || [])],
    }));
    setFeedback('Template Perangkat Ajar Kurikulum Kemenag/Pesantren berhasil dibuat.');
  };

  /**
   * Prints an official 1-Page Modul Ajar / RPP PDF for a single item
   */
  const handlePrintSingleModulPDF = (item: PerangkatAjarItem) => {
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
    doc.text(TYPE_META[item.type].label.toUpperCase(), pageWidth / 2, y, { align: 'center' });
    y += 4.5;
    doc.setFontSize(9);
    doc.text(
      `MATA PELAJARAN : ${item.subject.toUpperCase()} · KELAS : ${item.className.toUpperCase()}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 6;

    autoTable(doc, {
      startY: y,
      head: [['Komponen Perangkat Ajar', 'Uraian Rencana Pelaksanaan Pembelajaran (RPP / Modul)']],
      body: [
        ['Nama Penyusun / Guru', `${meta.namaGuru} (${meta.pegIdGuru || '-'})`],
        ['Satuan Pendidikan', meta.namaMadrasah],
        ['Tahun Ajaran / Semester', `${item.academicYear} — Semester ${item.semester}`],
        ['Kelas / Mata Pelajaran', `${item.className} / ${item.subject}`],
        ['Alokasi Waktu & Pekan', `${item.alokasiJp} JP (${item.pekanKe || '-'})`],
        ['Bab / Capaian Pembelajaran', item.babOrKompetensi],
        ['Materi Pokok / Topik KBM', item.topic],
        ['Profil Pelajar Pancasila & Rahmatan lil Alamin', item.profilPelajar],
        ['Tujuan Pembelajaran (TP)', item.tujuanPembelajaran],
        ['Langkah-Langkah Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup)', item.langkahKegiatan],
        ['Asesmen & Penilaian', item.asesmen],
      ],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.6, textColor: [15, 23, 42], valign: 'top' },
      headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 52, fontStyle: 'bold', fillColor: [248, 250, 252] },
      },
      margin: { left: marginX, right: marginX },
    });

    let signY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 10;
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

    doc.save(`RPP_Modul_${item.subject.replace(/\s+/g, '_')}_${item.className.replace(/\s+/g, '_')}.pdf`);
  };

  const handleExportTablePDF = () => {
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
    doc.text('REKAPITULASI PERANGKAT AJAR (PROTA, PROMES & MODUL AJAR / RPP)', pageWidth / 2, y, {
      align: 'center',
    });
    y += 4.5;
    doc.setFontSize(9);
    doc.text(
      `GURU : ${meta.namaGuru.toUpperCase()} · TAHUN AJARAN ${db.profile.academicYear}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 6;

    const body = filteredItems.map((it, idx) => [
      idx + 1,
      TYPE_META[it.type].short,
      `${it.className}\n${it.subject}`,
      `${it.alokasiJp} JP\n(${it.pekanKe})`,
      `${it.babOrKompetensi}\n• ${it.topic}`,
      it.tujuanPembelajaran,
      it.langkahKegiatan,
      it.asesmen,
    ]);

    autoTable(doc, {
      startY: y,
      head: [
        [
          'No',
          'Jenis',
          'Kelas / Mapel',
          'Alokasi',
          'Bab & Materi Pokok',
          'Tujuan Pembelajaran',
          'Langkah Kegiatan Inti',
          'Asesmen',
        ],
      ],
      body: body.length ? body : [['1', '-', '-', '-', 'Belum ada perangkat ajar.', '-', '-', '-']],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: [15, 23, 42], valign: 'top' },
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

    doc.save(`Perangkat_Ajar_${(db.profile.academicYear || '2026').replace('/', '-')}.pdf`);
  };

  const handleExportExcel = () => {
    const rows = [
      ['PERANGKAT AJAR GURU (PROTA, PROMES & MODUL AJAR / RPP 1 HALAMAN)'],
      [`Nama Guru: ${db.profile.fullName} | Tahun Ajaran: ${db.profile.academicYear} (${db.profile.semester})`],
      [],
      [
        'No',
        'Jenis Dokumen',
        'Kelas',
        'Mata Pelajaran',
        'Alokasi JP',
        'Pekan / Bulan',
        'Bab / Capaian Pembelajaran',
        'Materi Pokok / Topik',
        'Tujuan Pembelajaran',
        'Langkah Kegiatan Pembelajaran',
        'Asesmen / Penilaian',
        'Profil Pelajar',
      ],
      ...filteredItems.map((it, idx) => [
        idx + 1,
        TYPE_META[it.type].label,
        it.className,
        it.subject,
        it.alokasiJp,
        it.pekanKe,
        it.babOrKompetensi,
        it.topic,
        it.tujuanPembelajaran,
        it.langkahKegiatan,
        it.asesmen,
        it.profilPelajar,
      ]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Perangkat Ajar');
    XLSX.writeFile(wb, `Perangkat_Ajar_${(db.profile.academicYear || '2026').replace('/', '-')}.xlsx`);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
              <BookMarked className="w-6 h-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  Perangkat Ajar (Prota, Promes &amp; Modul Ajar / RPP)
                </h2>
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                  Tersinkron ke Materi Jurnal Mengajar
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Susun Program Tahunan, Program Semester, dan RPP/Modul Ajar 1 Halaman. Topik yang disimpan otomatis menjadi pilihan cepat saat mengisi Jurnal Mengajar harian.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleGenerateSmartBundle}
              className="min-h-[42px] px-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 hover:bg-amber-100 dark:hover:bg-amber-900/70 text-amber-950 dark:text-amber-100 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4 text-amber-700 dark:text-amber-400" />
              Generator Template Cepat
            </button>
            <button
              type="button"
              onClick={handleExportTablePDF}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 hover:bg-rose-100 dark:hover:bg-rose-900/70 text-rose-900 dark:text-rose-200 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-rose-700 dark:text-rose-300" />
              Rekap PDF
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
              onClick={() => openAdd('modul')}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Buat Perangkat Ajar
            </button>
          </div>
        </div>

        {/* KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200/70 dark:border-slate-800/80 glass:border-white/65 p-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Total Dokumen Perangkat</p>
            <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-0.5">{items.length}</p>
          </div>
          <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/45 glass:bg-emerald-50/55 border border-emerald-200/70 dark:border-emerald-800/60 glass:border-emerald-200/70 p-3">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">Modul Ajar / RPP 1 Halaman</p>
            <p className="text-xl font-extrabold text-emerald-900 dark:text-emerald-200 font-mono mt-0.5">
              {items.filter((i) => i.type === 'modul').length}
            </p>
          </div>
          <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/40 glass:bg-amber-50/55 border border-amber-200/70 p-3">
            <p className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">Prota &amp; Promes</p>
            <p className="text-xl font-extrabold text-amber-900 dark:text-amber-200 font-mono mt-0.5">
              {items.filter((i) => i.type !== 'modul').length}
            </p>
          </div>
          <div className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 glass:bg-indigo-50/55 border border-indigo-200/70 dark:border-indigo-800/60 p-3">
            <p className="text-[11px] text-indigo-800 dark:text-indigo-300 font-medium">Total Alokasi JP Terfilter</p>
            <p className="text-xl font-extrabold text-indigo-900 dark:text-indigo-200 font-mono mt-0.5">{totalJp} JP</p>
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

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: 'Semua Perangkat' },
              { id: 'modul', label: 'Modul Ajar / RPP 1 Halaman' },
              { id: 'promes', label: 'Promes (Semester)' },
              { id: 'prota', label: 'Prota (Tahunan)' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilterType(t.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold transition-colors ${
                filterType === t.id
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">Filter Kelas:</span>
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-semibold"
          >
            <option value="all">Semua Kelas</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 gap-4">
        {filteredItems.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-10 text-center space-y-2">
            <BookMarked className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Belum ada dokumen Perangkat Ajar</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik &ldquo;Buat Perangkat Ajar&rdquo; atau &ldquo;Generator Template Cepat&rdquo; untuk menyusun Prota, Promes, dan RPP 1 Halaman.
            </p>
          </div>
        ) : (
          filteredItems.map((item) => {
            const metaBadge = TYPE_META[item.type] || TYPE_META.modul;
            return (
              <div
                key={item.id}
                className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-5 shadow-xs space-y-3.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${metaBadge.badge}`}
                      >
                        {metaBadge.short}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-800 dark:text-slate-200 text-[11px] font-bold">
                        Kelas {item.className} · {item.subject}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200 text-[11px] font-mono font-bold">
                        {item.alokasiJp} JP ({item.pekanKe})
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-100 pt-1">
                      {item.babOrKompetensi}
                    </h3>
                    <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                      Topik / Materi: {item.topic}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePrintSingleModulPDF(item)}
                      className="min-h-[36px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-xs font-bold inline-flex items-center gap-1.5"
                      title="Cetak Dokumen RPP / Modul 1 Halaman PDF"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Cetak RPP 1 Hal (PDF)
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(item)}
                      className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
                      title="Edit Perangkat Ajar"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-2 rounded-xl border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80"
                      title="Hapus Perangkat Ajar"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 glass:border-white/60 text-xs">
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 space-y-1">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                      Tujuan Pembelajaran
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{item.tujuanPembelajaran}</p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 space-y-1">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                      Langkah Kegiatan Inti
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {item.langkahKegiatan}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 space-y-1">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                      Asesmen &amp; Karakter Santri
                    </p>
                    <p className="text-slate-800 dark:text-slate-200 font-semibold">{item.asesmen}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      Profil: {item.profilPelajar}
                    </p>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-emerald-950 text-white flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editing ? 'Edit Perangkat Ajar' : 'Susun Perangkat Ajar Baru (Prota / Promes / RPP)'}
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
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Jenis Dokumen
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as PerangkatAjarType)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  >
                    <option value="modul">Modul Ajar / RPP 1 Hal</option>
                    <option value="promes">Program Semester (Promes)</option>
                    <option value="prota">Program Tahunan (Prota)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Kelas</label>
                  <input
                    type="text"
                    required
                    list="perangkat-class-list"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  />
                  <datalist id="perangkat-class-list">
                    {classOptions.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Mata Pelajaran
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Tahun Ajaran
                  </label>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">Semester</label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap')}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Alokasi Waktu (JP)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={alokasiJp}
                    onChange={(e) => setAlokasiJp(Number(e.target.value) || 2)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Pekan / Bulan
                  </label>
                  <input
                    type="text"
                    value={pekanKe}
                    onChange={(e) => setPekanKe(e.target.value)}
                    placeholder="Mis: Pekan 1-2 Oktober"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Bab / Capaian Pembelajaran (CP) / Kompetensi Dasar
                </label>
                <input
                  type="text"
                  required
                  value={babOrKompetensi}
                  onChange={(e) => setBabOrKompetensi(e.target.value)}
                  placeholder="Contoh: Bab 1 — Kemurnian Al-Qur'an dan Adab Membacanya"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Materi Pokok / Topik KBM (Tersinkron ke saran materi Jurnal Mengajar)
                </label>
                <input
                  type="text"
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Contoh: Makhorijul Huruf, Tajwid, dan Tilawah Tartil"
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tujuan Pembelajaran (TP)
                </label>
                <textarea
                  rows={2}
                  required
                  value={tujuanPembelajaran}
                  onChange={(e) => setTujuanPembelajaran(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Langkah-Langkah Kegiatan Pembelajaran (Pendahuluan, Inti, Penutup)
                </label>
                <textarea
                  rows={3}
                  required
                  value={langkahKegiatan}
                  onChange={(e) => setLangkahKegiatan(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Asesmen / Penilaian
                  </label>
                  <input
                    type="text"
                    value={asesmen}
                    onChange={(e) => setAsesmen(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Profil Pelajar Pancasila &amp; Rahmatan lil Alamin
                  </label>
                  <input
                    type="text"
                    value={profilPelajar}
                    onChange={(e) => setProfilPelajar(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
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
                  Simpan Perangkat Ajar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
