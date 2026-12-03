/**
 * Utilities for "Terusan" (Continuous & Automated Monthly Journal Generator)
 * and Official "Laporan Kinerja Harian / Jurnal Mengajar" Excel (.xlsx / .csv) Import & Export.
 *
 * Matches the official 15-column Madrasah/Pesantren format:
 * No | Hari | Tgl | Bulan | Tahun | Jam Ke- | Kelas | Mata Pelajaran | Kegiatan / Materi | Hasil | Vol | S | I | A | Ket
 */

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  AcademicCalendarEvent,
  AdminBranding,
  AttendanceRecord,
  ClassRoom,
  DayOfWeek,
  JournalCategory,
  JournalEntry,
  JournalReportMeta,
  ReportPageSettings,
  ScheduleItem,
  TeacherProfile,
} from '../types';
import { DEFAULT_KOP_LINES, createDefaultReportSettings } from '../data/defaultData';

export const BULAN_INDONESIA = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const HARI_TERUSAN: Record<DayOfWeek, string> = {
  1: 'Senin',
  2: 'Selasa',
  3: 'Rabu',
  4: 'Kamis',
  5: "Jum'at",
  6: 'Sabtu',
  7: 'Ahad',
};

const MONTH_ALIASES: Record<string, number> = {
  januari: 0,
  jan: 0,
  februari: 1,
  feb: 1,
  pebruari: 1,
  maret: 2,
  mar: 2,
  april: 3,
  apr: 3,
  mei: 4,
  may: 4,
  juni: 5,
  jun: 5,
  juli: 6,
  jul: 6,
  agustus: 7,
  agt: 7,
  agu: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  oktober: 9,
  okt: 9,
  oct: 9,
  november: 10,
  nov: 10,
  nopember: 10,
  desember: 11,
  des: 11,
  dec: 11,
};

export function parseIndonesianMonthIndex(raw: string): number | null {
  const clean = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .trim();
  if (!clean) return null;
  if (clean in MONTH_ALIASES) return MONTH_ALIASES[clean];
  for (const [k, idx] of Object.entries(MONTH_ALIASES)) {
    if (clean.includes(k)) return idx;
  }
  const num = Number(raw);
  if (!Number.isNaN(num) && num >= 1 && num <= 12) return num - 1;
  return null;
}

/**
 * Converts "Jam Ke-" labels (e.g. "1-2", "3", "5-6", "7", "7-8") to approximate HH:mm start/end times
 * so entries integrate seamlessly into the calendar timeline and sort cleanly.
 */
export function jamKeToTimeRange(jamKeRaw: string): { startTime: string; endTime: string } {
  const clean = String(jamKeRaw || '').trim();
  const match = clean.match(/(\d+)(?:\s*[-–]\s*(\d+))?/);
  if (!match) return { startTime: '07:30', endTime: '08:50' };

  const startPeriod = Math.max(1, Math.min(12, parseInt(match[1], 10) || 1));
  const endPeriod = Math.max(startPeriod, Math.min(12, parseInt(match[2] || match[1], 10) || startPeriod));

  const periodToStartMin = (p: number): number => {
    // Realistic Pesantren/Madrasah schedule: 07:15 start, 40 min/period, break after 4th period
    let mins = 7 * 60 + 15 + (p - 1) * 40;
    if (p >= 5) mins += 20; // Morning break
    return mins;
  };

  const sMin = periodToStartMin(startPeriod);
  const eMin = periodToStartMin(endPeriod) + 40;
  const fmt = (total: number) =>
    `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

  return { startTime: fmt(sMin), endTime: fmt(eMin) };
}

function deriveNonClassTypeLabel(activityText: string): string {
  const lower = activityText.toLowerCase();
  if (lower.includes('piket')) return 'Piket Keliling / Kedisiplinan';
  if (lower.includes('administrasi') || lower.includes('rpp') || lower.includes('modul')) {
    return 'Penyusunan Modul & Administrasi';
  }
  if (lower.includes('mengoreksi') || lower.includes('memeriksa tugas') || lower.includes('evaluasi')) {
    return 'Memeriksa & Mengoreksi Tugas';
  }
  if (lower.includes('bahan') || lower.includes('materi ajar')) {
    return 'Menyiapkan Bahan / Materi Ajar';
  }
  if (lower.includes('rapat')) return 'Rapat Dewan Asatidz';
  if (lower.includes('asrama') || lower.includes('pembinaan')) return 'Pembinaan Asrama Santri';
  const trimmed = activityText.replace(/\.$/, '').trim();
  return trimmed.length > 42 ? `${trimmed.slice(0, 39)}...` : trimmed || 'Kegiatan Non Kelas';
}

function stripLeadingColon(val: unknown): string {
  return String(val ?? '')
    .replace(/^[\s:"]+/, '')
    .replace(/["\s]+$/, '')
    .trim();
}

export function buildEffectiveReportMeta(
  meta: JournalReportMeta | undefined,
  profile: TeacherProfile,
  branding: AdminBranding
): JournalReportMeta {
  return {
    namaGuru: meta?.namaGuru || profile.fullName || 'Guru Mata Pelajaran',
    npk: meta?.npk || '-',
    noSertifikasi: meta?.noSertifikasi || '-',
    pangkatGol: meta?.pangkatGol || 'Non ASN',
    pendidikan: meta?.pendidikan || 'S1',
    statusGuru: meta?.statusGuru || 'Guru Mata Pelajaran',
    pegIdGuru: meta?.pegIdGuru || profile.nipNiy || '-',
    namaMadrasah: meta?.namaMadrasah || branding.institutionName || 'Pondok Pesantren Trubus Iman',
    alamatMadrasah: meta?.alamatMadrasah || branding.address || '',
    jumlahRuangKelas: meta?.jumlahRuangKelas || '-',
    statusMadrasah: meta?.statusMadrasah || 'Terakreditasi',
    internet: meta?.internet || 'Ada',
    kepalaMadrasah: meta?.kepalaMadrasah || branding.principalName || 'Kepala Madrasah',
    pegIdKepala: meta?.pegIdKepala || branding.principalNip || '-',
    pengawasMadrasah: meta?.pengawasMadrasah || '',
    nipPengawas: meta?.nipPengawas || '',
    kotaTtd: meta?.kotaTtd || branding.city || 'Paser',
  };
}

export interface ParsedJournalImportResult {
  entries: JournalEntry[];
  detectedMeta: Partial<JournalReportMeta>;
  detectedYear: number;
  detectedMonthIndex: number;
  inClassCount: number;
  nonClassCount: number;
  distinctDatesCount: number;
  newClassesToAdd: ClassRoom[];
  updatedClasses: ClassRoom[];
  newNonClassTypes: string[];
}

/**
 * Parses an uploaded Excel (.xlsx / .xls) or CSV file following the
 * "JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN" format (like Jurnal_Miftah_-_2026_Oktober)
 * as well as standard exported Trubus Iman journal spreadsheets.
 */
export async function parseJournalExcelOrCsv(
  file: File,
  existingClasses: ClassRoom[],
  existingNonClassTypes: string[]
): Promise<ParsedJournalImportResult> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error('File Excel/CSV kosong atau tidak memiliki lembar kerja.');
  }

  const ws = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<Array<string | number>>(ws, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (matrix.length < 3) {
    throw new Error('Isi file terlalu sedikit untuk dibaca sebagai Jurnal Mengajar.');
  }

  const detectedMeta: Partial<JournalReportMeta> = {};
  let headerMonthIndex: number | null = null;
  let tableHeaderRowIdx = -1;

  // 1. Scan top metadata & locate table header row
  for (let r = 0; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const rowCells = row.map((c) => String(c ?? '').trim());
    const joinedLower = rowCells.join(' ').toLowerCase();

    // Detect "BULAN : OKTOBER"
    const bulanCell = rowCells.find((c) => /^bulan\s*[:=]/i.test(c));
    if (bulanCell) {
      const mText = bulanCell.split(/[:=]/)[1] || '';
      const idx = parseIndonesianMonthIndex(mText);
      if (idx !== null) headerMonthIndex = idx;
    }

    // Parse IDENTITAS GURU & IDENTITAS MADRASAH key-value pairs on the row
    const col0Lower = (rowCells[0] || '').toLowerCase();
    if (col0Lower.includes('nama guru')) {
      const val = rowCells.slice(1, 7).find((c) => c.length > 0);
      if (val) detectedMeta.namaGuru = stripLeadingColon(val);
    } else if (col0Lower === 'npk' || col0Lower.startsWith('npk')) {
      const val = rowCells.slice(1, 7).find((c) => c.length > 0);
      if (val) detectedMeta.npk = stripLeadingColon(val);
    } else if (col0Lower.includes('sertifikasi')) {
      const val = rowCells.slice(1, 7).find((c) => c.length > 0);
      if (val) detectedMeta.noSertifikasi = stripLeadingColon(val);
    } else if (col0Lower.includes('pangkat')) {
      const val = rowCells.slice(1, 7).find((c) => c.length > 0);
      if (val) detectedMeta.pangkatGol = stripLeadingColon(val);
    } else if (col0Lower.includes('pendidikan')) {
      const val = rowCells.slice(1, 7).find((c) => c.length > 0);
      if (val) detectedMeta.pendidikan = stripLeadingColon(val);
    } else if (col0Lower.includes('status guru')) {
      const val = rowCells.slice(1, 7).find((c) => c.length > 0);
      if (val) detectedMeta.statusGuru = stripLeadingColon(val);
    }

    // Check right side (cols 7..10) for IDENTITAS MADRASAH
    for (let c = 6; c < Math.min(rowCells.length - 1, 12); c++) {
      const key = rowCells[c].toLowerCase();
      const nextVal = rowCells.slice(c + 1).find((x) => x.length > 0) || '';
      if (key.includes('nama madrasah')) {
        detectedMeta.namaMadrasah = stripLeadingColon(nextVal);
      } else if (key.includes('alamat madrasah')) {
        detectedMeta.alamatMadrasah = stripLeadingColon(nextVal);
      } else if (key.includes('jumlah ruang kelas')) {
        detectedMeta.jumlahRuangKelas = stripLeadingColon(nextVal);
      } else if (key.includes('status madrasah')) {
        detectedMeta.statusMadrasah = stripLeadingColon(nextVal);
      } else if (key.startsWith('internet')) {
        detectedMeta.internet = stripLeadingColon(nextVal);
      }
    }

    // Locate main table header
    if (
      joinedLower.includes('jam ke') &&
      (joinedLower.includes('kegiatan') || joinedLower.includes('materi') || joinedLower.includes('kelas'))
    ) {
      tableHeaderRowIdx = r;
      break;
    }
  }

  if (tableHeaderRowIdx === -1) {
    throw new Error(
      'Header tabel jurnal tidak ditemukan. Pastikan file memiliki kolom "Jam Ke-", "Kelas", "Mata Pelajaran", dan "Kegiatan / Materi".'
    );
  }

  // Check if next row is sub-header ("Hari | Tgl | Bulan | Tahun | ... | S | I | A")
  const headerRow1 = (matrix[tableHeaderRowIdx] || []).map((c) => String(c ?? '').trim().toLowerCase());
  const nextRow = (matrix[tableHeaderRowIdx + 1] || []).map((c) => String(c ?? '').trim().toLowerCase());
  const hasSubHeader =
    nextRow.some((c) => c === 'hari' || c === 'tgl' || c === 'bulan' || c === 'tahun') ||
    nextRow.some((c) => c === 's');

  const dataStartIdx = hasSubHeader ? tableHeaderRowIdx + 2 : tableHeaderRowIdx + 1;

  // Map column indexes dynamically from headerRow1 + subHeader
  const findCol = (preds: Array<(h: string) => boolean>, fallback: number): number => {
    for (const pred of preds) {
      const idx = headerRow1.findIndex(pred);
      if (idx >= 0) return idx;
      if (hasSubHeader) {
        const subIdx = nextRow.findIndex(pred);
        if (subIdx >= 0) return subIdx;
      }
    }
    return fallback;
  };

  const colHari = findCol([(h) => h === 'hari'], 1);
  const colTgl = findCol([(h) => h === 'tgl' || h === 'tanggal'], 2);
  const colBulan = findCol([(h) => h === 'bulan'], 3);
  const colTahun = findCol([(h) => h === 'tahun'], 4);
  const colJamKe = findCol([(h) => h.includes('jam ke')], 5);
  const colKelas = findCol([(h) => h === 'kelas'], 6);
  const colMapel = findCol([(h) => h.includes('mata pelajaran') || h === 'mapel'], 7);
  const colKegiatan = findCol([(h) => h.includes('kegiatan') || h.includes('materi')], 8);
  const colHasil = findCol([(h) => h === 'hasil'], 9);
  const colVol = findCol([(h) => h === 'vol' || h === 'volume'], 10);
  const colS = findCol([(h) => h === 's'], 11);
  const colI = findCol([(h) => h === 'i'], 12);
  const colA = findCol([(h) => h === 'a'], 13);
  const colKet = findCol([(h) => h === 'ket' || h.includes('keterangan')], 14);

  const nowIso = new Date().toISOString();
  const entries: JournalEntry[] = [];
  // Clone existing classes immutably so newly discovered subjects sync cleanly without mutating state
  const clonedClasses: ClassRoom[] = existingClasses.map((c) => ({
    ...c,
    subjects: [...(c.subjects || [])],
  }));
  const classLookup = new Map<string, ClassRoom>();
  clonedClasses.forEach((c) => classLookup.set(c.name.toLowerCase().trim(), c));
  const newClassesMap = new Map<string, ClassRoom>();
  const newNonClassTypesSet = new Set<string>();

  let currentYear = new Date().getFullYear();
  let currentMonthIdx = headerMonthIndex ?? new Date().getMonth();
  let currentDay = 1;
  let activeDateISO = '';
  let footerStartRow = matrix.length;

  for (let r = dataStartIdx; r < matrix.length; r++) {
    const row = (matrix[r] || []).map((c) => String(c ?? '').trim());
    const joinedLower = row.join(' ').toLowerCase();

    // Detect footer signature section
    if (
      joinedLower.includes('mengetahui') ||
      joinedLower.includes('kepala madrasah') ||
      joinedLower.includes('pengawas madrasah') ||
      joinedLower.includes('guru mata pelajaran')
    ) {
      footerStartRow = r - 1;
      break;
    }

    if (row.every((c) => c === '')) continue;

    // Check city/date line like "Paser, 31 Oktober 2026" before Mengetahui
    const dateSignCell = row.find((c) => /^[a-z\s]+,\s*\d{1,2}\s+[a-z]+\s+\d{4}$/i.test(c));
    if (dateSignCell && !row[colKegiatan] && !row[colJamKe]) {
      const cityPart = dateSignCell.split(',')[0]?.trim();
      if (cityPart) detectedMeta.kotaTtd = cityPart;
      footerStartRow = r;
      break;
    }

    const rawTgl = row[colTgl] || '';
    const rawBulan = row[colBulan] || '';
    const rawTahun = row[colTahun] || '';
    const rawHari = row[colHari] || '';

    // Update active date when date columns are filled on the first row of a day group
    if (rawTgl || rawBulan || rawTahun || rawHari) {
      const parsedDay = parseInt(rawTgl, 10);
      const parsedMonth = rawBulan ? parseIndonesianMonthIndex(rawBulan) : null;
      const parsedYear = parseInt(rawTahun, 10);
      if (!Number.isNaN(parsedYear) && parsedYear >= 2000 && parsedYear <= 2100) {
        currentYear = parsedYear;
      }
      if (parsedMonth !== null) {
        currentMonthIdx = parsedMonth;
      }
      if (!Number.isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
        currentDay = parsedDay;
        activeDateISO = `${currentYear}-${String(currentMonthIdx + 1).padStart(2, '0')}-${String(
          currentDay
        ).padStart(2, '0')}`;
      }
    }

    const rawJamCell = row[colJamKe] || '';
    // Guard against Excel auto-converting "1-2" into "1/2/01" or Date objects
    const slashMatch = rawJamCell.match(/^(\d{1,2})\/(\d{1,2})\/\d{2,4}$/);
    const jamKe = slashMatch ? `${slashMatch[1]}-${slashMatch[2]}` : rawJamCell;
    const kelasName = row[colKelas] || '';
    const mapelName = row[colMapel] || '';
    const kegiatan = row[colKegiatan] || '';
    const hasil = row[colHasil] || 'Terlaksana';
    const volume = row[colVol] || '1 Keg';
    const absS = row[colS] || '';
    const absI = row[colI] || '';
    const absA = row[colA] || '';
    const ket = row[colKet] || '';

    if (!activeDateISO || (!kegiatan && !mapelName && !kelasName)) continue;

    const { startTime, endTime } = jamKeToTimeRange(jamKe);
    const isInClass = Boolean(kelasName || mapelName);
    const category: JournalCategory = isInClass ? 'in_class' : 'non_class';

    let matchedClassId: string | undefined;
    if (isInClass && kelasName) {
      const key = kelasName.toLowerCase().trim();
      let cls = classLookup.get(key) || newClassesMap.get(key);
      if (!cls) {
        cls = {
          id: `cls_imp_${Date.now()}_${newClassesMap.size + 1}`,
          level: kelasName,
          rombel: '',
          name: kelasName,
          subjects: mapelName ? [mapelName] : [],
        };
        newClassesMap.set(key, cls);
      } else if (mapelName && !cls.subjects.includes(mapelName)) {
        cls.subjects = [...cls.subjects, mapelName];
      }
      matchedClassId = cls.id;
    }

    let nonClassType: string | undefined;
    if (!isInClass) {
      nonClassType = deriveNonClassTypeLabel(kegiatan);
      if (!existingNonClassTypes.includes(nonClassType)) {
        newNonClassTypesSet.add(nonClassType);
      }
    }

    entries.push({
      id: `jrn_imp_${Date.now()}_${entries.length + 1}`,
      date: activeDateISO,
      category,
      classId: matchedClassId,
      className: isInClass ? kelasName || 'Kelas' : undefined,
      subject: isInClass ? mapelName || 'Mata Pelajaran' : undefined,
      material: isInClass ? kegiatan : undefined,
      nonClassType,
      location: !isInClass ? detectedMeta.namaMadrasah || 'Lingkungan Madrasah' : undefined,
      jamKe: jamKe || undefined,
      hasil: hasil || 'Terlaksana',
      volume: volume || '1 Keg',
      absensiS: absS || undefined,
      absensiI: absI || undefined,
      absensiA: absA || undefined,
      ket: ket || undefined,
      sourceBatch: 'import_excel',
      startTime,
      endTime,
      activity: kegiatan || mapelName || '-',
      notes: ket || '',
      reminderEnabled: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // Parse signature footer metadata (names & NIP / PEG ID)
  for (let r = Math.max(0, footerStartRow); r < matrix.length; r++) {
    const row = (matrix[r] || []).map((c) => String(c ?? '').trim());
    const dateSignCell = row.find((c) => /^[a-z\s]+,\s*\d{1,2}\s+[a-z]+\s+\d{4}$/i.test(c));
    if (dateSignCell) {
      const cityPart = dateSignCell.split(',')[0]?.trim();
      if (cityPart) detectedMeta.kotaTtd = cityPart;
    }

    // Look for PEG ID / NIP row & the name row right above it
    const hasIdRow = row.some((c) => /peg\s*id|nip/i.test(c));
    if (hasIdRow && r > 0) {
      const nameRow = (matrix[r - 1] || []).map((c) => String(c ?? '').trim());
      if (nameRow[2]) detectedMeta.kepalaMadrasah = nameRow[2];
      if (row[2]) detectedMeta.pegIdKepala = row[2];

      // Pengawas typically around col 6..8, Guru around col 9..11
      const midName = nameRow[7] || nameRow[6] || '';
      const midId = row[7] || row[6] || '';
      if (midName) detectedMeta.pengawasMadrasah = midName;
      if (midId) detectedMeta.nipPengawas = midId;

      const rightName = nameRow[9] || nameRow[10] || '';
      const rightId = row[9] || row[10] || '';
      if (rightName) detectedMeta.namaGuru = rightName;
      if (rightId) detectedMeta.pegIdGuru = rightId;
    }
  }

  if (entries.length === 0) {
    throw new Error('Tidak ada baris jurnal valid yang berhasil dibaca dari file tersebut.');
  }

  const distinctDates = new Set(entries.map((e) => e.date));
  const firstEntryParts = entries[0].date.split('-').map(Number);

  const newClassesArr = Array.from(newClassesMap.values());
  return {
    entries,
    detectedMeta,
    detectedYear: firstEntryParts[0] || currentYear,
    detectedMonthIndex: (firstEntryParts[1] ? firstEntryParts[1] - 1 : headerMonthIndex) ?? currentMonthIdx,
    inClassCount: entries.filter((e) => e.category === 'in_class').length,
    nonClassCount: entries.filter((e) => e.category === 'non_class').length,
    distinctDatesCount: distinctDates.size,
    newClassesToAdd: newClassesArr,
    updatedClasses: [...clonedClasses, ...newClassesArr],
    newNonClassTypes: Array.from(newNonClassTypesSet),
  };
}

/* ============================================================================
 * TERUSAN ENGINE: EKSTRAKSI POLA HARI KBM & GENERATE BULAN-BULAN BERIKUTNYA
 * ============================================================================ */

export type PatternFrequency = 'weekly' | 'first_occurrence' | 'disabled';

export interface WeekdayPatternSlot {
  slotId: string;
  dayOfWeek: DayOfWeek;
  jamKe: string;
  startTime: string;
  endTime: string;
  category: JournalCategory;
  classId?: string;
  className?: string;
  subject?: string;
  nonClassType?: string;
  location?: string;
  activity: string;
  hasil: string;
  volume: string;
  occurrencesInSource: number;
  totalDaysForWeekday: number;
  frequency: PatternFrequency;
}

export function getDayOfWeekISO(isoDate: string): DayOfWeek {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay(); // 0 = Sun ... 6 = Sat
  return (jsDay === 0 ? 7 : jsDay) as DayOfWeek;
}

/**
 * Extracts all recorded months present in `journals`, sorted newest first.
 */
export function getAvailableJournalMonths(
  journals: JournalEntry[]
): Array<{ year: number; monthIndex: number; label: string; count: number }> {
  const map = new Map<string, { year: number; monthIndex: number; count: number }>();
  for (const j of journals) {
    if (!j.date || j.date.length < 7) continue;
    const [y, m] = j.date.split('-').map(Number);
    if (!y || !m) continue;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const cur = map.get(key) || { year: y, monthIndex: m - 1, count: 0 };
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

/**
 * Analyzes all recorded journals in a source month and builds a clean per-weekday (Senin..Ahad)
 * activity template ready to continue ("Terusan") into subsequent months.
 */
export function extractWeekdayPatterns(
  journals: JournalEntry[],
  sourceYear: number,
  sourceMonthIndex: number
): WeekdayPatternSlot[] {
  const prefix = `${sourceYear}-${String(sourceMonthIndex + 1).padStart(2, '0')}-`;
  const monthEntries = journals.filter((j) => j.date.startsWith(prefix));
  if (monthEntries.length === 0) return [];

  // Group recorded dates per weekday
  const datesByDow = new Map<DayOfWeek, string[]>();
  const entriesByDate = new Map<string, JournalEntry[]>();

  for (const entry of monthEntries) {
    const list = entriesByDate.get(entry.date) || [];
    list.push(entry);
    entriesByDate.set(entry.date, list);
  }

  for (const dateIso of Array.from(entriesByDate.keys()).sort()) {
    const dow = getDayOfWeekISO(dateIso);
    const arr = datesByDow.get(dow) || [];
    arr.push(dateIso);
    datesByDow.set(dow, arr);
  }

  const allSlots: WeekdayPatternSlot[] = [];

  for (const dow of [1, 2, 3, 4, 5, 6, 7] as DayOfWeek[]) {
    const datesForDow = datesByDow.get(dow) || [];
    if (datesForDow.length === 0) continue;

    const firstDateForDow = datesForDow[0];
    const slotAgg = new Map<
      string,
      {
        sample: JournalEntry;
        datesSeen: Set<string>;
      }
    >();

    for (const dateIso of datesForDow) {
      const dayEntries = entriesByDate.get(dateIso) || [];
      for (const e of dayEntries) {
        const sig = [
          e.jamKe || e.startTime,
          e.category,
          (e.className || '').toLowerCase(),
          (e.subject || '').toLowerCase(),
          (e.activity || e.material || '').toLowerCase().trim(),
        ].join('|');

        const cur = slotAgg.get(sig) || { sample: e, datesSeen: new Set<string>() };
        cur.datesSeen.add(dateIso);
        slotAgg.set(sig, cur);
      }
    }

    const slotsForDow: WeekdayPatternSlot[] = [];
    let idx = 0;
    for (const { sample, datesSeen } of slotAgg.values()) {
      const occ = datesSeen.size;
      const total = datesForDow.length;

      // Smart rule matching real Madrasah journals (e.g., Oktober 2026):
      // - Appears on >= 2 occurrences (or on the only occurrence if total === 1) -> 'weekly'
      // - Appears once on the very first occurrence of that weekday (e.g., Oct 1 administrative prep) -> 'first_occurrence'
      // - Otherwise -> 'disabled' by default (still visible for manual toggle!)
      let frequency: PatternFrequency = 'weekly';
      if (total > 1 && occ === 1) {
        frequency = datesSeen.has(firstDateForDow) ? 'first_occurrence' : 'disabled';
      }

      const jamKe = sample.jamKe || `${sample.startTime}-${sample.endTime}`;
      slotsForDow.push({
        slotId: `slot_${dow}_${idx++}`,
        dayOfWeek: dow,
        jamKe,
        startTime: sample.startTime,
        endTime: sample.endTime,
        category: sample.category,
        classId: sample.classId,
        className: sample.className,
        subject: sample.subject,
        nonClassType: sample.nonClassType,
        location: sample.location,
        activity: sample.activity || sample.material || '',
        hasil: sample.hasil || 'Terlaksana',
        volume: sample.volume || '1 Keg',
        occurrencesInSource: occ,
        totalDaysForWeekday: total,
        frequency,
      });
    }

    slotsForDow.sort(
      (a, b) => a.startTime.localeCompare(b.startTime) || a.jamKe.localeCompare(b.jamKe)
    );
    allSlots.push(...slotsForDow);
  }

  return allSlots;
}

/**
 * Builds weekday Terusan slots directly from active teaching schedules ("Jadwal Mengajar")
 * so teachers who haven't imported an Excel file yet can auto-generate monthly journals from their schedule.
 */
export function extractWeekdayPatternsFromSchedules(
  schedules: ScheduleItem[]
): WeekdayPatternSlot[] {
  const teachingSchedules = schedules
    .filter((s) => s.active && s.type === 'mengajar')
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime));

  const perDayIndex = new Map<DayOfWeek, number>();
  return teachingSchedules.map((sch) => {
    const order = (perDayIndex.get(sch.dayOfWeek) || 0) + 1;
    perDayIndex.set(sch.dayOfWeek, order);
    const jamKe = `${order * 2 - 1}-${order * 2}`;
    return {
      slotId: `sch_slot_${sch.dayOfWeek}_${sch.id}`,
      dayOfWeek: sch.dayOfWeek,
      jamKe,
      startTime: sch.startTime,
      endTime: sch.endTime,
      category: 'in_class',
      classId: sch.classId,
      className: sch.className || 'Kelas',
      subject: sch.subject || 'Mata Pelajaran',
      activity: sch.notes?.trim() || `Melaksanakan KBM ${sch.subject || 'Mata Pelajaran'} di ${sch.className || 'Kelas'}`,
      hasil: 'Terlaksana',
      volume: '1 Keg',
      occurrencesInSource: 1,
      totalDaysForWeekday: 1,
      frequency: 'weekly',
    };
  });
}

export interface GenerateTerusanParams {
  targetStartYear: number;
  targetStartMonthIndex: number;
  monthCount: number; // 1..6 consecutive months
  patterns: WeekdayPatternSlot[];
  excludedDatesISO: string[]; // Holidays / tanggal merah to skip
  existingJournals: JournalEntry[];
  overwriteTargetMonths: boolean;
  academicCalendar?: AcademicCalendarEvent[];
  skipAcademicHolidays?: boolean;
}

export interface GenerateTerusanResult {
  mergedJournals: JournalEntry[];
  createdEntries: JournalEntry[];
  targetMonthsSummary: Array<{ year: number; monthIndex: number; label: string; daysCount: number; entriesCount: number }>;
  skippedHolidaysCount: number;
}

/**
 * Generates continuous ("Terusan") journal entries across 1 or more subsequent months,
 * mapping each weekday's KBM & Non-Kelas slots onto the real calendar dates of each target month.
 */
export function generateTerusanForMonths(params: GenerateTerusanParams): GenerateTerusanResult {
  const {
    targetStartYear,
    targetStartMonthIndex,
    monthCount,
    patterns,
    excludedDatesISO,
    existingJournals,
    overwriteTargetMonths,
    academicCalendar = [],
    skipAcademicHolidays = true,
  } = params;

  const excludedSet = new Set(excludedDatesISO.map((d) => d.trim()).filter(Boolean));
  const activeHolidayRanges =
    skipAcademicHolidays
      ? academicCalendar.filter((ev) => ev.skipInTerusan && ev.startDate && ev.endDate)
      : [];
  const isAcademicHoliday = (dateIso: string): boolean =>
    activeHolidayRanges.some((ev) => dateIso >= ev.startDate && dateIso <= ev.endDate);

  const targetPrefixes: string[] = [];
  const targetMonths: Array<{ year: number; monthIndex: number }> = [];

  for (let i = 0; i < monthCount; i++) {
    const dt = new Date(targetStartYear, targetStartMonthIndex + i, 1);
    const y = dt.getFullYear();
    const m = dt.getMonth();
    targetMonths.push({ year: y, monthIndex: m });
    targetPrefixes.push(`${y}-${String(m + 1).padStart(2, '0')}-`);
  }

  const baseJournals = overwriteTargetMonths
    ? existingJournals.filter((j) => !targetPrefixes.some((p) => j.date.startsWith(p)))
    : [...existingJournals];

  const existingKeys = new Set(
    baseJournals.map(
      (j) =>
        `${j.date}|${j.jamKe || j.startTime}|${(j.className || '').toLowerCase()}|${(
          j.activity || ''
        )
          .toLowerCase()
          .trim()}`
    )
  );

  const nowIso = new Date().toISOString();
  const createdEntries: JournalEntry[] = [];
  const targetMonthsSummary: GenerateTerusanResult['targetMonthsSummary'] = [];
  let skippedHolidaysCount = 0;

  for (const { year, monthIndex } of targetMonths) {
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const dowSeenCounter = new Map<DayOfWeek, number>();
    let monthDaysCount = 0;
    let monthEntriesCount = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const dateIso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (excludedSet.has(dateIso)) {
        skippedHolidaysCount++;
        continue;
      }
      if (isAcademicHoliday(dateIso)) {
        skippedHolidaysCount++;
        continue;
      }

      const dow = getDayOfWeekISO(dateIso);
      const activeForDow = patterns.filter((p) => p.dayOfWeek === dow && p.frequency !== 'disabled');
      if (activeForDow.length === 0) continue;

      const occIndex = (dowSeenCounter.get(dow) || 0) + 1;
      dowSeenCounter.set(dow, occIndex);

      const slotsToday = activeForDow.filter(
        (p) => p.frequency === 'weekly' || (p.frequency === 'first_occurrence' && occIndex === 1)
      );
      if (slotsToday.length === 0) continue;

      let addedOnDay = 0;
      for (const slot of slotsToday) {
        const dedupKey = `${dateIso}|${slot.jamKe || slot.startTime}|${(
          slot.className || ''
        ).toLowerCase()}|${slot.activity.toLowerCase().trim()}`;
        if (existingKeys.has(dedupKey)) continue;
        existingKeys.add(dedupKey);

        const isInClass = slot.category === 'in_class';
        createdEntries.push({
          id: `jrn_trs_${year}${String(monthIndex + 1).padStart(2, '0')}_${day}_${createdEntries.length + 1}_${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          date: dateIso,
          category: slot.category,
          classId: isInClass ? slot.classId : undefined,
          className: isInClass ? slot.className : undefined,
          subject: isInClass ? slot.subject : undefined,
          material: isInClass ? slot.activity : undefined,
          nonClassType: !isInClass ? slot.nonClassType || deriveNonClassTypeLabel(slot.activity) : undefined,
          location: !isInClass ? slot.location || 'Lingkungan Madrasah' : undefined,
          jamKe: slot.jamKe,
          hasil: slot.hasil || 'Terlaksana',
          volume: slot.volume || '1 Keg',
          sourceBatch: 'terusan',
          startTime: slot.startTime,
          endTime: slot.endTime,
          activity: slot.activity,
          notes: '',
          reminderEnabled: false,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
        addedOnDay++;
        monthEntriesCount++;
      }
      if (addedOnDay > 0) monthDaysCount++;
    }

    targetMonthsSummary.push({
      year,
      monthIndex,
      label: `${BULAN_INDONESIA[monthIndex]} ${year}`,
      daysCount: monthDaysCount,
      entriesCount: monthEntriesCount,
    });
  }

  const mergedJournals = [...baseJournals, ...createdEntries].sort(
    (a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime)
  );

  return {
    mergedJournals,
    createdEntries,
    targetMonthsSummary,
    skippedHolidaysCount,
  };
}

/* ============================================================================
 * EXPORT EXCEL FORMAT LAPORAN KINERJA HARIAN ("JURNAL TERUSAN")
 * Produces an .xlsx file matching Jurnal_Miftah_-_2026_Oktober layout 1:1
 * ============================================================================ */

/**
 * Resolves live S / I / A attendance counts for an in-class journal entry from `db.attendances`
 * when the entry does not already have manually recorded/imported S/I/A values.
 */
function resolveLiveAttendanceCounts(
  entry: JournalEntry,
  attendances?: AttendanceRecord[]
): { s: string; i: string; a: string } {
  if (entry.absensiS || entry.absensiI || entry.absensiA) {
    return {
      s: entry.absensiS || '',
      i: entry.absensiI || '',
      a: entry.absensiA || '',
    };
  }
  if (entry.category !== 'in_class' || !entry.classId || !attendances || attendances.length === 0) {
    return { s: '', i: '', a: '' };
  }

  // Prefer subject-specific attendance record for the same date & class, then fallback to 'Harian'
  const dayClassRecords = attendances.filter(
    (att) => att.date === entry.date && att.classId === entry.classId
  );
  if (dayClassRecords.length === 0) return { s: '', i: '', a: '' };

  const subjLower = (entry.subject || '').toLowerCase().trim();
  const matched =
    dayClassRecords.find((r) => r.subject.toLowerCase().trim() === subjLower) ||
    dayClassRecords.find((r) => r.subject.toLowerCase().trim() === 'harian') ||
    dayClassRecords[0];

  if (!matched) return { s: '', i: '', a: '' };

  let sCount = 0;
  let iCount = 0;
  let aCount = 0;
  Object.values(matched.entries || {}).forEach((st) => {
    if (st === 'S') sCount++;
    else if (st === 'I') iCount++;
    else if (st === 'A') aCount++;
  });

  return {
    s: sCount > 0 ? String(sCount) : '',
    i: iCount > 0 ? String(iCount) : '',
    a: aCount > 0 ? String(aCount) : '',
  };
}

/**
 * Builds a single official 15-column Laporan Kinerja Harian worksheet for a given month.
 */
function buildTerusanLaporanWorksheet(params: {
  year: number;
  monthIndex: number;
  journals: JournalEntry[];
  meta: JournalReportMeta;
  attendances?: AttendanceRecord[];
  settings?: ReportPageSettings;
}): XLSX.WorkSheet {
  const { year, monthIndex, journals, meta, attendances, settings } = params;
  const effSettings = settings || createDefaultReportSettings('landscape');
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;

  const monthJournals = journals
    .filter((j) => j.date.startsWith(prefix))
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

  const aoa: Array<Array<string | number>> = [];
  const emptyRow = () => Array(15).fill('');

  // Official Kop lines (if text mode or non-empty)
  const kopLines = (effSettings.kopLines || DEFAULT_KOP_LINES).filter((l) => l.trim().length > 0);
  if (kopLines.length > 0) {
    for (const line of kopLines) {
      const r = emptyRow();
      r[0] = line;
      aoa.push(r);
    }
    aoa.push(emptyRow());
  } else {
    aoa.push(emptyRow(), emptyRow());
  }

  // Title & Month
  const titleRowIdx = aoa.length;
  const titleRow = emptyRow();
  titleRow[0] = 'JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN';
  aoa.push(titleRow);

  const monthRow = emptyRow();
  monthRow[0] = `BULAN : ${monthName.toUpperCase()} ${year}`;
  aoa.push(monthRow);

  aoa.push(emptyRow());

  // Identitas Guru & Identitas Madrasah Header (row 5)
  const idHeaderRow = emptyRow();
  idHeaderRow[0] = 'IDENTITAS GURU ';
  idHeaderRow[8] = 'IDENTITAS MADRASAH';
  aoa.push(idHeaderRow);

  const idRows: Array<[string, string, string, string]> = [
    ['Nama Guru ', `: ${meta.namaGuru}`, 'Nama Madrasah      *  : ', meta.namaMadrasah],
    ['NPK', `: ${meta.npk}`, 'Alamat Madrasah        *  : ', meta.alamatMadrasah],
    ['No. Sertifikasi', `: ${meta.noSertifikasi}`, 'Jumlah Ruang Kelas    *  : ', meta.jumlahRuangKelas],
    ['Pangkat/Gol Ruang', `: ${meta.pangkatGol}`, 'Status Madrasah        *  : ', meta.statusMadrasah],
    ['Pendidikan', `: ${meta.pendidikan}`, 'Internet                        *  : ', meta.internet],
    ['Status Guru', `: ${meta.statusGuru}`, '', ''],
  ];

  for (const [k1, v1, k2, v2] of idRows) {
    const r = emptyRow();
    r[0] = k1;
    r[3] = v1;
    r[8] = k2;
    r[9] = v2;
    aoa.push(r);
  }

  aoa.push(emptyRow());

  // 2-row merged Table Header
  const headerRowIdx = aoa.length;
  aoa.push([
    'No',
    'HARI / Tanggal ',
    '',
    '',
    '',
    'Jam Ke-',
    'Kelas',
    'Mata Pelajaran',
    'Kegiatan / Materi',
    'Hasil',
    'Vol',
    'Absensi',
    '',
    '',
    'Ket',
  ]);
  aoa.push(['', 'Hari ', 'Tgl', 'Bulan', 'Tahun', '', '', '', '', '', '', 'S', 'I', 'A', '']);

  // Group entries by date
  const byDate = new Map<string, JournalEntry[]>();
  for (const j of monthJournals) {
    const list = byDate.get(j.date) || [];
    list.push(j);
    byDate.set(j.date, list);
  }

  let daySeq = 1;
  const sortedDates = Array.from(byDate.keys()).sort();

  if (sortedDates.length === 0) {
    const row = emptyRow();
    row[8] = `Belum ada catatan jurnal pada ${monthName} ${year}.`;
    aoa.push(row);
  } else {
    for (const dateIso of sortedDates) {
      const dayNum = parseInt(dateIso.slice(8, 10), 10);
      const dow = getDayOfWeekISO(dateIso);
      const dayName = HARI_TERUSAN[dow];
      const dayEntries = byDate.get(dateIso) || [];

      dayEntries.forEach((entry, entryIdx) => {
        const isFirstOfDay = entryIdx === 0;
        const isInClass = entry.category === 'in_class';
        const activityDisplay = isInClass
          ? entry.material || entry.activity || (entry.subject ? `Mengajar ${entry.subject}` : '-')
          : entry.activity || entry.nonClassType || '-';
        const liveAtt = resolveLiveAttendanceCounts(entry, attendances);

        aoa.push([
          isFirstOfDay ? daySeq : '',
          isFirstOfDay ? dayName : '',
          isFirstOfDay ? dayNum : '',
          isFirstOfDay ? monthName : '',
          isFirstOfDay ? year : '',
          entry.jamKe || `${entry.startTime}-${entry.endTime}`,
          isInClass ? entry.className || '' : '',
          isInClass ? entry.subject || '' : '',
          activityDisplay,
          entry.hasil || 'Terlaksana',
          entry.volume || '1 Keg',
          liveAtt.s,
          liveAtt.i,
          liveAtt.a,
          entry.ket || entry.notes || '',
        ]);
      });

      daySeq++;
    }
  }

  // Footer Signature Block (matches Paser, 31 Oktober 2026 layout)
  if (effSettings.includeSignature !== false) {
    const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
    aoa.push(emptyRow());

    const dateLine = emptyRow();
    dateLine[9] = `${meta.kotaTtd || 'Paser'}, ${lastDayOfMonth} ${monthName} ${year}`;
    aoa.push(dateLine);

    const mengetahuiRow = emptyRow();
    mengetahuiRow[2] = 'Mengetahui,';
    if (effSettings.includePengawas && meta.pengawasMadrasah) {
      mengetahuiRow[7] = 'Pengawas Madrasah';
    }
    aoa.push(mengetahuiRow);

    const roleRow = emptyRow();
    roleRow[2] = 'Kepala Madrasah,';
    roleRow[9] = 'Guru Mata Pelajaran,';
    aoa.push(roleRow);

    aoa.push(emptyRow(), emptyRow(), emptyRow());

    const nameSignRow = emptyRow();
    nameSignRow[2] = meta.kepalaMadrasah || '';
    nameSignRow[7] = effSettings.includePengawas ? meta.pengawasMadrasah || '' : '';
    nameSignRow[9] = meta.namaGuru || '';
    aoa.push(nameSignRow);

    const idSignRow = emptyRow();
    idSignRow[2] = meta.pegIdKepala || '';
    idSignRow[7] = effSettings.includePengawas ? meta.nipPengawas || '' : '';
    idSignRow[9] = meta.pegIdGuru || '';
    aoa.push(idSignRow);
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Cell merges matching kop lines, 2-row table headers + top titles
  const merges: XLSX.Range[] = [];
  for (let r = 0; r < titleRowIdx; r++) {
    merges.push({ s: { r, c: 0 }, e: { r, c: 14 } });
  }
  merges.push(
    { s: { r: titleRowIdx, c: 0 }, e: { r: titleRowIdx, c: 14 } },
    { s: { r: titleRowIdx + 1, c: 0 }, e: { r: titleRowIdx + 1, c: 14 } },
    { s: { r: headerRowIdx, c: 0 }, e: { r: headerRowIdx + 1, c: 0 } }, // No
    { s: { r: headerRowIdx, c: 1 }, e: { r: headerRowIdx, c: 4 } }, // HARI / Tanggal
    { s: { r: headerRowIdx, c: 5 }, e: { r: headerRowIdx + 1, c: 5 } }, // Jam Ke-
    { s: { r: headerRowIdx, c: 6 }, e: { r: headerRowIdx + 1, c: 6 } }, // Kelas
    { s: { r: headerRowIdx, c: 7 }, e: { r: headerRowIdx + 1, c: 7 } }, // Mata Pelajaran
    { s: { r: headerRowIdx, c: 8 }, e: { r: headerRowIdx + 1, c: 8 } }, // Kegiatan / Materi
    { s: { r: headerRowIdx, c: 9 }, e: { r: headerRowIdx + 1, c: 9 } }, // Hasil
    { s: { r: headerRowIdx, c: 10 }, e: { r: headerRowIdx + 1, c: 10 } }, // Vol
    { s: { r: headerRowIdx, c: 11 }, e: { r: headerRowIdx, c: 13 } }, // Absensi
    { s: { r: headerRowIdx, c: 14 }, e: { r: headerRowIdx + 1, c: 14 } } // Ket
  );
  ws['!merges'] = merges;

  ws['!cols'] = [
    { wch: 5 }, // No
    { wch: 9 }, // Hari
    { wch: 5 }, // Tgl
    { wch: 11 }, // Bulan
    { wch: 7 }, // Tahun
    { wch: 9 }, // Jam Ke-
    { wch: 9 }, // Kelas
    { wch: 26 }, // Mata Pelajaran
    { wch: 36 }, // Kegiatan / Materi
    { wch: 13 }, // Hasil
    { wch: 8 }, // Vol
    { wch: 4 }, // S
    { wch: 4 }, // I
    { wch: 4 }, // A
    { wch: 16 }, // Ket
  ];

  return ws;
}

export function exportTerusanLaporanExcel(params: {
  year: number;
  monthIndex: number;
  journals: JournalEntry[];
  meta: JournalReportMeta;
  attendances?: AttendanceRecord[];
  settings?: ReportPageSettings;
}): string {
  const { year, monthIndex, journals, meta, attendances, settings } = params;
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';
  const ws = buildTerusanLaporanWorksheet({ year, monthIndex, journals, meta, attendances, settings });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, `${monthName} ${year}`.slice(0, 31));

  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `Jurnal_${shortTeacher || 'Guru'}_-_${year}_${monthName}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Exports 1 or more consecutive months into a single `.xlsx` workbook (one official sheet per month),
 * preventing browser multi-download blocking while preserving exact 15-column formatting per sheet.
 */
export function exportTerusanLaporanMultiMonthExcel(params: {
  months: Array<{ year: number; monthIndex: number }>;
  journals: JournalEntry[];
  meta: JournalReportMeta;
  attendances?: AttendanceRecord[];
  settings?: ReportPageSettings;
}): string {
  const { months, journals, meta, attendances, settings } = params;
  if (months.length <= 1) {
    const first = months[0] || { year: new Date().getFullYear(), monthIndex: new Date().getMonth() };
    return exportTerusanLaporanExcel({
      year: first.year,
      monthIndex: first.monthIndex,
      journals,
      meta,
      attendances,
      settings,
    });
  }

  const wb = XLSX.utils.book_new();
  for (const m of months) {
    const monthName = BULAN_INDONESIA[m.monthIndex] || 'Bulan';
    const ws = buildTerusanLaporanWorksheet({
      year: m.year,
      monthIndex: m.monthIndex,
      journals,
      meta,
      attendances,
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
  const filename = `Jurnal_${shortTeacher || 'Guru'}_-_${first.year}_${BULAN_INDONESIA[first.monthIndex]}_sd_${last.year}_${BULAN_INDONESIA[last.monthIndex]}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

/**
 * Converts an uploaded Kop Surat image file into a compressed PNG/JPEG Data URL
 * suitable for PDF embedding and offline IndexedDB persistence.
 */
export async function readKopImageFile(file: File, maxWidth = 1400): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar kop.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.9));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Reads and resizes a signature or transparent stamp image file into a PNG DataURL
 * preserving alpha transparency for clean overlay on PDF signature blocks.
 */
export function readSignatureImageFile(file: File, maxWidth = 420): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file tanda tangan/stempel.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Renders digital signatures (Guru, Kepala Madrasah, Pengawas) and Madrasah stamp onto a jsPDF signature block.
 */
export function renderPdfSignatureImages(params: {
  doc: jsPDF;
  settings: ReportPageSettings;
  signY: number;
  kepalaX: number;
  pengawasX?: number;
  guruX: number;
  hasPengawas: boolean;
}): void {
  const { doc, settings, signY, kepalaX, pengawasX, guruX, hasPengawas } = params;
  const drawSig = (dataUrl: string | null | undefined, x: number, y: number, maxW = 32, maxH = 14) => {
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return;
    try {
      const props = doc.getImageProperties(dataUrl);
      const ratio = props.width > 0 && props.height > 0 ? props.width / props.height : 2.2;
      let h = maxH;
      let w = h * ratio;
      if (w > maxW) {
        w = maxW;
        h = w / ratio;
      }
      const fmt = dataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(dataUrl, fmt, x, y, w, h);
    } catch {
      // Ignore corrupt image data
    }
  };

  // Draw signatures between title line (signY + 8) and name line (signY + 24)
  drawSig(settings.kepalaSignatureDataUrl, kepalaX + 2, signY + 8.5, 34, 13.5);
  if (hasPengawas && typeof pengawasX === 'number') {
    drawSig(settings.pengawasSignatureDataUrl, pengawasX + 2, signY + 8.5, 34, 13.5);
  }
  drawSig(settings.guruSignatureDataUrl, guruX + 2, signY + 8.5, 34, 13.5);

  // Draw institutional stamp overlapping slightly to the left of Kepala Madrasah signature
  if (settings.stempelDataUrl && settings.stempelDataUrl.startsWith('data:image/')) {
    drawSig(settings.stempelDataUrl, Math.max(6, kepalaX - 6), signY + 6, 22, 18);
  }
}

let cachedFallbackLogoUrl: string | null = null;
if (typeof window !== 'undefined') {
  fetch('/logo-trubus-iman.png')
    .then((r) => (r.ok ? r.blob() : null))
    .then((blob) => {
      if (!blob) return;
      const fr = new FileReader();
      fr.onloadend = () => {
        if (typeof fr.result === 'string') cachedFallbackLogoUrl = fr.result;
      };
      fr.readAsDataURL(blob);
    })
    .catch(() => {});
}

/**
 * Shared Kop Surat renderer for PDF exports (supports custom imported Kop banner image
 * OR formatted 5-line text letterhead + institution logo).
 */
export function renderConfiguredPdfKop(params: {
  doc: jsPDF;
  settings: ReportPageSettings;
  branding: AdminBranding;
}): number {
  const { doc, settings, branding } = params;
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  let y = 10;

  if (
    settings.kopMode === 'image' &&
    settings.kopImageDataUrl &&
    settings.kopImageDataUrl.startsWith('data:image/')
  ) {
    try {
      const props = doc.getImageProperties(settings.kopImageDataUrl);
      const maxW = pageWidth - marginX * 2;
      const naturalRatio = props.height > 0 && props.width > 0 ? props.height / props.width : 0.16;
      const drawH = Math.min(36, Math.max(16, maxW * naturalRatio));
      const fmt = settings.kopImageDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(settings.kopImageDataUrl, fmt, marginX, y, maxW, drawH);
      return y + drawH + 5;
    } catch {
      // Fallback to text letterhead if uploaded image cannot be decoded
    }
  }

  const logoUrl =
    branding.logoDataUrl && branding.logoDataUrl.startsWith('data:image/')
      ? branding.logoDataUrl
      : cachedFallbackLogoUrl;

  if (logoUrl) {
    try {
      const fmt = logoUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(logoUrl, fmt, marginX + 1, y, 18, 18);
    } catch {
      // Ignore logo decode errors
    }
  }

  const lines = (settings.kopLines?.length ? settings.kopLines : DEFAULT_KOP_LINES).filter(
    (l) => l.trim().length > 0
  );
  const centerX = pageWidth / 2 + 4;

  lines.forEach((line, idx) => {
    doc.setTextColor(idx === 2 ? 6 : 15, idx === 2 ? 95 : 23, idx === 2 ? 70 : 42);
    doc.setFont('helvetica', idx <= 2 ? 'bold' : 'normal');
    doc.setFontSize(idx === 2 ? 12 : idx < 2 ? 9.5 : 8);
    doc.text(line, centerX, y + 3.5 + idx * 4.1, { align: 'center' });
  });

  const bottomKopY = Math.max(y + 19, y + 3.5 + Math.max(0, lines.length - 1) * 4.1 + 2.5);
  doc.setDrawColor(6, 95, 70);
  doc.setLineWidth(0.8);
  doc.line(marginX, bottomKopY, pageWidth - marginX, bottomKopY);
  doc.setLineWidth(0.25);
  doc.line(marginX, bottomKopY + 1.1, pageWidth - marginX, bottomKopY + 1.1);

  return bottomKopY + 6;
}

export interface PreviewJournalRow {
  no: string | number;
  hari: string;
  tgl: string | number;
  bulan: string;
  tahun: string | number;
  jamKe: string;
  kelas: string;
  mapel: string;
  kegiatan: string;
  hasil: string;
  vol: string;
  s: string;
  i: string;
  a: string;
  ket: string;
}

export function buildTerusanJournalPreviewRows(params: {
  year: number;
  monthIndex: number;
  journals: JournalEntry[];
  attendances?: AttendanceRecord[];
  categoryFilter?: 'all' | JournalCategory;
}): PreviewJournalRow[] {
  const { year, monthIndex, journals, attendances, categoryFilter = 'all' } = params;
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';
  const prefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}-`;
  const monthJournals = journals
    .filter(
      (j) =>
        j.date.startsWith(prefix) && (categoryFilter === 'all' || j.category === categoryFilter)
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));

  const byDate = new Map<string, JournalEntry[]>();
  for (const j of monthJournals) {
    const list = byDate.get(j.date) || [];
    list.push(j);
    byDate.set(j.date, list);
  }

  const rows: PreviewJournalRow[] = [];
  let daySeq = 1;
  for (const dateIso of Array.from(byDate.keys()).sort()) {
    const dayNum = parseInt(dateIso.slice(8, 10), 10);
    const dow = getDayOfWeekISO(dateIso);
    const dayName = HARI_TERUSAN[dow];
    const dayEntries = byDate.get(dateIso) || [];

    dayEntries.forEach((entry, idx) => {
      const isFirst = idx === 0;
      const isInClass = entry.category === 'in_class';
      const liveAtt = resolveLiveAttendanceCounts(entry, attendances);
      rows.push({
        no: isFirst ? daySeq : '',
        hari: isFirst ? dayName : '',
        tgl: isFirst ? dayNum : '',
        bulan: isFirst ? monthName : '',
        tahun: isFirst ? year : '',
        jamKe: entry.jamKe || `${entry.startTime}-${entry.endTime}`,
        kelas: isInClass ? entry.className || '' : '',
        mapel: isInClass ? entry.subject || '' : '',
        kegiatan: isInClass
          ? entry.material || entry.activity || (entry.subject ? `Mengajar ${entry.subject}` : '-')
          : entry.activity || entry.nonClassType || '-',
        hasil: entry.hasil || 'Terlaksana',
        vol: entry.volume || '1 Keg',
        s: liveAtt.s,
        i: liveAtt.i,
        a: liveAtt.a,
        ket: entry.ket || entry.notes || '',
      });
    });
    daySeq++;
  }
  return rows;
}

/**
 * Exports official 15-column PDF "JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN"
 * honoring custom Kop image/lines, paper size (A4/F4), orientation, font scale, and signatures.
 */
export function exportTerusanLaporanPDF(params: {
  year: number;
  monthIndex: number;
  journals: JournalEntry[];
  meta: JournalReportMeta;
  attendances?: AttendanceRecord[];
  settings?: ReportPageSettings;
  branding: AdminBranding;
  categoryFilter?: 'all' | JournalCategory;
}): string {
  const {
    year,
    monthIndex,
    journals,
    meta,
    attendances,
    settings,
    branding,
    categoryFilter = 'all',
  } = params;
  const effSettings = settings || createDefaultReportSettings('landscape');
  const monthName = BULAN_INDONESIA[monthIndex] || 'Bulan';

  const doc = new jsPDF({
    orientation: effSettings.orientation,
    unit: 'mm',
    format: effSettings.paperSize === 'f4' ? [215, 330] : 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 12;
  let y = renderConfiguredPdfKop({ doc, settings: effSettings, branding });

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN', pageWidth / 2, y, { align: 'center' });
  y += 4.5;
  doc.setFontSize(9.5);
  doc.text(`BULAN : ${monthName.toUpperCase()} ${year}`, pageWidth / 2, y, { align: 'center' });
  y += 5;

  // Identitas Guru & Identitas Madrasah 2-col block
  const idLeft: Array<[string, string]> = [
    ['Nama Guru', meta.namaGuru],
    ['NPK / PEG ID', `${meta.npk} / ${meta.pegIdGuru}`],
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

  doc.setFontSize(7.5);
  const col2X = pageWidth / 2 + 2;
  const maxLines = Math.max(idLeft.length, idRight.length);
  for (let i = 0; i < maxLines; i++) {
    const l = idLeft[i];
    const r = idRight[i];
    if (l) {
      doc.setFont('helvetica', 'bold');
      doc.text(l[0], marginX, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`: ${l[1] || '-'}`, marginX + 27, y);
    }
    if (r) {
      doc.setFont('helvetica', 'bold');
      doc.text(r[0], col2X, y);
      doc.setFont('helvetica', 'normal');
      doc.text(`: ${r[1] || '-'}`, col2X + 31, y);
    }
    y += 3.8;
  }
  y += 2;

  const previewRows = buildTerusanJournalPreviewRows({
    year,
    monthIndex,
    journals,
    attendances,
    categoryFilter,
  });

  const body =
    previewRows.length > 0
      ? previewRows.map((r) => [
          r.no,
          r.hari,
          r.tgl,
          r.bulan,
          r.tahun,
          r.jamKe,
          r.kelas,
          r.mapel,
          r.kegiatan,
          r.hasil,
          r.vol,
          r.s,
          r.i,
          r.a,
          r.ket,
        ])
      : [['', '', '', '', '', '', '', '', `Belum ada catatan jurnal pada ${monthName} ${year}.`, '', '', '', '', '', '']];

  const baseFontSize = effSettings.fontSize === 'compact' ? 6.8 : 7.8;

  autoTable(doc, {
    startY: y,
    head: [
      [
        { content: 'No', rowSpan: 2 },
        { content: 'HARI / Tanggal', colSpan: 4 },
        { content: 'Jam Ke-', rowSpan: 2 },
        { content: 'Kelas', rowSpan: 2 },
        { content: 'Mata Pelajaran', rowSpan: 2 },
        { content: 'Kegiatan / Materi', rowSpan: 2 },
        { content: 'Hasil', rowSpan: 2 },
        { content: 'Vol', rowSpan: 2 },
        { content: 'Absensi', colSpan: 3 },
        { content: 'Ket', rowSpan: 2 },
      ],
      ['Hari', 'Tgl', 'Bulan', 'Tahun', 'S', 'I', 'A'],
    ],
    body,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: baseFontSize,
      cellPadding: effSettings.fontSize === 'compact' ? 1.4 : 2,
      textColor: [15, 23, 42],
      lineColor: [148, 163, 184],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [6, 95, 70],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 7 },
      2: { halign: 'center', cellWidth: 7 },
      4: { halign: 'center', cellWidth: 9 },
      5: { halign: 'center', cellWidth: 11 },
      6: { halign: 'center', cellWidth: 12 },
      9: { halign: 'center', cellWidth: 16 },
      10: { halign: 'center', cellWidth: 11 },
      11: { halign: 'center', cellWidth: 6 },
      12: { halign: 'center', cellWidth: 6 },
      13: { halign: 'center', cellWidth: 6 },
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

    const lastDayOfMonth = new Date(year, monthIndex + 1, 0).getDate();
    const hasPengawas = Boolean(effSettings.includePengawas && meta.pengawasMadrasah);
    const col1X = marginX + 6;
    const col2SignX = hasPengawas ? pageWidth / 2 - 22 : col1X;
    const col3X = pageWidth - marginX - 58;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${meta.kotaTtd || 'Paser'}, ${lastDayOfMonth} ${monthName} ${year}`, col3X, signY);
    doc.text('Mengetahui,', col1X, signY + 4);
    doc.text('Kepala Madrasah,', col1X, signY + 8);
    if (hasPengawas) {
      doc.text('Pengawas Madrasah,', col2SignX, signY + 8);
    }
    doc.text('Guru Mata Pelajaran,', col3X, signY + 8);

    renderPdfSignatureImages({
      doc,
      settings: effSettings,
      signY,
      kepalaX: col1X,
      pengawasX: hasPengawas ? col2SignX : undefined,
      guruX: col3X,
      hasPengawas,
    });

    doc.setFont('helvetica', 'bold');
    doc.text(meta.kepalaMadrasah || '', col1X, signY + 24);
    if (hasPengawas) {
      doc.text(meta.pengawasMadrasah || '', col2SignX, signY + 24);
    }
    doc.text(meta.namaGuru || '', col3X, signY + 24);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    if (meta.pegIdKepala) doc.text(meta.pegIdKepala, col1X, signY + 28);
    if (hasPengawas && meta.nipPengawas) doc.text(meta.nipPengawas, col2SignX, signY + 28);
    if (meta.pegIdGuru) doc.text(meta.pegIdGuru, col3X, signY + 28);
  }

  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `Jurnal_${shortTeacher || 'Guru'}_-_${year}_${monthName}.pdf`;
  doc.save(filename);
  return filename;
}
