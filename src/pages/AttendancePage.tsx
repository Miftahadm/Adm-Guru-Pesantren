import React, { useMemo, useState } from 'react';
import {
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { AppDatabase, AttendanceRecord, AttendanceStatus } from '../types';
import { formatLocalDateISO } from '../data/defaultData';
import { exportAttendanceOfficial, formatIndonesianDate } from '../utils/exportOfficial';
import { isKaldikHolidayDate } from '../utils/kaldikPondok';
import { ExportButtons } from '../components/ExportButtons';

interface AttendancePageProps {
  db: AppDatabase;
  onUpdateAttendances: (next: AttendanceRecord[]) => void;
  onOpenStudents: () => void;
}

const STATUSES: Array<{ code: AttendanceStatus; label: string; activeClass: string }> = [
  { code: 'H', label: 'Hadir', activeClass: 'bg-emerald-700 text-white border-emerald-700' },
  { code: 'S', label: 'Sakit', activeClass: 'bg-sky-700 text-white border-sky-700' },
  { code: 'I', label: 'Izin', activeClass: 'bg-amber-600 text-white border-amber-600' },
  { code: 'A', label: 'Alpa', activeClass: 'bg-rose-700 text-white border-rose-700' },
];

type AttendanceFilter = 'all' | 'unmarked' | AttendanceStatus;

export const AttendancePage: React.FC<AttendancePageProps> = ({
  db,
  onUpdateAttendances,
  onOpenStudents,
}) => {
  const todayISO = formatLocalDateISO();
  const [selectedClassId, setSelectedClassId] = useState(db.classes[0]?.id || '');
  const [selectedSubject, setSelectedSubject] = useState('Harian');
  const [dateISO, setDateISO] = useState(todayISO);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<AttendanceFilter>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const activeClass = db.classes.find((c) => c.id === selectedClassId) || db.classes[0];
  const classStudents = useMemo(
    () =>
      activeClass
        ? db.students
            .filter((s) => s.classId === activeClass.id)
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [activeClass, db.students]
  );

  const subjectOptions = ['Harian', ...(activeClass?.subjects || [])];
  const recordId = `${dateISO}_${activeClass?.id || ''}_${selectedSubject}`;
  const currentRecord = db.attendances.find((a) => a.id === recordId);
  const entries = currentRecord?.entries || {};

  const shiftDate = (days: number) => {
    const d = new Date(`${dateISO}T12:00:00`);
    d.setDate(d.getDate() + days);
    setDateISO(formatLocalDateISO(d));
    setConfirmClear(false);
  };

  const saveEntries = (nextEntries: Record<string, AttendanceStatus>) => {
    if (!activeClass) return;
    const updated: AttendanceRecord = {
      id: recordId,
      date: dateISO,
      classId: activeClass.id,
      subject: selectedSubject,
      entries: nextEntries,
      updatedAt: new Date().toISOString(),
    };
    const exists = db.attendances.some((a) => a.id === recordId);
    if (exists) {
      onUpdateAttendances(db.attendances.map((a) => (a.id === recordId ? updated : a)));
    } else {
      onUpdateAttendances([...db.attendances, updated]);
    }
  };

  const handleMarkStatus = (studentId: string, status: AttendanceStatus) => {
    saveEntries({ ...entries, [studentId]: status });
  };

  const handleMarkAllPresent = () => {
    const all: Record<string, AttendanceStatus> = {};
    classStudents.forEach((s) => {
      all[s.id] = 'H';
    });
    saveEntries(all);
    setConfirmClear(false);
  };

  const handleClearToday = () => {
    onUpdateAttendances(db.attendances.filter((a) => a.id !== recordId));
    setConfirmClear(false);
  };

  const counts = useMemo(() => {
    const next = { H: 0, S: 0, I: 0, A: 0, marked: 0 };
    for (const s of classStudents) {
      const st = entries[s.id];
      if (st) {
        next[st]++;
        next.marked++;
      }
    }
    return next;
  }, [classStudents, entries]);

  const completionPct =
    classStudents.length > 0 ? Math.round((counts.marked / classStudents.length) * 100) : 0;

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classStudents.filter((s) => {
      const st = entries[s.id];
      if (statusFilter === 'unmarked' && st) return false;
      if (statusFilter !== 'all' && statusFilter !== 'unmarked' && st !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || (s.nis || '').toLowerCase().includes(q);
    });
  }, [classStudents, entries, searchQuery, statusFilter]);

  const handleExport = (format: 'pdf' | 'excel') => {
    if (!activeClass) return;
    exportAttendanceOfficial({
      format,
      mode: 'summary',
      branding: db.branding,
      profile: db.profile,
      classRoom: activeClass,
      subject: selectedSubject,
      students: classStudents,
      records: db.attendances,
      startDate: dateISO,
      endDate: dateISO,
    });
  };

  const kaldikDay = isKaldikHolidayDate(db.academicCalendar, dateISO);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Absensi {activeClass?.name || ''}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            {counts.marked}/{classStudents.length} terisi ({completionPct}%) · {selectedSubject}
          </p>
        </div>

        <ExportButtons
          compact
          onExportPDF={() => handleExport('pdf')}
          onExportExcel={() => handleExport('excel')}
        />
      </div>

      {/* Filters Card */}
      <div className="rounded-2xl bg-white border border-slate-200/90 p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {db.classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => {
                setSelectedClassId(cls.id);
                setSelectedSubject('Harian');
                setConfirmClear(false);
              }}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeClass?.id === cls.id
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cls.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {subjectOptions.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => {
                setSelectedSubject(subj);
                setConfirmClear(false);
              }}
              className={`min-h-[32px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedSubject === subj
                  ? 'bg-emerald-100 text-emerald-950 font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {subj}
            </button>
          ))}
        </div>

        {/* Date Selector */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => shiftDate(-1)}
            className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600"
            aria-label="Hari sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <input
              type="date"
              value={dateISO}
              onChange={(e) => {
                setDateISO(e.target.value);
                setConfirmClear(false);
              }}
              className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs sm:text-sm font-medium text-slate-800 focus:border-emerald-700 focus:outline-none"
            />
            <span className="hidden sm:inline text-xs text-slate-500">
              {formatIndonesianDate(dateISO)}
            </span>
            {dateISO !== todayISO && (
              <button
                type="button"
                onClick={() => {
                  setDateISO(todayISO);
                  setConfirmClear(false);
                }}
                className="min-h-[32px] px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
              >
                Hari Ini
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => shiftDate(1)}
            className="w-9 h-9 rounded-lg border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600"
            aria-label="Hari berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {kaldikDay.allEvents.length > 0 && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs ${
            kaldikDay.isHoliday
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-950'
          }`}
        >
          <span className="font-semibold">
            {kaldikDay.isHoliday ? 'Libur KBM' : 'Agenda Kaldik'}:
          </span>{' '}
          {kaldikDay.allEvents.map((e) => e.title).join(' · ')}
        </div>
      )}

      {/* Live Counters */}
      <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
        {[
          { key: 'H' as const, label: 'Hadir', value: counts.H, cls: 'bg-emerald-50 border-emerald-200/80 text-emerald-900' },
          { key: 'S' as const, label: 'Sakit', value: counts.S, cls: 'bg-sky-50 border-sky-200/80 text-sky-900' },
          { key: 'I' as const, label: 'Izin', value: counts.I, cls: 'bg-amber-50 border-amber-200/80 text-amber-900' },
          { key: 'A' as const, label: 'Alpa', value: counts.A, cls: 'bg-rose-50 border-rose-200/80 text-rose-900' },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setStatusFilter((prev) => (prev === item.key ? 'all' : item.key))}
            className={`rounded-2xl border p-3 text-center transition-all ${item.cls} ${
              statusFilter === item.key ? 'ring-2 ring-slate-900/20' : ''
            }`}
          >
            <p className="font-mono text-2xl font-bold tabular-nums">{item.value}</p>
            <p className="text-xs font-medium mt-0.5">{item.label}</p>
          </button>
        ))}
      </div>

      {/* Completion Bar */}
      {classStudents.length > 0 && (
        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-emerald-700 transition-all duration-200"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      )}

      {/* Quick Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleMarkAllPresent}
          disabled={classStudents.length === 0}
          className="flex-1 min-w-[140px] min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <CheckCheck className="w-4 h-4" />
          Semua Hadir
        </button>

        {counts.marked > 0 && !confirmClear && (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="min-h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Kosongkan
          </button>
        )}

        {confirmClear && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleClearToday}
              className="min-h-[42px] px-3.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
            >
              Ya, Hapus Isian
            </button>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700"
            >
              Batal
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenStudents}
          className="min-h-[42px] px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Users className="w-4 h-4" />
          Data Santri
        </button>
      </div>

      {/* Search & Status Filter */}
      {classStudents.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama atau NIS santri..."
              className="w-full min-h-[40px] rounded-xl bg-white border border-slate-200 pl-9 pr-9 text-xs sm:text-sm focus:border-emerald-700 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="w-7 h-7 rounded-lg hover:bg-slate-100 text-slate-400 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2"
                aria-label="Hapus pencarian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 self-start sm:self-auto">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'unmarked', label: 'Belum Diisi' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Attendance Tap List */}
      <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden">
        {classStudents.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-700">Belum ada santri di kelas ini</p>
            <button
              type="button"
              onClick={onOpenStudents}
              className="mt-3 min-h-[42px] px-4 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
            >
              Tambah / Impor Data Santri
            </button>
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">Tidak ada santri yang cocok</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              className="text-xs font-semibold text-emerald-800 hover:underline"
            >
              Tampilkan semua santri
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredStudents.map((stu, idx) => {
              const currentStatus = entries[stu.id];
              return (
                <div
                  key={stu.id}
                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-slate-400 w-5 text-right tabular-nums shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{stu.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {stu.gender === 'L' ? 'Putra' : 'Putri'}
                        {stu.nis ? ` · NIS ${stu.nis}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {STATUSES.map((st) => {
                      const active = currentStatus === st.code;
                      return (
                        <button
                          key={st.code}
                          type="button"
                          onClick={() => handleMarkStatus(stu.id, st.code)}
                          aria-label={`${stu.name} ${st.label}`}
                          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border text-xs font-bold transition-colors ${
                            active
                              ? st.activeClass
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {st.code}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
