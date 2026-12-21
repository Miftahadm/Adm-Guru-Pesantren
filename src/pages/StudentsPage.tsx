import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  Edit3,
  FileJson,
  FileSpreadsheet,
  Landmark,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppDatabase, ClassRoom, Gender, Student, StudentBsiInfo } from '../types';
import { CloudSyncState } from '../utils/cloudSync';
import {
  downloadStudentExcelTemplate,
  exportStudentsOfficial,
  ParsedStudentRow,
  parseStudentsFromExcel,
} from '../utils/exportOfficial';
import {
  applyStudentJsonImport,
  exportStudentRosterJson,
  ParsedStudentJsonResult,
  parseStudentRosterJson,
} from '../utils/studentJsonImport';
import { ExportButtons } from '../components/ExportButtons';

interface StudentsPageProps {
  db: AppDatabase;
  onUpdateStudents: (next: Student[]) => void;
  onApplyClassesStudentsBsi?: (next: {
    classes: ClassRoom[];
    students: Student[];
    bsiInfo?: StudentBsiInfo | null;
  }) => void;
  cloudSyncEnabled?: boolean;
  cloudSyncStatus?: CloudSyncState;
}

export const StudentsPage: React.FC<StudentsPageProps> = ({
  db,
  onUpdateStudents,
  onApplyClassesStudentsBsi,
  cloudSyncEnabled = false,
  cloudSyncStatus = 'idle',
}) => {
  const [selectedClassId, setSelectedClassId] = useState(db.classes[0]?.id || '');
  const [modalOpen, setModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [nis, setNis] = useState('');
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('L');
  const [bsiAccount, setBsiAccount] = useState('');
  const [bsiAccountName, setBsiAccountName] = useState('');

  // Excel import state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importFilename, setImportFilename] = useState('');
  const [parsedRows, setParsedRows] = useState<ParsedStudentRow[]>([]);
  const [importError, setImportError] = useState('');

  // JSON import state (Data Siswa, Kelas & BSI)
  const jsonFileInputRef = useRef<HTMLInputElement>(null);
  const [jsonFilename, setJsonFilename] = useState('');
  const [jsonText, setJsonText] = useState('');
  const [jsonMode, setJsonMode] = useState<'merge' | 'replace'>('merge');
  const [jsonError, setJsonError] = useState('');
  const [jsonPreview, setJsonPreview] = useState<ParsedStudentJsonResult | null>(null);

  // Reset modal state
  const [alsoClearClasses, setAlsoClearClasses] = useState(false);

  // Search & filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | Gender>('all');

  const activeClass = useMemo(
    () => db.classes.find((c) => c.id === selectedClassId) || db.classes[0],
    [db.classes, selectedClassId]
  );

  const classStudents = useMemo(
    () =>
      activeClass
        ? db.students
            .filter((s) => s.classId === activeClass.id)
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [activeClass, db.students]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classStudents.filter((s) => {
      if (genderFilter !== 'all' && s.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.nis || '').toLowerCase().includes(q) ||
        (s.bsiAccount || '').toLowerCase().includes(q) ||
        (s.bsiAccountName || '').toLowerCase().includes(q)
      );
    });
  }, [classStudents, genderFilter, searchQuery]);

  const { maleCount, femaleCount } = useMemo(() => {
    let male = 0;
    let female = 0;
    for (const s of classStudents) {
      if (s.gender === 'L') male += 1;
      else if (s.gender === 'P') female += 1;
    }
    return { maleCount: male, femaleCount: female };
  }, [classStudents]);

  const totalBsiStudents = useMemo(
    () => db.students.filter((s) => Boolean(s.bsiAccount?.trim())).length,
    [db.students]
  );

  const hasBsiSummary =
    totalBsiStudents > 0 ||
    Boolean(db.bsiInfo?.accountNumber) ||
    Boolean(db.bsiInfo?.extraRecords?.length);

  const handleExportJsonRoster = () => {
    const res = exportStudentRosterJson(db);
    showFeedback(
      `Ekspor JSON selesai: ${res.studentCount} siswa, ${res.classCount} kelas${res.bsiCount > 0 ? `, ${res.bsiCount} data BSI` : ''} (${res.filename}).`
    );
  };

  const showFeedback = (msg: string) => {
    setFeedbackMessage(msg);
  };

  const applyRosterUpdate = (next: {
    classes: ClassRoom[];
    students: Student[];
    bsiInfo?: StudentBsiInfo | null;
  }) => {
    if (onApplyClassesStudentsBsi) {
      onApplyClassesStudentsBsi(next);
    } else {
      onUpdateStudents(next.students);
    }
  };

  const openAddModal = () => {
    setEditingId(null);
    setNis('');
    setName('');
    setGender('L');
    setBsiAccount('');
    setBsiAccountName('');
    setModalOpen(true);
  };

  const openEditModal = (stu: Student) => {
    setEditingId(stu.id);
    setNis(stu.nis);
    setName(stu.name);
    setGender(stu.gender);
    setBsiAccount(stu.bsiAccount || '');
    setBsiAccountName(stu.bsiAccountName || '');
    setModalOpen(true);
  };

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClass || !name.trim()) return;
    const cleanBsi = bsiAccount.trim();
    const cleanBsiName = bsiAccountName.trim();
    if (editingId) {
      onUpdateStudents(
        db.students.map((s) =>
          s.id === editingId
            ? {
                ...s,
                nis: nis.trim(),
                name: name.trim(),
                gender,
                bsiAccount: cleanBsi || undefined,
                bsiAccountName: cleanBsiName || undefined,
              }
            : s
        )
      );
    } else {
      onUpdateStudents([
        ...db.students,
        {
          id: `stu_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          classId: activeClass.id,
          nis: nis.trim(),
          name: name.trim(),
          gender,
          ...(cleanBsi ? { bsiAccount: cleanBsi } : {}),
          ...(cleanBsiName ? { bsiAccountName: cleanBsiName } : {}),
        },
      ]);
    }
    setModalOpen(false);
  };

  const handleDelete = (id: string) => {
    onUpdateStudents(db.students.filter((s) => s.id !== id));
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    setImportFilename(file.name);
    try {
      const rows = await parseStudentsFromExcel(file);
      if (rows.length === 0) {
        setImportError('File tidak memiliki baris data santri di bawah header.');
        setParsedRows([]);
      } else {
        setParsedRows(rows);
      }
    } catch {
      setImportError('Gagal membaca file Excel. Pastikan format .xlsx atau .csv valid.');
      setParsedRows([]);
    }
    e.target.value = '';
  };

  const validRows = parsedRows.filter((r) => r.valid && r.gender);
  const invalidRows = parsedRows.filter((r) => !r.valid);

  const handleCommitImport = () => {
    if (!activeClass || validRows.length === 0) return;
    const newStudents: Student[] = validRows.map((row, idx) => ({
      id: `stu_${Date.now()}_${idx}`,
      classId: activeClass.id,
      nis: row.nis,
      name: row.name,
      gender: row.gender as Gender,
    }));
    onUpdateStudents([...db.students, ...newStudents]);
    setParsedRows([]);
    setImportFilename('');
    setImportModalOpen(false);
    showFeedback(
      `Berhasil mengimpor ${newStudents.length} santri ke ${activeClass.name}${cloudSyncEnabled ? ' · Tersinkron otomatis ke semua perangkat.' : '.'}`
    );
  };

  // JSON Import Handlers
  const openJsonImportModal = () => {
    setJsonFilename('');
    setJsonText('');
    setJsonError('');
    setJsonPreview(null);
    setJsonMode('merge');
    setJsonModalOpen(true);
  };

  const parseJsonPreview = (raw: string) => {
    setJsonError('');
    if (!raw.trim()) {
      setJsonPreview(null);
      return;
    }
    try {
      const parsed = parseStudentRosterJson(raw);
      setJsonPreview(parsed);
    } catch (err) {
      setJsonPreview(null);
      setJsonError(err instanceof Error ? err.message : 'Format JSON tidak dikenali.');
    }
  };

  const handleJsonFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setJsonFilename(file.name);
    try {
      const content = await file.text();
      setJsonText(content);
      parseJsonPreview(content);
    } catch {
      setJsonPreview(null);
      setJsonError('Gagal membaca file JSON.');
    }
  };

  const handleCommitJsonImport = () => {
    if (!jsonPreview) {
      parseJsonPreview(jsonText);
      return;
    }
    const result = applyStudentJsonImport(db, jsonPreview, jsonMode);
    applyRosterUpdate({
      classes: result.nextClasses,
      students: result.nextStudents,
      bsiInfo: result.nextBsiInfo,
    });
    if (result.nextClasses.length > 0 && !result.nextClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(result.nextClasses[0].id);
    }
    setJsonModalOpen(false);
    setJsonText('');
    setJsonFilename('');
    setJsonPreview(null);

    const syncNote = cloudSyncEnabled
      ? ' · Otomatis diterapkan ke semua perangkat akun Google.'
      : ' · Disimpan di perangkat ini (masuk akun Google agar otomatis berlaku di semua perangkat).';
    showFeedback(
      `Impor JSON selesai (${jsonMode === 'replace' ? 'ganti semua' : 'gabung/perbarui'}): ${result.nextStudents.length} siswa, ${result.nextClasses.length} kelas${jsonPreview.bsiCount > 0 ? `, ${jsonPreview.bsiCount} data BSI` : ''}${syncNote}`
    );
  };

  // Reset Handlers
  const handleResetCurrentClass = () => {
    if (!activeClass) return;
    const remaining = db.students.filter((s) => s.classId !== activeClass.id);
    onUpdateStudents(remaining);
    setResetModalOpen(false);
    showFeedback(
      `Data santri kelas ${activeClass.name} berhasil direset${cloudSyncEnabled ? ' · Tersinkron otomatis ke semua perangkat.' : '.'}`
    );
  };

  const handleResetAllStudents = () => {
    const nextClasses = alsoClearClasses ? [] : db.classes;
    applyRosterUpdate({
      classes: nextClasses,
      students: [],
      bsiInfo: null,
    });
    if (alsoClearClasses) {
      setSelectedClassId('');
    }
    setAlsoClearClasses(false);
    setResetModalOpen(false);
    showFeedback(
      `${alsoClearClasses ? 'Seluruh data Siswa, Kelas, dan BSI' : 'Seluruh data Siswa dan BSI'} berhasil direset${cloudSyncEnabled ? ' · Tersinkron otomatis ke semua perangkat.' : '.'}`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
            Data Santri / Siswa {activeClass ? activeClass.name : ''}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {activeClass
              ? `${classStudents.length} santri · ${maleCount} laki-laki · ${femaleCount} perempuan`
              : `${db.students.length} santri · ${db.classes.length} kelas`}
            {totalBsiStudents > 0 ? ` · ${totalBsiStudents} akun BSI` : ''}
          </p>
        </div>

        <ExportButtons
          compact
          onExportPDF={() =>
            exportStudentsOfficial({
              format: 'pdf',
              branding: db.branding,
              profile: db.profile,
              classRoom: activeClass || null,
              students: db.students,
              classes: db.classes,
            })
          }
          onExportExcel={() =>
            exportStudentsOfficial({
              format: 'excel',
              branding: db.branding,
              profile: db.profile,
              classRoom: activeClass || null,
              students: db.students,
              classes: db.classes,
            })
          }
        />
      </div>

      {/* Feedback Banner */}
      {feedbackMessage && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 flex items-start justify-between gap-3 text-xs text-emerald-950 dark:text-emerald-100">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span className="font-medium leading-relaxed">{feedbackMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-100 font-semibold shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* BSI Summary Strip */}
      {hasBsiSummary && (
        <div className="rounded-2xl bg-teal-50/70 border border-teal-200 dark:border-teal-800/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <Landmark className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-teal-950 dark:text-teal-100">
                Data BSI Terhubung ({db.bsiInfo?.bankName || 'Bank Syariah Indonesia'})
              </p>
              <p className="text-[11px] text-teal-800 dark:text-teal-300 mt-0.5 break-words">
                {db.bsiInfo?.accountNumber
                  ? `Rekening/VA: ${db.bsiInfo.accountNumber}${db.bsiInfo.accountName ? ` · a.n. ${db.bsiInfo.accountName}` : ''}`
                  : `${totalBsiStudents} santri memiliki nomor rekening/VA BSI`}
                {db.bsiInfo?.updatedAt
                  ? ` · Diperbarui ${new Date(db.bsiInfo.updatedAt).toLocaleString('id-ID')}`
                  : ''}
              </p>
            </div>
          </div>
          {cloudSyncEnabled && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 glass:bg-white/68 border border-teal-200 dark:border-teal-800/70 text-[11px] font-semibold text-teal-900 dark:text-teal-200 shrink-0 self-start sm:self-auto">
              <Cloud className="w-3.5 h-3.5" />
              {cloudSyncStatus === 'syncing' ? 'Menyinkronkan...' : 'Berlaku di semua perangkat'}
            </span>
          )}
        </div>
      )}

      {/* Class Filter Tabs & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {db.classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setSelectedClassId(cls.id)}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                activeClass?.id === cls.id
                  ? 'bg-emerald-800 text-white'
                  : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={!activeClass}
            onClick={openAddModal}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 disabled:opacity-50 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Manual
          </button>
          <button
            type="button"
            disabled={!activeClass}
            onClick={() => {
              setParsedRows([]);
              setImportFilename('');
              setImportError('');
              setImportModalOpen(true);
            }}
            className="min-h-[42px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Impor Excel
          </button>
          <button
            type="button"
            onClick={openJsonImportModal}
            className="min-h-[42px] px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileJson className="w-4 h-4" />
            Impor JSON Siswa
          </button>
          <button
            type="button"
            onClick={handleExportJsonRoster}
            disabled={db.students.length === 0 && db.classes.length === 0 && !db.bsiInfo}
            className="min-h-[42px] px-3.5 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/50 glass:bg-teal-50/65 hover:bg-teal-100 dark:hover:bg-teal-900/70 disabled:opacity-40 text-teal-900 dark:text-teal-200 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            title="Ekspor JSON Data Siswa, Kelas & BSI"
          >
            <Download className="w-4 h-4" />
            Ekspor JSON
          </button>
          <button
            type="button"
            onClick={() => {
              setAlsoClearClasses(false);
              setResetModalOpen(true);
            }}
            disabled={db.students.length === 0 && db.classes.length === 0 && !db.bsiInfo}
            className="min-h-[42px] px-3.5 rounded-xl border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 disabled:opacity-40 text-rose-700 dark:text-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Reset
          </button>
        </div>
      </div>

      {/* Quick Search & Gender Filter */}
      {activeClass && classStudents.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, NIS, atau no. BSI..."
              className="w-full min-h-[40px] pl-10 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-xs sm:text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 dark:text-slate-500 hover:text-slate-700"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Semua (${classStudents.length})` },
                { id: 'L', label: `L (${maleCount})` },
                { id: 'P', label: `P (${femaleCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGenderFilter(opt.id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-colors tabular-nums ${
                  genderFilter === opt.id
                    ? 'bg-emerald-800 text-white'
                    : 'bg-white dark:bg-slate-900 glass:bg-white/70 border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Student List */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 overflow-hidden">
        {!activeClass ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Belum ada data Kelas maupun Santri
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Klik tombol <strong>Impor JSON Siswa</strong> untuk memuat daftar Siswa, Kelas, dan
              BSI sekaligus (otomatis berlaku di semua perangkat).
            </p>
          </div>
        ) : classStudents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Belum ada data santri di {activeClass.name}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Tambahkan manual, impor dari file Excel (.xlsx), atau gunakan{' '}
              <strong>Impor JSON Siswa</strong>.
            </p>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Tidak ada santri yang cocok dengan pencarian
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setGenderFilter('all');
              }}
              className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
            >
              Reset filter &amp; pencarian
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55">
            {filteredStudents.map((stu, idx) => (
              <div
                key={stu.id}
                className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/70 glass:hover:bg-white/60"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono text-xs font-semibold text-slate-400 dark:text-slate-500 w-6 text-right tabular-nums shrink-0">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{stu.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex flex-wrap items-center gap-x-1.5">
                      <span>{stu.gender === 'L' ? 'Laki-laki' : 'Perempuan'}</span>
                      {stu.nis && <span>· NIS {stu.nis}</span>}
                      {stu.bsiAccount && (
                        <span className="text-teal-800 dark:text-teal-300 font-medium">
                          · BSI {stu.bsiAccount}
                          {stu.bsiAccountName ? ` (${stu.bsiAccountName})` : ''}
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(stu)}
                    className="w-10 h-10 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 flex items-center justify-center text-slate-500 dark:text-slate-400"
                    aria-label={`Edit ${stu.name}`}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(stu.id)}
                    className="w-10 h-10 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center text-slate-400 dark:text-slate-500"
                    aria-label={`Hapus ${stu.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveStudent}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Data Santri' : `Tambah Santri · ${activeClass?.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Nama Lengkap Santri
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Alif Ramadhan"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                NIS / Nomor Induk (opsional)
              </label>
              <input
                type="text"
                value={nis}
                onChange={(e) => setNis(e.target.value)}
                placeholder="Contoh: 20260715"
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Jenis Kelamin
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setGender('L')}
                  className={`min-h-[44px] rounded-xl border text-sm font-medium ${
                    gender === 'L'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Laki-laki (L)
                </button>
                <button
                  type="button"
                  onClick={() => setGender('P')}
                  className={`min-h-[44px] rounded-xl border text-sm font-medium ${
                    gender === 'P'
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Perempuan (P)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  No. VA / Rekening BSI (opsional)
                </label>
                <input
                  type="text"
                  value={bsiAccount}
                  onChange={(e) => setBsiAccount(e.target.value)}
                  placeholder="Contoh: 7123456789"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Atas Nama BSI (opsional)
                </label>
                <input
                  type="text"
                  value={bsiAccountName}
                  onChange={(e) => setBsiAccountName(e.target.value)}
                  placeholder="Nama pemilik rekening"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-6 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import from Excel 3-Step Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Impor Santri dari Excel
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Tujuan: {activeClass?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Unduh template</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Kolom: No, NIS, Nama, Jenis Kelamin (L/P)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={downloadStudentExcelTemplate}
                  className="w-full min-h-[42px] rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Unduh template_siswa_trubus_iman.xlsx
                </button>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-6 h-6 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Pilih file yang sudah diisi
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Isi di Excel/WPS/Google Sheets, lalu pilih file .xlsx atau .csv
                    </p>
                  </div>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-600 glass:border-white/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Upload className="w-4 h-4" />
                  {importFilename
                    ? `File dipilih: ${importFilename}`
                    : 'Pilih file .xlsx atau .csv'}
                </button>
                {importError && <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{importError}</p>}
              </div>

              {parsedRows.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 bg-emerald-50/40 dark:bg-emerald-950/35 glass:bg-emerald-50/45 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-emerald-800 text-white text-xs font-bold flex items-center justify-center shrink-0">
                        3
                      </span>
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Periksa sebelum dimasukkan
                      </p>
                    </div>
                    <p className="text-xs font-semibold tabular-nums">
                      <span className="text-emerald-800 dark:text-emerald-300">{validRows.length} siap</span>
                      {invalidRows.length > 0 && (
                        <span className="text-amber-700 dark:text-amber-400">
                          {' '}
                          · {invalidRows.length} perlu diperbaiki
                        </span>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={validRows.length === 0}
                    onClick={handleCommitImport}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
                  >
                    Masukkan {validRows.length} santri ke {activeClass?.name}
                  </button>

                  <div className="max-h-48 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55">
                    {parsedRows.map((row) => (
                      <div
                        key={row.rowNumber}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">{row.name}</p>
                          <p className="text-slate-500 dark:text-slate-400">
                            Baris {row.rowNumber} · {row.gender || '?'}{' '}
                            {row.nis ? `· ${row.nis}` : ''}
                          </p>
                        </div>
                        {row.valid ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            OK
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-medium shrink-0">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            {row.error}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Impor JSON Siswa, Kelas & BSI Modal */}
      {jsonModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Impor JSON Siswa, Kelas, dan BSI"
        >
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 bg-gradient-to-r from-[#064E3B] to-[#0F766E] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <FileJson className="w-5 h-5 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold truncate">
                    Impor JSON Siswa, Kelas &amp; BSI
                  </h3>
                  <p className="text-[11px] text-emerald-100 truncate">
                    {cloudSyncEnabled
                      ? 'Perubahan otomatis disinkronkan ke semua perangkat akun Google'
                      : 'Masuk akun Google agar otomatis tersinkron ke semua perangkat'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setJsonModalOpen(false)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              {/* File upload */}
              <div>
                <input
                  ref={jsonFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    void handleJsonFileChange(e);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => jsonFileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-dashed border-teal-400 bg-teal-50/70 hover:bg-teal-50 text-teal-900 dark:text-teal-200 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  {jsonFilename ? `File dipilih: ${jsonFilename}` : 'Pilih File JSON (.json)'}
                </button>
              </div>

              {/* Paste JSON */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Atau Tempel Isi JSON Data Siswa, Kelas &amp; BSI
                </label>
                <textarea
                  rows={6}
                  value={jsonText}
                  onChange={(e) => {
                    setJsonText(e.target.value);
                    parseJsonPreview(e.target.value);
                  }}
                  placeholder={`Contoh format JSON:\n{\n  "classes": ["Kelas 7A", "Kelas 7B"],\n  "students": [\n    {"nis":"202601","name":"Ahmad Fauzi","className":"Kelas 7A","gender":"L","bsi":"7123456789"}\n  ],\n  "bsi": {"bankName":"BSI","accountNumber":"7000123456"}\n}`}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 text-xs font-mono focus:border-teal-700 focus:outline-none"
                />
              </div>

              {jsonError && (
                <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 glass:bg-rose-50/65 border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{jsonError}</span>
                </div>
              )}

              {/* Import Mode */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Mode Penerapan</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setJsonMode('merge')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      jsonMode === 'merge'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                        : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
                    }`}
                  >
                    <p className="text-xs font-bold">Gabung / Perbarui</p>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      Menambah data baru &amp; memperbarui yang cocok tanpa menghapus riwayat.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setJsonMode('replace')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      jsonMode === 'replace'
                        ? 'border-teal-700 bg-teal-50 text-teal-950'
                        : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
                    }`}
                  >
                    <p className="text-xs font-bold">Ganti Semua</p>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      Mengganti penuh Data Siswa, Kelas &amp; BSI di semua perangkat.
                    </p>
                  </button>
                </div>
              </div>

              {/* Preview Card */}
              {jsonPreview && (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 bg-emerald-50/50 p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <p className="text-xs font-bold">Data JSON Siap Diimpor</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-emerald-200/80 dark:border-emerald-800/65 glass:border-emerald-200/75 p-2.5">
                      <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {jsonPreview.students.length}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Siswa</p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-emerald-200/80 dark:border-emerald-800/65 glass:border-emerald-200/75 p-2.5">
                      <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {jsonPreview.classes.length}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Kelas</p>
                    </div>
                    <div className="rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-emerald-200/80 dark:border-emerald-800/65 glass:border-emerald-200/75 p-2.5">
                      <p className="text-lg font-bold text-teal-800 dark:text-teal-300 tabular-nums">
                        {jsonPreview.bsiCount}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Data BSI</p>
                    </div>
                  </div>
                  {jsonPreview.students.length > 0 && (
                    <div className="max-h-36 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55">
                      {jsonPreview.students.slice(0, 8).map((s, i) => (
                        <div
                          key={`${s.nis || s.name}_${i}`}
                          className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {s.name} ({s.gender})
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 shrink-0 truncate">
                            {s.className}
                            {s.bsiAccount ? ` · BSI ${s.bsiAccount}` : ''}
                          </span>
                        </div>
                      ))}
                      {jsonPreview.students.length > 8 && (
                        <p className="px-3 py-1.5 text-[11px] text-slate-400 dark:text-slate-500 text-center">
                          ...dan {jsonPreview.students.length - 8} siswa lainnya
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setJsonModalOpen(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!jsonPreview}
                  onClick={handleCommitJsonImport}
                  className="min-h-[42px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <FileJson className="w-4 h-4" />
                  Terapkan ke Semua Perangkat
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {resetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Reset Data Siswa"
        >
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-900/55 glass:bg-rose-100/72 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Reset Data Siswa</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {cloudSyncEnabled
                      ? 'Perubahan akan otomatis disinkronkan ke semua perangkat.'
                      : 'Tindakan ini akan mengosongkan data siswa di perangkat ini.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {activeClass && classStudents.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetCurrentClass}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/45 glass:bg-amber-50/65 hover:bg-amber-100 dark:hover:bg-amber-900/70 text-amber-950 dark:text-amber-100 text-xs sm:text-sm font-semibold text-left flex items-center justify-between gap-2"
                >
                  <span>Reset kelas {activeClass.name} saja</span>
                  <span className="text-xs tabular-nums opacity-80">
                    {classStudents.length} santri
                  </span>
                </button>
              )}

              <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoClearClasses}
                  onChange={(e) => setAlsoClearClasses(e.target.checked)}
                  className="w-4 h-4 rounded accent-rose-600"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
                  Hapus juga seluruh daftar Kelas ({db.classes.length} kelas)
                </span>
              </label>

              <button
                type="button"
                onClick={handleResetAllStudents}
                className="w-full min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                {alsoClearClasses
                  ? 'Reset Semua Siswa, Kelas & BSI'
                  : `Reset Semua Siswa & BSI (${db.students.length} santri)`}
              </button>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
