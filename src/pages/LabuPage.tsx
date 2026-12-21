import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Info,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  ClassRoom,
  DayOfWeek,
  JournalReportMeta,
  LabuEntry,
  LabuMonthlyExtra,
  ReportPageSettings,
} from '../types';
import { DEFAULT_SUBJECTS, createDefaultReportSettings } from '../data/defaultData';
import { BULAN_INDONESIA, buildEffectiveReportMeta } from '../utils/journalTerusan';
import {
  HARI_LABU,
  exportLabuExcel,
  exportLabuPDF,
  formatLabuPct,
  getAvailableLabuMonths,
  makeLabuMonthKey,
  parseJamRangeDuration,
  syncLabuFromAppData,
} from '../utils/labuUtils';
import { LabuTerusanModal } from '../components/LabuTerusanModal';
import { ReportFormatSettingsModal } from '../components/ReportFormatSettingsModal';
import { TerusanInfoModal } from '../components/TerusanInfoModal';
import { getKaldikEventsForMonth } from '../utils/kaldikPondok';

interface LabuPageProps {
  db: AppDatabase;
  onUpdateLabuEntries: (next: LabuEntry[]) => void;
  onUpdateLabuExtra: (monthKey: string, nextExtra: LabuMonthlyExtra) => void;
  onSaveImportedLabu: (params: {
    nextEntries: LabuEntry[];
    nextExtras: Record<string, LabuMonthlyExtra>;
    nextClasses: ClassRoom[];
    nextMeta: JournalReportMeta;
    nextKopLines?: string[];
  }) => void;
  onApplyLabuTerusan: (params: {
    mergedEntries: LabuEntry[];
    mergedExtras: Record<string, LabuMonthlyExtra>;
  }) => void;
  onUpdateReportMeta: (nextMeta: JournalReportMeta) => void;
  onUpdateLabuSettings: (next: ReportPageSettings) => void;
}

export const LabuPage: React.FC<LabuPageProps> = ({
  db,
  onUpdateLabuEntries,
  onUpdateLabuExtra,
  onSaveImportedLabu,
  onApplyLabuTerusan,
  onUpdateReportMeta,
  onUpdateLabuSettings,
}) => {
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modals
  const [terusanModalOpen, setTerusanModalOpen] = useState(false);
  const [terusanTab, setTerusanTab] = useState<'terusan' | 'import' | 'identitas' | 'info'>('terusan');
  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [formatInitialTab, setFormatInitialTab] = useState<'settings' | 'preview'>('settings');
  const [infoModalOpen, setInfoModalOpen] = useState(false);

  // Add/Edit Row Modal
  const [rowModalOpen, setRowModalOpen] = useState(false);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [dayOfWeek, setDayOfWeek] = useState<DayOfWeek>(1);
  const [jamKe, setJamKe] = useState('1-2');
  const [jumlahJam, setJumlahJam] = useState<number>(2);
  const [classId, setClassId] = useState<string>(db.classes[0]?.id || '');
  const [className, setClassName] = useState<string>(db.classes[0]?.name || 'Kelas 7A');
  const [subject, setSubject] = useState<string>(db.classes[0]?.subjects[0] || 'Informatika');
  const [muridL, setMuridL] = useState<number>(0);
  const [muridP, setMuridP] = useState<number>(0);
  const [guruSakit, setGuruSakit] = useState<number>(0);
  const [guruIzin, setGuruIzin] = useState<number>(0);
  const [guruAlpa, setGuruAlpa] = useState<number>(0);
  const [siswaSakit, setSiswaSakit] = useState<number>(0);
  const [siswaIzin, setSiswaIzin] = useState<number>(0);
  const [siswaAlpa, setSiswaAlpa] = useState<number>(0);

  const monthKey = makeLabuMonthKey(viewYear, viewMonth);
  const currentExtra: LabuMonthlyExtra = db.labuMonthlyExtras?.[monthKey] || {
    monthKey,
    tahunAjaran: db.profile.academicYear || `${viewYear}/${viewYear + 1}`,
    tugasTambahanLabel: '-',
    tugasTambahanJam: 0,
  };

  const monthEntries = useMemo(() => {
    return (db.labuEntries || [])
      .filter((e) => e.year === viewYear && e.monthIndex === viewMonth)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.jamKe.localeCompare(b.jamKe));
  }, [db.labuEntries, viewYear, viewMonth]);

  const availableMonths = useMemo(
    () => getAvailableLabuMonths(db.labuEntries || []),
    [db.labuEntries]
  );

  const effectiveMeta = useMemo(
    () => buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding),
    [db.journalReportMeta, db.profile, db.branding]
  );

  const effectiveSettings = useMemo(
    () => db.labuSettings || createDefaultReportSettings('landscape'),
    [db.labuSettings]
  );

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth());
    setFeedback(null);
  };

  const stats = useMemo(() => {
    const jamWajib = monthEntries.reduce((acc, r) => acc + (Number(r.jumlahJam) || 0), 0);
    const totalJam = jamWajib + (Number(currentExtra.tugasTambahanJam) || 0);
    const totalSiswaAbsen = monthEntries.reduce(
      (acc, r) => acc + r.siswaSakit + r.siswaIzin + r.siswaAlpa,
      0
    );
    const totalGuruAbsen = monthEntries.reduce(
      (acc, r) => acc + r.guruSakit + r.guruIzin + r.guruAlpa,
      0
    );
    return { jamWajib, totalJam, totalSiswaAbsen, totalGuruAbsen };
  }, [monthEntries, currentExtra.tugasTambahanJam]);

  const handleSyncFromApp = () => {
    const synced = syncLabuFromAppData({
      year: viewYear,
      monthIndex: viewMonth,
      journals: db.journals,
      schedules: db.schedules,
      classes: db.classes,
      students: db.students,
      attendances: db.attendances,
    });
    if (synced.length === 0) {
      setFeedback(
        `Belum ada jadwal mengajar atau jurnal Di Kelas untuk disinkronkan pada ${BULAN_INDONESIA[viewMonth]} ${viewYear}.`
      );
      return;
    }

    const others = (db.labuEntries || []).filter(
      (e) => !(e.year === viewYear && e.monthIndex === viewMonth)
    );
    onUpdateLabuEntries([...others, ...synced]);
    setFeedback(
      `Sinkronisasi berhasil: ${synced.length} baris wajib mengajar, jumlah santri L/P, dan absensi S/I/A pada ${BULAN_INDONESIA[viewMonth]} ${viewYear} telah diperbarui.`
    );
  };

  const fillClassCounts = (selectedClsId: string, selectedSubj: string) => {
    const cls = db.classes.find((c) => c.id === selectedClsId);
    if (!cls) return;
    setClassName(cls.name);
    const members = db.students.filter((s) => s.classId === cls.id);
    setMuridL(members.filter((s) => s.gender === 'L').length);
    setMuridP(members.filter((s) => s.gender === 'P').length);

    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    const subjLower = selectedSubj.toLowerCase().trim();
    let s = 0;
    let i = 0;
    let a = 0;
    db.attendances
      .filter(
        (att) =>
          att.date.startsWith(prefix) &&
          att.classId === cls.id &&
          (att.subject.toLowerCase().trim() === subjLower ||
            att.subject.toLowerCase().trim() === 'harian')
      )
      .forEach((rec) => {
        Object.values(rec.entries || {}).forEach((st) => {
          if (st === 'S') s++;
          else if (st === 'I') i++;
          else if (st === 'A') a++;
        });
      });
    setSiswaSakit(s);
    setSiswaIzin(i);
    setSiswaAlpa(a);
  };

  const openNewRow = () => {
    setEditingRowId(null);
    const defaultCls = db.classes[0];
    const defaultSubj = defaultCls?.subjects[0] || 'Informatika';
    setDayOfWeek(1);
    setJamKe('1-2');
    setJumlahJam(2);
    setClassId(defaultCls?.id || '');
    setClassName(defaultCls?.name || 'VII B');
    setSubject(defaultSubj);
    setGuruSakit(0);
    setGuruIzin(0);
    setGuruAlpa(0);
    if (defaultCls) {
      fillClassCounts(defaultCls.id, defaultSubj);
    } else {
      setMuridL(0);
      setMuridP(0);
      setSiswaSakit(0);
      setSiswaIzin(0);
      setSiswaAlpa(0);
    }
    setRowModalOpen(true);
  };

  const openEditRow = (entry: LabuEntry) => {
    setEditingRowId(entry.id);
    setDayOfWeek(entry.dayOfWeek);
    setJamKe(entry.jamKe);
    setJumlahJam(entry.jumlahJam);
    setClassId(entry.classId || '');
    setClassName(entry.className);
    setSubject(entry.subject);
    setMuridL(entry.muridL);
    setMuridP(entry.muridP);
    setGuruSakit(entry.guruSakit);
    setGuruIzin(entry.guruIzin);
    setGuruAlpa(entry.guruAlpa);
    setSiswaSakit(entry.siswaSakit);
    setSiswaIzin(entry.siswaIzin);
    setSiswaAlpa(entry.siswaAlpa);
    setRowModalOpen(true);
  };

  const handleSaveRow = (e: React.FormEvent) => {
    e.preventDefault();
    const totalMurid = Math.max(0, muridL) + Math.max(0, muridP);
    const payload: LabuEntry = {
      id: editingRowId || `labu_man_${Date.now()}`,
      year: viewYear,
      monthIndex: viewMonth,
      dayOfWeek,
      jumlahJam: Math.max(1, Number(jumlahJam) || parseJamRangeDuration(jamKe)),
      jamKe: jamKe.trim() || '1-2',
      classId: classId || undefined,
      className: className.trim() || 'Kelas',
      subject: subject.trim() || 'Mata Pelajaran',
      muridL: Math.max(0, muridL),
      muridP: Math.max(0, muridP),
      muridTotal: totalMurid,
      guruSakit: Math.max(0, guruSakit),
      guruIzin: Math.max(0, guruIzin),
      guruAlpa: Math.max(0, guruAlpa),
      siswaSakit: Math.max(0, siswaSakit),
      siswaIzin: Math.max(0, siswaIzin),
      siswaAlpa: Math.max(0, siswaAlpa),
      sourceBatch: 'manual',
    };

    const existing = db.labuEntries || [];
    const updated = editingRowId
      ? existing.map((item) => (item.id === editingRowId ? payload : item))
      : [...existing, payload];
    onUpdateLabuEntries(updated);
    setRowModalOpen(false);
    setFeedback(editingRowId ? 'Baris Labu berhasil diperbarui.' : 'Baris Labu baru ditambahkan.');
  };

  const handleDeleteRow = (id: string) => {
    onUpdateLabuEntries((db.labuEntries || []).filter((e) => e.id !== id));
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Labu (Laporan Bulanan)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Tersinkron otomatis dengan Jurnal Mengajar, Data Siswa &amp; Absensi · Format resmi LABU MIFTAH, impor/ekspor PDF &amp; Excel, serta Terusan otomatis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFormatInitialTab('settings');
              setFormatModalOpen(true);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-300" />
            Pengaturan
          </button>
          <button
            type="button"
            onClick={() => {
              setFormatInitialTab('preview');
              setFormatModalOpen(true);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-emerald-700 bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>
          <button
            type="button"
            onClick={() => {
              const fname = exportLabuPDF({
                year: viewYear,
                monthIndex: viewMonth,
                entries: db.labuEntries || [],
                extra: currentExtra,
                meta: effectiveMeta,
                settings: effectiveSettings,
                branding: db.branding,
              });
              setFeedback(`File PDF ${fname} berhasil diunduh.`);
            }}
            className="min-h-[38px] px-3 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => {
              const fname = exportLabuExcel({
                year: viewYear,
                monthIndex: viewMonth,
                entries: db.labuEntries || [],
                extra: currentExtra,
                meta: effectiveMeta,
                settings: effectiveSettings,
              });
              setFeedback(`File Excel ${fname} berhasil diunduh.`);
            }}
            className="min-h-[38px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
        </div>
      </div>

      {/* Month Navigator & Action Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 flex items-center justify-center text-slate-600 dark:text-slate-300"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-4 py-2 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-sm font-bold text-slate-900 dark:text-slate-100 min-w-[165px] text-center">
            {BULAN_INDONESIA[viewMonth]} {viewYear}
          </div>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 flex items-center justify-center text-slate-600 dark:text-slate-300"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncFromApp}
            className="min-h-[40px] px-3.5 rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/50 glass:bg-sky-50/65 hover:bg-sky-100 text-xs font-semibold text-sky-900 dark:text-sky-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Sinkron Jadwal &amp; Absensi
          </button>
          <button
            type="button"
            onClick={() => {
              setTerusanTab('import');
              setTerusanModalOpen(true);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-300" />
            Impor Excel/CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setTerusanTab('terusan');
              setTerusanModalOpen(true);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 hover:bg-amber-100 dark:hover:bg-amber-900/70 text-xs font-bold text-amber-950 dark:text-amber-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
            Terusan Otomatis
          </button>
          <button
            type="button"
            onClick={() => setInfoModalOpen(true)}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Info className="w-3.5 h-3.5 text-emerald-800 dark:text-emerald-300" />
            Info Teknis
          </button>
          <button
            type="button"
            onClick={openNewRow}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Baris
          </button>
        </div>
      </div>

      {(() => {
        const monthKaldik = getKaldikEventsForMonth(db.academicCalendar, viewYear, viewMonth);
        if (monthKaldik.length === 0) return null;
        return (
          <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/45 glass:bg-emerald-50/55 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-2.5 text-xs text-emerald-950 dark:text-emerald-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold">
                Rujukan Kaldik Pondok ({BULAN_INDONESIA[viewMonth]} {viewYear}):{' '}
              </span>
              <span>
                {monthKaldik.slice(0, 3).map((e) => e.title).join(' · ')}
                {monthKaldik.length > 3 ? ` (+${monthKaldik.length - 3} agenda lain)` : ''}
              </span>
            </div>
            <span className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
              {monthKaldik.filter((e) => e.skipInTerusan).length} agenda libur KBM
            </span>
          </div>
        );
      })()}

      {feedback && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 flex items-center justify-between gap-2 text-xs text-emerald-950 dark:text-emerald-100 font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-100 font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Summary KPI + Editable Monthly Extra (TA & Tugas Tambahan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Wajib Mengajar</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 font-mono mt-1">{stats.jamWajib} JP</p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total (+ Tugas)</p>
            <p className="text-xl font-bold text-emerald-800 dark:text-emerald-300 font-mono mt-1">{stats.totalJam} JP</p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Absen Guru (S/I/A)</p>
            <p className="text-xl font-bold text-slate-900 dark:text-slate-100 font-mono mt-1">{stats.totalGuruAbsen}</p>
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Absen Siswa (S/I/A)</p>
            <p className="text-xl font-bold text-amber-700 dark:text-amber-400 font-mono mt-1">{stats.totalSiswaAbsen}</p>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-4 grid grid-cols-3 gap-2.5 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Tahun Ajaran
            </label>
            <input
              type="text"
              value={currentExtra.tahunAjaran}
              onChange={(e) =>
                onUpdateLabuExtra(monthKey, { ...currentExtra, tahunAjaran: e.target.value })
              }
              className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Tugas Tambahan
            </label>
            <input
              type="text"
              value={currentExtra.tugasTambahanLabel}
              onChange={(e) =>
                onUpdateLabuExtra(monthKey, {
                  ...currentExtra,
                  tugasTambahanLabel: e.target.value,
                  tugasTambahanAutoSynced: false,
                })
              }
              placeholder="- / Wali Kelas"
              className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
              Jam Tugas
            </label>
            <input
              type="number"
              min={0}
              value={currentExtra.tugasTambahanJam}
              onChange={(e) =>
                onUpdateLabuExtra(monthKey, {
                  ...currentExtra,
                  tugasTambahanJam: Math.max(0, Number(e.target.value) || 0),
                  tugasTambahanAutoSynced: false,
                })
              }
              className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* Empty month smart prompt */}
      {monthEntries.length === 0 && (
        <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
              Data Labu {BULAN_INDONESIA[viewMonth]} {viewYear} belum terisi
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
              {availableMonths.length > 0
                ? `Lanjutkan otomatis dari ${availableMonths[0].label} menggunakan Terusan, atau sinkronkan langsung dari Jadwal & Absensi.`
                : 'Anda dapat mengimpor file Excel LABU MIFTAH, atau klik Sinkron Jadwal & Absensi untuk mengisi otomatis.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSyncFromApp}
              className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-amber-300 dark:border-amber-700/80 text-amber-950 dark:text-amber-100 text-xs font-semibold"
            >
              Sinkron Jadwal &amp; Absensi
            </button>
            <button
              type="button"
              onClick={() => {
                setTerusanTab(availableMonths.length > 0 ? 'terusan' : 'import');
                setTerusanModalOpen(true);
              }}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {availableMonths.length > 0 ? 'Buat Terusan Bulan Ini' : 'Impor Excel Labu'}
            </button>
          </div>
        </div>
      )}

      {/* Official 22-column Labu Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[11px]">
            <thead>
              <tr className="bg-emerald-900 text-white text-center">
                <th colSpan={4} className="border border-emerald-700 px-2 py-2 font-bold">
                  WAJIB MENGAJAR TIAP MINGGU
                </th>
                <th colSpan={3} className="border border-emerald-700 px-2 py-2 font-bold">
                  JUMLAH MURID
                </th>
                <th colSpan={6} className="border border-emerald-700 px-2 py-2 font-bold">
                  PRESENTASI GURU
                </th>
                <th colSpan={6} className="border border-emerald-700 px-2 py-2 font-bold">
                  PRESENTASI SISWA
                </th>
                <th rowSpan={3} className="border border-emerald-700 px-2 py-2 font-bold min-w-[140px]">
                  KET
                </th>
                <th rowSpan={3} className="border border-emerald-700 px-2 py-2 font-bold">
                  Aksi
                </th>
              </tr>
              <tr className="bg-emerald-800 text-white text-center">
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">HARI</th>
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">JAM</th>
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">JAM KE-</th>
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">KELAS</th>
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">L</th>
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">P</th>
                <th rowSpan={2} className="border border-emerald-700 px-2 py-1.5">JML</th>
                <th colSpan={2} className="border border-emerald-700 px-2 py-1">Sakit</th>
                <th colSpan={2} className="border border-emerald-700 px-2 py-1">Izin</th>
                <th colSpan={2} className="border border-emerald-700 px-2 py-1">Alpa</th>
                <th colSpan={2} className="border border-emerald-700 px-2 py-1">Sakit</th>
                <th colSpan={2} className="border border-emerald-700 px-2 py-1">Izin</th>
                <th colSpan={2} className="border border-emerald-700 px-2 py-1">Alpa</th>
              </tr>
              <tr className="bg-emerald-800/90 text-white text-center text-[10px]">
                <th className="border border-emerald-700 px-1.5 py-1">JML</th>
                <th className="border border-emerald-700 px-1.5 py-1">%</th>
                <th className="border border-emerald-700 px-1.5 py-1">JML</th>
                <th className="border border-emerald-700 px-1.5 py-1">%</th>
                <th className="border border-emerald-700 px-1.5 py-1">JML</th>
                <th className="border border-emerald-700 px-1.5 py-1">%</th>
                <th className="border border-emerald-700 px-1.5 py-1">JML</th>
                <th className="border border-emerald-700 px-1.5 py-1">%</th>
                <th className="border border-emerald-700 px-1.5 py-1">JML</th>
                <th className="border border-emerald-700 px-1.5 py-1">%</th>
                <th className="border border-emerald-700 px-1.5 py-1">JML</th>
                <th className="border border-emerald-700 px-1.5 py-1">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55">
              {monthEntries.length === 0 ? (
                <tr>
                  <td colSpan={21} className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Belum ada baris wajib mengajar pada {BULAN_INDONESIA[viewMonth]} {viewYear}.
                  </td>
                </tr>
              ) : (
                monthEntries.map((item, idx) => {
                  const prevDow = idx > 0 ? monthEntries[idx - 1].dayOfWeek : null;
                  const guruDenom = Math.max(1, (Number(item.jumlahJam) || 1) * 4);
                  const siswaDenom = Math.max(1, item.muridTotal || item.muridL + item.muridP);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2.5 py-2 font-bold text-slate-900 dark:text-slate-100">
                        {item.dayOfWeek !== prevDow ? HARI_LABU[item.dayOfWeek] : ''}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2 py-2 text-center font-mono">
                        {item.jumlahJam}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2 py-2 text-center font-mono">
                        {item.jamKe}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2 py-2 text-center font-semibold">
                        {item.className}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2 py-2 text-center font-mono">
                        {item.muridL}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2 py-2 text-center font-mono">
                        {item.muridP}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2 py-2 text-center font-mono font-bold text-emerald-900 dark:text-emerald-200">
                        {item.muridTotal}
                      </td>

                      {/* Presentasi Guru */}
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono">
                        {item.guruSakit}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono text-slate-500 dark:text-slate-400">
                        {formatLabuPct(item.guruSakit, guruDenom)}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono">
                        {item.guruIzin}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono text-slate-500 dark:text-slate-400">
                        {formatLabuPct(item.guruIzin, guruDenom)}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono">
                        {item.guruAlpa}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono text-slate-500 dark:text-slate-400">
                        {formatLabuPct(item.guruAlpa, guruDenom)}
                      </td>

                      {/* Presentasi Siswa */}
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono">
                        {item.siswaSakit}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono text-slate-500 dark:text-slate-400">
                        {formatLabuPct(item.siswaSakit, siswaDenom)}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono">
                        {item.siswaIzin}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono text-slate-500 dark:text-slate-400">
                        {formatLabuPct(item.siswaIzin, siswaDenom)}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono">
                        {item.siswaAlpa}
                      </td>
                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-1.5 py-2 text-center font-mono text-slate-500 dark:text-slate-400">
                        {formatLabuPct(item.siswaAlpa, siswaDenom)}
                      </td>

                      <td className="border-r border-slate-100 dark:border-slate-800 glass:border-white/60 px-2.5 py-2 font-medium text-slate-800 dark:text-slate-200">
                        {item.subject}
                      </td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditRow(item)}
                            className="w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 flex items-center justify-center text-slate-500 dark:text-slate-400"
                            aria-label="Edit baris Labu"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRow(item.id)}
                            className="w-7 h-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center text-slate-400 dark:text-slate-500"
                            aria-label="Hapus baris Labu"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}

              {/* Footer Rows */}
              <tr className="bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 font-semibold text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-700 glass:border-white/75">
                <td className="border-r border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 py-2">Tugas Tambahan</td>
                <td className="border-r border-slate-200 dark:border-slate-700 glass:border-white/75 px-2 py-2 text-center font-mono">
                  {currentExtra.tugasTambahanJam || currentExtra.tugasTambahanLabel || '-'}
                </td>
                <td colSpan={19} className="px-3 py-2 text-slate-600 dark:text-slate-300">
                  {currentExtra.tugasTambahanJam && currentExtra.tugasTambahanLabel !== '-'
                    ? currentExtra.tugasTambahanLabel
                    : ''}
                </td>
              </tr>
              <tr className="bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 font-bold text-emerald-950 dark:text-emerald-100 border-t border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80">
                <td className="border-r border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-2.5 py-2">Jumlah</td>
                <td className="border-r border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-2 py-2 text-center font-mono">
                  {stats.totalJam}
                </td>
                <td colSpan={19} className="px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                  Total Wajib Mengajar + Tugas Tambahan · {BULAN_INDONESIA[viewMonth]} {viewYear}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Labu Row Modal */}
      {rowModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveRow}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingRowId ? 'Edit Baris Labu' : 'Tambah Baris Wajib Mengajar'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {BULAN_INDONESIA[viewMonth]} {viewYear}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRowModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Hari</label>
                  <select
                    value={dayOfWeek}
                    onChange={(e) => setDayOfWeek(Number(e.target.value) as DayOfWeek)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5"
                  >
                    {([1, 2, 3, 4, 5, 6, 7] as DayOfWeek[]).map((d) => (
                      <option key={d} value={d}>
                        {HARI_LABU[d]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Jam Ke-</label>
                  <input
                    type="text"
                    required
                    value={jamKe}
                    onChange={(e) => setJamKe(e.target.value)}
                    placeholder="3-4"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Jumlah Jam</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={jumlahJam}
                    onChange={(e) => setJumlahJam(Number(e.target.value) || 1)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Kelas</label>
                  <select
                    value={classId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setClassId(nextId);
                      fillClassCounts(nextId, subject);
                    }}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5"
                  >
                    <option value="">-- Kustom / Ketik --</option>
                    {db.classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Nama Kelas (Tampil)</label>
                  <input
                    type="text"
                    required
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Mata Pelajaran (Kolom KET)
                </label>
                <input
                  type="text"
                  required
                  list="labu-subj-list"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3"
                />
                <datalist id="labu-subj-list">
                  {DEFAULT_SUBJECTS.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 border border-slate-200 dark:border-slate-700 glass:border-white/75">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Murid L</label>
                  <input
                    type="number"
                    min={0}
                    value={muridL}
                    onChange={(e) => setMuridL(Number(e.target.value) || 0)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Murid P</label>
                  <input
                    type="number"
                    min={0}
                    value={muridP}
                    onChange={(e) => setMuridP(Number(e.target.value) || 0)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Jumlah Murid</label>
                  <div className="min-h-[38px] rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-2.5 flex items-center font-mono font-bold text-emerald-900 dark:text-emerald-200">
                    {muridL + muridP}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 border border-slate-200 dark:border-slate-700 glass:border-white/75">
                <p className="col-span-3 font-bold text-slate-700 dark:text-slate-300">Presentasi Guru (Jumlah Hari/Jam)</p>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">Sakit</label>
                  <input
                    type="number"
                    min={0}
                    value={guruSakit}
                    onChange={(e) => setGuruSakit(Number(e.target.value) || 0)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">Izin</label>
                  <input
                    type="number"
                    min={0}
                    value={guruIzin}
                    onChange={(e) => setGuruIzin(Number(e.target.value) || 0)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">Alpa</label>
                  <input
                    type="number"
                    min={0}
                    value={guruAlpa}
                    onChange={(e) => setGuruAlpa(Number(e.target.value) || 0)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3 border border-slate-200 dark:border-slate-700 glass:border-white/75">
                <p className="col-span-3 font-bold text-slate-700 dark:text-slate-300">Presentasi Siswa (Jumlah Absen)</p>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">Sakit</label>
                  <input
                    type="number"
                    min={0}
                    value={siswaSakit}
                    onChange={(e) => setSiswaSakit(Number(e.target.value) || 0)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">Izin</label>
                  <input
                    type="number"
                    min={0}
                    value={siswaIzin}
                    onChange={(e) => setSiswaIzin(Number(e.target.value) || 0)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-300 mb-1">Alpa</label>
                  <input
                    type="number"
                    min={0}
                    value={siswaAlpa}
                    onChange={(e) => setSiswaAlpa(Number(e.target.value) || 0)}
                    className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-t border-slate-200 dark:border-slate-700 glass:border-white/75 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRowModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold"
              >
                Simpan Baris
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Terusan & Import Labu Modal */}
      <LabuTerusanModal
        open={terusanModalOpen}
        initialTab={terusanTab}
        defaultTargetYear={viewYear}
        defaultTargetMonth={viewMonth}
        db={db}
        onClose={() => setTerusanModalOpen(false)}
        onSaveImportedLabu={({
          nextEntries,
          nextExtras,
          nextClasses,
          nextMeta,
          nextKopLines,
          focusYear,
          focusMonthIndex,
        }) => {
          onSaveImportedLabu({
            nextEntries,
            nextExtras,
            nextClasses,
            nextMeta,
            nextKopLines,
          });
          setViewYear(focusYear);
          setViewMonth(focusMonthIndex);
        }}
        onApplyLabuTerusan={({ mergedEntries, mergedExtras, focusYear, focusMonthIndex }) => {
          onApplyLabuTerusan({ mergedEntries, mergedExtras });
          setViewYear(focusYear);
          setViewMonth(focusMonthIndex);
        }}
        onUpdateReportMeta={onUpdateReportMeta}
      />

      {/* Pengaturan Kop, Format Halaman & Preview Labu Modal */}
      <ReportFormatSettingsModal
        open={formatModalOpen}
        mode="labu"
        initialTab={formatInitialTab}
        year={viewYear}
        monthIndex={viewMonth}
        db={db}
        onClose={() => setFormatModalOpen(false)}
        onSaveSettings={onUpdateLabuSettings}
      />

      {/* Info Teknis Modal */}
      <TerusanInfoModal
        open={infoModalOpen}
        context="labu"
        onClose={() => setInfoModalOpen(false)}
      />
    </div>
  );
};
