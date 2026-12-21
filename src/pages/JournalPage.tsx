import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Briefcase,
  Camera,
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
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppDatabase,
  ClassRoom,
  JournalCategory,
  JournalEntry,
  JournalReportMeta,
  ReminderNote,
  ReportPageSettings,
} from '../types';
import { DEFAULT_SUBJECTS, formatLocalDateISO } from '../data/defaultData';
import { formatIndonesianDate } from '../utils/exportOfficial';
import {
  buildEffectiveReportMeta,
  exportTerusanLaporanExcel,
  exportTerusanLaporanPDF,
  getAvailableJournalMonths,
} from '../utils/journalTerusan';
import { TerusanModal } from '../components/TerusanModal';
import { ReportFormatSettingsModal } from '../components/ReportFormatSettingsModal';
import { TerusanInfoModal } from '../components/TerusanInfoModal';
import { isKaldikHolidayDate } from '../utils/kaldikPondok';

interface JournalPageProps {
  db: AppDatabase;
  onUpdateJournals: (next: JournalEntry[]) => void;
  onUpdateNonClassTypes: (next: string[]) => void;
  onSaveImportedJournals: (params: {
    nextJournals: JournalEntry[];
    nextClasses: ClassRoom[];
    nextNonClassTypes: string[];
    nextMeta: JournalReportMeta;
  }) => void;
  onUpdateReportMeta: (nextMeta: JournalReportMeta) => void;
  onUpdateJournalSettings: (next: ReportPageSettings) => void;
  onSyncJournalReminder?: (reminder: ReminderNote) => void;
}

const MONTH_NAMES = [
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

const WEEKDAY_LABELS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const JournalPage: React.FC<JournalPageProps> = ({
  db,
  onUpdateJournals,
  onUpdateNonClassTypes,
  onSaveImportedJournals,
  onUpdateReportMeta,
  onUpdateJournalSettings,
  onSyncJournalReminder,
}) => {
  const todayISO = formatLocalDateISO();
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [filterCategory, setFilterCategory] = useState<'all' | JournalCategory>('all');

  // Terusan & Excel Import Modal state
  const [terusanModalOpen, setTerusanModalOpen] = useState(false);
  const [terusanInitialTab, setTerusanInitialTab] = useState<'terusan' | 'import' | 'identitas' | 'info'>('terusan');

  // Pengaturan Format Kop & Preview Modal state
  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [formatInitialTab, setFormatInitialTab] = useState<'settings' | 'preview'>('settings');
  const [infoModalOpen, setInfoModalOpen] = useState(false);

  // Entry modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryDate, setEntryDate] = useState(todayISO);
  const [category, setCategory] = useState<JournalCategory>('in_class');
  const [classId, setClassId] = useState(db.classes[0]?.id || '');
  const [subject, setSubject] = useState(db.classes[0]?.subjects[0] || 'IPA');
  const [material, setMaterial] = useState('');
  const [nonClassType, setNonClassType] = useState(db.nonClassTypes[0] || 'Piket Guru & Kedisiplinan');
  const [location, setLocation] = useState('Lingkungan Pesantren Trubus Iman');
  const [jamKe, setJamKe] = useState('1-2');
  const [hasil, setHasil] = useState('Terlaksana');
  const [volume, setVolume] = useState('1 Keg');
  const [absensiS, setAbsensiS] = useState('');
  const [absensiI, setAbsensiI] = useState('');
  const [absensiA, setAbsensiA] = useState('');
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('08:50');
  const [activity, setActivity] = useState('');
  const [notes, setNotes] = useState('');
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderDate, setReminderDate] = useState(todayISO);
  const [reminderTime, setReminderTime] = useState('06:30');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [previewPhotoEntry, setPreviewPhotoEntry] = useState<JournalEntry | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 780;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          setPhotoDataUrl(canvas.toDataURL('image/jpeg', 0.78));
        } else {
          setPhotoDataUrl(reader.result as string);
        }
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Manage Non-Class Activity Types Modal (Add / Edit / Delete customizable non-class types)
  const [typesModalOpen, setTypesModalOpen] = useState(false);
  const [newTypeInput, setNewTypeInput] = useState('');
  const [editingTypeIndex, setEditingTypeIndex] = useState<number | null>(null);
  const [editingTypeValue, setEditingTypeValue] = useState('');

  // Calendar grid computation
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // 0 = Monday
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ iso, day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  // Index dates that have journals
  const journalsByDate = useMemo(() => {
    const map = new Map<string, { inClass: number; nonClass: number }>();
    db.journals.forEach((j) => {
      const cur = map.get(j.date) || { inClass: 0, nonClass: 0 };
      if (j.category === 'in_class') cur.inClass++;
      else cur.nonClass++;
      map.set(j.date, cur);
    });
    return map;
  }, [db.journals]);

  const selectedDateJournals = db.journals
    .filter((j) => j.date === selectedDate && (filterCategory === 'all' || j.category === filterCategory))
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const availableMonths = useMemo(() => getAvailableJournalMonths(db.journals), [db.journals]);
  const viewedMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const viewedMonthHasJournals = useMemo(
    () => db.journals.some((j) => j.date.startsWith(viewedMonthPrefix)),
    [db.journals, viewedMonthPrefix]
  );

  const openNewEntry = (defaultCategory: JournalCategory = 'in_class') => {
    setEditingId(null);
    setEntryDate(selectedDate);
    setCategory(defaultCategory);
    setClassId(db.classes[0]?.id || '');
    setSubject(db.classes[0]?.subjects[0] || 'IPA');
    setMaterial('');
    setNonClassType(db.nonClassTypes[0] || 'Piket Guru & Kedisiplinan');
    setLocation('Lingkungan Pesantren Trubus Iman');
    setJamKe('1-2');
    setHasil('Terlaksana');
    setVolume('1 Keg');
    setAbsensiS('');
    setAbsensiI('');
    setAbsensiA('');
    setStartTime('07:30');
    setEndTime('08:50');
    setActivity('');
    setNotes('');
    setReminderEnabled(false);
    setReminderDate(selectedDate);
    setReminderTime('06:30');
    setPhotoDataUrl(null);
    setPhotoCaption('');
    setModalOpen(true);
  };

  const openEditEntry = (entry: JournalEntry) => {
    const resolvedClass =
      db.classes.find((c) => c.id === entry.classId) ||
      db.classes.find(
        (c) =>
          entry.className &&
          c.name.toLowerCase().trim() === entry.className.toLowerCase().trim()
      );
    setEditingId(entry.id);
    setEntryDate(entry.date);
    setCategory(entry.category);
    setClassId(resolvedClass?.id || db.classes[0]?.id || '');
    setSubject(entry.subject || '');
    setMaterial(entry.material || '');
    setNonClassType(entry.nonClassType || db.nonClassTypes[0] || '');
    setLocation(entry.location || '');
    setJamKe(entry.jamKe || '');
    setHasil(entry.hasil || 'Terlaksana');
    setVolume(entry.volume || '1 Keg');
    setAbsensiS(entry.absensiS ?? '');
    setAbsensiI(entry.absensiI ?? '');
    setAbsensiA(entry.absensiA ?? '');
    setStartTime(entry.startTime);
    setEndTime(entry.endTime);
    setActivity(entry.activity);
    setNotes(entry.notes);
    setReminderEnabled(entry.reminderEnabled);
    setReminderDate(entry.reminderDate || entry.date);
    setReminderTime(entry.reminderTime || '06:30');
    setPhotoDataUrl(entry.photoDataUrl || null);
    setPhotoCaption(entry.photoCaption || '');
    setModalOpen(true);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const nowIso = new Date().toISOString();
    const cls = db.classes.find((c) => c.id === classId);
    const trimmedNonClass = nonClassType.trim() || 'Kegiatan Non Kelas';
    const finalDate = entryDate || selectedDate;

    // Automatically register new custom non-class activity type if typed directly
    if (category === 'non_class' && !db.nonClassTypes.includes(trimmedNonClass)) {
      onUpdateNonClassTypes([...db.nonClassTypes, trimmedNonClass]);
    }

    const existing = editingId ? db.journals.find((j) => j.id === editingId) : undefined;
    const payload: JournalEntry = {
      id: editingId || `jrn_${Date.now()}`,
      date: finalDate,
      category,
      classId: category === 'in_class' ? cls?.id || classId : undefined,
      className:
        category === 'in_class' ? cls?.name || existing?.className || 'Kelas' : undefined,
      subject: category === 'in_class' ? subject.trim() || 'Mata Pelajaran' : undefined,
      material: category === 'in_class' ? material.trim() : undefined,
      nonClassType: category === 'non_class' ? trimmedNonClass : undefined,
      location: category === 'non_class' ? location.trim() : undefined,
      jamKe: jamKe.trim() || undefined,
      hasil: hasil.trim() || 'Terlaksana',
      volume: volume.trim() || '1 Keg',
      absensiS: category === 'in_class' && absensiS.trim() !== '' ? absensiS.trim() : undefined,
      absensiI: category === 'in_class' && absensiI.trim() !== '' ? absensiI.trim() : undefined,
      absensiA: category === 'in_class' && absensiA.trim() !== '' ? absensiA.trim() : undefined,
      ket: notes.trim() || existing?.ket,
      sourceBatch: existing?.sourceBatch || 'manual',
      startTime,
      endTime,
      activity: activity.trim(),
      notes: notes.trim(),
      reminderEnabled,
      reminderDate: reminderEnabled ? reminderDate : undefined,
      reminderTime: reminderEnabled ? reminderTime : undefined,
      photoDataUrl: photoDataUrl || null,
      photoCaption: photoCaption.trim() || undefined,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    if (editingId) {
      onUpdateJournals(db.journals.map((j) => (j.id === editingId ? payload : j)));
    } else {
      onUpdateJournals([...db.journals, payload]);
    }

    if (finalDate !== selectedDate) {
      setSelectedDate(finalDate);
      const [yStr, mStr] = finalDate.split('-');
      const yNum = Number(yStr);
      const mIdx = Number(mStr) - 1;
      if (!Number.isNaN(yNum) && !Number.isNaN(mIdx)) {
        setViewYear(yNum);
        setViewMonth(mIdx);
      }
    }

    if (reminderEnabled && reminderDate && reminderTime && onSyncJournalReminder) {
      const remTitle =
        category === 'in_class'
          ? `Jurnal: ${cls?.name || 'Kelas'} · ${subject.trim() || 'Mapel'}`
          : `Jurnal: ${trimmedNonClass}`;
      onSyncJournalReminder({
        id: `rem_jrn_${payload.id}`,
        title: remTitle,
        description: activity.trim() || notes.trim(),
        frequency: 'once',
        date: reminderDate,
        time: reminderTime,
        active: true,
        createdAt: nowIso,
      });
    }
    setModalOpen(false);
    setSyncNotice(
      editingId
        ? 'Perubahan Jurnal Mengajar disimpan & data Labu bulan terkait otomatis diperbarui.'
        : 'Jurnal Mengajar ditambahkan & data Labu bulan terkait otomatis diperbarui.'
    );
  };

  const handleDeleteEntry = (id: string) => {
    onUpdateJournals(db.journals.filter((j) => j.id !== id));
    setSyncNotice('Catatan Jurnal dihapus & rekap Labu otomatis disinkronkan.');
  };

  // CRUD for Non-Class Activity Types
  const handleAddType = () => {
    const clean = newTypeInput.trim();
    if (!clean || db.nonClassTypes.includes(clean)) return;
    onUpdateNonClassTypes([...db.nonClassTypes, clean]);
    setNewTypeInput('');
  };

  const handleSaveEditType = (idx: number) => {
    const clean = editingTypeValue.trim();
    if (!clean) return;
    const oldVal = db.nonClassTypes[idx];
    const updatedTypes = db.nonClassTypes.map((t, i) => (i === idx ? clean : t));
    onUpdateNonClassTypes(updatedTypes);
    // Sync existing journals using old type label
    if (oldVal && oldVal !== clean) {
      onUpdateJournals(
        db.journals.map((j) =>
          j.category === 'non_class' && j.nonClassType === oldVal ? { ...j, nonClassType: clean } : j
        )
      );
    }
    setEditingTypeIndex(null);
    setEditingTypeValue('');
  };

  const handleDeleteType = (idx: number) => {
    if (db.nonClassTypes.length <= 1) return;
    onUpdateNonClassTypes(db.nonClassTypes.filter((_, i) => i !== idx));
  };

  const handleExport = (format: 'pdf' | 'excel') => {
    const meta = buildEffectiveReportMeta(db.journalReportMeta, db.profile, db.branding);
    if (format === 'pdf') {
      exportTerusanLaporanPDF({
        year: viewYear,
        monthIndex: viewMonth,
        journals: db.journals,
        meta,
        attendances: db.attendances,
        settings: db.journalSettings,
        branding: db.branding,
        categoryFilter: filterCategory,
      });
    } else {
      exportTerusanLaporanExcel({
        year: viewYear,
        monthIndex: viewMonth,
        journals: db.journals,
        meta,
        attendances: db.attendances,
        settings: db.journalSettings,
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Jurnal Mengajar</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Tersinkron otomatis dengan Labu (Laporan Bulanan) · Atur Kop Gambar &amp; Preview, impor Excel, serta Terusan otomatis antarbulan
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFormatInitialTab('settings');
              setFormatModalOpen(true);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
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
            onClick={() => handleExport('pdf')}
            className="min-h-[38px] px-3 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="min-h-[38px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            title={`Unduh Excel Laporan Kinerja ${MONTH_NAMES[viewMonth]} ${viewYear}`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel ({MONTH_NAMES[viewMonth].slice(0, 3)})
          </button>
        </div>
      </div>

      {/* Mode Filter & Terusan / Impor / Info Teknis / Non-Class Category Manager */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 w-fit">
          {[
            { id: 'all' as const, label: 'Semua Jurnal' },
            { id: 'in_class' as const, label: 'Di Kelas' },
            { id: 'non_class' as const, label: 'Non Kelas' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilterCategory(f.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                filterCategory === f.id
                  ? 'bg-emerald-800 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTerusanInitialTab('import');
              setTerusanModalOpen(true);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
            Impor Excel/CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setTerusanInitialTab('terusan');
              setTerusanModalOpen(true);
            }}
            className="min-h-[40px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 hover:bg-amber-100 dark:hover:bg-amber-900/70 text-xs font-bold text-amber-950 dark:text-amber-100 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            Terusan Otomatis
          </button>
          <button
            type="button"
            onClick={() => setInfoModalOpen(true)}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Info className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
            Info Teknis
          </button>
          <button
            type="button"
            onClick={() => setTypesModalOpen(true)}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            Jenis Non Kelas
          </button>
          <button
            type="button"
            onClick={() => openNewEntry(filterCategory === 'non_class' ? 'non_class' : 'in_class')}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tulis Jurnal
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-950 dark:text-emerald-100 font-medium">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{syncNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-100 font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main Split: Calendar (Left) + Daily Journal Entries (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Calendar Card */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 h-fit">
          <div className="flex items-center justify-between mb-4">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Bulan sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 flex items-center justify-center text-slate-600 dark:text-slate-300"
              aria-label="Bulan berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center mb-2">
            {WEEKDAY_LABELS.map((w) => (
              <span key={w} className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 py-1">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell.iso || !cell.day) {
                return <div key={`empty_${idx}`} className="h-11" />;
              }
              const isSelected = cell.iso === selectedDate;
              const isToday = cell.iso === todayISO;
              const marks = journalsByDate.get(cell.iso);
              const kaldikDay = isKaldikHolidayDate(db.academicCalendar, cell.iso);
              const hasKaldikUjian = kaldikDay.allEvents.some((e) => e.category === 'ujian');
              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => setSelectedDate(cell.iso!)}
                  title={
                    kaldikDay.allEvents.length > 0
                      ? `Kaldik Pondok: ${kaldikDay.allEvents.map((e) => e.title).join(', ')}`
                      : undefined
                  }
                  className={`h-11 rounded-xl flex flex-col items-center justify-center relative transition-colors font-mono text-xs tabular-nums ${
                    isSelected
                      ? 'bg-emerald-800 text-white font-bold'
                      : kaldikDay.isHoliday
                        ? 'bg-rose-50 text-rose-900 font-bold border border-rose-200 hover:bg-rose-100'
                        : isToday
                          ? 'bg-emerald-50 text-emerald-900 dark:text-emerald-200 font-bold border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80'
                          : hasKaldikUjian
                            ? 'bg-indigo-50/70 text-indigo-900 font-semibold border border-indigo-200/70 hover:bg-indigo-100'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
                  }`}
                >
                  <span>{cell.day}</span>
                  {(marks || kaldikDay.allEvents.length > 0) && (
                    <span className="flex items-center gap-0.5 mt-0.5">
                      {marks && marks.inClass > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-emerald-200' : 'bg-emerald-600'
                          }`}
                        />
                      )}
                      {marks && marks.nonClass > 0 && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-amber-300' : 'bg-amber-500'
                          }`}
                        />
                      )}
                      {kaldikDay.isHoliday && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isSelected ? 'bg-rose-300' : 'bg-rose-600'
                          }`}
                        />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 glass:border-white/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600" />
              Di Kelas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Non Kelas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-600" />
              Libur Kaldik
            </span>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setViewYear(now.getFullYear());
                setViewMonth(now.getMonth());
                setSelectedDate(todayISO);
              }}
              className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
            >
              Hari Ini
            </button>
          </div>
        </div>

        {/* Selected Date Entries */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {formatIndonesianDate(selectedDate)}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedDateJournals.length} catatan jurnal
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openNewEntry('in_class')}
                className="min-h-[38px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5" />+ Di Kelas
              </button>
              <button
                type="button"
                onClick={() => openNewEntry('non_class')}
                className="min-h-[38px] px-3 rounded-xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 hover:bg-amber-100 dark:hover:bg-amber-900/70 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 text-amber-900 dark:text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Briefcase className="w-3.5 h-3.5" />+ Non Kelas
              </button>
            </div>
          </div>

          {(() => {
            const kaldikDay = isKaldikHolidayDate(db.academicCalendar, selectedDate);
            if (kaldikDay.allEvents.length === 0) return null;
            return (
              <div
                className={`rounded-2xl border px-3.5 py-2.5 text-xs ${
                  kaldikDay.isHoliday
                    ? 'bg-rose-50 border-rose-200 text-rose-900'
                    : 'bg-indigo-50 border-indigo-200 text-indigo-950'
                }`}
              >
                <span className="font-bold">
                  Rujukan Kaldik Pondok ({kaldikDay.isHoliday ? 'Libur · Dilewati Terusan' : 'Agenda Pondok'}):{' '}
                </span>
                <span>{kaldikDay.allEvents.map((e) => e.title).join(' · ')}</span>
              </div>
            );
          })()}

          {/* Smart Continuity Prompt when viewed month is still empty */}
          {!viewedMonthHasJournals && availableMonths.length > 0 && (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 border border-amber-200 dark:border-amber-800/70 glass:border-amber-200/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-amber-950 dark:text-amber-100">
                  Terusan Otomatis untuk {MONTH_NAMES[viewMonth]} {viewYear}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                  Bulan ini belum memiliki jurnal. Lanjutkan pola KBM &amp; Non Kelas dari{' '}
                  <strong>{availableMonths[0].label}</strong> otomatis sesuai hari dan tanggal kalender{' '}
                  {MONTH_NAMES[viewMonth]} {viewYear}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTerusanInitialTab('terusan');
                  setTerusanModalOpen(true);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Buat Terusan Bulan Ini
              </button>
            </div>
          )}

          {selectedDateJournals.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-8 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Belum ada jurnal pada {formatIndonesianDate(selectedDate)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Pilih <strong>+ Di Kelas</strong>, <strong>+ Non Kelas</strong>, atau gunakan{' '}
                <strong>Impor Excel / Terusan Otomatis</strong> untuk pengisian satu bulan penuh.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {selectedDateJournals.map((entry) => {
                const isInClass = entry.category === 'in_class';
                return (
                  <article
                    key={entry.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-1.5">
                          <span className={isInClass ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-400'}>
                            {isInClass ? 'Di Kelas' : 'Non Kelas'}
                          </span>
                          {entry.jamKe && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 glass:bg-white/52 text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                              Jam {entry.jamKe}
                            </span>
                          )}
                          <span>· {entry.startTime}–{entry.endTime}</span>
                          {entry.hasil && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-800 dark:text-emerald-300 text-[10px]">
                              {entry.hasil} ({entry.volume || '1 Keg'})
                            </span>
                          )}
                          {entry.sourceBatch === 'terusan' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 text-amber-800 dark:text-amber-300 text-[10px]">
                              Terusan
                            </span>
                          )}
                          {entry.reminderEnabled && entry.reminderTime
                            ? ` · Pengingat ${entry.reminderTime}`
                            : ''}
                        </p>
                        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-1">
                          {isInClass
                            ? `${entry.className} · ${entry.subject}`
                            : entry.nonClassType}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditEntry(entry)}
                          className="w-9 h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 flex items-center justify-center text-slate-500 dark:text-slate-400"
                          aria-label="Edit jurnal"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry.id)}
                          className="w-9 h-9 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center text-slate-400 dark:text-slate-500"
                          aria-label="Hapus jurnal"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3">
                        <p className="font-semibold text-slate-500 dark:text-slate-400">
                          {isInClass ? 'Materi Pokok' : 'Lokasi / Unit'}
                        </p>
                        <p className="text-slate-900 dark:text-slate-100 mt-1 leading-relaxed">
                          {isInClass ? entry.material || '-' : entry.location || '-'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 p-3">
                        <p className="font-semibold text-slate-500 dark:text-slate-400">Kegiatan</p>
                        <p className="text-slate-900 dark:text-slate-100 mt-1 leading-relaxed">
                          {entry.activity || '-'}
                        </p>
                      </div>
                    </div>

                    {entry.notes && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pt-1 border-t border-slate-100 dark:border-slate-800 glass:border-white/60">
                        <strong className="text-slate-700 dark:text-slate-300">Catatan:</strong> {entry.notes}
                      </p>
                    )}

                    {entry.photoDataUrl && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 glass:border-white/60 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={entry.photoDataUrl}
                            alt={entry.photoCaption || 'Bukti Fisik Kegiatan'}
                            onClick={() => setPreviewPhotoEntry(entry)}
                            className="w-16 h-12 rounded-xl object-cover border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 cursor-pointer hover:opacity-90 shrink-0"
                          />
                          <div className="min-w-0">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                              <Camera className="w-3 h-3" />
                              Lampiran Bukti Fisik Foto
                            </span>
                            <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                              {entry.photoCaption || 'Dokumentasi kegiatan KBM / Non-KBM'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPreviewPhotoEntry(entry)}
                          className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52 hover:bg-slate-200 dark:hover:bg-slate-600 glass:hover:bg-white/80 text-slate-700 dark:text-slate-300 text-xs font-semibold shrink-0"
                        >
                          Lihat Foto
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Preview Lampiran Foto Bukti Kegiatan Modal */}
      {previewPhotoEntry && previewPhotoEntry.photoDataUrl && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl rounded-2xl max-w-xl w-full p-4 sm:p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase text-emerald-800 dark:text-emerald-300 block">
                  Bukti Fisik Dokumentasi Jurnal ({previewPhotoEntry.date})
                </span>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                  {previewPhotoEntry.category === 'in_class'
                    ? `${previewPhotoEntry.className} · ${previewPhotoEntry.subject}`
                    : previewPhotoEntry.nonClassType}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhotoEntry(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewPhotoEntry.photoDataUrl}
              alt={previewPhotoEntry.photoCaption || 'Dokumentasi Kegiatan'}
              className="w-full max-h-[65vh] object-contain rounded-xl bg-slate-950"
            />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              <strong>Keterangan Foto:</strong>{' '}
              {previewPhotoEntry.photoCaption || previewPhotoEntry.activity}
            </p>
          </div>
        </div>
      )}

      {/* Add / Edit Journal Modal with 2 Modes: Di Kelas vs Non Kelas */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveEntry}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingId ? 'Edit Catatan Jurnal' : 'Tulis Jurnal Baru'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{formatIndonesianDate(entryDate)}</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
              {/* Dual Category Switcher */}
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Pilihan Kategori Jurnal
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52">
                  <button
                    type="button"
                    onClick={() => setCategory('in_class')}
                    className={`min-h-[42px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      category === 'in_class'
                        ? 'bg-emerald-800 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <BookOpen className="w-4 h-4" />
                    Di Kelas (Mengajar)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategory('non_class')}
                    className={`min-h-[42px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      category === 'non_class'
                        ? 'bg-amber-700 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Briefcase className="w-4 h-4" />
                    Non Kelas (Selain Mengajar)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-xs font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Jam Ke-
                  </label>
                  <input
                    type="text"
                    value={jamKe}
                    onChange={(e) => setJamKe(e.target.value)}
                    placeholder="Contoh: 1-2"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Jam Mulai
                  </label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Jam Selesai
                  </label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-2.5 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Hasil / Kehadiran Guru
                  </label>
                  <input
                    type="text"
                    list="hasil-suggestions"
                    value={hasil}
                    onChange={(e) => setHasil(e.target.value)}
                    placeholder="Terlaksana"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                  <datalist id="hasil-suggestions">
                    <option value="Terlaksana" />
                    <option value="Guru Sakit" />
                    <option value="Guru Izin" />
                    <option value="Guru Alpa" />
                    <option value="Tertunda" />
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Volume (Vol)
                  </label>
                  <input
                    type="text"
                    value={volume}
                    onChange={(e) => setVolume(e.target.value)}
                    placeholder="1 Keg"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              {category === 'in_class' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                        Kelas
                      </label>
                      <select
                        value={classId}
                        onChange={(e) => setClassId(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      >
                        {db.classes.map((cls) => (
                          <option key={cls.id} value={cls.id}>
                            {cls.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                        Mata Pelajaran
                      </label>
                      <input
                        type="text"
                        required
                        list="subject-suggestions"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="Nama mata pelajaran"
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                      />
                      <datalist id="subject-suggestions">
                        {DEFAULT_SUBJECTS.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Materi Pembelajaran (Tersinkron dengan Perangkat Ajar)
                      </label>
                      {(db.perangkatAjar || []).length > 0 && (
                        <span className="text-[10px] font-semibold text-emerald-800 dark:text-emerald-300">
                          Klik topik RPP/Promes di bawah untuk isi otomatis
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      list="perangkat-topic-suggestions"
                      value={material}
                      onChange={(e) => setMaterial(e.target.value)}
                      placeholder="Contoh: Makna Sila Pertama / Hukum Tajwid Mad"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                    />
                    <datalist id="perangkat-topic-suggestions">
                      {(db.perangkatAjar || []).map((pa) => (
                        <option key={pa.id} value={`${pa.babOrKompetensi} — ${pa.topic}`} />
                      ))}
                    </datalist>
                    {(db.perangkatAjar || []).length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(db.perangkatAjar || []).slice(0, 5).map((pa) => (
                          <button
                            key={pa.id}
                            type="button"
                            onClick={() => {
                              setMaterial(pa.topic);
                              if (!activity.trim()) {
                                setActivity(pa.langkahKegiatan || pa.tujuanPembelajaran);
                              }
                              if (pa.subject) setSubject(pa.subject);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-950 dark:text-emerald-100 text-[11px] font-medium text-left truncate max-w-full"
                            title={`${pa.babOrKompetensi}: ${pa.topic}`}
                          >
                            + {pa.topic}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3">
                    <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-2">
                      Absensi Santri pada Sesi Ini (otomatis sinkron ke Labu)
                    </p>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Sakit (S)</label>
                        <input
                          type="number"
                          min={0}
                          value={absensiS}
                          onChange={(e) => setAbsensiS(e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-mono text-center focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Izin (I)</label>
                        <input
                          type="number"
                          min={0}
                          value={absensiI}
                          onChange={(e) => setAbsensiI(e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-mono text-center focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Alpa (A)</label>
                        <input
                          type="number"
                          min={0}
                          value={absensiA}
                          onChange={(e) => setAbsensiA(e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-2.5 text-xs font-mono text-center focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Jenis Kegiatan Non Kelas (bisa pilih atau ketik baru)
                      </label>
                      <button
                        type="button"
                        onClick={() => setTypesModalOpen(true)}
                        className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:underline"
                      >
                        Edit / Hapus Daftar
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      value={nonClassType}
                      onChange={(e) => setNonClassType(e.target.value)}
                      placeholder="Ketik kegiatan guru selain mengajar..."
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-amber-700 focus:outline-none"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {db.nonClassTypes.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setNonClassType(t)}
                          className={`px-2.5 py-1 rounded-lg text-xs border transition-colors ${
                            nonClassType === t
                              ? 'border-amber-700 bg-amber-50 text-amber-950 font-semibold'
                              : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Lokasi / Bagian Terkait
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Contoh: Ruang Guru, Masjid, Asrama Putra"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-amber-700 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {category === 'in_class' ? 'Kegiatan Pembelajaran' : 'Uraian Kegiatan Non Kelas'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={activity}
                  onChange={(e) => setActivity(e.target.value)}
                  placeholder={
                    category === 'in_class'
                      ? 'Contoh: Tanya jawab, praktik kelompok, dan evaluasi tugas.'
                      : 'Contoh: Mendampingi kegiatan shalat dhuha, evaluasi kedisiplinan asrama, atau penyusunan soal ujian.'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Catatan / Tindak Lanjut (opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan khusus untuk pertemuan atau kegiatan berikutnya"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                />
              </div>

              {/* Lampiran Bukti Fisik Foto Kegiatan */}
              <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/45 glass:bg-emerald-50/55 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Camera className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
                    <span className="text-xs font-bold text-emerald-950 dark:text-emerald-100">
                      Lampiran Foto Bukti Fisik Kegiatan (Opsional)
                    </span>
                  </div>
                  <label className="px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{photoDataUrl ? 'Ganti Foto' : 'Unggah Foto'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Foto otomatis dikompresi agar hemat memori perangkat (IndexedDB) dan menjadi bukti
                  fisik supervisi / LKH.
                </p>

                {photoDataUrl && (
                  <div className="space-y-2 pt-1">
                    <div className="relative inline-block">
                      <img
                        src={photoDataUrl}
                        alt="Preview bukti kegiatan"
                        className="h-28 rounded-xl object-cover border border-emerald-300 dark:border-emerald-700/80"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoDataUrl(null);
                          setPhotoCaption('');
                        }}
                        className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs shadow"
                        title="Hapus Foto"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder="Keterangan foto bukti kegiatan (misal: Praktikum jangka sorong Kelas 7A)"
                      className="w-full min-h-[38px] rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs"
                    />
                  </div>
                )}
              </div>

              {/* Reminder Toggle */}
              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Aktifkan Pengingat Pertemuan Berikutnya
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={reminderEnabled}
                    onClick={() => setReminderEnabled((v) => !v)}
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                      reminderEnabled ? 'bg-emerald-700' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white dark:bg-slate-900 glass:bg-white/68 transition-transform ${
                        reminderEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {reminderEnabled && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="date"
                      value={reminderDate}
                      onChange={(e) => setReminderDate(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs"
                    />
                    <input
                      type="time"
                      value={reminderTime}
                      onChange={(e) => setReminderTime(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl px-3 text-xs font-mono"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-t border-slate-200 dark:border-slate-700 glass:border-white/75 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-6 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold"
              >
                Simpan Jurnal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manage Customizable Non-Class Activity Types Modal */}
      {typesModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Kelola Jenis Kegiatan Non Kelas
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tambah, ubah, atau hapus pilihan kegiatan guru selain mengajar
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTypesModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newTypeInput}
                  onChange={(e) => setNewTypeInput(e.target.value)}
                  placeholder="Contoh: Bimbingan Tahfidz Pagi"
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddType}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold whitespace-nowrap"
                >
                  Tambah
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75">
                {db.nonClassTypes.map((typeItem, idx) => (
                  <div key={`${typeItem}_${idx}`} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    {editingTypeIndex === idx ? (
                      <div className="flex-1 flex items-center gap-2">
                        <input
                          type="text"
                          value={editingTypeValue}
                          onChange={(e) => setEditingTypeValue(e.target.value)}
                          className="flex-1 min-h-[36px] rounded-lg border border-emerald-600 px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveEditType(idx)}
                          className="min-h-[36px] px-3 rounded-lg bg-emerald-800 text-white text-xs font-semibold"
                        >
                          Simpan
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">{typeItem}</span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTypeIndex(idx);
                              setEditingTypeValue(typeItem);
                            }}
                            className="w-8 h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 flex items-center justify-center text-slate-500 dark:text-slate-400"
                            aria-label={`Edit ${typeItem}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={db.nonClassTypes.length <= 1}
                            onClick={() => handleDeleteType(idx)}
                            className="w-8 h-8 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 disabled:opacity-30 flex items-center justify-center text-slate-400 dark:text-slate-500"
                            aria-label={`Hapus ${typeItem}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Terusan & Impor Excel Laporan Kinerja Modal */}
      <TerusanModal
        open={terusanModalOpen}
        initialTab={terusanInitialTab}
        defaultTargetYear={viewYear}
        defaultTargetMonth={viewMonth}
        db={db}
        onClose={() => setTerusanModalOpen(false)}
        onSaveImportedJournals={({
          nextJournals,
          nextClasses,
          nextNonClassTypes,
          nextMeta,
          focusYear,
          focusMonthIndex,
        }) => {
          onSaveImportedJournals({
            nextJournals,
            nextClasses,
            nextNonClassTypes,
            nextMeta,
          });
          setViewYear(focusYear);
          setViewMonth(focusMonthIndex);
          const firstImported = nextJournals.find((j) =>
            j.date.startsWith(`${focusYear}-${String(focusMonthIndex + 1).padStart(2, '0')}-`)
          );
          if (firstImported) setSelectedDate(firstImported.date);
        }}
        onApplyTerusan={({ mergedJournals, focusYear, focusMonthIndex }) => {
          onUpdateJournals(mergedJournals);
          setViewYear(focusYear);
          setViewMonth(focusMonthIndex);
          const firstInTarget = mergedJournals.find((j) =>
            j.date.startsWith(`${focusYear}-${String(focusMonthIndex + 1).padStart(2, '0')}-`)
          );
          if (firstInTarget) setSelectedDate(firstInTarget.date);
        }}
        onUpdateReportMeta={onUpdateReportMeta}
      />

      {/* Pengaturan Format Jurnal Mengajar: Kop Gambar, Ukuran Halaman, Preview PDF/Excel */}
      <ReportFormatSettingsModal
        open={formatModalOpen}
        mode="journal"
        initialTab={formatInitialTab}
        year={viewYear}
        monthIndex={viewMonth}
        categoryFilter={filterCategory}
        db={db}
        onClose={() => setFormatModalOpen(false)}
        onSaveSettings={onUpdateJournalSettings}
      />

      {/* Info Teknis Penggunaan Terusan Otomatis */}
      <TerusanInfoModal
        open={infoModalOpen}
        context="journal"
        onClose={() => setInfoModalOpen(false)}
      />
    </div>
  );
};
