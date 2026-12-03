/**
 * Utilities for "Labu" (Laporan Bulanan Tahun Ajaran) — mirroring the exact 22-column official format
 * from LABU_MIFTAH_-_2026_Oktober:
 * Kop Surat -> LAPORAN BULANAN TAHUN AJARAN -> BULAN -> IDENTITAS GURU & MADRASAH ->
 * WAJIB MENGAJAR TIAP MINGGU | JUMLAH MURID | PRESENTASI GURU | PRESENTASI SISWA | KET ->
 * Tugas Tambahan -> Jumlah -> Tanda Tangan (Pengawas, Kepala Madrasah, Guru Mata Pelajaran).
 */

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AdminBranding,
  AttendanceRecord,
  ClassRoom,
  DayOfWeek,
  JournalEntry,
  JournalReportMeta,
  LabuEntry,
  LabuMonthlyExtra,
  ReportPageSettings,
  ScheduleItem,
  Student,
} from '../types';
import { DEFAULT_KOP_LINES, createDefaultReportSettings } from '../data/defaultData';
import {
  BULAN_INDONESIA,
  getDayOfWeekISO,
  jamKeToTimeRange,
  parseIndonesianMonthIndex,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from './journalTerusan';

export const HARI_LABU: Record<DayOfWeek, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: "Jum'at",
  6: 'Sabtu',
  7: 'Ahad',
};

const DAY_NAME_TO_DOW: Record<string, DayOfWeek> = {
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  "jum'at": 5,
  sabtu: 6,
  ahad: 7,
  minggu: 7,
};

export function makeLabuMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function formatLabuPct(jml: number, denom: number): string {
  if (!jml || jml <= 0) return '0.00%';
  if (!denom || denom <= 0) return '0.00%';
  return `${((jml / denom) * 100).toFixed(2)}%`;
}

function timeRangeDurationJP(startTime?: string, endTime?: string): number | null {
  if (!startTime || !endTime) return null;
  const sParts = startTime.split(':').map(Number);
  const eParts = endTime.split(':').map(Number);
  if (sParts.length < 2 || eParts.length < 2) return null;
  const sMin = sParts[0] * 60 + sParts[1];
  const eMin = eParts[0] * 60 + eParts[1];
  if (Number.isNaN(sMin) || Number.isNaN(eMin) || eMin <= sMin) return null;
  return Math.max(1, Math.round((eMin - sMin) / 40));
}

export function deriveJamKeFromTimes(startTime?: string, endTime?: string): string {
  if (!startTime || !endTime) return '1-2';
  const sParts = startTime.split(':').map(Number);
  const eParts = endTime.split(':').map(Number);
  if (sParts.length < 2 || eParts.length < 2) return '1-2';
  const sMin = sParts[0] * 60 + sParts[1];
  const eMin = eParts[0] * 60 + eParts[1];
  if (Number.isNaN(sMin) || Number.isNaN(eMin) || eMin <= sMin) return '1-2';

  const baseMin = 7 * 60 + 15;
  const startPeriod = Math.max(1, Math.min(10, Math.round((sMin - baseMin) / 40) + 1));
  const durationJp = Math.max(1, Math.round((eMin - sMin) / 40));
  const endPeriod = Math.min(12, startPeriod + durationJp - 1);
  return startPeriod === endPeriod ? `${startPeriod}` : `${startPeriod}-${endPeriod}`;
}

export function parseJamRangeDuration(
  jamKeRaw: string,
  startTime?: string,
  endTime?: string
): number {
  const clean = String(jamKeRaw || '').trim();
  if (clean.includes(':')) {
    const byTimes = timeRangeDurationJP(startTime, endTime);
    if (byTimes !== null) return byTimes;
    return 2;
  }
  const match = clean.match(/(\d+)(?:\s*[-–]\s*(\d+))?/);
  if (!match) {
    const byTimes = timeRangeDurationJP(startTime, endTime);
    return byTimes !== null ? byTimes : 2;
  }
  const start = parseInt(match[1], 10);
  const end = match[2] ? parseInt(match[2], 10) : start;
  if (Number.isNaN(start) || Number.isNaN(end)) return 2;
  return Math.max(1, end - start + 1);
}

function stripColonVal(val: unknown): string {
  return String(val ?? '')
    .replace(/^[\s:"]+/, '')
    .replace(/["\s]+$/, '')
    .trim();
}

export interface ParsedLabuImportResult {
  entries: LabuEntry[];
  detectedMeta: Partial<JournalReportMeta>;
  detectedKopLines: string[];
  detectedYear: number;
  detectedMonthIndex: number;
  detectedTahunAjaran: string;
  detectedTugasTambahanLabel: string;
  detectedTugasTambahanJam: number;
  updatedClasses: ClassRoom[];
}

/**
 * Parses an uploaded Labu Excel (.xlsx / .xls) or CSV file matching LABU_MIFTAH_-_2026_Oktober format.
 */
export async function parseLabuExcelOrCsv(
  file: File,
  existingClasses: ClassRoom[]
): Promise<ParsedLabuImportResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel/CSV Labu kosong atau tidak memiliki lembar kerja.');
  }

  const ws = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<Array<string | number>>(ws, {
    header: 1,
    defval: '',
    raw: false,
  });

  if (matrix.length < 5) {
    throw new Error('Isi file terlalu sedikit untuk dibaca sebagai Laporan Bulanan (Labu).');
  }

  const detectedMeta: Partial<JournalReportMeta> = {};
  const detectedKopLines: string[] = [];
  let detectedTahunAjaran = '';
  let detectedMonthIndex: number | null = null;
  let detectedYear = new Date().getFullYear();
  let tableHeaderRowIdx = -1;

  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const rowCells = row.map((c) => String(c ?? '').trim());
    const joined = rowCells.filter(Boolean).join(' ');
    const joinedLower = joined.toLowerCase();

    if (
      joinedLower.includes('wajib mengajar') ||
      (joinedLower.includes('jumlah jam mengajar') && joinedLower.includes('kelas'))
    ) {
      tableHeaderRowIdx = r;
      break;
    }

    if (r <= 6 && joined && !joinedLower.includes('laporan bulanan') && !joinedLower.startsWith('bulan')) {
      detectedKopLines.push(rowCells[0] || joined);
    }

    if (joinedLower.includes('laporan bulanan') && joinedLower.includes('tahun ajaran')) {
      const taMatch = joined.match(/tahun\s+ajaran\s+([0-9/-]+)/i);
      if (taMatch) {
        detectedTahunAjaran = taMatch[1].replace('-', '/');
        const yrMatch = detectedTahunAjaran.match(/(\d{4})/);
        if (yrMatch) detectedYear = Number(yrMatch[1]);
      }
    }

    const bulanCell = rowCells.find((c) => /^bulan\s*[:=]/i.test(c));
    if (bulanCell) {
      const afterColon = bulanCell.split(/[:=]/)[1] || '';
      const yrInline = afterColon.match(/\b(20\d{2})\b/);
      if (yrInline) detectedYear = Number(yrInline[1]);
      const mIdx = parseIndonesianMonthIndex(afterColon);
      if (mIdx !== null) detectedMonthIndex = mIdx;
    }

    // Identitas Guru & Madrasah
    const col0Lower = (rowCells[0] || '').toLowerCase();
    if (col0Lower.includes('nama guru')) {
      const val = rowCells.slice(1, 9).find((c) => c.length > 0);
      if (val) detectedMeta.namaGuru = stripColonVal(val);
    } else if (col0Lower.startsWith('npk')) {
      const val = rowCells.slice(1, 9).find((c) => c.length > 0);
      if (val) detectedMeta.npk = stripColonVal(val);
    } else if (col0Lower.includes('sertifikasi')) {
      const val = rowCells.slice(1, 9).find((c) => c.length > 0);
      if (val) detectedMeta.noSertifikasi = stripColonVal(val);
    } else if (col0Lower.includes('pangkat')) {
      const val = rowCells.slice(1, 9).find((c) => c.length > 0);
      if (val) detectedMeta.pangkatGol = stripColonVal(val);
    } else if (col0Lower.includes('pendidikan')) {
      const val = rowCells.slice(1, 9).find((c) => c.length > 0);
      if (val) detectedMeta.pendidikan = stripColonVal(val);
    } else if (col0Lower.includes('status guru')) {
      const val = rowCells.slice(1, 14).find((c) => c.length > 0);
      if (val) detectedMeta.statusGuru = stripColonVal(val);
    }

    for (let c = 7; c < Math.min(rowCells.length - 1, 16); c++) {
      const key = rowCells[c].toLowerCase();
      const nextVal = rowCells.slice(c + 1).find((x) => x.length > 0) || '';
      if (key.includes('nama madrasah')) detectedMeta.namaMadrasah = stripColonVal(nextVal);
      else if (key.includes('alamat madrasah')) detectedMeta.alamatMadrasah = stripColonVal(nextVal);
      else if (key.includes('jumlah ruang kelas')) detectedMeta.jumlahRuangKelas = stripColonVal(nextVal);
      else if (key.includes('status madrasah')) detectedMeta.statusMadrasah = stripColonVal(nextVal);
      else if (key.startsWith('internet')) detectedMeta.internet = stripColonVal(nextVal);
    }
  }

  if (tableHeaderRowIdx === -1) {
    throw new Error(
      'Header tabel Labu tidak ditemukan. Pastikan file memiliki kolom "HARI", "JUMLAH JAM MENGAJAR", "KELAS", dan "PRESENTASI SISWA".'
    );
  }

  // Locate actual data start (skip 1-row or 2-row sub-headers like HARI | ... and JML | %)
  let dataStartIdx = tableHeaderRowIdx + 1;
  for (let probe = tableHeaderRowIdx + 1; probe <= Math.min(matrix.length - 1, tableHeaderRowIdx + 3); probe++) {
    const rowLower = (matrix[probe] || []).map((c) => String(c ?? '').trim().toLowerCase());
    if (
      rowLower.includes('hari') ||
      rowLower.includes('kelas') ||
      rowLower.includes('jml') ||
      rowLower.includes('%')
    ) {
      dataStartIdx = probe + 1;
    }
  }

  // Detect footer year first if signature says e.g. "Paser, 31 Oktober 2026"
  for (let r = dataStartIdx; r < matrix.length; r++) {
    const rowCells = (matrix[r] || []).map((c) =>
      String(c ?? '')
        .replace(/^["']|["']$/g, '')
        .trim()
    );
    const dateSignCell = rowCells.find((c) => /^[a-z\s]+,\s*\d{1,2}\s+[a-z]+\s+\d{4}$/i.test(c));
    if (dateSignCell) {
      const m = dateSignCell.match(/(\d{4})$/);
      if (m) detectedYear = Number(m[1]);
      const city = dateSignCell.split(',')[0]?.trim();
      if (city) detectedMeta.kotaTtd = city;
    }
  }

  const finalMonthIdx = detectedMonthIndex ?? new Date().getMonth();

  const clonedClasses: ClassRoom[] = existingClasses.map((c) => ({
    ...c,
    subjects: [...(c.subjects || [])],
  }));
  const classLookup = new Map<string, ClassRoom>();
  clonedClasses.forEach((c) => classLookup.set(c.name.toLowerCase().trim(), c));

  const entries: LabuEntry[] = [];
  let activeDow: DayOfWeek = 1;
  let detectedTugasTambahanLabel = '-';
  let detectedTugasTambahanJam = 0;
  let footerStartIdx = matrix.length;

  for (let r = dataStartIdx; r < matrix.length; r++) {
    const row = (matrix[r] || []).map((c) => String(c ?? '').trim());
    const joinedLower = row.join(' ').toLowerCase();

    if (
      joinedLower.includes('mengetahui') ||
      joinedLower.includes('pengawas madrasah') ||
      joinedLower.includes('kepala madrasah')
    ) {
      footerStartIdx = r - 1;
      break;
    }

    const col0 = row[0] || '';
    const col0Lower = col0.toLowerCase();

    if (col0Lower.includes('tugas tambahan')) {
      const val1 = row[1] || '';
      const num = parseFloat(val1);
      if (!Number.isNaN(num)) {
        detectedTugasTambahanJam = num;
        detectedTugasTambahanLabel = row[2] || row[8] || '-';
      } else {
        detectedTugasTambahanLabel = val1 || '-';
      }
      continue;
    }

    if (col0Lower === 'jumlah' || col0Lower.startsWith('total')) {
      footerStartIdx = r + 1;
      continue;
    }

    if (col0) {
      const cleanDowKey = col0Lower.replace(/[^a-z']/g, '');
      if (cleanDowKey in DAY_NAME_TO_DOW) {
        activeDow = DAY_NAME_TO_DOW[cleanDowKey];
      }
    }

    const rawJamNum = parseFloat(row[1] || '');
    const rawJamKeCell = (row[2] || '').trim();
    const slashMatch = rawJamKeCell.match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4}$/);
    const monthAbbrevMatch = rawJamKeCell.match(/^(\d{1,2})[-/\s](jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)$/i);
    let jamKe = rawJamKeCell;
    if (slashMatch) {
      jamKe = `${Number(slashMatch[1])}-${Number(slashMatch[2])}`;
    } else if (monthAbbrevMatch) {
      const mIdx = parseIndonesianMonthIndex(monthAbbrevMatch[2]);
      jamKe = `${Number(monthAbbrevMatch[1])}-${mIdx !== null ? mIdx + 1 : monthAbbrevMatch[2]}`;
    }
    const isWideLayout = row.length >= 21;
    const className = row[3] || '';
    const rawKet = isWideLayout ? row[21] || '' : row[20] || '';
    const subject = /%$/.test(rawKet) ? '' : rawKet;

    if (!className && !jamKe && Number.isNaN(rawJamNum)) continue;

    const muridL = parseInt(row[4] || '0', 10) || 0;
    const muridP = parseInt(row[5] || '0', 10) || 0;
    const muridTotal = parseInt(row[6] || '0', 10) || muridL + muridP;

    const guruSakit = parseInt(row[7] || '0', 10) || 0;
    const guruIzin = parseInt(row[9] || '0', 10) || 0;
    const guruAlpa = parseInt(row[11] || '0', 10) || 0;

    // Account for 22-column LABU_MIFTAH layout (cols 15, 17, 19) vs compact 20-col layout (cols 13, 15, 17)
    const siswaSakit = parseInt((isWideLayout ? row[15] : row[13]) || '0', 10) || 0;
    const siswaIzin = parseInt((isWideLayout ? row[17] : row[15]) || '0', 10) || 0;
    const siswaAlpa = parseInt((isWideLayout ? row[19] : row[17]) || '0', 10) || 0;

    let matchedClassId: string | undefined;
    if (className) {
      const key = className.toLowerCase().trim();
      let cls = classLookup.get(key);
      if (!cls) {
        cls = {
          id: `cls_labu_${Date.now()}_${clonedClasses.length + 1}`,
          level: className,
          rombel: '',
          name: className,
          subjects: subject ? [subject] : [],
        };
        clonedClasses.push(cls);
        classLookup.set(key, cls);
      } else if (subject && !cls.subjects.includes(subject)) {
        cls.subjects = [...cls.subjects, subject];
      }
      matchedClassId = cls.id;
    }

    entries.push({
      id: `labu_imp_${Date.now()}_${entries.length + 1}`,
      year: detectedYear,
      monthIndex: finalMonthIdx,
      dayOfWeek: activeDow,
      jumlahJam: Number.isNaN(rawJamNum) ? parseJamRangeDuration(jamKe) : rawJamNum,
      jamKe: jamKe || '1-2',
      classId: matchedClassId,
      className: className || 'Kelas',
      subject: subject || 'Mata Pelajaran',
      muridL,
      muridP,
      muridTotal,
      guruSakit,
      guruIzin,
      guruAlpa,
      siswaSakit,
      siswaIzin,
      siswaAlpa,
      sourceBatch: 'import_excel',
    });
  }

  // Parse signature block names & IDs
  for (let r = Math.max(0, footerStartIdx); r < matrix.length; r++) {
    const row = (matrix[r] || []).map((c) => String(c ?? '').trim());
    const hasIdRow = row.some((c) => /peg\s*id|pegid|nip/i.test(c));
    if (hasIdRow && r > 0) {
      const nameRow = (matrix[r - 1] || []).map((c) => String(c ?? '').trim());
      const nonEmptyNames = nameRow.filter((v) => v && v.toLowerCase() !== 'x');
      const nonEmptyIds = row.filter(Boolean);
      if (nonEmptyNames.length >= 3) {
        detectedMeta.pengawasMadrasah = nonEmptyNames[0];
        detectedMeta.kepalaMadrasah = nonEmptyNames[1];
        detectedMeta.namaGuru = nonEmptyNames[2];
      } else if (nonEmptyNames.length === 2) {
        detectedMeta.kepalaMadrasah = nonEmptyNames[0];
        detectedMeta.namaGuru = nonEmptyNames[1];
      }
      if (nonEmptyIds.length >= 3) {
        detectedMeta.nipPengawas = nonEmptyIds[0];
        detectedMeta.pegIdKepala = nonEmptyIds[1];
        detectedMeta.pegIdGuru = nonEmptyIds[2];
      } else if (nonEmptyIds.length === 2) {
        detectedMeta.pegIdKepala = nonEmptyIds[0];
        detectedMeta.pegIdGuru = nonEmptyIds[1];
      }
    }
  }

  if (entries.length === 0) {
    throw new Error('Tidak ada baris wajib mengajar yang berhasil dibaca dari file Labu.');
  }

  return {
    entries,
    detectedMeta,
    detectedKopLines: detectedKopLines.length >= 3 ? detectedKopLines.slice(0, 5) : [...DEFAULT_KOP_LINES],
    detectedYear,
    detectedMonthIndex: finalMonthIdx,
    detectedTahunAjaran: detectedTahunAjaran || `${detectedYear}/${detectedYear + 1}`,
    detectedTugasTambahanLabel,
    detectedTugasTambahanJam,
    updatedClasses: clonedClasses,
  };
}

/**
 * Generates or refreshes Labu weekly rows for a given month automatically using:
 * 1) Recorded in-class Journal entries for that month (or active Teaching Schedules as fallback),
 * 2) Live L / P / Total student counts from `students`,
 * 3) Live S / I / A student absence counts from `attendances` (or journals).
 */
export function syncLabuFromAppData(params: {
  year: number;
  monthIndex: number;
  journals: JournalEntry[];
  schedules: ScheduleItem[];
  classes: ClassRoom[];
  students: Student[];
  attendances: AttendanceRecord[];
}): LabuEntry[] {
  const { year, monthIndex, journals, schedules, classes, students, attendances } = params;
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  const monthJournals = journals.filter((j) => j.date.startsWith(prefix) && j.category === 'in_class');
  const monthAttendances = attendances.filter((a) => a.date.startsWith(prefix));

  const countStudentsInClass = (classId?: string, className?: string) => {
    const cls =
      classes.find((c) => c.id === classId) ||
      classes.find((c) => c.name.toLowerCase().trim() === (className || '').toLowerCase().trim());
    if (!cls) return { l: 0, p: 0, total: 0, resolvedId: classId, resolvedName: className || 'Kelas' };
    const members = students.filter((s) => s.classId === cls.id);
    const l = members.filter((s) => s.gender === 'L').length;
    const p = members.filter((s) => s.gender === 'P').length;
    return { l, p, total: l + p, resolvedId: cls.id, resolvedName: cls.name };
  };

  const countMonthlyAttendance = (classId?: string, subject?: string) => {
    if (!classId) return { s: 0, i: 0, a: 0 };
    const subjLower = (subject || '').toLowerCase().trim();
    const matching = monthAttendances.filter(
      (att) =>
        att.classId === classId &&
        (att.subject.toLowerCase().trim() === subjLower || att.subject.toLowerCase().trim() === 'harian')
    );
    let s = 0;
    let i = 0;
    let a = 0;
    matching.forEach((rec) => {
      Object.values(rec.entries || {}).forEach((st) => {
        if (st === 'S') s++;
        else if (st === 'I') i++;
        else if (st === 'A') a++;
      });
    });
    return { s, i, a, hasRecords: matching.length > 0 };
  };

  interface SlotAgg {
    dayOfWeek: DayOfWeek;
    jamKe: string;
    startTime?: string;
    endTime?: string;
    classId?: string;
    className: string;
    subject: string;
    jS: number;
    jI: number;
    jA: number;
    hasExplicitJournalAtt: boolean;
    gS: number;
    gI: number;
    gA: number;
  }

  const slotMap = new Map<string, SlotAgg>();

  if (monthJournals.length > 0) {
    for (const j of monthJournals) {
      const dow = getDayOfWeekISO(j.date);
      const jamKe =
        j.jamKe && j.jamKe.trim()
          ? j.jamKe.trim()
          : deriveJamKeFromTimes(j.startTime, j.endTime);
      const clsName = j.className || 'Kelas';
      const subj = j.subject || 'Mata Pelajaran';
      const key = `${dow}|${jamKe}|${clsName.toLowerCase().trim()}|${subj.toLowerCase().trim()}`;
      const cur = slotMap.get(key) || {
        dayOfWeek: dow,
        jamKe,
        startTime: j.startTime,
        endTime: j.endTime,
        classId: j.classId,
        className: clsName,
        subject: subj,
        jS: 0,
        jI: 0,
        jA: 0,
        hasExplicitJournalAtt: false,
        gS: 0,
        gI: 0,
        gA: 0,
      };
      if (
        j.absensiS !== undefined ||
        j.absensiI !== undefined ||
        j.absensiA !== undefined
      ) {
        cur.hasExplicitJournalAtt = true;
      }
      cur.jS += parseInt(j.absensiS || '0', 10) || 0;
      cur.jI += parseInt(j.absensiI || '0', 10) || 0;
      cur.jA += parseInt(j.absensiA || '0', 10) || 0;

      const hasilLower = (j.hasil || '').toLowerCase();
      if (/\bsakit\b/.test(hasilLower)) cur.gS += 1;
      else if (/\bizin\b/.test(hasilLower)) cur.gI += 1;
      else if (/\balpa\b|\btidak hadir\b/.test(hasilLower)) cur.gA += 1;

      slotMap.set(key, cur);
    }
  } else {
    const teaching = schedules
      .filter((s) => s.active && s.type === 'mengajar')
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));
    const perDay = new Map<DayOfWeek, number>();
    for (const sch of teaching) {
      const order = (perDay.get(sch.dayOfWeek) || 0) + 1;
      perDay.set(sch.dayOfWeek, order);
      const jamKe = `${order * 2 - 1}-${order * 2}`;
      const clsName = sch.className || 'Kelas';
      const subj = sch.subject || 'Mata Pelajaran';
      const key = `${sch.dayOfWeek}|${jamKe}|${clsName.toLowerCase().trim()}|${subj.toLowerCase().trim()}`;
      slotMap.set(key, {
        dayOfWeek: sch.dayOfWeek,
        jamKe,
        startTime: sch.startTime,
        endTime: sch.endTime,
        classId: sch.classId,
        className: clsName,
        subject: subj,
        jS: 0,
        jI: 0,
        jA: 0,
        hasExplicitJournalAtt: false,
        gS: 0,
        gI: 0,
        gA: 0,
      });
    }
  }

  const results: LabuEntry[] = [];
  let idx = 0;
  for (const agg of slotMap.values()) {
    const counts = countStudentsInClass(agg.classId, agg.className);
    const att = countMonthlyAttendance(counts.resolvedId, agg.subject);
    results.push({
      id: `labu_sync_${year}${String(monthIndex + 1).padStart(2, '0')}_${++idx}`,
      year,
      monthIndex,
      dayOfWeek: agg.dayOfWeek,
      jumlahJam: parseJamRangeDuration(agg.jamKe, agg.startTime, agg.endTime),
      jamKe: agg.jamKe,
      classId: counts.resolvedId,
      className: counts.resolvedName,
      subject: agg.subject,
      muridL: counts.l,
      muridP: counts.p,
      muridTotal: counts.total,
      guruSakit: agg.gS,
      guruIzin: agg.gI,
      guruAlpa: agg.gA,
      siswaSakit: att.hasRecords ? att.s : agg.jS,
      siswaIzin: att.hasRecords ? att.i : agg.jI,
      siswaAlpa: att.hasRecords ? att.a : agg.jA,
      sourceBatch: 'auto_sync',
    });
  }

  return results.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));
}

/**
 * Automatically synchronizes Labu entries and monthly Tugas Tambahan for every month that has
 * recorded Jurnal Mengajar data, removing stale auto_sync rows when source journals are deleted
 * while preserving manual/imported/terusan data.
 */
export function reconcileLabuWithJournals(params: {
  journals: JournalEntry[];
  existingLabuEntries: LabuEntry[];
  existingExtras: Record<string, LabuMonthlyExtra>;
  schedules: ScheduleItem[];
  classes: ClassRoom[];
  students: Student[];
  attendances: AttendanceRecord[];
  defaultAcademicYear: string;
}): {
  labuEntries: LabuEntry[];
  labuMonthlyExtras: Record<string, LabuMonthlyExtra>;
} {
  const {
    journals,
    existingLabuEntries,
    existingExtras,
    schedules,
    classes,
    students,
    attendances,
    defaultAcademicYear,
  } = params;

  const inClassMonths = new Map<string, { year: number; monthIndex: number }>();
  const nonClassByMonth = new Map<string, JournalEntry[]>();

  for (const j of journals) {
    if (!j.date || j.date.length < 7) continue;
    const [yStr, mStr] = j.date.split('-');
    const year = Number(yStr);
    const monthIndex = Number(mStr) - 1;
    if (Number.isNaN(year) || Number.isNaN(monthIndex) || monthIndex < 0 || monthIndex > 11) continue;
    const mKey = makeLabuMonthKey(year, monthIndex);

    if (j.category === 'in_class') {
      inClassMonths.set(mKey, { year, monthIndex });
    } else {
      const bucket = nonClassByMonth.get(mKey) || [];
      bucket.push(j);
      nonClassByMonth.set(mKey, bucket);
    }
  }

  const nextExtras: Record<string, LabuMonthlyExtra> = { ...existingExtras };

  // Sync non_class journal duties -> Labu Tugas Tambahan
  const allExtraKeys = new Set([
    ...Object.keys(nextExtras),
    ...Array.from(nonClassByMonth.keys()),
  ]);
  for (const mKey of allExtraKeys) {
    const ncList = nonClassByMonth.get(mKey) || [];
    const curExtra = nextExtras[mKey];
    const [yrStr] = mKey.split('-');
    const yrNum = Number(yrStr) || new Date().getFullYear();

    if (ncList.length > 0) {
      const canAutoUpdate =
        !curExtra ||
        curExtra.tugasTambahanAutoSynced ||
        !curExtra.tugasTambahanLabel ||
        curExtra.tugasTambahanLabel.trim() === '-';
      if (canAutoUpdate) {
        const uniqueTypes = Array.from(
          new Set(ncList.map((n) => (n.nonClassType || n.activity || 'Tugas Tambahan').trim()).filter(Boolean))
        );
        const totalHours = ncList.reduce(
          (acc, n) => acc + parseJamRangeDuration(n.jamKe || '', n.startTime, n.endTime),
          0
        );
        nextExtras[mKey] = {
          monthKey: mKey,
          tahunAjaran: curExtra?.tahunAjaran || defaultAcademicYear || `${yrNum}/${yrNum + 1}`,
          tugasTambahanLabel: uniqueTypes.slice(0, 3).join(', ') || 'Tugas Tambahan',
          tugasTambahanJam: Math.max(1, totalHours),
          tugasTambahanAutoSynced: true,
        };
      }
    } else if (curExtra?.tugasTambahanAutoSynced) {
      nextExtras[mKey] = {
        ...curExtra,
        tugasTambahanLabel: '-',
        tugasTambahanJam: 0,
        tugasTambahanAutoSynced: false,
      };
    }
  }

  // Keep non-auto_sync months intact; remove stale auto_sync rows whose journals were all deleted
  const preservedOtherMonths = existingLabuEntries.filter(
    (e) => !inClassMonths.has(makeLabuMonthKey(e.year, e.monthIndex)) && e.sourceBatch !== 'auto_sync'
  );

  const syncedMonthEntries: LabuEntry[] = [];

  for (const { year, monthIndex } of inClassMonths.values()) {
    const mKey = makeLabuMonthKey(year, monthIndex);
    const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
    if (!nextExtras[mKey]) {
      nextExtras[mKey] = {
        monthKey: mKey,
        tahunAjaran: defaultAcademicYear || `${year}/${year + 1}`,
        tugasTambahanLabel: '-',
        tugasTambahanJam: 0,
      };
    }

    const prevMonthRows = existingLabuEntries.filter(
      (e) => e.year === year && e.monthIndex === monthIndex
    );
    const prevBySig = new Map<string, LabuEntry>();
    for (const row of prevMonthRows) {
      const sig = `${row.dayOfWeek}|${row.jamKe}|${row.className.toLowerCase().trim()}|${row.subject.toLowerCase().trim()}`;
      prevBySig.set(sig, row);
    }

    const freshRows = syncLabuFromAppData({
      year,
      monthIndex,
      journals,
      schedules,
      classes,
      students,
      attendances,
    });

    const freshSigs = new Set<string>();
    for (const row of freshRows) {
      const sig = `${row.dayOfWeek}|${row.jamKe}|${row.className.toLowerCase().trim()}|${row.subject.toLowerCase().trim()}`;
      freshSigs.add(sig);
      const prev = prevBySig.get(sig);
      if (prev) {
        const hasSlotAttRecord = attendances.some(
          (att) =>
            att.date.startsWith(prefix) &&
            att.classId === row.classId &&
            (att.subject.toLowerCase().trim() === row.subject.toLowerCase().trim() ||
              att.subject.toLowerCase().trim() === 'harian')
        );
        const hasSlotExplicitJournalAtt = journals.some(
          (j) =>
            j.date.startsWith(prefix) &&
            j.category === 'in_class' &&
            getDayOfWeekISO(j.date) === row.dayOfWeek &&
            (j.jamKe?.trim() || deriveJamKeFromTimes(j.startTime, j.endTime)) === row.jamKe &&
            (j.className || 'Kelas').toLowerCase().trim() === row.className.toLowerCase().trim() &&
            (j.subject || 'Mata Pelajaran').toLowerCase().trim() === row.subject.toLowerCase().trim() &&
            (j.absensiS !== undefined || j.absensiI !== undefined || j.absensiA !== undefined)
        );
        const siswaAuthoritative =
          hasSlotAttRecord || hasSlotExplicitJournalAtt || prev.sourceBatch === 'auto_sync';

        const guruFromJournal = row.guruSakit + row.guruIzin + row.guruAlpa > 0;
        const preserveManualGuru = prev.sourceBatch === 'manual' && !guruFromJournal;

        syncedMonthEntries.push({
          ...row,
          id: prev.id,
          sourceBatch: prev.sourceBatch === 'manual' ? 'manual' : 'auto_sync',
          muridL: row.muridTotal > 0 ? row.muridL : prev.muridL,
          muridP: row.muridTotal > 0 ? row.muridP : prev.muridP,
          muridTotal: row.muridTotal > 0 ? row.muridTotal : prev.muridTotal,
          guruSakit: preserveManualGuru ? prev.guruSakit : row.guruSakit,
          guruIzin: preserveManualGuru ? prev.guruIzin : row.guruIzin,
          guruAlpa: preserveManualGuru ? prev.guruAlpa : row.guruAlpa,
          siswaSakit: siswaAuthoritative ? row.siswaSakit : row.siswaSakit || prev.siswaSakit,
          siswaIzin: siswaAuthoritative ? row.siswaIzin : row.siswaIzin || prev.siswaIzin,
          siswaAlpa: siswaAuthoritative ? row.siswaAlpa : row.siswaAlpa || prev.siswaAlpa,
        });
      } else {
        syncedMonthEntries.push(row);
      }
    }

    // Retain any manual rows added directly inside Labu for that month
    for (const prev of prevMonthRows) {
      const sig = `${prev.dayOfWeek}|${prev.jamKe}|${prev.className.toLowerCase().trim()}|${prev.subject.toLowerCase().trim()}`;
      if (!freshSigs.has(sig) && prev.sourceBatch === 'manual') {
        syncedMonthEntries.push(prev);
      }
    }
  }

  const merged = [...preservedOtherMonths, ...syncedMonthEntries].sort(
    (a, b) =>
      a.year - b.year ||
      a.monthIndex - b.monthIndex ||
      a.dayOfWeek - b.dayOfWeek ||
      a.jamKe.localeCompare(b.jamKe)
  );

  return { labuEntries: merged, labuMonthlyExtras: nextExtras };
}

/**
 * Refreshes student counts (L/P/Total) and student attendance (S/I/A) on existing Labu rows
 * whenever `students` or `attendances` are updated in the app.
 */
export function refreshLabuCountsFromStudentsAndAttendance(params: {
  labuEntries: LabuEntry[];
  classes: ClassRoom[];
  students: Student[];
  attendances: AttendanceRecord[];
}): LabuEntry[] {
  const { labuEntries, classes, students, attendances } = params;
  if (labuEntries.length === 0) return labuEntries;

  return labuEntries.map((entry) => {
    const cls =
      classes.find((c) => c.id === entry.classId) ||
      classes.find((c) => c.name.toLowerCase().trim() === entry.className.toLowerCase().trim());
    if (!cls) return entry;

    const members = students.filter((s) => s.classId === cls.id);
    const hasRoster = members.length > 0;
    const l = hasRoster ? members.filter((s) => s.gender === 'L').length : entry.muridL;
    const p = hasRoster ? members.filter((s) => s.gender === 'P').length : entry.muridP;
    const total = hasRoster ? l + p : entry.muridTotal;

    const prefix = `${entry.year}-${String(entry.monthIndex + 1).padStart(2, '0')}-`;
    const subjLower = entry.subject.toLowerCase().trim();
    const matchingAtt = attendances.filter(
      (att) =>
        att.date.startsWith(prefix) &&
        att.classId === cls.id &&
        (att.subject.toLowerCase().trim() === subjLower ||
          att.subject.toLowerCase().trim() === 'harian')
    );

    let s = 0;
    let i = 0;
    let a = 0;
    if (matchingAtt.length > 0) {
      matchingAtt.forEach((rec) => {
        Object.values(rec.entries || {}).forEach((st) => {
          if (st === 'S') s++;
          else if (st === 'I') i++;
          else if (st === 'A') a++;
        });
      });
    }

    return {
      ...entry,
      classId: cls.id,
      muridL: l,
      muridP: p,
      muridTotal: total,
      siswaSakit: matchingAtt.length > 0 ? s : entry.siswaSakit,
      siswaIzin: matchingAtt.length > 0 ? i : entry.siswaIzin,
      siswaAlpa: matchingAtt.length > 0 ? a : entry.siswaAlpa,
    };
  });
}

/**
 * Automatically populates Jurnal Mengajar (`in_class` entries) for any month present in Labu
 * that does not yet have any `in_class` journal entries (e.g., right after importing LABU MIFTAH
 * or generating Labu Terusan).
 */
export function reconcileJournalsWithLabu(params: {
  labuEntries: LabuEntry[];
  existingJournals: JournalEntry[];
}): JournalEntry[] {
  const { labuEntries, existingJournals } = params;
  if (labuEntries.length === 0) return existingJournals;

  const labuByMonth = new Map<string, { year: number; monthIndex: number; rows: LabuEntry[] }>();
  for (const row of labuEntries) {
    const key = makeLabuMonthKey(row.year, row.monthIndex);
    const bucket = labuByMonth.get(key) || { year: row.year, monthIndex: row.monthIndex, rows: [] };
    bucket.rows.push(row);
    labuByMonth.set(key, bucket);
  }

  const nowIso = new Date().toISOString();
  const created: JournalEntry[] = [];

  for (const { year, monthIndex, rows } of labuByMonth.values()) {
    const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
    const hasInClassJournals = existingJournals.some(
      (j) => j.date.startsWith(prefix) && j.category === 'in_class'
    );
    if (hasInClassJournals) continue;

    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const dateIso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dow = getDayOfWeekISO(dateIso);
      const daySlots = rows.filter((r) => r.dayOfWeek === dow);
      for (const slot of daySlots) {
        const { startTime, endTime } = jamKeToTimeRange(slot.jamKe);
        created.push({
          id: `jrn_from_labu_${year}${String(monthIndex + 1).padStart(2, '0')}_${day}_${created.length + 1}_${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          date: dateIso,
          category: 'in_class',
          classId: slot.classId,
          className: slot.className,
          subject: slot.subject,
          material: `Melaksanakan KBM ${slot.subject} di ${slot.className}`,
          jamKe: slot.jamKe,
          hasil: 'Terlaksana',
          volume: '1 Keg',
          sourceBatch: 'terusan',
          startTime,
          endTime,
          activity: `Melaksanakan KBM ${slot.subject} di ${slot.className}`,
          notes: '',
          reminderEnabled: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
  }

  if (created.length === 0) return existingJournals;
  return [...existingJournals, ...created].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
  );
}

/**
 * Generates continuous Labu ("Terusan Otomatis") for 1..6 consecutive months from a source month,
 * refreshing L/P student counts from `students` and S/I/A from `attendances` when available.
 */
export function generateLabuTerusanForMonths(params: {
  sourceEntries: LabuEntry[];
  sourceExtra?: LabuMonthlyExtra;
  targetStartYear: number;
  targetStartMonthIndex: number;
  monthCount: number;
  existingLabuEntries: LabuEntry[];
  existingExtras: Record<string, LabuMonthlyExtra>;
  classes: ClassRoom[];
  students: Student[];
  attendances: AttendanceRecord[];
  overwriteTargetMonths: boolean;
  defaultAcademicYear: string;
}): {
  mergedEntries: LabuEntry[];
  mergedExtras: Record<string, LabuMonthlyExtra>;
  createdCount: number;
  monthsSummary: Array<{ year: number; monthIndex: number; label: string; count: number }>;
} {
  const {
    sourceEntries,
    sourceExtra,
    targetStartYear,
    targetStartMonthIndex,
    monthCount,
    existingLabuEntries,
    existingExtras,
    classes,
    students,
    attendances,
    overwriteTargetMonths,
    defaultAcademicYear,
  } = params;

  const targetMonths: Array<{ year: number; monthIndex: number }> = [];
  for (let i = 0; i < monthCount; i++) {
    const dt = new Date(targetStartYear, targetStartMonthIndex + i, 1);
    targetMonths.push({ year: dt.getFullYear(), monthIndex: dt.getMonth() });
  }

  const targetKeys = new Set(targetMonths.map((m) => makeLabuMonthKey(m.year, m.monthIndex)));
  const baseEntries = overwriteTargetMonths
    ? existingLabuEntries.filter((e) => !targetKeys.has(makeLabuMonthKey(e.year, e.monthIndex)))
    : [...existingLabuEntries];

  const existingSigs = new Set(
    baseEntries.map(
      (e) =>
        `${e.year}-${e.monthIndex}|${e.dayOfWeek}|${e.jamKe}|${e.className.toLowerCase()}|${e.subject.toLowerCase()}`
    )
  );

  const nextExtras = { ...existingExtras };
  const created: LabuEntry[] = [];
  const monthsSummary: Array<{ year: number; monthIndex: number; label: string; count: number }> = [];

  for (const { year, monthIndex } of targetMonths) {
    const mKey = makeLabuMonthKey(year, monthIndex);
    const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
    const monthAtts = attendances.filter((a) => a.date.startsWith(prefix));
    let createdInMonth = 0;

    for (const src of sourceEntries) {
      const sig = `${year}-${monthIndex}|${src.dayOfWeek}|${src.jamKe}|${src.className.toLowerCase()}|${src.subject.toLowerCase()}`;
      if (existingSigs.has(sig)) continue;
      existingSigs.add(sig);

      const cls =
        classes.find((c) => c.id === src.classId) ||
        classes.find((c) => c.name.toLowerCase().trim() === src.className.toLowerCase().trim());
      const stuInCls = cls ? students.filter((s) => s.classId === cls.id) : [];
      const liveL = stuInCls.length > 0 ? stuInCls.filter((s) => s.gender === 'L').length : src.muridL;
      const liveP = stuInCls.length > 0 ? stuInCls.filter((s) => s.gender === 'P').length : src.muridP;
      const liveTotal = stuInCls.length > 0 ? liveL + liveP : src.muridTotal;

      // Resolve live attendance S/I/A for target month if teacher has already recorded attendance
      let sCount = 0;
      let iCount = 0;
      let aCount = 0;
      if (cls && monthAtts.length > 0) {
        const subjLower = src.subject.toLowerCase().trim();
        monthAtts
          .filter(
            (att) =>
              att.classId === cls.id &&
              (att.subject.toLowerCase().trim() === subjLower ||
                att.subject.toLowerCase().trim() === 'harian')
          )
          .forEach((rec) => {
            Object.values(rec.entries || {}).forEach((st) => {
              if (st === 'S') sCount++;
              else if (st === 'I') iCount++;
              else if (st === 'A') aCount++;
            });
          });
      }

      created.push({
        ...src,
        id: `labu_trs_${year}${String(monthIndex + 1).padStart(2, '0')}_${created.length + 1}_${Math.random()
          .toString(36)
          .slice(2, 6)}`,
        year,
        monthIndex,
        classId: cls?.id || src.classId,
        muridL: liveL,
        muridP: liveP,
        muridTotal: liveTotal,
        guruSakit: 0,
        guruIzin: 0,
        guruAlpa: 0,
        siswaSakit: sCount,
        siswaIzin: iCount,
        siswaAlpa: aCount,
        sourceBatch: 'terusan',
      });
      createdInMonth++;
    }

    if (!nextExtras[mKey] || overwriteTargetMonths) {
      nextExtras[mKey] = {
        monthKey: mKey,
        tahunAjaran: sourceExtra?.tahunAjaran || defaultAcademicYear,
        tugasTambahanLabel: sourceExtra?.tugasTambahanLabel || '-',
        tugasTambahanJam: sourceExtra?.tugasTambahanJam || 0,
      };
    }

    monthsSummary.push({
      year,
      monthIndex,
      label: `${BULAN_INDONESIA[monthIndex]} ${year}`,
      count: createdInMonth,
    });
  }

  const mergedEntries = [...baseEntries, ...created].sort(
    (a, b) =>
      a.year - b.year ||
      a.monthIndex - b.monthIndex ||
      a.dayOfWeek - b.dayOfWeek ||
      a.jamKe.localeCompare(b.jamKe)
  );

  return {
    mergedEntries,
    mergedExtras: nextExtras,
    createdCount: created.length,
    monthsSummary,
  };
}

export function getAvailableLabuMonths(
  entries: LabuEntry[]
): Array<{ year: number; monthIndex: number; label: string; count: number }> {
  const map = new Map<string, { year: number; monthIndex: number; count: number }>();
  for (const e of entries) {
    const key = makeLabuMonthKey(e.year, e.monthIndex);
    const cur = map.get(key) || { year: e.year, monthIndex: e.monthIndex, count: 0 };
    cur.count++;
    map.set(key, cur);
  }
  return Array.from(map.values())
    .sort((a, b) => b.year - a.year || b.monthIndex - a.monthIndex)
    .map((item) => ({
      ...item,
      label: `${BULAN_INDONESIA[item.monthIndex]} ${item.year}`,
    }));
}

/* ============================================================================
 * EXPORT EXCEL FORMAT RESMI LABU (22-COLUMN LABU_MIFTAH_-_2026_Oktober 1:1)
 * ============================================================================ */
function buildLabuWorksheet(params: {
  year: number;
  monthIndex: number;
  entries: LabuEntry[];
  extra?: LabuMonthlyExtra;
  meta: JournalReportMeta;
  settings?: ReportPageSettings;
}): XLSX.WorkSheet {
  const { year, monthIndex, entries, extra, meta, settings } = params;
  const effSettings = settings || createDefaultReportSettings('landscape');
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';
  const monthEntries = entries
    .filter((e) => e.year === year && e.monthIndex === monthIndex)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));

  const aoa: Array<Array<string | number>> = [];
  const emptyRow = () => Array(22).fill('');

  // Top Kop Surat lines (5 rows matching LABU MIFTAH)
  const kopLines = (effSettings.kopLines?.length ? effSettings.kopLines : DEFAULT_KOP_LINES).filter(
    (l) => l.trim().length > 0
  );
  const kopStartRow = aoa.length;
  for (const line of kopLines) {
    const r = emptyRow();
    r[0] = line;
    aoa.push(r);
  }
  aoa.push(emptyRow());

  const titleRowIdx = aoa.length;
  const titleRow = emptyRow();
  const taText = (extra?.tahunAjaran || `${year}/${year + 1}`).replace('/', '-');
  titleRow[0] = `LAPORAN BULANAN TAHUN AJARAN ${taText}`;
  aoa.push(titleRow);

  const monthRow = emptyRow();
  monthRow[0] = `BULAN : ${monthName.toUpperCase()}`;
  aoa.push(monthRow);
  aoa.push(emptyRow());

  // IDENTITAS GURU & IDENTITAS MADRASAH
  const idHeader = emptyRow();
  idHeader[0] = 'IDENTITAS GURU ';
  idHeader[9] = 'IDENTITAS MADRASAH';
  aoa.push(idHeader);

  const idPairs: Array<[string, string, string, string]> = [
    ['Nama Guru ', `: ${meta.namaGuru}`, 'Nama Madrasah', `: ${meta.namaMadrasah}`],
    ['NPK', `: ${meta.npk}`, 'Alamat Madrasah', `: ${meta.alamatMadrasah}`],
    ['No. Sertifikasi', `: ${meta.noSertifikasi}`, 'Jumlah Ruang Kelas', `: ${meta.jumlahRuangKelas}`],
    ['Pangkat/Gol Ruang', `: ${meta.pangkatGol}`, 'Status Madrasah ', `: ${meta.statusMadrasah}`],
    ['Pendidikan', `: ${meta.pendidikan}`, 'Internet', `: ${meta.internet}`],
    ['Status Guru', `: ${meta.statusGuru}`, '', ''],
  ];

  for (const [k1, v1, k2, v2] of idPairs) {
    const r = emptyRow();
    r[0] = k1;
    r[2] = v1;
    r[9] = k2;
    r[12] = v2;
    aoa.push(r);
  }
  aoa.push(emptyRow());

  // 3-Row Table Header matching exact 22 columns
  const hRow1Idx = aoa.length;
  aoa.push([
    'WAJIB MENGAJAR TIAP MINGGU',
    '',
    '',
    '',
    'JUMLAH MURID',
    '',
    '',
    'PRESENTASI GURU',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'PRESENTASI SISWA',
    '',
    '',
    '',
    '',
    '',
    'KET',
  ]);
  aoa.push([
    'HARI',
    'JUMLAH JAM MENGAJAR',
    'JAM KE-',
    'KELAS',
    'L',
    'P',
    'JUMLAH',
    'Sakit',
    '',
    'Izin',
    '',
    'Alpa',
    '',
    '',
    '',
    'Sakit',
    '',
    'Izin',
    '',
    'Alpa',
    '',
    '',
  ]);
  aoa.push([
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'JML',
    '%',
    'JML',
    '%',
    'JML',
    '%',
    '',
    '',
    'JML',
    '%',
    'JML',
    '%',
    'JML',
    '%',
    '',
  ]);

  let lastDow: DayOfWeek | null = null;
  let totalJam = extra?.tugasTambahanJam || 0;

  if (monthEntries.length === 0) {
    const emptyMsg = emptyRow();
    emptyMsg[3] = `Belum ada data Labu untuk ${monthName} ${year}.`;
    aoa.push(emptyMsg);
  } else {
    for (const item of monthEntries) {
      const showDay = item.dayOfWeek !== lastDow;
      lastDow = item.dayOfWeek;
      totalJam += Number(item.jumlahJam) || 0;
      const guruDenom = Math.max(1, (Number(item.jumlahJam) || 1) * 4);
      const siswaDenom = Math.max(1, item.muridTotal || item.muridL + item.muridP);

      aoa.push([
        showDay ? HARI_LABU[item.dayOfWeek] : '',
        item.jumlahJam,
        item.jamKe,
        item.className,
        item.muridL || '',
        item.muridP || 0,
        item.muridTotal || item.muridL + item.muridP,
        item.guruSakit,
        formatLabuPct(item.guruSakit, guruDenom),
        item.guruIzin,
        formatLabuPct(item.guruIzin, guruDenom),
        item.guruAlpa,
        formatLabuPct(item.guruAlpa, guruDenom),
        '',
        '',
        item.siswaSakit,
        formatLabuPct(item.siswaSakit, siswaDenom),
        item.siswaIzin,
        formatLabuPct(item.siswaIzin, siswaDenom),
        item.siswaAlpa,
        formatLabuPct(item.siswaAlpa, siswaDenom),
        item.subject,
      ]);
    }
  }

  const tugasRow = emptyRow();
  tugasRow[0] = 'Tugas Tambahan';
  tugasRow[1] = extra?.tugasTambahanJam ? extra.tugasTambahanJam : extra?.tugasTambahanLabel || '-';
  if (extra?.tugasTambahanJam && extra?.tugasTambahanLabel && extra.tugasTambahanLabel !== '-') {
    tugasRow[3] = extra.tugasTambahanLabel;
  }
  aoa.push(tugasRow);

  const jumlahRow = emptyRow();
  jumlahRow[0] = 'Jumlah';
  jumlahRow[1] = totalJam;
  aoa.push(jumlahRow);

  // Footer Signature
  if (effSettings.includeSignature !== false) {
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    aoa.push(emptyRow(), emptyRow());

    const dateLine = emptyRow();
    dateLine[18] = `${meta.kotaTtd || 'Paser'}, ${lastDay} ${monthName} ${year}`;
    aoa.push(dateLine);

    const mengetahui = emptyRow();
    mengetahui[2] = 'Mengetahui,';
    aoa.push(mengetahui);

    const roles = emptyRow();
    if (effSettings.includePengawas) roles[2] = 'Pengawas Madrasah';
    roles[8] = 'Kepala Madrasah';
    roles[18] = 'Guru Mata Pelajaran';
    aoa.push(roles);

    aoa.push(emptyRow(), emptyRow(), emptyRow());

    const names = emptyRow();
    if (effSettings.includePengawas) names[2] = meta.pengawasMadrasah || '';
    names[8] = meta.kepalaMadrasah || '';
    names[18] = meta.namaGuru || '';
    aoa.push(names);

    const ids = emptyRow();
    if (effSettings.includePengawas) ids[2] = meta.nipPengawas || '';
    ids[8] = meta.pegIdKepala || '';
    ids[18] = meta.pegIdGuru || '';
    aoa.push(ids);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const merges: XLSX.Range[] = [];
  for (let r = kopStartRow; r < kopStartRow + kopLines.length; r++) {
    merges.push({ s: { r, c: 0 }, e: { r, c: 21 } });
  }
  merges.push(
    { s: { r: titleRowIdx, c: 0 }, e: { r: titleRowIdx, c: 21 } },
    { s: { r: titleRowIdx + 1, c: 0 }, e: { r: titleRowIdx + 1, c: 21 } },
    { s: { r: hRow1Idx, c: 0 }, e: { r: hRow1Idx, c: 3 } }, // WAJIB MENGAJAR TIAP MINGGU
    { s: { r: hRow1Idx, c: 4 }, e: { r: hRow1Idx, c: 6 } }, // JUMLAH MURID
    { s: { r: hRow1Idx, c: 7 }, e: { r: hRow1Idx, c: 14 } }, // PRESENTASI GURU
    { s: { r: hRow1Idx, c: 15 }, e: { r: hRow1Idx, c: 20 } }, // PRESENTASI SISWA
    { s: { r: hRow1Idx, c: 21 }, e: { r: hRow1Idx + 2, c: 21 } }, // KET
    { s: { r: hRow1Idx + 1, c: 0 }, e: { r: hRow1Idx + 2, c: 0 } }, // HARI
    { s: { r: hRow1Idx + 1, c: 1 }, e: { r: hRow1Idx + 2, c: 1 } }, // JUMLAH JAM
    { s: { r: hRow1Idx + 1, c: 2 }, e: { r: hRow1Idx + 2, c: 2 } }, // JAM KE-
    { s: { r: hRow1Idx + 1, c: 3 }, e: { r: hRow1Idx + 2, c: 3 } }, // KELAS
    { s: { r: hRow1Idx + 1, c: 4 }, e: { r: hRow1Idx + 2, c: 4 } }, // L
    { s: { r: hRow1Idx + 1, c: 5 }, e: { r: hRow1Idx + 2, c: 5 } }, // P
    { s: { r: hRow1Idx + 1, c: 6 }, e: { r: hRow1Idx + 2, c: 6 } }, // JUMLAH
    { s: { r: hRow1Idx + 1, c: 7 }, e: { r: hRow1Idx + 1, c: 8 } }, // Guru Sakit
    { s: { r: hRow1Idx + 1, c: 9 }, e: { r: hRow1Idx + 1, c: 10 } }, // Guru Izin
    { s: { r: hRow1Idx + 1, c: 11 }, e: { r: hRow1Idx + 1, c: 12 } }, // Guru Alpa
    { s: { r: hRow1Idx + 1, c: 15 }, e: { r: hRow1Idx + 1, c: 16 } }, // Siswa Sakit
    { s: { r: hRow1Idx + 1, c: 17 }, e: { r: hRow1Idx + 1, c: 18 } }, // Siswa Izin
    { s: { r: hRow1Idx + 1, c: 19 }, e: { r: hRow1Idx + 1, c: 20 } } // Siswa Alpa
  );
  ws['!merges'] = merges;

  ws['!cols'] = [
    { wch: 11 }, // HARI
    { wch: 10 }, // JML JAM
    { wch: 8 }, // JAM KE
    { wch: 10 }, // KELAS
    { wch: 5 }, // L
    { wch: 5 }, // P
    { wch: 8 }, // JUMLAH
    { wch: 5 }, { wch: 7 },
    { wch: 5 }, { wch: 7 },
    { wch: 5 }, { wch: 7 },
    { wch: 2 }, { wch: 2 },
    { wch: 5 }, { wch: 7 },
    { wch: 5 }, { wch: 7 },
    { wch: 5 }, { wch: 7 },
    { wch: 28 }, // KET
  ];

  return ws;
}

export function exportLabuExcel(params: {
  year: number;
  monthIndex: number;
  entries: LabuEntry[];
  extra?: LabuMonthlyExtra;
  meta: JournalReportMeta;
  settings?: ReportPageSettings;
}): string {
  const { year, monthIndex, entries, extra, meta, settings } = params;
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';
  const ws = buildLabuWorksheet({ year, monthIndex, entries, extra, meta, settings });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `LABU ${monthName}`.slice(0, 31));

  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `LABU_${shortTeacher || 'Guru'}_-_${year}_${monthName}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

export function exportLabuMultiMonthExcel(params: {
  months: Array<{ year: number; monthIndex: number }>;
  entries: LabuEntry[];
  extras: Record<string, LabuMonthlyExtra>;
  meta: JournalReportMeta;
  settings?: ReportPageSettings;
}): string {
  const { months, entries, extras, meta, settings } = params;
  if (months.length <= 1) {
    const first = months[0] || { year: new Date().getFullYear(), monthIndex: new Date().getMonth() };
    return exportLabuExcel({
      year: first.year,
      monthIndex: first.monthIndex,
      entries,
      extra: extras[makeLabuMonthKey(first.year, first.monthIndex)],
      meta,
      settings,
    });
  }

  const wb = XLSX.utils.book_new();
  for (const m of months) {
    const monthName = BULAN_INDONESIA[m.monthIndex] || 'Bulan';
    const ws = buildLabuWorksheet({
      year: m.year,
      monthIndex: m.monthIndex,
      entries,
      extra: extras[makeLabuMonthKey(m.year, m.monthIndex)],
      meta,
      settings,
    });
    XLSX.utils.book_append_sheet(wb, ws, `${monthName} ${m.year}`.slice(0, 31));
  }

  const first = months[0];
  const last = months[months.length - 1];
  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `LABU_${shortTeacher || 'Guru'}_-_${first.year}_${BULAN_INDONESIA[first.monthIndex]}_sd_${last.year}_${BULAN_INDONESIA[last.monthIndex]}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Exports official Labu PDF matching LABU_MIFTAH layout with Kop image/text,
 * page size (A4/F4), orientation, 20-column grid, Tugas Tambahan, Jumlah, and signatures.
 */
export function exportLabuPDF(params: {
  year: number;
  monthIndex: number;
  entries: LabuEntry[];
  extra?: LabuMonthlyExtra;
  meta: JournalReportMeta;
  settings?: ReportPageSettings;
  branding: AdminBranding;
}): string {
  const { year, monthIndex, entries, extra, meta, settings, branding } = params;
  const effSettings = settings || createDefaultReportSettings('landscape');
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';
  const monthEntries = entries
    .filter((e) => e.year === year && e.monthIndex === monthIndex)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));

  const doc = new jsPDF({
    orientation: effSettings.orientation,
    unit: 'mm',
    format: effSettings.paperSize === 'f4' ? [215, 330] : 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 10;
  let y = renderConfiguredPdfKop({ doc, settings: effSettings, branding });

  const taText = (extra?.tahunAjaran || `${year}/${year + 1}`).replace('/', '-');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`LAPORAN BULANAN TAHUN AJARAN ${taText}`, pageWidth / 2, y, { align: 'center' });
  y += 4.3;
  doc.setFontSize(9.5);
  doc.text(`BULAN : ${monthName.toUpperCase()} ${year}`, pageWidth / 2, y, { align: 'center' });
  y += 5;

  const idLeft: Array<[string, string]> = [
    ['Nama Guru', meta.namaGuru],
    ['NPK', meta.npk],
    ['No. Sertifikasi', meta.noSertifikasi],
    ['Pangkat/Gol', meta.pangkatGol],
    ['Pendidikan', meta.pendidikan],
    ['Status Guru', meta.statusGuru],
  ];
  const idRight: Array<[string, string]> = [
    ['Nama Madrasah', meta.namaMadrasah],
    ['Alamat Madrasah', meta.alamatMadrasah],
    ['Jumlah Ruang Kelas', meta.jumlahRuangKelas],
    ['Status Madrasah', meta.statusMadrasah],
    ['Internet', meta.internet],
  ];

  doc.setFontSize(7.4);
  const col2X = pageWidth / 2 + 2;
  const maxIdRows = Math.max(idLeft.length, idRight.length);
  for (let i = 0; i < maxIdRows; i++) {
    const l = idLeft[i];
    const r = idRight[i];
    if (l) {
      doc.setFont('helvetica', 'bold');
      doc.text(l[0], marginX, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`: ${l[1] || '-'}`, marginX + 26, y);
    }
    if (r) {
      doc.setFont('helvetica', 'bold');
      doc.text(r[0], col2X, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`: ${r[1] || '-'}`, col2X + 30, y);
    }
    y += 3.6;
  }
  y += 2;

  let lastDow: DayOfWeek | null = null;
  let totalJam = extra?.tugasTambahanJam || 0;
  const bodyRows: Array<Array<string | number>> = [];

  for (const item of monthEntries) {
    const showDay = item.dayOfWeek !== lastDow;
    lastDow = item.dayOfWeek;
    totalJam += Number(item.jumlahJam) || 0;
    const guruDenom = Math.max(1, (Number(item.jumlahJam) || 1) * 4);
    const siswaDenom = Math.max(1, item.muridTotal || item.muridL + item.muridP);

    bodyRows.push([
      showDay ? HARI_LABU[item.dayOfWeek] : '',
      item.jumlahJam,
      item.jamKe,
      item.className,
      item.muridL || 0,
      item.muridP || 0,
      item.muridTotal || item.muridL + item.muridP,
      item.guruSakit,
      formatLabuPct(item.guruSakit, guruDenom),
      item.guruIzin,
      formatLabuPct(item.guruIzin, guruDenom),
      item.guruAlpa,
      formatLabuPct(item.guruAlpa, guruDenom),
      item.siswaSakit,
      formatLabuPct(item.siswaSakit, siswaDenom),
      item.siswaIzin,
      formatLabuPct(item.siswaIzin, siswaDenom),
      item.siswaAlpa,
      formatLabuPct(item.siswaAlpa, siswaDenom),
      item.subject,
    ]);
  }

  if (bodyRows.length === 0) {
    bodyRows.push([
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      `Belum ada data Labu pada ${monthName} ${year}.`,
    ]);
  }

  bodyRows.push([
    'Tugas Tambahan',
    extra?.tugasTambahanJam ? extra.tugasTambahanJam : extra?.tugasTambahanLabel || '-',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    extra?.tugasTambahanJam && extra?.tugasTambahanLabel !== '-' ? extra.tugasTambahanLabel : '',
  ]);
  bodyRows.push(['Jumlah', totalJam, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);

  const fontSize = effSettings.fontSize === 'compact' ? 6.4 : 7.2;

  autoTable(doc, {
    startY: y,
    head: [
      [
        { content: 'WAJIB MENGAJAR TIAP MINGGU', colSpan: 4 },
        { content: 'JUMLAH MURID', colSpan: 3 },
        { content: 'PRESENTASI GURU', colSpan: 6 },
        { content: 'PRESENTASI SISWA', colSpan: 6 },
        { content: 'KET', rowSpan: 3 },
      ],
      [
        { content: 'HARI', rowSpan: 2 },
        { content: 'JAM', rowSpan: 2 },
        { content: 'JAM KE-', rowSpan: 2 },
        { content: 'KELAS', rowSpan: 2 },
        { content: 'L', rowSpan: 2 },
        { content: 'P', rowSpan: 2 },
        { content: 'JML', rowSpan: 2 },
        { content: 'Sakit', colSpan: 2 },
        { content: 'Izin', colSpan: 2 },
        { content: 'Alpa', colSpan: 2 },
        { content: 'Sakit', colSpan: 2 },
        { content: 'Izin', colSpan: 2 },
        { content: 'Alpa', colSpan: 2 },
      ],
      ['JML', '%', 'JML', '%', 'JML', '%', 'JML', '%', 'JML', '%', 'JML', '%'],
    ],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize,
      cellPadding: effSettings.fontSize === 'compact' ? 1.2 : 1.7,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      valign: 'middle',
      halign: 'center',
    },
    headStyles: {
      fillColor: [6, 95, 70],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'left', fontStyle: 'bold' },
      19: { halign: 'left' },
    },
    margin: { left: marginX, right: marginX, bottom: 14 },
  });

  if (effSettings.includeSignature !== false) {
    const pageHeight = doc.internal.pageSize.getHeight();
    let signY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 8;
    if (signY + 34 > pageHeight - 10) {
      doc.addPage();
      signY = 18;
    }

    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    const hasPengawas = Boolean(effSettings.includePengawas && meta.pengawasMadrasah);
    const col1X = marginX + 6;
    const col2SignX = hasPengawas ? pageWidth / 2 - 22 : col1X;
    const col3X = pageWidth - marginX - 58;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${meta.kotaTtd || 'Paser'}, ${lastDay} ${monthName} ${year}`, col3X, signY);
    doc.text('Mengetahui,', col1X, signY + 4);
    if (hasPengawas) {
      doc.text('Pengawas Madrasah,', col1X, signY + 8);
      doc.text('Kepala Madrasah,', col2SignX, signY + 8);
    } else {
      doc.text('Kepala Madrasah,', col1X, signY + 8);
    }
    doc.text('Guru Mata Pelajaran,', col3X, signY + 8);

    renderPdfSignatureImages({
      doc,
      settings: effSettings,
      signY,
      kepalaX: hasPengawas ? col2SignX : col1X,
      pengawasX: hasPengawas ? col1X : undefined,
      guruX: col3X,
      hasPengawas,
    });

    doc.setFont('helvetica', 'bold');
    if (hasPengawas) {
      doc.text(meta.pengawasMadrasah || '', col1X, signY + 24);
      doc.text(meta.kepalaMadrasah || '', col2SignX, signY + 24);
    } else {
      doc.text(meta.kepalaMadrasah || '', col1X, signY + 24);
    }
    doc.text(meta.namaGuru || '', col3X, signY + 24);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    if (hasPengawas) {
      if (meta.nipPengawas) doc.text(meta.nipPengawas, col1X, signY + 28);
      if (meta.pegIdKepala) doc.text(meta.pegIdKepala, col2SignX, signY + 28);
    } else {
      if (meta.pegIdKepala) doc.text(meta.pegIdKepala, col1X, signY + 28);
    }
    if (meta.pegIdGuru) doc.text(meta.pegIdGuru, col3X, signY + 28);
  }

  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `LABU_${shortTeacher || 'Guru'}_-_${year}_${monthName}.pdf`;
  doc.save(filename);
  return filename;
}
