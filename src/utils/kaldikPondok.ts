import * as XLSX from 'xlsx';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AcademicCalendarEvent, AcademicEventCategory } from '../types';
import { BULAN_INDONESIA, parseIndonesianMonthIndex } from './journalTerusan';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const KALDIK_PONDOK_PDF_URL =
  '/assets/aistudio/KALDIK_PONPES_TRUBUS_IMAN_SEMESTER_GENAP_2027_757f33e0.pdf';

const MONTH_HEADER_REGEX =
  /\b(JANUARI|FEBRUARI|PEBRUARI|MARET|APRIL|MEI|JUNI|JULI|AGUSTUS|SEPTEMBER|OKTOBER|NOVEMBER|NOPEMBER|DESEMBER)\s+(\d{4})\b/i;

const WEEKDAY_PREFIXES = ['AHAD', 'MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', "JUM'AT", 'JUMAT', 'SABTU'];

/**
 * Classifies an agenda title automatically into Kaldik Pondok categories & KBM skip status.
 */
export function classifyKaldikTitle(title: string): {
  category: AcademicEventCategory;
  skipInTerusan: boolean;
} {
  const lower = title.toLowerCase();

  if (
    lower.includes('isra mi') ||
    lower.includes('idul fitri') ||
    lower.includes('idul adha') ||
    lower.includes('tahun baru') ||
    lower.includes('maulid') ||
    lower.includes('waisak') ||
    lower.includes('natal') ||
    lower.includes('nyepi') ||
    lower.includes('kemerdekaan') ||
    lower.includes('libur nasional')
  ) {
    return {
      category: lower.includes('idul fitri') ? 'libur_pesantren' : 'libur_nasional',
      skipInTerusan: true,
    };
  }

  if (
    lower.includes('libur') ||
    lower.includes('cuti') ||
    lower.includes('perpulangan')
  ) {
    return {
      category: 'libur_pesantren',
      skipInTerusan: true,
    };
  }

  if (
    lower.includes('ujian') ||
    lower.includes('asesmen') ||
    lower.includes('sumatif') ||
    lower.includes('tka') ||
    lower.includes('gladi bersih') ||
    lower.includes('remidi') ||
    lower.includes('pts') ||
    lower.includes('pas') ||
    lower.includes('pat')
  ) {
    return {
      category: 'ujian',
      skipInTerusan: false,
    };
  }

  return {
    category: 'agenda',
    skipInTerusan: false,
  };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const safeDay = Math.max(1, Math.min(31, day));
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Data resmi Kaldik Pondok Pesantren Trubus Iman Semester Genap Tahun Ajaran 2026/2027
 * (Diekstrak langsung dari dokumen PDF Kaldik Ponpes Trubus Iman Semester Genap 2027).
 */
export function buildOfficialKaldikPonpes2027Events(): AcademicCalendarEvent[] {
  const now = new Date().toISOString();
  const rawList: Array<{
    startDate: string;
    endDate: string;
    title: string;
    category: AcademicEventCategory;
    skipInTerusan: boolean;
    notes: string;
  }> = [
    // JANUARI 2027
    {
      startDate: '2027-01-02',
      endDate: '2027-01-02',
      title: 'Hari Pertama Masuk Seluruh Guru dan Staff Pondok Pesantren Trubus Iman',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Januari 2027 (Tgl 2)',
    },
    {
      startDate: '2027-01-03',
      endDate: '2027-01-03',
      title: 'Kedatangan Seluruh Santri/Santriwati Kelas 1-6',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Januari 2027 (Tgl 3)',
    },
    {
      startDate: '2027-01-04',
      endDate: '2027-01-30',
      title: 'Penerimaan Siswa Baru (PSB)',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Januari 2027 (Tgl 4-30)',
    },
    {
      startDate: '2027-01-16',
      endDate: '2027-01-16',
      title: "Isra Mi'raj Nabi Muhammad SAW.",
      category: 'libur_nasional',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Januari 2027 (Tgl 16 · Hari Libur Nasional)',
    },
    // FEBRUARI 2027
    {
      startDate: '2027-02-01',
      endDate: '2027-02-27',
      title: 'Penerimaan Siswa Baru (PSB)',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Februari 2027 (Tgl 1-27)',
    },
    {
      startDate: '2027-02-07',
      endDate: '2027-02-08',
      title: 'Libur Awal Puasa',
      category: 'libur_pesantren',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Februari 2027 (Tgl 7-8 · KBM diliburkan)',
    },
    {
      startDate: '2027-02-15',
      endDate: '2027-02-18',
      title: 'Gladi Bersih TKA Kelas 3',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Februari 2027 (Tgl 15-18)',
    },
    {
      startDate: '2027-02-22',
      endDate: '2027-02-26',
      title: 'Ujian Syafahi kelas XII',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Februari 2027 (Tgl 22-26)',
    },
    {
      startDate: '2027-02-27',
      endDate: '2027-02-27',
      title: 'Buka Puasa Bersama',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Februari 2027 (Tgl 27)',
    },
    // MARET 2027
    {
      startDate: '2027-03-01',
      endDate: '2027-03-01',
      title: 'Perpulangan seluruh santri santriwati',
      category: 'libur_pesantren',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Maret 2027 (Tgl 1)',
    },
    {
      startDate: '2027-03-02',
      endDate: '2027-03-19',
      title: 'Rentang Libur Hari Raya Idul Fitri',
      category: 'libur_pesantren',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Maret 2027 (Tgl 2-19 · Libur Idul Fitri)',
    },
    {
      startDate: '2027-03-20',
      endDate: '2027-03-20',
      title: 'Hari Pertama Masuk Seluruh Guru dan Staff Pondok Pesantren Trubus Iman',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Maret 2027 (Tgl 20)',
    },
    {
      startDate: '2027-03-21',
      endDate: '2027-03-21',
      title: 'Kedatangan Seluruh Santri/Santriwati Kelas 1-6',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Maret 2027 (Tgl 21)',
    },
    {
      startDate: '2027-03-27',
      endDate: '2027-03-27',
      title: 'Sosialisasi PSB',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Maret 2027 (Tgl 27)',
    },
    {
      startDate: '2027-03-29',
      endDate: '2027-03-31',
      title: 'Pelaksanaan TKA kelas 3',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Maret 2027 (Tgl 29-31)',
    },
    // APRIL 2027
    {
      startDate: '2027-04-01',
      endDate: '2027-04-09',
      title: 'Ujian Akhir Madrasah Kelas XII',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok April 2027 (Tgl 1-9)',
    },
    {
      startDate: '2027-04-01',
      endDate: '2027-04-01',
      title: 'Pelaksanaan TKA kelas 3',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok April 2027 (Tgl 1)',
    },
    {
      startDate: '2027-04-10',
      endDate: '2027-04-10',
      title: 'Vokasi TSA untuk Kelas XII',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok April 2027 (Tgl 10)',
    },
    {
      startDate: '2027-04-12',
      endDate: '2027-04-14',
      title: 'Pembekalan Kelas XII',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok April 2027 (Tgl 12-14)',
    },
    {
      startDate: '2027-04-17',
      endDate: '2027-04-17',
      title: 'Yudisium',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok April 2027 (Tgl 17)',
    },
    // MEI 2027
    {
      startDate: '2027-05-24',
      endDate: '2027-05-29',
      title: 'Ujian Syafahi',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Mei 2027 (Tgl 24-29)',
    },
    {
      startDate: '2027-05-31',
      endDate: '2027-05-31',
      title: 'Asesmen Sumatif Akhir Tahun',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Mei 2027 (Tgl 31)',
    },
    // JUNI 2027
    {
      startDate: '2027-06-01',
      endDate: '2027-06-08',
      title: 'Asesmen Sumatif Akhir Tahun',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Juni 2027 (Tgl 1-8)',
    },
    {
      startDate: '2027-06-09',
      endDate: '2027-06-11',
      title: 'Remidi dan Pengayaan',
      category: 'ujian',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Juni 2027 (Tgl 9-11)',
    },
    {
      startDate: '2027-06-12',
      endDate: '2027-06-12',
      title: 'Cetak Raport',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Juni 2027 (Tgl 12)',
    },
    {
      startDate: '2027-06-14',
      endDate: '2027-06-14',
      title: 'Pembagian Raport Semester Genap & Perpulangan Seluruh Santri/Santriwati',
      category: 'libur_pesantren',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Juni 2027 (Tgl 14 · Pembagian Raport & Perpulangan)',
    },
    {
      startDate: '2027-06-21',
      endDate: '2027-06-30',
      title: 'Libur Semester Genap',
      category: 'libur_pesantren',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Juni 2027 (Tgl 21-30 · Libur Semester Genap)',
    },
    // JULI 2027
    {
      startDate: '2027-07-01',
      endDate: '2027-07-04',
      title: 'Libur Semester Genap',
      category: 'libur_pesantren',
      skipInTerusan: true,
      notes: 'Kaldik Pondok Juli 2027 (Tgl 1-4 · Libur Semester Genap)',
    },
    {
      startDate: '2027-07-05',
      endDate: '2027-07-05',
      title: 'Hari Pertama Masuk Seluruh Guru dan Staff Pondok Pesantren Trubus Iman',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Juli 2027 (Tgl 5)',
    },
    {
      startDate: '2027-07-10',
      endDate: '2027-07-10',
      title: 'Kedatangan Seluruh Santri/Santriwati Lama (Kelas VIII – XII)',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Juli 2027 (Tgl 10)',
    },
    {
      startDate: '2027-07-11',
      endDate: '2027-07-11',
      title: 'Kedatangan Seluruh Santri/Santriwati Baru (Kelas VII dan X Baru)',
      category: 'agenda',
      skipInTerusan: false,
      notes: 'Kaldik Pondok Juli 2027 (Tgl 11)',
    },
  ];

  return rawList.map((item, idx) => ({
    id: `kaldik_2027_${String(idx + 1).padStart(2, '0')}`,
    ...item,
    createdAt: now,
  }));
}

interface PositionedPdfItem {
  str: string;
  x: number;
  y: number;
}

/**
 * Extracts Kaldik Pondok events from an ArrayBuffer of a PDF document using pdfjs-dist.
 * Understands both:
 * 1) Pesantren Trubus Iman two-column table layout (Left: Hari & Tanggal Grid, Right: Tanggal + Agenda Kegiatan)
 * 2) Standard date-prefixed Kaldik PDF rows (YYYY-MM-DD or DD/MM/YYYY or "Bulan Tahun" + "Tgl Agenda")
 */
export async function parseKaldikPondokPdfBuffer(
  buffer: ArrayBuffer
): Promise<AcademicCalendarEvent[]> {
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const parsedEvents: AcademicCalendarEvent[] = [];
  const now = new Date().toISOString();

  let currentYear = new Date().getFullYear();
  let currentMonthIdx: number | null = null;
  let lastAgendaEvent: AcademicCalendarEvent | null = null;

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const pageWidth = viewport.width || 595;
    const textContent = await page.getTextContent();

    const items: PositionedPdfItem[] = [];
    for (const rawItem of textContent.items) {
      if ('str' in rawItem && typeof rawItem.str === 'string') {
        const text = rawItem.str.trim();
        if (!text) continue;
        const transform = (rawItem as { transform?: number[] }).transform || [1, 0, 0, 1, 0, 0];
        items.push({
          str: text,
          x: transform[4] ?? 0,
          y: transform[5] ?? 0,
        });
      }
    }

    // Group items into horizontal lines (Y descending in PDF coordinate space)
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: PositionedPdfItem[][] = [];
    for (const item of items) {
      const targetLine = lines.find((line) => Math.abs(line[0].y - item.y) <= 5.5);
      if (targetLine) {
        targetLine.push(item);
      } else {
        lines.push([item]);
      }
    }

    // Also try to detect the exact X boundary of "AGENDA KEGIATAN" column on each page
    let agendaColSplitX = pageWidth * 0.42;
    let agendaTextMinX = pageWidth * 0.49;

    for (const line of lines) {
      line.sort((a, b) => a.x - b.x);
      const fullLineText = line.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();

      // Skip standard Kop headers
      if (
        /yayasan sosial|madrasah aliyah|status:\s*terakreditasi|jl\.\s*salak|kalender akademik|pondok pesantren trubus iman|semester\s+(ganjil|genap)/i.test(
          fullLineText
        )
      ) {
        continue;
      }

      // Detect Month Header (e.g., "JANUARI 2027")
      const monthMatch = fullLineText.match(MONTH_HEADER_REGEX);
      if (monthMatch) {
        const mIdx = parseIndonesianMonthIndex(monthMatch[1]);
        const yr = parseInt(monthMatch[2], 10);
        if (mIdx !== null && !Number.isNaN(yr)) {
          currentMonthIdx = mIdx;
          currentYear = yr;
          lastAgendaEvent = null;
        }
        continue;
      }

      // Detect Table Header ("HARI TANGGAL AGENDA KEGIATAN") to calibrate column X positions
      if (/hari/i.test(fullLineText) && /tanggal/i.test(fullLineText) && /agenda/i.test(fullLineText)) {
        const agendaHdr = line.find((i) => /agenda/i.test(i.str));
        const tanggalHdr = line.find((i) => /tanggal/i.test(i.str));
        if (agendaHdr && tanggalHdr) {
          agendaColSplitX = (tanggalHdr.x + agendaHdr.x) * 0.52;
          agendaTextMinX = agendaHdr.x - 18;
        }
        lastAgendaEvent = null;
        continue;
      }

      // 1) Check for explicit ISO/slash dates anywhere in line (standard tabular PDF)
      const isoMatch = fullLineText.match(
        /^(\d{4}-\d{2}-\d{2})(?:\s*(?:s\/d|-|–|->|→)\s*(\d{4}-\d{2}-\d{2}))?\s+(.+)$/i
      );
      if (isoMatch) {
        const start = isoMatch[1];
        const end = isoMatch[2] || start;
        const title = isoMatch[3].trim();
        const cls = classifyKaldikTitle(title);
        const ev: AcademicCalendarEvent = {
          id: `kaldik_pdf_${Date.now()}_${parsedEvents.length}`,
          title,
          startDate: start,
          endDate: end >= start ? end : start,
          category: cls.category,
          skipInTerusan: cls.skipInTerusan,
          notes: 'Diimpor dari file PDF Kaldik Pondok',
          createdAt: now,
        };
        parsedEvents.push(ev);
        lastAgendaEvent = ev;
        continue;
      }

      if (currentMonthIdx === null) continue;

      // 2) Coordinate-based extraction for Pondok Pesantren Trubus Iman Kaldik layout:
      // Separate right-side items (Agenda Date + Agenda Description) from left calendar grid
      const rightItems = line.filter((i) => i.x >= agendaColSplitX);
      if (rightItems.length === 0) continue;

      const rightText = rightItems.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
      if (!rightText) continue;

      // Check if rightText starts with a day number or range like "2 - Hari..." or "4-30 Penerimaan..." or standalone "5"
      const datePrefixed = rightText.match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?(?:\s*[-–]\s*|\s+)(.+)$/);
      const soloDateOnly = rightText.match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);

      const maxD = daysInMonth(currentYear, currentMonthIdx);

      if (datePrefixed) {
        const d1 = parseInt(datePrefixed[1], 10);
        const d2 = datePrefixed[2] ? parseInt(datePrefixed[2], 10) : d1;
        let agendaBody = datePrefixed[3].replace(/^[-–]\s*/, '').trim();

        // Handle bullet line inside agenda text e.g. "14 - Pembagian Raport..."
        if (d1 >= 1 && d1 <= maxD && d2 >= d1 && d2 <= maxD && agendaBody.length >= 3) {
          // Guard: ensure the first item isn't from the left weekday date grid
          const firstRight = rightItems[0];
          const startsInDateGrid =
            firstRight.x < agendaTextMinX - 45 &&
            WEEKDAY_PREFIXES.some((w) => line[0]?.str.toUpperCase().startsWith(w));
          if (!startsInDateGrid || rightItems[0].x >= agendaColSplitX) {
            const cls = classifyKaldikTitle(agendaBody);
            const ev: AcademicCalendarEvent = {
              id: `kaldik_pdf_${Date.now()}_${parsedEvents.length}`,
              title: agendaBody,
              startDate: toIsoDate(currentYear, currentMonthIdx, d1),
              endDate: toIsoDate(currentYear, currentMonthIdx, d2),
              category: cls.category,
              skipInTerusan: cls.skipInTerusan,
              notes: `Kaldik Pondok ${BULAN_INDONESIA[currentMonthIdx]} ${currentYear} (Tgl ${
                d1 === d2 ? d1 : `${d1}-${d2}`
              })`,
              createdAt: now,
            };
            parsedEvents.push(ev);
            lastAgendaEvent = ev;
            continue;
          }
        }
      } else if (soloDateOnly) {
        // Case like JULI 2027 row "5" where title appears on the immediately following line
        const d1 = parseInt(soloDateOnly[1], 10);
        const d2 = soloDateOnly[2] ? parseInt(soloDateOnly[2], 10) : d1;
        if (d1 >= 1 && d1 <= maxD && d2 >= d1 && d2 <= maxD) {
          const placeholder: AcademicCalendarEvent = {
            id: `kaldik_pdf_${Date.now()}_${parsedEvents.length}`,
            title: '',
            startDate: toIsoDate(currentYear, currentMonthIdx, d1),
            endDate: toIsoDate(currentYear, currentMonthIdx, d2),
            category: 'agenda',
            skipInTerusan: false,
            notes: `Kaldik Pondok ${BULAN_INDONESIA[currentMonthIdx]} ${currentYear} (Tgl ${
              d1 === d2 ? d1 : `${d1}-${d2}`
            })`,
            createdAt: now,
          };
          parsedEvents.push(placeholder);
          lastAgendaEvent = placeholder;
          continue;
        }
      }

      // Continuation text for multi-line agenda title (e.g., "Pesantren Trubus Iman" or "- Perpulangan...")
      const cleanCont = rightText.replace(/^[-–]\s*/, '').trim();
      if (
        lastAgendaEvent &&
        cleanCont &&
        rightItems[0].x >= agendaTextMinX - 25 &&
        !WEEKDAY_PREFIXES.includes(cleanCont.toUpperCase()) &&
        !/^\d{1,2}(\s+\d{1,2})*$/.test(cleanCont)
      ) {
        lastAgendaEvent.title = lastAgendaEvent.title
          ? rightText.startsWith('-')
            ? `${lastAgendaEvent.title} & ${cleanCont}`
            : `${lastAgendaEvent.title} ${cleanCont}`
          : cleanCont;
        const cls = classifyKaldikTitle(lastAgendaEvent.title);
        lastAgendaEvent.category = cls.category;
        lastAgendaEvent.skipInTerusan = cls.skipInTerusan;
      }
    }
  }

  return parsedEvents.filter((e) => e.title.trim().length > 0);
}

export async function parseKaldikPondokPDF(file: File): Promise<AcademicCalendarEvent[]> {
  const buffer = await file.arrayBuffer();
  const parsed = await parseKaldikPondokPdfBuffer(buffer);
  if (parsed.length === 0) {
    throw new Error(
      'Tidak ada agenda kalender yang terbaca dari file PDF. Pastikan PDF berisi teks (bukan hasil scan gambar tanpa OCR) atau gunakan format Excel.'
    );
  }
  return parsed;
}

export async function parseBundledKaldikPondokPDF(): Promise<AcademicCalendarEvent[]> {
  try {
    const res = await fetch(KALDIK_PONDOK_PDF_URL, { cache: 'no-store' });
    if (res.ok) {
      const buf = await res.arrayBuffer();
      const parsed = await parseKaldikPondokPdfBuffer(buf);
      if (parsed.length >= 15) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean verified curated dataset below
  }
  return buildOfficialKaldikPonpes2027Events();
}

function normalizeDateCell(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && raw > 20000 && raw < 90000) {
    // Excel serial date
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
      d.getUTCDate()
    ).padStart(2, '0')}`;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const iso = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return null;
}

function parseCategoryCell(raw: string, title: string): AcademicEventCategory {
  const lower = String(raw || '').toLowerCase();
  if (lower.includes('nasional')) return 'libur_nasional';
  if (lower.includes('pesantren') || lower.includes('pondok') || lower.includes('madrasah') || lower.includes('libur')) {
    return 'libur_pesantren';
  }
  if (lower.includes('ujian') || lower.includes('evaluasi') || lower.includes('pas') || lower.includes('pat') || lower.includes('sumatif')) {
    return 'ujian';
  }
  if (lower.includes('agenda')) return 'agenda';
  return classifyKaldikTitle(title).category;
}

/**
 * Parses an Excel (.xlsx / .xls) or CSV file into Kaldik Pondok events.
 * Supports both Tabular Kaldik sheets and Monthly Pondok Kaldik sheets.
 */
export async function parseKaldikPondokExcel(file: File): Promise<AcademicCalendarEvent[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('File Excel/CSV kosong atau tidak memiliki sheet.');

  const ws = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<Array<string | number>>(ws, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (matrix.length < 2) {
    throw new Error('Data Excel Kaldik Pondok terlalu sedikit untuk dibaca.');
  }

  const results: AcademicCalendarEvent[] = [];
  const now = new Date().toISOString();

  // Try tabular header detection first
  let headerRowIdx = -1;
  let colStart = -1;
  let colEnd = -1;
  let colTitle = -1;
  let colCategory = -1;
  let colSkip = -1;
  let colNotes = -1;

  for (let r = 0; r < Math.min(matrix.length, 15); r++) {
    const row = (matrix[r] || []).map((c) => String(c ?? '').toLowerCase().trim());
    const idxTitle = row.findIndex(
      (c) => c.includes('agenda') || c.includes('kegiatan') || c.includes('nama') || c.includes('libur')
    );
    const idxStart = row.findIndex((c) => c.includes('tanggal') || c.includes('tgl') || c.includes('mulai'));
    if (idxTitle !== -1 && idxStart !== -1) {
      headerRowIdx = r;
      colStart = idxStart;
      colEnd = row.findIndex((c, i) => i !== idxStart && (c.includes('selesai') || c.includes('akhir')));
      colTitle = idxTitle;
      colCategory = row.findIndex((c) => c.includes('kategori') || c.includes('jenis'));
      colSkip = row.findIndex((c) => c.includes('lewati') || c.includes('skip') || c.includes('terusan') || c.includes('kbm'));
      colNotes = row.findIndex((c) => c.includes('keterangan') || c.includes('catatan'));
      break;
    }
  }

  let activeMonthIdx: number | null = null;
  let activeYear = new Date().getFullYear();

  const startRow = headerRowIdx !== -1 ? headerRowIdx + 1 : 0;
  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r] || [];
    const cells = row.map((c) => String(c ?? '').trim());
    const rowJoined = cells.join(' ').trim();
    if (!rowJoined) continue;

    // Detect Month Header if sheet uses Monthly Kaldik Pondok layout
    const mHeader = rowJoined.match(MONTH_HEADER_REGEX);
    if (mHeader) {
      const mIdx = parseIndonesianMonthIndex(mHeader[1]);
      const yr = parseInt(mHeader[2], 10);
      if (mIdx !== null && !Number.isNaN(yr)) {
        activeMonthIdx = mIdx;
        activeYear = yr;
      }
      continue;
    }

    if (headerRowIdx !== -1) {
      const startRaw = row[colStart];
      const titleRaw = String(row[colTitle] ?? '').trim();
      if (!titleRaw) continue;

      let startISO = normalizeDateCell(startRaw);
      let endISO = colEnd !== -1 ? normalizeDateCell(row[colEnd]) : null;

      // Also support day-of-month notation like "2-19" when activeMonthIdx is known
      if (!startISO && activeMonthIdx !== null) {
        const rangeMatch = String(startRaw ?? '').trim().match(/^(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?$/);
        if (rangeMatch) {
          const d1 = parseInt(rangeMatch[1], 10);
          const d2 = rangeMatch[2] ? parseInt(rangeMatch[2], 10) : d1;
          startISO = toIsoDate(activeYear, activeMonthIdx, d1);
          endISO = toIsoDate(activeYear, activeMonthIdx, d2);
        }
      }

      if (!startISO) continue;
      if (!endISO || endISO < startISO) endISO = startISO;

      const catRaw = colCategory !== -1 ? String(row[colCategory] ?? '') : '';
      const category = parseCategoryCell(catRaw, titleRaw);

      let skipInTerusan = classifyKaldikTitle(titleRaw).skipInTerusan;
      if (colSkip !== -1) {
        const skipVal = String(row[colSkip] ?? '').toLowerCase().trim();
        if (skipVal === 'ya' || skipVal === 'true' || skipVal === '1' || skipVal.includes('libur') || skipVal.includes('dilewati')) {
          skipInTerusan = true;
        } else if (skipVal === 'tidak' || skipVal === 'false' || skipVal === '0' || skipVal.includes('aktif')) {
          skipInTerusan = false;
        }
      }

      const notesVal = colNotes !== -1 ? String(row[colNotes] ?? '').trim() : '';

      results.push({
        id: `kaldik_xls_${Date.now()}_${results.length}`,
        title: titleRaw,
        startDate: startISO,
        endDate: endISO,
        category,
        skipInTerusan,
        notes: notesVal || 'Diimpor dari Excel Kaldik Pondok',
        createdAt: now,
      });
    } else {
      // Headerless fallback: scan row for ISO date or Month+DayRange + text
      const foundStart = cells.map((c) => normalizeDateCell(c)).find((v) => v !== null);
      if (foundStart) {
        const nonDateTexts = cells.filter((c) => c && !normalizeDateCell(c) && !/^\d+$/.test(c));
        const title = nonDateTexts[0];
        if (title) {
          const cls = classifyKaldikTitle(title);
          results.push({
            id: `kaldik_xls_${Date.now()}_${results.length}`,
            title,
            startDate: foundStart,
            endDate: foundStart,
            category: cls.category,
            skipInTerusan: cls.skipInTerusan,
            notes: nonDateTexts[1] || 'Diimpor dari Excel Kaldik Pondok',
            createdAt: now,
          });
        }
      }
    }
  }

  if (results.length === 0) {
    throw new Error(
      'Format Excel tidak memuat baris Kaldik yang valid. Unduh "Template Excel Kaldik" terlebih dahulu sebagai panduan kolom.'
    );
  }

  return results;
}

/**
 * Generates and downloads a clean Excel template pre-filled with official Kaldik Pondok columns
 * so teachers can customize and import it back anytime.
 */
export function downloadKaldikPondokExcelTemplate(
  currentEvents: AcademicCalendarEvent[] = []
): void {
  const sampleRows =
    currentEvents.length > 0
      ? currentEvents
      : buildOfficialKaldikPonpes2027Events().slice(0, 6);

  const rows = [
    ['KALDIK PONDOK PESANTREN TRUBUS IMAN (TEMPLATE IMPOR EXCEL)'],
    ['Petunjuk: Isi Tanggal Mulai & Tanggal Selesai format YYYY-MM-DD (misal 2027-03-02). Kolom Lewati KBM isi YA atau TIDAK.'],
    [],
    [
      'No',
      'Tanggal Mulai',
      'Tanggal Selesai',
      'Agenda / Kegiatan Kaldik Pondok',
      'Kategori',
      'Lewati KBM (YA/TIDAK)',
      'Keterangan',
    ],
    ...sampleRows.map((ev, idx) => [
      idx + 1,
      ev.startDate,
      ev.endDate,
      ev.title,
      ev.category === 'libur_nasional'
        ? 'Libur Nasional'
        : ev.category === 'libur_pesantren'
          ? 'Libur Madrasah / Pesantren'
          : ev.category === 'ujian'
            ? 'Pekan Ujian / Evaluasi'
            : 'Agenda Akademik',
      ev.skipInTerusan ? 'YA' : 'TIDAK',
      ev.notes || '',
    ]),
  ];

  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [
    { wch: 5 },
    { wch: 15 },
    { wch: 15 },
    { wch: 46 },
    { wch: 24 },
    { wch: 20 },
    { wch: 34 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Kaldik Pondok');
  XLSX.writeFile(wb, 'Template_Kaldik_Pondok_Trubus_Iman.xlsx');
}

// =============================================================================
// GLOBAL REFERENCE HELPERS (CALENDAR REFERENCE FOR ALL DATA IN THE APPLICATION)
// =============================================================================

export function getKaldikEventsForDate(
  events: AcademicCalendarEvent[] | undefined,
  dateISO: string
): AcademicCalendarEvent[] {
  if (!events || !dateISO) return [];
  return events.filter((ev) => {
    if (!ev.startDate) return false;
    const end = ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
    return dateISO >= ev.startDate && dateISO <= end;
  });
}

export function isKaldikHolidayDate(
  events: AcademicCalendarEvent[] | undefined,
  dateISO: string
): {
  isHoliday: boolean;
  holidayEvents: AcademicCalendarEvent[];
  allEvents: AcademicCalendarEvent[];
} {
  const allEvents = getKaldikEventsForDate(events, dateISO);
  const holidayEvents = allEvents.filter((ev) => ev.skipInTerusan);
  return {
    isHoliday: holidayEvents.length > 0,
    holidayEvents,
    allEvents,
  };
}

export function getKaldikEventsForMonth(
  events: AcademicCalendarEvent[] | undefined,
  year: number,
  monthIndex: number
): AcademicCalendarEvent[] {
  if (!events) return [];
  const monthStart = toIsoDate(year, monthIndex, 1);
  const monthEnd = toIsoDate(year, monthIndex, daysInMonth(year, monthIndex));
  return events
    .filter((ev) => {
      if (!ev.startDate) return false;
      const evEnd = ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      return ev.startDate <= monthEnd && evEnd >= monthStart;
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function getUpcomingKaldikEvents(
  events: AcademicCalendarEvent[] | undefined,
  fromDateISO: string,
  limit = 4
): AcademicCalendarEvent[] {
  if (!events) return [];
  return events
    .filter((ev) => {
      const evEnd = ev.endDate && ev.endDate >= ev.startDate ? ev.endDate : ev.startDate;
      return evEnd >= fromDateISO;
    })
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, limit);
}
