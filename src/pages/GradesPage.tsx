import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, AlertTriangle, Plus, Printer, Trash2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AppDatabase, GradeSheet, Student } from '../types';
import { createDefaultReportSettings, formatLocalDateISO } from '../data/defaultData';
import { exportGradesOfficial } from '../utils/exportOfficial';
import { ExportButtons } from '../components/ExportButtons';
import {
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';

interface GradesPageProps {
  db: AppDatabase;
  onUpdateGradeSheets: (next: GradeSheet[]) => void;
}

type GradeTab = 'tugas' | 'harian' | 'ujian' | 'analisis';

function calcAvg(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function getPredikat(score: number | null, kkm: number): {
  grade: string;
  status: 'pengayaan' | 'tuntas' | 'remedial' | 'kosong';
  label: string;
} {
  if (score === null) {
    return { grade: '-', status: 'kosong', label: 'Belum Lengkap' };
  }
  if (score >= 90) {
    return { grade: 'A', status: 'pengayaan', label: 'Tuntas · Kandidat Pengayaan' };
  }
  if (score >= kkm) {
    return {
      grade: score >= 82 ? 'B' : 'C',
      status: 'tuntas',
      label: 'Tuntas KKM',
    };
  }
  return { grade: 'D', status: 'remedial', label: 'Perlu Remedial' };
}

export const GradesPage: React.FC<GradesPageProps> = ({ db, onUpdateGradeSheets }) => {
  const [selectedClassId, setSelectedClassId] = useState(db.classes[0]?.id || '');
  const activeClass = db.classes.find((c) => c.id === selectedClassId) || db.classes[0];
  const subjectOptions = activeClass?.subjects?.length ? activeClass.subjects : ['Umum'];

  const [selectedSubject, setSelectedSubject] = useState(subjectOptions[0] || 'IPA');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(db.profile.semester);
  const [academicYear, setAcademicYear] = useState(db.profile.academicYear);
  const [tab, setTab] = useState<GradeTab>('tugas');

  const classStudents = useMemo(
    () =>
      db.students
        .filter((s) => s.classId === activeClass?.id)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [db.students, activeClass?.id]
  );

  const sheetId = `${activeClass?.id || ''}_${selectedSubject}_${semester}_${academicYear}`;

  const getOrCreateSheet = (): GradeSheet => {
    const found = db.gradeSheets.find((g) => g.id === sheetId);
    if (found) return { ...found, kkm: found.kkm ?? 75 };
    const today = formatLocalDateISO();
    return {
      id: sheetId,
      classId: activeClass?.id || '',
      subject: selectedSubject,
      semester,
      academicYear,
      kkm: 75,
      taskColumns: [
        { id: 't1', label: 'T1', title: 'Tugas 1', date: today },
        { id: 't2', label: 'T2', title: 'Tugas 2', date: today },
      ],
      dailyColumns: [{ id: 'ph1', label: 'PH1', title: 'Penilaian Harian 1', date: today }],
      taskScores: {},
      dailyScores: {},
      examScores: {},
      updatedAt: new Date().toISOString(),
    };
  };

  const sheet = getOrCreateSheet();
  const kkm = sheet.kkm ?? 75;

  const persistSheet = (updated: GradeSheet) => {
    const withTimestamp = { ...updated, updatedAt: new Date().toISOString() };
    const exists = db.gradeSheets.some((g) => g.id === sheetId);
    if (exists) {
      onUpdateGradeSheets(db.gradeSheets.map((g) => (g.id === sheetId ? withTimestamp : g)));
    } else {
      onUpdateGradeSheets([...db.gradeSheets, withTimestamp]);
    }
  };

  const handleKkmChange = (raw: string) => {
    const val = Math.min(100, Math.max(50, Number(raw) || 75));
    persistSheet({
      ...sheet,
      kkm: val,
    });
  };

  const handleAddColumn = () => {
    const today = formatLocalDateISO();
    if (tab === 'tugas') {
      const nextNum = sheet.taskColumns.length + 1;
      persistSheet({
        ...sheet,
        taskColumns: [
          ...sheet.taskColumns,
          { id: `t_${Date.now()}`, label: `T${nextNum}`, title: `Tugas ${nextNum}`, date: today },
        ],
      });
    } else if (tab === 'harian') {
      const nextNum = sheet.dailyColumns.length + 1;
      persistSheet({
        ...sheet,
        dailyColumns: [
          ...sheet.dailyColumns,
          { id: `ph_${Date.now()}`, label: `PH${nextNum}`, title: `PH ${nextNum}`, date: today },
        ],
      });
    }
  };

  const handleRemoveColumn = (colId: string) => {
    if (tab === 'tugas' && sheet.taskColumns.length > 1) {
      persistSheet({
        ...sheet,
        taskColumns: sheet.taskColumns.filter((c) => c.id !== colId),
      });
    } else if (tab === 'harian' && sheet.dailyColumns.length > 1) {
      persistSheet({
        ...sheet,
        dailyColumns: sheet.dailyColumns.filter((c) => c.id !== colId),
      });
    }
  };

  const parseScoreInput = (val: string): number | null => {
    if (val.trim() === '') return null;
    const num = Number(val);
    if (Number.isNaN(num)) return null;
    return Math.min(100, Math.max(0, num));
  };

  const handleScoreChange = (studentId: string, colId: string, raw: string) => {
    const parsed = parseScoreInput(raw);
    if (tab === 'tugas') {
      persistSheet({
        ...sheet,
        taskScores: {
          ...sheet.taskScores,
          [studentId]: {
            ...(sheet.taskScores[studentId] || {}),
            [colId]: parsed,
          },
        },
      });
    } else if (tab === 'harian') {
      persistSheet({
        ...sheet,
        dailyScores: {
          ...sheet.dailyScores,
          [studentId]: {
            ...(sheet.dailyScores[studentId] || {}),
            [colId]: parsed,
          },
        },
      });
    }
  };

  const handleExamChange = (studentId: string, field: 'uts' | 'uas', raw: string) => {
    const parsed = parseScoreInput(raw);
    const current = sheet.examScores[studentId] || { uts: null, uas: null };
    persistSheet({
      ...sheet,
      examScores: {
        ...sheet.examScores,
        [studentId]: {
          ...current,
          [field]: parsed,
        },
      },
    });
  };

  const studentAnalysisRows = useMemo(() => {
    return classStudents.map((stu) => {
      const avgT = calcAvg(sheet.taskColumns.map((c) => sheet.taskScores[stu.id]?.[c.id] ?? null));
      const avgPH = calcAvg(
        sheet.dailyColumns.map((c) => sheet.dailyScores[stu.id]?.[c.id] ?? null)
      );
      const exam = sheet.examScores[stu.id] || { uts: null, uas: null };
      const finalAvg = calcAvg([avgT, avgPH, exam.uts, exam.uas]);
      const predikat = getPredikat(finalAvg, kkm);
      return {
        student: stu,
        avgT,
        avgPH,
        uts: exam.uts,
        uas: exam.uas,
        finalAvg,
        predikat,
      };
    });
  }, [classStudents, sheet, kkm]);

  const masterySummary = useMemo(() => {
    const scored = studentAnalysisRows.filter((r) => r.finalAvg !== null);
    const classAvg = calcAvg(scored.map((r) => r.finalAvg));
    const tuntasCount = scored.filter((r) => (r.finalAvg ?? 0) >= kkm).length;
    const remedialCount = scored.filter((r) => (r.finalAvg ?? 0) < kkm).length;
    const pengayaanCount = scored.filter((r) => (r.finalAvg ?? 0) >= 90).length;
    const masteryPct = scored.length > 0 ? Math.round((tuntasCount / scored.length) * 100) : 0;
    return { classAvg, tuntasCount, remedialCount, pengayaanCount, masteryPct, scoredCount: scored.length };
  }, [studentAnalysisRows, kkm]);

  /**
   * Generates an official 1-Page Kartu Rapor Bayangan Santri PDF combining all subjects,
   * attendance summary (H/S/I/A), and counseling/achievement notes.
   */
  const handlePrintStudentShadowReportPDF = (student: Student) => {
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
    doc.text('KARTU RAPOR BAYANGAN & EVALUASI CAPAIAN SANTRI', pageWidth / 2, y, {
      align: 'center',
    });
    y += 4.5;
    doc.setFontSize(9);
    doc.text(
      `SEMESTER ${semester.toUpperCase()} · TAHUN AJARAN ${academicYear}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 6;

    // Student Identity Block
    doc.setFontSize(8.2);
    doc.setFont('helvetica', 'bold');
    doc.text('Nama Santri', marginX, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${student.name}`, marginX + 28, y);

    doc.setFont('helvetica', 'bold');
    doc.text('Kelas', pageWidth / 2 + 4, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${activeClass?.name || '-'}`, pageWidth / 2 + 28, y);
    y += 4.2;

    doc.setFont('helvetica', 'bold');
    doc.text('NIS / NISN', marginX, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${student.nis || '-'}`, marginX + 28, y);

    doc.setFont('helvetica', 'bold');
    doc.text('Madrasah', pageWidth / 2 + 4, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`: ${meta.namaMadrasah}`, pageWidth / 2 + 28, y);
    y += 5.5;

    // Collect all gradeSheets for this class
    const sheetsForClass = db.gradeSheets.filter((g) => g.classId === activeClass?.id);
    const activeSheets = sheetsForClass.length > 0 ? sheetsForClass : [sheet];

    const gradeRows = activeSheets.map((gSheet, idx) => {
      const sheetKkm = gSheet.kkm ?? 75;
      const tAvg = calcAvg(gSheet.taskColumns.map((c) => gSheet.taskScores[student.id]?.[c.id] ?? null));
      const pAvg = calcAvg(gSheet.dailyColumns.map((c) => gSheet.dailyScores[student.id]?.[c.id] ?? null));
      const ex = gSheet.examScores[student.id] || { uts: null, uas: null };
      const fAvg = calcAvg([tAvg, pAvg, ex.uts, ex.uas]);
      const pred = getPredikat(fAvg, sheetKkm);
      return [
        idx + 1,
        gSheet.subject,
        sheetKkm,
        tAvg === null ? '-' : tAvg.toFixed(1),
        pAvg === null ? '-' : pAvg.toFixed(1),
        ex.uts ?? '-',
        ex.uas ?? '-',
        fAvg === null ? '-' : fAvg.toFixed(1),
        pred.grade,
        pred.label,
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [
        [
          'No',
          'Mata Pelajaran',
          'KKM',
          'Rata Tugas',
          'Rata PH',
          'UTS',
          'UAS',
          'Nilai Akhir',
          'Predikat',
          'Keterangan Ketuntasan',
        ],
      ],
      body: gradeRows,
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: [15, 23, 42] },
      headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        2: { halign: 'center', cellWidth: 12 },
        3: { halign: 'center' },
        4: { halign: 'center' },
        5: { halign: 'center' },
        6: { halign: 'center' },
        7: { halign: 'center', fontStyle: 'bold' },
        8: { halign: 'center', fontStyle: 'bold' },
      },
      margin: { left: marginX, right: marginX },
    });

    let curY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 6;

    // Attendance Summary for this student
    let hadir = 0;
    let sakit = 0;
    let izin = 0;
    let alpa = 0;
    db.attendances
      .filter((a) => a.classId === activeClass?.id)
      .forEach((a) => {
        const st = a.entries?.[student.id];
        if (st === 'H') hadir++;
        else if (st === 'S') sakit++;
        else if (st === 'I') izin++;
        else if (st === 'A') alpa++;
      });

    // Counseling / Prestasi for this student
    const studentCounseling = (db.counselingRecords || []).filter(
      (c) => c.studentId === student.id || c.studentName.toLowerCase() === student.name.toLowerCase()
    );

    autoTable(doc, {
      startY: curY,
      head: [['Rekapitulasi Kehadiran Santri', 'Catatan Adab, Prestasi & Tahfidz']],
      body: [
        [
          `Hadir (H) : ${hadir} Sesi\nSakit (S) : ${sakit} Hari\nIzin (I) : ${izin} Hari\nAlpa (A) : ${alpa} Hari`,
          studentCounseling.length > 0
            ? studentCounseling
                .map((c) => `• [${c.date}] ${c.title}: ${c.description}`)
                .join('\n')
            : 'Santri mengikuti kegiatan pembelajaran dan pembinaan adab di pesantren dengan baik.',
        ],
      ],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 8, cellPadding: 2.5, textColor: [15, 23, 42], valign: 'top' },
      headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 55 },
      },
      margin: { left: marginX, right: marginX },
    });

    let signY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? curY + 25) + 10;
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

    doc.save(`Rapor_Bayangan_${student.name.replace(/\s+/g, '_')}.pdf`);
  };

  const columns = tab === 'tugas' ? sheet.taskColumns : sheet.dailyColumns;
  const scoresMap = tab === 'tugas' ? sheet.taskScores : sheet.dailyScores;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Daftar Nilai &amp; Analisis KKM {activeClass?.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {selectedSubject} · KKM {kkm} · Semester {semester} · TA {academicYear}
          </p>
        </div>

        <ExportButtons
          compact
          onExportPDF={() =>
            activeClass &&
            exportGradesOfficial({
              format: 'pdf',
              branding: db.branding,
              profile: db.profile,
              classRoom: activeClass,
              students: classStudents,
              sheet,
            })
          }
          onExportExcel={() =>
            activeClass &&
            exportGradesOfficial({
              format: 'excel',
              branding: db.branding,
              profile: db.profile,
              classRoom: activeClass,
              students: classStudents,
              sheet,
            })
          }
        />
      </div>

      {/* Filters + KKM */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 mr-1">Kelas:</span>
          {db.classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => {
                setSelectedClassId(cls.id);
                if (cls.subjects.length > 0 && !cls.subjects.includes(selectedSubject)) {
                  setSelectedSubject(cls.subjects[0]);
                }
              }}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold ${
                activeClass?.id === cls.id
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <span className="text-xs font-medium text-slate-500 shrink-0 mr-1">Mapel:</span>
          {subjectOptions.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => setSelectedSubject(subj)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                selectedSubject === subj
                  ? 'bg-emerald-100 text-emerald-950 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {subj}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100">
            {(['Ganjil', 'Genap'] as const).map((sem) => (
              <button
                key={sem}
                type="button"
                onClick={() => setSemester(sem)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold ${
                  semester === sem ? 'bg-white text-emerald-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {sem}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1">
              <span className="text-xs font-bold text-emerald-900">Standar KKM:</span>
              <input
                type="number"
                min={50}
                max={100}
                value={kkm}
                onChange={(e) => handleKkmChange(e.target.value)}
                className="w-14 min-h-[30px] rounded-lg border border-emerald-300 bg-white text-center font-mono text-xs font-bold text-emerald-950"
              />
            </div>

            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              aria-label="Tahun pelajaran"
              className="w-32 min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs font-mono text-center text-slate-800 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Mastery Analytics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5">
          <p className="text-[11px] text-slate-500 font-medium">Rata-Rata Kelas</p>
          <p className="text-xl font-extrabold text-slate-900 font-mono mt-0.5">
            {masterySummary.classAvg === null ? '-' : masterySummary.classAvg.toFixed(1)}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">Standar KKM: {kkm}</p>
        </div>

        <div className="rounded-2xl bg-emerald-50/80 border border-emerald-200/80 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-emerald-800 font-medium">Tuntas KKM (≥ {kkm})</p>
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-xl font-extrabold text-emerald-950 font-mono mt-0.5">
            {masterySummary.tuntasCount} Santri ({masterySummary.masteryPct}%)
          </p>
        </div>

        <div className="rounded-2xl bg-rose-50/80 border border-rose-200/80 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-rose-800 font-medium">Perlu Remedial (&lt; {kkm})</p>
            <AlertTriangle className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-xl font-extrabold text-rose-950 font-mono mt-0.5">
            {masterySummary.remedialCount} Santri
          </p>
        </div>

        <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-amber-900 font-medium">Kandidat Pengayaan (≥ 90)</p>
            <Award className="w-4 h-4 text-amber-700" />
          </div>
          <p className="text-xl font-extrabold text-amber-950 font-mono mt-0.5">
            {masterySummary.pengayaanCount} Santri
          </p>
        </div>
      </div>

      {/* Component Tabs + Add Column */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-slate-200/90">
          {[
            { id: 'tugas' as GradeTab, label: 'Tugas' },
            { id: 'harian' as GradeTab, label: 'Harian (PH)' },
            { id: 'ujian' as GradeTab, label: 'UTS & UAS' },
            { id: 'analisis' as GradeTab, label: 'Analisis KKM & Rapor Bayangan' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                tab === t.id ? 'bg-emerald-800 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {(tab === 'tugas' || tab === 'harian') && (
          <button
            type="button"
            onClick={handleAddColumn}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Kolom {tab === 'tugas' ? 'Tugas' : 'PH'}
          </button>
        )}
      </div>

      {/* Score Table */}
      <div className="rounded-2xl bg-white border border-slate-200/90 overflow-x-auto">
        {classStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Belum ada santri di {activeClass?.name}. Tambahkan santri di menu Data Siswa terlebih dahulu.
          </div>
        ) : tab === 'tugas' || tab === 'harian' ? (
          <table className="w-full text-left border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 sticky left-0 bg-slate-50 z-10 min-w-[180px]">
                  Nama Santri
                </th>
                {columns.map((col) => (
                  <th key={col.id} className="py-3 px-2 text-center min-w-[78px]">
                    <div className="inline-flex items-center gap-1">
                      <span>{col.label}</span>
                      {columns.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveColumn(col.id)}
                          className="text-slate-400 hover:text-rose-600"
                          title={`Hapus kolom ${col.label}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-4 text-center bg-emerald-50/80 text-emerald-900 min-w-[84px]">
                  Rata²
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {classStudents.map((stu) => {
                const stuVals = columns.map((c) => scoresMap[stu.id]?.[c.id] ?? null);
                const avg = calcAvg(stuVals);
                return (
                  <tr key={stu.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-medium text-slate-900 sticky left-0 bg-white">
                      {stu.name}
                    </td>
                    {columns.map((col) => {
                      const val = scoresMap[stu.id]?.[col.id];
                      return (
                        <td key={col.id} className="py-2 px-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={val === null || val === undefined ? '' : val}
                            onChange={(e) => handleScoreChange(stu.id, col.id, e.target.value)}
                            placeholder="-"
                            className="w-16 min-h-[38px] rounded-lg border border-slate-200 text-center font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                          />
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-4 text-center font-mono font-bold text-emerald-900 bg-emerald-50/40 tabular-nums">
                      {avg === null ? '-' : avg.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : tab === 'ujian' ? (
          <table className="w-full text-left border-collapse min-w-[460px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 min-w-[180px]">Nama Santri</th>
                <th className="py-3 px-3 text-center">UTS</th>
                <th className="py-3 px-3 text-center">UAS</th>
                <th className="py-3 px-4 text-center bg-emerald-50/80 text-emerald-900">
                  Nilai Akhir
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {classStudents.map((stu) => {
                const exam = sheet.examScores[stu.id] || { uts: null, uas: null };
                const avgT = calcAvg(
                  sheet.taskColumns.map((c) => sheet.taskScores[stu.id]?.[c.id] ?? null)
                );
                const avgPH = calcAvg(
                  sheet.dailyColumns.map((c) => sheet.dailyScores[stu.id]?.[c.id] ?? null)
                );
                const finalAvg = calcAvg([avgT, avgPH, exam.uts, exam.uas]);

                return (
                  <tr key={stu.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      {stu.name}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={exam.uts === null ? '' : exam.uts}
                        onChange={(e) => handleExamChange(stu.id, 'uts', e.target.value)}
                        placeholder="-"
                        className="w-20 min-h-[40px] rounded-lg border border-slate-200 text-center font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={exam.uas === null ? '' : exam.uas}
                        onChange={(e) => handleExamChange(stu.id, 'uas', e.target.value)}
                        placeholder="-"
                        className="w-20 min-h-[40px] rounded-lg border border-slate-200 text-center font-mono text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono font-bold text-emerald-900 bg-emerald-50/40 tabular-nums">
                      {finalAvg === null ? '-' : finalAvg.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 min-w-[180px]">Nama Santri</th>
                <th className="py-3 px-2.5 text-center">Rata Tugas</th>
                <th className="py-3 px-2.5 text-center">Rata PH</th>
                <th className="py-3 px-2.5 text-center">UTS</th>
                <th className="py-3 px-2.5 text-center">UAS</th>
                <th className="py-3 px-3 text-center bg-emerald-50/80 text-emerald-900">
                  Nilai Akhir
                </th>
                <th className="py-3 px-2.5 text-center">Predikat</th>
                <th className="py-3 px-3 text-center">Status Ketuntasan (KKM {kkm})</th>
                <th className="py-3 px-4 text-right">Rapor Bayangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {studentAnalysisRows.map((row) => (
                <tr key={row.student.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-bold text-slate-900">
                    {row.student.name}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono">
                    {row.avgT === null ? '-' : row.avgT.toFixed(1)}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono">
                    {row.avgPH === null ? '-' : row.avgPH.toFixed(1)}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono">{row.uts ?? '-'}</td>
                  <td className="py-3 px-2.5 text-center font-mono">{row.uas ?? '-'}</td>
                  <td className="py-3 px-3 text-center font-mono text-sm font-extrabold text-emerald-950 bg-emerald-50/40">
                    {row.finalAvg === null ? '-' : row.finalAvg.toFixed(1)}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono font-extrabold text-slate-900">
                    {row.predikat.grade}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-bold ${
                        row.predikat.status === 'pengayaan'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : row.predikat.status === 'tuntas'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : row.predikat.status === 'remedial'
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : 'bg-slate-100 border-slate-200 text-slate-500'
                      }`}
                    >
                      {row.predikat.label}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handlePrintStudentShadowReportPDF(row.student)}
                      className="min-h-[34px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Cetak Rapor (PDF)
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
