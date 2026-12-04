/**
 * 1-Click Complete Teacher Administration Portfolio Bundle ("Bundel Portofolio Administrasi Guru Lengkap")
 * Generates a single unified multi-section PDF or 8-sheet Excel workbook ready for Pengawas Madrasah / Akreditasi inspection:
 * - Cover & Profil Identitas Guru (with Logo & Foto Diri Guru)
 * - Bagian 1: Jadwal Mengajar & Kegiatan
 * - Bagian 2: Perangkat Ajar (Prota, Promes & Modul Ajar / RPP)
 * - Bagian 3: Kalender Akademik & Hari Libur Madrasah
 * - Bagian 4: Rekapitulasi Kehadiran / Absensi Santri
 * - Bagian 5: Daftar Nilai & Analisis Ketuntasan KKM
 * - Bagian 6: Jurnal Mengajar & Laporan Kinerja Harian
 * - Bagian 7: Labu (Laporan Bulanan Tahun Ajaran)
 * - Bagian 8: Buku Konseling, Adab, Prestasi & Tahfidz Santri
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { AppDatabase } from '../types';
import { createDefaultReportSettings, DAY_NAMES } from '../data/defaultData';
import {
  BULAN_INDONESIA,
  buildEffectiveReportMeta,
  buildTerusanJournalPreviewRows,
  renderConfiguredPdfKop,
  renderPdfSignatureImages,
} from './journalTerusan';
import { HARI_LABU, formatLabuPct, makeLabuMonthKey } from './labuUtils';

function calcAvg(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function exportFullPortfolioBundlePDF(params: {
  db: AppDatabase;
  year: number;
  monthIndex: number;
}): string {
  const { db, year, monthIndex } = params;
  const settings = db.journalSettings || createDefaultReportSettings('landscape');
  const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
  const monthName = BULAN_INDONESIA[monthIndex] || 'Oktober';

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: settings.paperSize === 'f4' ? [215, 330] : 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  const drawSignatureFooter = (startY: number) => {
    let signY = startY + 8;
    if (signY + 34 > pageHeight - 10) {
      doc.addPage();
      signY = 18;
    }
    const lastDay = new Date(year, monthIndex + 1, 0).getDate();
    const hasPengawas = Boolean(settings.includePengawas && meta.pengawasMadrasah);
    const col1X = marginX + 6;
    const col2SignX = hasPengawas ? pageWidth / 2 - 22 : col1X;
    const col3X = pageWidth - marginX - 58;

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${meta.kotaTtd || 'Paser'}, ${lastDay} ${monthName} ${year}`, col3X, signY);
    doc.text('Mengetahui,', col1X, signY + 4);
    doc.text('Kepala Madrasah,', col1X, signY + 8);
    if (hasPengawas) {
      doc.text('Pengawas Madrasah,', col2SignX, signY + 8);
    }
    doc.text('Guru Mata Pelajaran,', col3X, signY + 8);

    renderPdfSignatureImages({
      doc,
      settings,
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
  };

  // =========================================================================
  // HALAMAN 1: SAMPUL PORTOFOLIO & BIODATA LENGKAP GURU (DENGAN FOTO DIRI)
  // =========================================================================
  let y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('BUNDEL PORTOFOLIO ADMINISTRASI GURU LENGKAP', pageWidth / 2, y + 2, {
    align: 'center',
  });
  y += 8;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10.5);
  doc.text(
    `PERIODE : ${monthName.toUpperCase()} ${year} · SEMESTER ${(db.profile.semester || 'Ganjil').toUpperCase()} · TAHUN AJARAN ${db.profile.academicYear || '2026/2027'}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 8;

  // Optional Teacher Profile Photo on Cover Page
  if (db.profile.photoDataUrl && db.profile.photoDataUrl.startsWith('data:image/')) {
    try {
      const fmt = db.profile.photoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(db.profile.photoDataUrl, fmt, pageWidth - marginX - 34, y, 28, 34);
    } catch {
      // Ignore photo decode issues
    }
  }

  autoTable(doc, {
    startY: y,
    head: [['Komponen Identitas Portofolio', 'Data Resmi Guru & Satuan Pendidikan']],
    body: [
      ['Nama Lengkap Guru', meta.namaGuru],
      ['NPK / PEG ID / NIP', `${meta.npk} / ${meta.pegIdGuru}`],
      ['No. Sertifikasi & Pangkat/Gol', `${meta.noSertifikasi} · ${meta.pangkatGol}`],
      ['Pendidikan & Status Guru', `${meta.pendidikan} · ${meta.statusGuru}`],
      ['Mata Pelajaran Utama', db.classes[0]?.subjects?.join(', ') || 'Informatika & PPKn'],
      ['Satuan Pendidikan / Madrasah', meta.namaMadrasah],
      ['Alamat Madrasah', meta.alamatMadrasah],
      ['Kepala Madrasah', `${meta.kepalaMadrasah} (${meta.pegIdKepala || '-'})`],
      ['Pengawas Madrasah', `${meta.pengawasMadrasah || '-'} (${meta.nipPengawas || '-'})`],
      [
        'Isi Bundel Dokumen (11 Bagian Lengkap)',
        '1. Jadwal Mengajar  |  2. Perangkat Ajar (Prota/Promes/RPP)  |  3. Kaldik Pondok  |  4. Rekap Absensi Santri\n5. Daftar Nilai & KKM  |  6. Jurnal Mengajar Bulanan  |  7. Labu (Laporan Bulanan)  |  8. Buku Konseling Santri\n9. Bank Soal & Kisi-Kisi HOTS  |  10. Program Remedial & Pengayaan  |  11. Arsip SK, Surat Tugas & Sertifikat Guru',
      ],
    ],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.3, textColor: [15, 23, 42] },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 62, fontStyle: 'bold', fillColor: [248, 250, 252] } },
    margin: { left: marginX, right: db.profile.photoDataUrl ? marginX + 38 : marginX },
  });

  drawSignatureFooter(
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 60)
  );

  // =========================================================================
  // BAGIAN 1 & 2: JADWAL MENGAJAR & PERANGKAT AJAR (PROTA, PROMES, RPP)
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 1 — JADWAL MENGAJAR & KEGIATAN GURU', pageWidth / 2, y, { align: 'center' });
  y += 5;

  const scheduleRows = [...db.schedules]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
    .map((s, idx) => [
      idx + 1,
      DAY_NAMES[s.dayOfWeek],
      `${s.startTime} - ${s.endTime}`,
      s.type === 'mengajar' ? 'Mengajar KBM' : s.type,
      s.className || '-',
      s.subject || s.type,
      s.notes || '-',
    ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Hari', 'Waktu', 'Jenis', 'Kelas', 'Mata Pelajaran / Kegiatan', 'Keterangan']],
    body: scheduleRows.length ? scheduleRows : [['1', '-', '-', '-', '-', 'Belum ada jadwal', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 1.8 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 8;
  if (y + 35 > pageHeight - 12) {
    doc.addPage();
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 2 — PERANGKAT AJAR (PROTA, PROMES & MODUL AJAR / RPP)', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;

  const perangkatRows = (db.perangkatAjar || []).map((pa, idx) => [
    idx + 1,
    pa.type.toUpperCase(),
    `${pa.className} · ${pa.subject}`,
    `${pa.alokasiJam ?? pa.alokasiJp ?? 2} JP (${pa.pekanKe || '-'})`,
    `${pa.babOrKompetensi}\n• ${pa.topic}`,
    pa.tujuanPembelajaran,
    pa.asesmen,
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Jenis', 'Kelas & Mapel', 'Alokasi', 'Bab & Topik Materi', 'Tujuan Pembelajaran', 'Asesmen']],
    body: perangkatRows.length
      ? perangkatRows
      : [['1', '-', '-', '-', 'Belum ada perangkat ajar.', '-', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  // =========================================================================
  // BAGIAN 3 & 4: KALENDER AKADEMIK & REKAP ABSENSI SANTRI
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 3 — KALDIK PONDOK (KALENDER RUJUKAN AKADEMIK & LIBUR)', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;

  const calRows = (db.academicCalendar || []).map((ev, idx) => [
    idx + 1,
    ev.startDate === ev.endDate ? ev.startDate : `${ev.startDate} s/d ${ev.endDate}`,
    ev.title,
    ev.category,
    ev.skipInTerusan ? 'Libur KBM (Dilewati Terusan)' : 'KBM / Agenda Aktif',
    ev.notes || '-',
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Tanggal', 'Agenda / Hari Libur', 'Kategori', 'Status Terusan', 'Keterangan']],
    body: calRows.length ? calRows : [['1', '-', 'Belum ada agenda kalender akademik.', '-', '-', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.8, cellPadding: 1.8 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30) + 8;
  if (y + 35 > pageHeight - 12) {
    doc.addPage();
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 4 — REKAPITULASI KEHADIRAN / ABSENSI SANTRI PER KELAS', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;

  const attendanceRows = db.students.map((stu, idx) => {
    const cls = db.classes.find((c) => c.id === stu.classId);
    let h = 0;
    let s = 0;
    let i = 0;
    let a = 0;
    db.attendances
      .filter((att) => att.classId === stu.classId)
      .forEach((att) => {
        const st = att.entries?.[stu.id];
        if (st === 'H') h++;
        else if (st === 'S') s++;
        else if (st === 'I') i++;
        else if (st === 'A') a++;
      });
    return [idx + 1, stu.nis || '-', stu.name, cls?.name || '-', stu.gender, h, s, i, a];
  });

  autoTable(doc, {
    startY: y,
    head: [['No', 'NIS', 'Nama Santri', 'Kelas', 'L/P', 'Hadir (H)', 'Sakit (S)', 'Izin (I)', 'Alpa (A)']],
    body: attendanceRows.length ? attendanceRows : [['1', '-', 'Belum ada data santri.', '-', '-', 0, 0, 0, 0]],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.6 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  // =========================================================================
  // BAGIAN 5: DAFTAR NILAI & ANALISIS KETUNTASAN KKM
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 5 — DAFTAR NILAI & ANALISIS KETUNTASAN KKM SANTRI', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;

  const gradeSummaryRows: Array<Array<string | number>> = [];
  db.gradeSheets.forEach((sheet) => {
    const cls = db.classes.find((c) => c.id === sheet.classId);
    const kkm = sheet.kkm ?? 75;
    const stuList = db.students.filter((s) => s.classId === sheet.classId);
    stuList.forEach((stu) => {
      const tAvg = calcAvg(sheet.taskColumns.map((c) => sheet.taskScores[stu.id]?.[c.id] ?? null));
      const pAvg = calcAvg(sheet.dailyColumns.map((c) => sheet.dailyScores[stu.id]?.[c.id] ?? null));
      const ex = sheet.examScores[stu.id] || { uts: null, uas: null };
      const finalAvg = calcAvg([tAvg, pAvg, ex.uts, ex.uas]);
      const status =
        finalAvg === null
          ? 'Belum Lengkap'
          : finalAvg >= 90
            ? 'Tuntas · Pengayaan'
            : finalAvg >= kkm
              ? 'Tuntas KKM'
              : 'Perlu Remedial';
      gradeSummaryRows.push([
        gradeSummaryRows.length + 1,
        cls?.name || '-',
        sheet.subject,
        stu.name,
        kkm,
        tAvg === null ? '-' : tAvg.toFixed(1),
        pAvg === null ? '-' : pAvg.toFixed(1),
        ex.uts ?? '-',
        ex.uas ?? '-',
        finalAvg === null ? '-' : finalAvg.toFixed(1),
        status,
      ]);
    });
  });

  autoTable(doc, {
    startY: y,
    head: [
      [
        'No',
        'Kelas',
        'Mata Pelajaran',
        'Nama Santri',
        'KKM',
        'Rata Tugas',
        'Rata PH',
        'UTS',
        'UAS',
        'Nilai Akhir',
        'Status Ketuntasan',
      ],
    ],
    body: gradeSummaryRows.length
      ? gradeSummaryRows
      : [['1', '-', '-', 'Belum ada data nilai.', 75, '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.7 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  // =========================================================================
  // BAGIAN 6: JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(
    `BAGIAN 6 — JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN (${monthName.toUpperCase()} ${year})`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 5;

  const previewRows = buildTerusanJournalPreviewRows({
    year,
    monthIndex,
    journals: db.journals,
    attendances: db.attendances,
  });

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
    body: previewRows.length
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
      : [['', '', '', '', '', '', '', '', `Belum ada catatan jurnal pada ${monthName} ${year}.`, '', '', '', '', '', '']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.5 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    margin: { left: marginX, right: marginX },
  });

  // =========================================================================
  // BAGIAN 7: LABU (LAPORAN BULANAN TAHUN AJARAN)
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(
    `BAGIAN 7 — LABU / LAPORAN BULANAN (${monthName.toUpperCase()} ${year})`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 5;

  const labuEntries = (db.labuEntries || [])
    .filter((e) => e.year === year && e.monthIndex === monthIndex)
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));
  const mKey = makeLabuMonthKey(year, monthIndex);
  const labuExtra = db.labuMonthlyExtras?.[mKey] || {
    monthKey: mKey,
    tahunAjaran: db.profile.academicYear || `${year}/${year + 1}`,
    tugasTambahanLabel: '-',
    tugasTambahanJam: 0,
  };
  const totalLabuJam =
    (labuExtra.tugasTambahanJam || 0) +
    labuEntries.reduce((acc, item) => acc + (Number(item.jumlahJam) || 0), 0);

  const labuBody = labuEntries.map((item, idx) => {
    const prevDow = idx > 0 ? labuEntries[idx - 1].dayOfWeek : null;
    const guruDenom = Math.max(1, (Number(item.jumlahJam) || 1) * 4);
    const siswaDenom = Math.max(1, item.muridTotal || item.muridL + item.muridP);
    return [
      item.dayOfWeek !== prevDow ? HARI_LABU[item.dayOfWeek] : '',
      item.jumlahJam,
      item.jamKe,
      item.className,
      item.muridL,
      item.muridP,
      item.muridTotal,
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
    ];
  });

  labuBody.push([
    'Tugas Tambahan',
    labuExtra.tugasTambahanJam || labuExtra.tugasTambahanLabel || '-',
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
    labuExtra.tugasTambahanLabel !== '-' ? labuExtra.tugasTambahanLabel : '',
  ]);
  labuBody.push(['Jumlah', totalLabuJam, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);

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
    body: labuBody,
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 6.8, cellPadding: 1.3, halign: 'center' },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    margin: { left: marginX, right: marginX },
  });

  // =========================================================================
  // BAGIAN 8: BUKU KONSELING, ADAB, PRESTASI & TAHFIDZ SANTRI
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 8 — BUKU KONSELING, CATATAN ADAB, PRESTASI & TAHFIDZ SANTRI', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;

  const cnsRows = (db.counselingRecords || []).map((r, idx) => [
    idx + 1,
    r.date,
    r.studentName,
    r.className,
    r.category.toUpperCase(),
    r.points > 0 ? `+${r.points}` : String(r.points),
    `${r.title}\n${r.description}`,
    r.followUp || '-',
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Tanggal', 'Nama Santri', 'Kelas', 'Kategori', 'Poin', 'Uraian Prestasi / Pembinaan', 'Tindak Lanjut']],
    body: cnsRows.length ? cnsRows : [['1', '-', '-', '-', '-', '0', 'Belum ada catatan buku konseling.', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  // =========================================================================
  // BAGIAN 9, 10 & 11: BANK SOAL HOTS, REMEDIAL/PENGAYAAN & ARSIP SK GURU
  // =========================================================================
  doc.addPage();
  y = renderConfiguredPdfKop({ doc, settings, branding: db.branding });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAGIAN 9 — KISI-KISI & BANK SOAL UJIAN (UH / PTS / PAS · LEVEL KOGNITIF HOTS)', pageWidth / 2, y, {
    align: 'center',
  });
  y += 5;

  const qbRows = (db.questionBank || []).map((q, idx) => [
    idx + 1,
    `${q.examType} · No.${q.questionNumber}`,
    `${q.className} · ${q.subject}`,
    `${q.babOrKompetensi} — ${q.topic}`,
    q.indicator,
    q.cognitiveLevel,
    q.questionForm === 'Pilihan Ganda' ? 'PG' : q.questionForm,
    q.answerKey,
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Ujian & No', 'Kelas & Mapel', 'CP / Materi Pokok', 'Indikator Soal', 'Level', 'Bentuk', 'Kunci']],
    body: qbRows.length ? qbRows : [['1', '-', '-', '-', 'Belum ada butir kisi-kisi & bank soal.', '-', '-', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.3, cellPadding: 1.6 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 25) + 7;
  if (y + 35 > pageHeight - 12) {
    doc.addPage();
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('BAGIAN 10 & 11 — PROGRAM TINDAK LANJUT REMEDIAL/PENGAYAAN & ARSIP SK / SERTIFIKAT GURU', pageWidth / 2, y, {
    align: 'center',
  });
  y += 4;

  const remRows = (db.remedialRecords || []).map((r, idx) => [
    idx + 1,
    r.date,
    r.programType.toUpperCase(),
    `${r.studentName} (${r.className})`,
    `${r.subject} · ${r.assessmentName}`,
    r.followUpMethod,
    `Awal: ${r.initialScore} -> Akhir: ${r.finalScore} (KKM ${r.kkm})`,
    r.status === 'Tuntas' ? 'TUNTAS' : 'PROSES',
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Tanggal', 'Program', 'Santri & Kelas', 'Mapel & Materi', 'Metode', 'Capaian Nilai', 'Status']],
    body: remRows.length ? remRows : [['1', '-', '-', '-', 'Belum ada program remedial/pengayaan.', '-', '-', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.2, cellPadding: 1.5 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 22) + 6;
  if (y + 35 > pageHeight - 12) {
    doc.addPage();
    y = 16;
  }

  const arcRows = (db.teacherArchives || []).map((a, idx) => [
    idx + 1,
    a.category.toUpperCase(),
    a.title,
    a.documentNumber,
    a.issueDate,
    a.issuedBy,
    `${a.academicYear} (${a.semester})`,
  ]);

  autoTable(doc, {
    startY: y,
    head: [['No', 'Kategori Arsip', 'Judul SK / Sertifikat', 'Nomor Surat', 'Tanggal', 'Penerbit', 'Periode']],
    body: arcRows.length ? arcRows : [['1', '-', 'Belum ada dokumen SK/Sertifikat.', '-', '-', '-', '-']],
    theme: 'grid',
    styles: { font: 'helvetica', fontSize: 7.2, cellPadding: 1.5 },
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontStyle: 'bold' },
    margin: { left: marginX, right: marginX },
  });

  drawSignatureFooter(
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 30)
  );

  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `Portofolio_Lengkap_${shortTeacher || 'Guru'}_${year}_${monthName}.pdf`;
  doc.save(filename);
  return filename;
}

export function exportFullPortfolioBundleExcel(params: {
  db: AppDatabase;
  year: number;
  monthIndex: number;
}): string {
  const { db, year, monthIndex } = params;
  const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
  const monthName = BULAN_INDONESIA[monthIndex] || 'Oktober';
  const wb = XLSX.utils.book_new();

  // Sheet 1: Profil & Identitas
  const wsProfil = XLSX.utils.aoa_to_sheet([
    ['PORTOFOLIO ADMINISTRASI GURU LENGKAP — PONDOK PESANTREN TRUBUS IMAN'],
    [`Periode: ${monthName} ${year} | Tahun Ajaran: ${db.profile.academicYear} (${db.profile.semester})`],
    [],
    ['Komponen', 'Keterangan'],
    ['Nama Guru', meta.namaGuru],
    ['NPK / PEG ID', `${meta.npk} / ${meta.pegIdGuru}`],
    ['No. Sertifikasi', meta.noSertifikasi],
    ['Pangkat / Golongan', meta.pangkatGol],
    ['Pendidikan', meta.pendidikan],
    ['Status Guru', meta.statusGuru],
    ['Nama Madrasah', meta.namaMadrasah],
    ['Alamat Madrasah', meta.alamatMadrasah],
    ['Kepala Madrasah', `${meta.kepalaMadrasah} (${meta.pegIdKepala})`],
    ['Pengawas Madrasah', `${meta.pengawasMadrasah} (${meta.nipPengawas})`],
  ]);
  XLSX.utils.book_append_sheet(wb, wsProfil, '1_Profil_Guru');

  // Sheet 2: Jadwal Mengajar
  const wsJadwal = XLSX.utils.aoa_to_sheet([
    ['JADWAL MENGAJAR & KEGIATAN GURU'],
    [],
    ['No', 'Hari', 'Jam Mulai', 'Jam Selesai', 'Jenis', 'Kelas', 'Mata Pelajaran / Kegiatan', 'Catatan'],
    ...db.schedules.map((s, idx) => [
      idx + 1,
      DAY_NAMES[s.dayOfWeek],
      s.startTime,
      s.endTime,
      s.type,
      s.className || '-',
      s.subject || s.type,
      s.notes || '-',
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsJadwal, '2_Jadwal_Mengajar');

  // Sheet 3: Perangkat Ajar
  const wsPerangkat = XLSX.utils.aoa_to_sheet([
    ['PERANGKAT AJAR (PROTA, PROMES & MODUL AJAR / RPP)'],
    [],
    ['No', 'Jenis', 'Kelas', 'Mata Pelajaran', 'Alokasi JP', 'Pekan', 'Bab / CP', 'Topik Materi', 'Tujuan Pembelajaran', 'Langkah Kegiatan', 'Asesmen'],
    ...(db.perangkatAjar || []).map((pa, idx) => [
      idx + 1,
      pa.type.toUpperCase(),
      pa.className,
      pa.subject,
      pa.alokasiJam ?? pa.alokasiJp ?? 2,
      pa.pekanKe || '-',
      pa.babOrKompetensi,
      pa.topic,
      pa.tujuanPembelajaran,
      pa.langkahKegiatan,
      pa.asesmen,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsPerangkat, '3_Perangkat_Ajar');

  // Sheet 4: Kalender Akademik
  const wsKalender = XLSX.utils.aoa_to_sheet([
    ['KALENDER AKADEMIK & HARI LIBUR MADRASAH'],
    [],
    ['No', 'Tanggal Mulai', 'Tanggal Selesai', 'Agenda / Hari Libur', 'Kategori', 'Lewati di Terusan', 'Keterangan'],
    ...(db.academicCalendar || []).map((ev, idx) => [
      idx + 1,
      ev.startDate,
      ev.endDate,
      ev.title,
      ev.category,
      ev.skipInTerusan ? 'YA' : 'TIDAK',
      ev.notes || '',
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsKalender, '4_Kalender_Akademik');

  // Sheet 5: Rekap Absensi Santri
  const wsAbsensi = XLSX.utils.aoa_to_sheet([
    ['REKAPITULASI KEHADIRAN / ABSENSI SANTRI'],
    [],
    ['No', 'NIS', 'Nama Santri', 'Kelas', 'L/P', 'Hadir (H)', 'Sakit (S)', 'Izin (I)', 'Alpa (A)'],
    ...db.students.map((stu, idx) => {
      const cls = db.classes.find((c) => c.id === stu.classId);
      let h = 0;
      let s = 0;
      let i = 0;
      let a = 0;
      db.attendances
        .filter((att) => att.classId === stu.classId)
        .forEach((att) => {
          const st = att.entries?.[stu.id];
          if (st === 'H') h++;
          else if (st === 'S') s++;
          else if (st === 'I') i++;
          else if (st === 'A') a++;
        });
      return [idx + 1, stu.nis || '-', stu.name, cls?.name || '-', stu.gender, h, s, i, a];
    }),
  ]);
  XLSX.utils.book_append_sheet(wb, wsAbsensi, '5_Rekap_Absensi');

  // Sheet 6: Daftar Nilai & KKM
  const nilaiRows: Array<Array<string | number>> = [];
  db.gradeSheets.forEach((sheet) => {
    const cls = db.classes.find((c) => c.id === sheet.classId);
    const kkm = sheet.kkm ?? 75;
    db.students
      .filter((s) => s.classId === sheet.classId)
      .forEach((stu) => {
        const tAvg = calcAvg(sheet.taskColumns.map((c) => sheet.taskScores[stu.id]?.[c.id] ?? null));
        const pAvg = calcAvg(sheet.dailyColumns.map((c) => sheet.dailyScores[stu.id]?.[c.id] ?? null));
        const ex = sheet.examScores[stu.id] || { uts: null, uas: null };
        const finalAvg = calcAvg([tAvg, pAvg, ex.uts, ex.uas]);
        nilaiRows.push([
          nilaiRows.length + 1,
          cls?.name || '-',
          sheet.subject,
          stu.name,
          kkm,
          tAvg === null ? '-' : Number(tAvg.toFixed(1)),
          pAvg === null ? '-' : Number(pAvg.toFixed(1)),
          ex.uts ?? '-',
          ex.uas ?? '-',
          finalAvg === null ? '-' : Number(finalAvg.toFixed(1)),
          finalAvg === null ? 'Belum Lengkap' : finalAvg >= kkm ? 'Tuntas' : 'Perlu Remedial',
        ]);
      });
  });
  const wsNilai = XLSX.utils.aoa_to_sheet([
    ['DAFTAR NILAI & ANALISIS KETUNTASAN KKM'],
    [],
    ['No', 'Kelas', 'Mata Pelajaran', 'Nama Santri', 'KKM', 'Rata Tugas', 'Rata PH', 'UTS', 'UAS', 'Nilai Akhir', 'Status'],
    ...nilaiRows,
  ]);
  XLSX.utils.book_append_sheet(wb, wsNilai, '6_Nilai_KKM');

  // Sheet 7: Jurnal Mengajar Bulanan
  const previewRows = buildTerusanJournalPreviewRows({
    year,
    monthIndex,
    journals: db.journals,
    attendances: db.attendances,
  });
  const wsJurnal = XLSX.utils.aoa_to_sheet([
    [`JURNAL MENGAJAR DAN LAPORAN KINERJA HARIAN (${monthName.toUpperCase()} ${year})`],
    [],
    ['No', 'Hari', 'Tgl', 'Bulan', 'Tahun', 'Jam Ke-', 'Kelas', 'Mata Pelajaran', 'Kegiatan / Materi', 'Hasil', 'Vol', 'S', 'I', 'A', 'Ket'],
    ...previewRows.map((r) => [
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
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsJurnal, '7_Jurnal_Mengajar');

  // Sheet 8: Buku Konseling
  const wsKonseling = XLSX.utils.aoa_to_sheet([
    ['BUKU KONSELING, CATATAN ADAB, PRESTASI & TAHFIDZ SANTRI'],
    [],
    ['No', 'Tanggal', 'Nama Santri', 'Kelas', 'Kategori', 'Poin', 'Judul', 'Uraian', 'Tindak Lanjut'],
    ...(db.counselingRecords || []).map((r, idx) => [
      idx + 1,
      r.date,
      r.studentName,
      r.className,
      r.category,
      r.points,
      r.title,
      r.description,
      r.followUp,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsKonseling, '8_Buku_Konseling');

  // Sheet 9: Bank Soal & Kisi-Kisi HOTS
  const wsBankSoal = XLSX.utils.aoa_to_sheet([
    ['KISI-KISI & BANK SOAL UJIAN (UH / PTS / PAS - LEVEL KOGNITIF C1-C6 HOTS)'],
    [],
    ['No', 'Ujian', 'No Soal', 'Kelas', 'Mata Pelajaran', 'CP / Materi Pokok', 'Indikator Soal', 'Level Kognitif', 'Bentuk', 'Butir Soal', 'Kunci Jawaban', 'Bobot'],
    ...(db.questionBank || []).map((q, idx) => [
      idx + 1,
      q.examType,
      q.questionNumber,
      q.className,
      q.subject,
      `${q.babOrKompetensi} — ${q.topic}`,
      q.indicator,
      q.cognitiveLevel,
      q.questionForm,
      q.questionText,
      q.answerKey,
      q.scoreWeight,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsBankSoal, '9_Bank_Soal_HOTS');

  // Sheet 10: Program Remedial & Pengayaan
  const wsRemedial = XLSX.utils.aoa_to_sheet([
    ['PROGRAM TINDAK LANJUT PENILAIAN (REMEDIAL & PENGAYAAN)'],
    [],
    ['No', 'Tanggal', 'Program', 'Nama Santri', 'Kelas', 'Mata Pelajaran', 'Penilaian', 'Metode Tindak Lanjut', 'KKM', 'Nilai Awal', 'Nilai Akhir', 'Status', 'Catatan'],
    ...(db.remedialRecords || []).map((r, idx) => [
      idx + 1,
      r.date,
      r.programType,
      r.studentName,
      r.className,
      r.subject,
      r.assessmentName,
      r.followUpMethod,
      r.kkm,
      r.initialScore,
      r.finalScore,
      r.status,
      r.notes,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsRemedial, '10_Remedial_Pengayaan');

  // Sheet 11: Arsip SK & Sertifikat Guru
  const wsArsip = XLSX.utils.aoa_to_sheet([
    ['DAFTAR ARSIP SK MENGAJAR, SURAT TUGAS & SERTIFIKAT GURU'],
    [],
    ['No', 'Kategori', 'Judul Dokumen', 'Nomor Surat / Sertifikat', 'Tanggal Terbit', 'Penerbit / Pejabat', 'Tahun Ajaran', 'Semester', 'Catatan'],
    ...(db.teacherArchives || []).map((a, idx) => [
      idx + 1,
      a.category,
      a.title,
      a.documentNumber,
      a.issueDate,
      a.issuedBy,
      a.academicYear,
      a.semester,
      a.notes,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, wsArsip, '11_Arsip_SK_Guru');

  const shortTeacher = (meta.namaGuru || 'Guru')
    .split(',')[0]
    .trim()
    .split(/\s+/)[0]
    .replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `Portofolio_Lengkap_${shortTeacher || 'Guru'}_${year}_${monthName}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}
