import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, AlertTriangle, Plus, Printer, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AppDatabase, GradeSheet, RemedialEnrichmentRecord, Student } from '../types';
import { createDefaultReportSettings, formatLocalDateISO } from '../data/defaultData';
import { exportGradesOfficial } from '../utils/exportOfficial';
import { ExportButtons } from '../components/ExportButtons';
import { ComboboxOption, SearchableCombobox } from '../components/SearchableCombobox';
import {
  buildTeacherOptions,
  getAllSubjectsFromDb,
  resolveSyncedClassAndSubject,
} from '../utils/autoSelection';
import {
  buildEffectiveReportMeta,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from '../utils/journalTerusan';

interface GradesPageProps {
  db: AppDatabase;
  onUpdateGradeSheets: (next: GradeSheet[]) => void;
  onUpdateRemedialRecords?: (next: RemedialEnrichmentRecord[]) => void;
  onAddSubject?: (subjectName: string, classId?: string) => void;
}

type GradeTab = 'tugas' | 'harian' | 'ujian' | 'analisis' | 'tindak_lanjut';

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

export const GradesPage: React.FC<GradesPageProps> = ({
  db,
  onUpdateGradeSheets,
  onUpdateRemedialRecords,
  onAddSubject,
}) => {
  // Real-time automated sync defaults from Biodata, Jadwal, & Jurnal
  const syncedDefaults = useMemo(
    () =>
      resolveSyncedClassAndSubject({
        db,
        dateISO: formatLocalDateISO(),
        preferHarianForAttendance: false,
      }),
    [db]
  );

  // Manual override state (null = follow real-time auto sync)
  const [manualTeacher, setManualTeacher] = useState<string | null>(null);
  const [manualClassId, setManualClassId] = useState<string | null>(null);
  const [manualSubject, setManualSubject] = useState<string | null>(null);
  const [subjectNotice, setSubjectNotice] = useState<string | null>(null);

  const selectedTeacher = manualTeacher ?? syncedDefaults.teacherName;
  const selectedClassId = manualClassId ?? syncedDefaults.classId;
  const activeClass = db.classes.find((c) => c.id === selectedClassId) || db.classes[0];

  const subjectStrings = useMemo(() => {
    const all = getAllSubjectsFromDb(db, activeClass?.id);
    if (all.length === 0) return ['Umum'];
    return all;
  }, [db, activeClass?.id]);

  const rawSyncedSubject =
    syncedDefaults.subject && syncedDefaults.subject.toLowerCase() !== 'harian'
      ? syncedDefaults.subject
      : subjectStrings[0] || 'Umum';
  const selectedSubject = manualSubject ?? rawSyncedSubject;
  const hasManualOverride = Boolean(manualTeacher || manualClassId || manualSubject);

  const [semester, setSemester] = useState<'Ganjil' | 'Genap'>(db.profile.semester);
  const [academicYear, setAcademicYear] = useState(db.profile.academicYear);
  const [tab, setTab] = useState<GradeTab>('tugas');

  const teacherOptions = useMemo<ComboboxOption[]>(
    () =>
      buildTeacherOptions(db.profile.fullName).map((name) => ({
        value: name,
        label: name,
      })),
    [db.profile.fullName]
  );

  const classOptions = useMemo<ComboboxOption[]>(() => {
    const countMap = new Map<string, number>();
    for (const stu of db.students) {
      countMap.set(stu.classId, (countMap.get(stu.classId) || 0) + 1);
    }
    return db.classes.map((cls) => ({
      value: cls.id,
      label: cls.name,
      sublabel: `${countMap.get(cls.id) || 0} santri`,
    }));
  }, [db.classes, db.students]);

  const subjectOptions = useMemo<ComboboxOption[]>(() => {
    const list = [...subjectStrings];
    if (
      selectedSubject &&
      !list.some((s) => s.toLowerCase() === selectedSubject.toLowerCase())
    ) {
      list.push(selectedSubject);
    }
    return list.map((subj) => ({
      value: subj,
      label: subj,
    }));
  }, [subjectStrings, selectedSubject]);

  const handleResetAutoSync = () => {
    setManualTeacher(null);
    setManualClassId(null);
    setManualSubject(null);
    setSubjectNotice(null);
  };

  const handleAddNewSubject = (newSubj: string) => {
    const clean = newSubj.trim();
    if (!clean) return;
    onAddSubject?.(clean, activeClass?.id);
    setManualSubject(clean);
    setSubjectNotice(`Mapel "${clean}" ditambahkan ke database mapel aplikasi.`);
  };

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

  const classRemedialRecords = useMemo(() => {
    return (db.remedialRecords || []).filter(
      (r) =>
        r.classId === (activeClass?.id || '') &&
        r.subject === selectedSubject &&
        r.semester === semester &&
        r.academicYear === academicYear
    );
  }, [db.remedialRecords, activeClass?.id, selectedSubject, semester, academicYear]);

  const handleAutoPullRemedialFromKKM = () => {
    if (!onUpdateRemedialRecords || !activeClass) return;
    const today = formatLocalDateISO();
    const nowIso = new Date().toISOString();
    const existing = [...(db.remedialRecords || [])];

    studentAnalysisRows.forEach((row) => {
      if (row.finalAvg === null) return;
      const isRemedial = row.finalAvg < kkm;
      const isPengayaan = row.finalAvg >= 90;
      if (!isRemedial && !isPengayaan) return;

      const progType: 'Remedial' | 'Pengayaan' = isRemedial ? 'Remedial' : 'Pengayaan';
      const alreadyIdx = existing.findIndex(
        (r) =>
          r.classId === activeClass.id &&
          r.subject === selectedSubject &&
          r.semester === semester &&
          r.academicYear === academicYear &&
          r.studentId === row.student.id &&
          r.programType === progType
      );

      const initialRounded = Number(row.finalAvg.toFixed(1));
      const record: RemedialEnrichmentRecord = {
        id:
          alreadyIdx >= 0
            ? existing[alreadyIdx].id
            : `rem_${Date.now()}_${row.student.id}_${progType}`,
        date: alreadyIdx >= 0 ? existing[alreadyIdx].date : today,
        classId: activeClass.id,
        className: activeClass.name,
        subject: selectedSubject,
        semester,
        academicYear,
        programType: progType,
        assessmentName:
          alreadyIdx >= 0 ? existing[alreadyIdx].assessmentName : 'Evaluasi Nilai Akhir / PH',
        studentId: row.student.id,
        studentName: row.student.name,
        kkm,
        initialScore: initialRounded,
        followUpMethod:
          alreadyIdx >= 0
            ? existing[alreadyIdx].followUpMethod
            : isRemedial
              ? 'Bimbingan Khusus Materi Belum Tuntas & Tes Ulang'
              : 'Pendalaman Soal HOTS & Tutor Sebaya Kelompok',
        finalScore:
          alreadyIdx >= 0
            ? existing[alreadyIdx].finalScore
            : isRemedial
              ? kkm
              : Math.min(100, Math.round(initialRounded + 3)),
        status: 'Tuntas',
        notes:
          alreadyIdx >= 0
            ? existing[alreadyIdx].notes
            : isRemedial
              ? `Mencapai batas ketuntasan minimal (KKM ${kkm}) setelah bimbingan remedial.`
              : 'Menyelesaikan pengayaan materi lanjutan dengan sangat baik.',
        updatedAt: nowIso,
      };

      if (alreadyIdx >= 0) {
        existing[alreadyIdx] = record;
      } else {
        existing.push(record);
      }
    });

    onUpdateRemedialRecords(existing);
  };

  const handleAddManualRemedialRecord = (progType: 'Remedial' | 'Pengayaan') => {
    if (!onUpdateRemedialRecords || !activeClass || classStudents.length === 0) return;
    const stu = classStudents[0];
    const today = formatLocalDateISO();
    const newRec: RemedialEnrichmentRecord = {
      id: `rem_${Date.now()}`,
      date: today,
      classId: activeClass.id,
      className: activeClass.name,
      subject: selectedSubject,
      semester,
      academicYear,
      programType: progType,
      assessmentName: 'Penilaian Harian (PH)',
      studentId: stu.id,
      studentName: stu.name,
      kkm,
      initialScore: progType === 'Remedial' ? Math.max(50, kkm - 10) : 92,
      followUpMethod:
        progType === 'Remedial'
          ? 'Pembelajaran Ulang & Tes Remedial'
          : 'Penugasan Analisis HOTS & Tutor Sebaya',
      finalScore: progType === 'Remedial' ? kkm : 96,
      status: 'Tuntas',
      notes:
        progType === 'Remedial'
          ? 'Tuntas setelah pelaksanaan remedial.'
          : 'Aktif dalam pengayaan.',
      updatedAt: new Date().toISOString(),
    };
    onUpdateRemedialRecords([...(db.remedialRecords || []), newRec]);
  };

  const handleUpdateRemedialField = (
    id: string,
    patch: Partial<RemedialEnrichmentRecord>
  ) => {
    if (!onUpdateRemedialRecords) return;
    onUpdateRemedialRecords(
      (db.remedialRecords || []).map((r) =>
        r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r
      )
    );
  };

  const handleDeleteRemedialRecord = (id: string) => {
    if (!onUpdateRemedialRecords) return;
    onUpdateRemedialRecords((db.remedialRecords || []).filter((r) => r.id !== id));
  };

  const handleExportRemedialPDF = () => {
    const settings = db.journalSettings || createDefaultReportSettings('landscape');
    const meta = buildEffectiveReportMeta(
      db.journalReportMeta,
      { ...db.profile, fullName: selectedTeacher },
      db.branding
    );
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
      'BERITA ACARA & JURNAL PELAKSANAAN PROGRAM REMEDIAL DAN PENGAYAAN',
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Kelas: ${activeClass?.name || '-'}   |   Mata Pelajaran: ${selectedSubject}   |   KKM: ${kkm}   |   Semester: ${semester} (${academicYear})`,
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
          'Tanggal',
          'Nama Santri',
          'Program',
          'Penilaian',
          'KKM',
          'Nilai Awal',
          'Bentuk Pelaksanaan Tindak Lanjut',
          'Nilai Akhir',
          'Status',
          'Keterangan',
        ],
      ],
      body: classRemedialRecords.map((r, idx) => [
        String(idx + 1),
        r.date,
        r.studentName,
        r.programType,
        r.assessmentName,
        String(r.kkm),
        String(r.initialScore),
        r.followUpMethod,
        String(r.finalScore),
        r.status,
        r.notes || '-',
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
    let sigY = (lastAutoTable?.finalY ?? y + 30) + 8;
    if (sigY + 35 > pageHeight - 10) {
      doc.addPage();
      sigY = 18;
    }

    const colLeftX = marginX + 6;
    const colRightX = pageWidth - marginX - 65;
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

    doc.save(
      `Program_Remedial_Pengayaan_${activeClass?.name || 'Kelas'}_${selectedSubject}.pdf`
    );
  };

  /**
   * Generates an official 1-Page Kartu Rapor Bayangan Santri PDF combining all subjects,
   * attendance summary (H/S/I/A), and counseling/achievement notes.
   */
  const handlePrintStudentShadowReportPDF = (student: Student) => {
    const settings = db.journalSettings || createDefaultReportSettings('portrait');
    const meta = buildEffectiveReportMeta(
      db.journalReportMeta,
      { ...db.profile, fullName: selectedTeacher },
      db.branding
    );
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
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Daftar Nilai &amp; Analisis KKM {activeClass?.name}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {selectedSubject} · KKM {kkm} · Semester {semester} · TA {academicYear}
            {selectedTeacher ? ` · ${selectedTeacher}` : ''}
          </p>
        </div>

        <ExportButtons
          compact
          onExportPDF={() =>
            activeClass &&
            exportGradesOfficial({
              format: 'pdf',
              branding: db.branding,
              profile: { ...db.profile, fullName: selectedTeacher },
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
              profile: { ...db.profile, fullName: selectedTeacher },
              classRoom: activeClass,
              students: classStudents,
              sheet,
            })
          }
        />
      </div>

      {/* Filters + KKM */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            {hasManualOverride
              ? 'Penentuan manual aktif'
              : `Sinkron otomatis · ${syncedDefaults.syncSourceLabel}`}
          </span>
          {hasManualOverride && (
            <button
              type="button"
              onClick={handleResetAutoSync}
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-100"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Sinkron Otomatis
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <SearchableCombobox
            label="Nama Guru Pengampu"
            value={selectedTeacher}
            options={teacherOptions}
            onSelect={(val) => setManualTeacher(val)}
            placeholder="Pilih atau ketik nama guru..."
            searchPlaceholder="Ketik nama guru..."
            emptyText="Nama guru tidak ditemukan."
          />

          <SearchableCombobox
            label="Kelas"
            value={activeClass?.id || ''}
            options={classOptions}
            onSelect={(val) => setManualClassId(val)}
            placeholder="Pilih atau ketik kelas..."
            searchPlaceholder="Ketik nama kelas..."
            emptyText="Kelas tidak ditemukan."
          />

          <SearchableCombobox
            label="Mata Pelajaran (Mapel)"
            value={selectedSubject}
            options={subjectOptions}
            onSelect={(val) => {
              setManualSubject(val);
              setSubjectNotice(null);
            }}
            onAddNew={handleAddNewSubject}
            addNewLabel="Tambah Mapel"
            disallowAddValues={['Harian']}
            placeholder="Pilih atau ketik mapel..."
            searchPlaceholder="Ketik nama mapel..."
            emptyText="Mapel belum ada di database."
          />
        </div>

        {subjectNotice && (
          <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">{subjectNotice}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52">
            {(['Ganjil', 'Genap'] as const).map((sem) => (
              <button
                key={sem}
                type="button"
                onClick={() => setSemester(sem)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold ${
                  semester === sem ? 'bg-white dark:bg-slate-900 glass:bg-white/68 glass:backdrop-blur-xl text-emerald-900 dark:text-emerald-200 shadow-xs' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {sem}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 rounded-xl px-3 py-1">
              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">Standar KKM:</span>
              <input
                type="number"
                min={50}
                max={100}
                value={kkm}
                onChange={(e) => handleKkmChange(e.target.value)}
                className="w-14 min-h-[30px] rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-slate-900 glass:bg-white/68 text-center font-mono text-xs font-bold text-emerald-950 dark:text-emerald-100"
              />
            </div>

            <input
              type="text"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              aria-label="Tahun pelajaran"
              className="w-32 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono text-center text-slate-800 dark:text-slate-200 focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Mastery Analytics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 glass:border-white/70 p-3.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Rata-Rata Kelas</p>
          <p className="text-xl font-extrabold text-slate-900 dark:text-slate-100 font-mono mt-0.5">
            {masterySummary.classAvg === null ? '-' : masterySummary.classAvg.toFixed(1)}
          </p>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">Standar KKM: {kkm}</p>
        </div>

        <div className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/50 glass:bg-emerald-50/65 border border-emerald-200/80 dark:border-emerald-800/65 glass:border-emerald-200/75 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium">Tuntas KKM (≥ {kkm})</p>
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          </div>
          <p className="text-xl font-extrabold text-emerald-950 dark:text-emerald-100 font-mono mt-0.5">
            {masterySummary.tuntasCount} Santri ({masterySummary.masteryPct}%)
          </p>
        </div>

        <div className="rounded-2xl bg-rose-50/80 border border-rose-200/80 dark:border-rose-800/65 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-rose-800 dark:text-rose-200 font-medium">Perlu Remedial (&lt; {kkm})</p>
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-xl font-extrabold text-rose-950 font-mono mt-0.5">
            {masterySummary.remedialCount} Santri
          </p>
        </div>

        <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 dark:border-amber-800/65 p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[11px] text-amber-900 dark:text-amber-200 font-medium">Kandidat Pengayaan (≥ 90)</p>
            <Award className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          </div>
          <p className="text-xl font-extrabold text-amber-950 dark:text-amber-100 font-mono mt-0.5">
            {masterySummary.pengayaanCount} Santri
          </p>
        </div>
      </div>

      {/* Component Tabs + Add Column */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75">
          {[
            { id: 'tugas' as GradeTab, label: 'Tugas' },
            { id: 'harian' as GradeTab, label: 'Harian (PH)' },
            { id: 'ujian' as GradeTab, label: 'UTS & UAS' },
            { id: 'analisis' as GradeTab, label: 'Analisis KKM & Rapor Bayangan' },
            {
              id: 'tindak_lanjut' as GradeTab,
              label: `Program Remedial & Pengayaan (${classRemedialRecords.length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[40px] px-3.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                tab === t.id ? 'bg-emerald-800 text-white' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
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
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Kolom {tab === 'tugas' ? 'Tugas' : 'PH'}
          </button>
        )}
      </div>

      {/* Score Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 overflow-x-auto">
        {classStudents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Belum ada santri di {activeClass?.name}. Tambahkan santri di menu Data Siswa terlebih dahulu.
          </div>
        ) : tab === 'tugas' || tab === 'harian' ? (
          <table className="w-full text-left border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50/80 dark:bg-slate-800/65 glass:bg-white/45 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 sticky left-0 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 z-10 min-w-[180px]">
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
                          className="text-slate-400 dark:text-slate-500 hover:text-rose-600"
                          title={`Hapus kolom ${col.label}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </th>
                ))}
                <th className="py-3 px-4 text-center bg-emerald-50/80 dark:bg-emerald-950/50 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200 min-w-[84px]">
                  Rata²
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-sm">
              {classStudents.map((stu) => {
                const stuVals = columns.map((c) => scoresMap[stu.id]?.[c.id] ?? null);
                const avg = calcAvg(stuVals);
                return (
                  <tr key={stu.id} className="hover:bg-slate-50/60">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 sticky left-0 bg-white dark:bg-slate-900 glass:bg-white/68">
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
                            className="w-16 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 text-center font-mono text-sm tabular-nums focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                          />
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-4 text-center font-mono font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45 tabular-nums">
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
              <tr className="border-b border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50/80 dark:bg-slate-800/65 glass:bg-white/45 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 min-w-[180px]">Nama Santri</th>
                <th className="py-3 px-3 text-center">UTS</th>
                <th className="py-3 px-3 text-center">UAS</th>
                <th className="py-3 px-4 text-center bg-emerald-50/80 dark:bg-emerald-950/50 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200">
                  Nilai Akhir
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-sm">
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
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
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
                        className="w-20 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 text-center font-mono text-sm tabular-nums focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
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
                        className="w-20 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 text-center font-mono text-sm tabular-nums focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-center font-mono font-bold text-emerald-900 dark:text-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45 tabular-nums">
                      {finalAvg === null ? '-' : finalAvg.toFixed(1)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : tab === 'analisis' ? (
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50/80 dark:bg-slate-800/65 glass:bg-white/45 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4 min-w-[180px]">Nama Santri</th>
                <th className="py-3 px-2.5 text-center">Rata Tugas</th>
                <th className="py-3 px-2.5 text-center">Rata PH</th>
                <th className="py-3 px-2.5 text-center">UTS</th>
                <th className="py-3 px-2.5 text-center">UAS</th>
                <th className="py-3 px-3 text-center bg-emerald-50/80 dark:bg-emerald-950/50 glass:bg-emerald-50/65 text-emerald-900 dark:text-emerald-200">
                  Nilai Akhir
                </th>
                <th className="py-3 px-2.5 text-center">Predikat</th>
                <th className="py-3 px-3 text-center">Status Ketuntasan (KKM {kkm})</th>
                <th className="py-3 px-4 text-right">Rapor Bayangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
              {studentAnalysisRows.map((row) => (
                <tr key={row.student.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70 glass:hover:bg-white/60">
                  <td className="py-3 px-4 font-bold text-slate-900 dark:text-slate-100">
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
                  <td className="py-3 px-3 text-center font-mono text-sm font-extrabold text-emerald-950 dark:text-emerald-100 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45">
                    {row.finalAvg === null ? '-' : row.finalAvg.toFixed(1)}
                  </td>
                  <td className="py-3 px-2.5 text-center font-mono font-extrabold text-slate-900 dark:text-slate-100">
                    {row.predikat.grade}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-bold ${
                        row.predikat.status === 'pengayaan'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : row.predikat.status === 'tuntas'
                            ? 'bg-emerald-50 border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200'
                            : row.predikat.status === 'remedial'
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : 'bg-slate-100 dark:bg-slate-800 glass:bg-white/52 border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-500 dark:text-slate-400'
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
        ) : (
          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-700 glass:border-white/75">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 text-[11px] font-bold mb-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Bukti Fisik Tindak Lanjut Evaluasi KKM ({kkm})</span>
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Berita Acara &amp; Jurnal Pelaksanaan Remedial dan Pengayaan
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tarik daftar santri di bawah KKM ({masterySummary.remedialCount} santri) dan
                  kandidat pengayaan ({masterySummary.pengayaanCount} santri) secara otomatis
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoPullRemedialFromKKM}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Tarik Otomatis dari Analisis KKM
                </button>
                <button
                  type="button"
                  onClick={() => handleAddManualRemedialRecord('Remedial')}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 hover:bg-rose-100 dark:hover:bg-rose-900/70 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-rose-900 dark:text-rose-200 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  + Remedial
                </button>
                <button
                  type="button"
                  onClick={() => handleAddManualRemedialRecord('Pengayaan')}
                  className="min-h-[38px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 hover:bg-amber-100 dark:hover:bg-amber-900/70 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  + Pengayaan
                </button>
                {classRemedialRecords.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportRemedialPDF}
                    className="min-h-[38px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Cetak Berita Acara (PDF)
                  </button>
                )}
              </div>
            </div>

            {classRemedialRecords.length === 0 ? (
              <div className="py-8 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <p>
                  Belum ada catatan pelaksanaan Remedial atau Pengayaan untuk{' '}
                  <strong>{activeClass?.name}</strong> ({selectedSubject}).
                </p>
                <p>
                  Klik tombol <strong>"Tarik Otomatis dari Analisis KKM"</strong> di atas untuk
                  menyusun jurnal tindak lanjut secara instan.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <th className="py-2.5 px-3">Tanggal</th>
                      <th className="py-2.5 px-3">Nama Santri</th>
                      <th className="py-2.5 px-3">Program</th>
                      <th className="py-2.5 px-3">Penilaian</th>
                      <th className="py-2.5 px-3 text-center">Nilai Awal</th>
                      <th className="py-2.5 px-3">Bentuk Tindak Lanjut</th>
                      <th className="py-2.5 px-3 text-center">Nilai Akhir</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 text-xs">
                    {classRemedialRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/70 glass:hover:bg-white/60">
                        <td className="py-2.5 px-3">
                          <input
                            type="date"
                            value={rec.date}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, { date: e.target.value })
                            }
                            className="rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-1 text-xs font-mono"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={rec.studentId}
                            onChange={(e) => {
                              const st = classStudents.find((s) => s.id === e.target.value);
                              if (st) {
                                handleUpdateRemedialField(rec.id, {
                                  studentId: st.id,
                                  studentName: st.name,
                                });
                              }
                            }}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-1 text-xs font-bold text-slate-900 dark:text-slate-100"
                          >
                            {classStudents.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={rec.programType}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, {
                                programType: e.target.value as 'Remedial' | 'Pengayaan',
                              })
                            }
                            className={`rounded-lg border px-2 py-1 text-xs font-bold ${
                              rec.programType === 'Remedial'
                                ? 'bg-rose-50 border-rose-200 text-rose-900'
                                : 'bg-amber-50 border-amber-200 text-amber-900'
                            }`}
                          >
                            <option value="Remedial">Remedial</option>
                            <option value="Pengayaan">Pengayaan</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            value={rec.assessmentName}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, {
                                assessmentName: e.target.value,
                              })
                            }
                            className="w-32 rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={rec.initialScore}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, {
                                initialScore: Number(e.target.value),
                              })
                            }
                            className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-1 text-center font-mono text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            value={rec.followUpMethod}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, {
                                followUpMethod: e.target.value,
                              })
                            }
                            className="w-52 rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-1 text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={rec.finalScore}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, {
                                finalScore: Number(e.target.value),
                              })
                            }
                            className="w-16 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-emerald-50/50 px-2 py-1 text-center font-mono font-bold text-emerald-950 dark:text-emerald-100 text-xs"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <select
                            value={rec.status}
                            onChange={(e) =>
                              handleUpdateRemedialField(rec.id, {
                                status: e.target.value as 'Tuntas' | 'Proses',
                              })
                            }
                            className="rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-1 text-xs font-bold text-emerald-900 dark:text-emerald-200"
                          >
                            <option value="Tuntas">Tuntas</option>
                            <option value="Proses">Proses</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteRemedialRecord(rec.id)}
                            className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80"
                            title="Hapus"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
