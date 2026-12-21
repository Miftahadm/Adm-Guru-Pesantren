import React, { useState } from 'react';
import { Bell, CheckCircle2, Copy, Edit3, Plus, RefreshCw, Trash2, Volume2, X } from 'lucide-react';
import { AppDatabase, DayOfWeek, ScheduleItem, ScheduleType } from '../types';
import { DAY_NAMES, DEFAULT_SUBJECTS, formatLocalDateISO, getTodayDayOfWeek, SHORT_DAY_NAMES } from '../data/defaultData';
import { buildAlarmSpeechText, playAlarmChime, speakIndonesian } from '../utils/audioAlarm';
import { exportScheduleOfficial } from '../utils/exportOfficial';
import { isKaldikHolidayDate } from '../utils/kaldikPondok';
import { ExportButtons } from '../components/ExportButtons';

interface SchedulePageProps {
  db: AppDatabase;
  onUpdateSchedules: (next: ScheduleItem[]) => void;
  onTriggerAlarmPreview: (schedule: ScheduleItem) => void;
}

const DAYS: DayOfWeek[] = [1, 2, 3, 4, 5, 6, 7];

export const SchedulePage: React.FC<SchedulePageProps> = ({
  db,
  onUpdateSchedules,
  onTriggerAlarmPreview,
}) => {
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() => getTodayDayOfWeek());
  const [modalOpen, setModalOpen] = useState(false);
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form state
  const [type, setType] = useState<ScheduleType>('mengajar');
  const [startTime, setStartTime] = useState('07:30');
  const [endTime, setEndTime] = useState('08:50');
  const [classId, setClassId] = useState(db.classes[0]?.id || '');
  const [subject, setSubject] = useState('Matematika');
  const [alarmLeadMinutes, setAlarmLeadMinutes] = useState<0 | 5 | 10 | 15>(5);
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [copyTargets, setCopyTargets] = useState<DayOfWeek[]>([]);

  const daySchedules = db.schedules
    .filter((s) => s.dayOfWeek === selectedDay)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const openNewModal = () => {
    setEditingId(null);
    setType('mengajar');
    setStartTime('07:30');
    setEndTime('08:50');
    setClassId(db.classes[0]?.id || '');
    setSubject(db.classes[0]?.subjects[0] || 'Matematika');
    setAlarmLeadMinutes(5);
    setActive(true);
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (item: ScheduleItem) => {
    setEditingId(item.id);
    setType(item.type);
    setStartTime(item.startTime);
    setEndTime(item.endTime);
    setClassId(item.classId || db.classes[0]?.id || '');
    setSubject(item.subject || '');
    setAlarmLeadMinutes(item.alarmLeadMinutes);
    setActive(item.active);
    setNotes(item.notes || '');
    setModalOpen(true);
  };

  const draftPreviewItem: ScheduleItem = {
    id: editingId || 'preview',
    dayOfWeek: selectedDay,
    type,
    startTime,
    endTime,
    classId: type === 'mengajar' ? classId : undefined,
    className:
      type === 'mengajar' ? db.classes.find((c) => c.id === classId)?.name || 'Kelas' : undefined,
    subject: type === 'mengajar' ? subject : undefined,
    alarmLeadMinutes,
    active,
    notes,
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cls = db.classes.find((c) => c.id === classId);
    const payload: ScheduleItem = {
      id: editingId || `sch_${Date.now()}`,
      dayOfWeek: selectedDay,
      type,
      startTime,
      endTime,
      classId: type === 'mengajar' ? classId : undefined,
      className: type === 'mengajar' ? cls?.name || 'Kelas' : undefined,
      subject: type === 'mengajar' ? subject.trim() || 'Mata Pelajaran' : undefined,
      alarmLeadMinutes,
      active,
      notes: notes.trim() || undefined,
    };

    if (editingId) {
      onUpdateSchedules(db.schedules.map((s) => (s.id === editingId ? payload : s)));
    } else {
      onUpdateSchedules([...db.schedules, payload]);
    }
    setModalOpen(false);
  };

  const handleToggleActive = (id: string) => {
    onUpdateSchedules(db.schedules.map((s) => (s.id === id ? { ...s, active: !s.active } : s)));
  };

  const handleDelete = (id: string) => {
    onUpdateSchedules(db.schedules.filter((s) => s.id !== id));
  };

  const handleCopySchedule = () => {
    if (copyTargets.length === 0 || daySchedules.length === 0) return;
    const preserved = db.schedules.filter((s) => !copyTargets.includes(s.dayOfWeek));
    const clones: ScheduleItem[] = [];
    copyTargets.forEach((targetDay) => {
      daySchedules.forEach((item, idx) => {
        clones.push({
          ...item,
          id: `sch_${Date.now()}_${targetDay}_${idx}`,
          dayOfWeek: targetDay,
        });
      });
    });
    onUpdateSchedules([...preserved, ...clones]);
    setCopyTargets([]);
    setCopyModalOpen(false);
  };

  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const handleSyncFromJournalAndLabu = () => {
    const existing = [...db.schedules];
    let addedCount = 0;

    // 1. Extract recurring weekly KBM slots from db.journals (in_class)
    for (const j of db.journals) {
      if (j.category !== 'in_class' || !j.date) continue;
      const parts = j.date.split('-').map(Number);
      if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) continue;
      const dow = getTodayDayOfWeek(new Date(parts[0], parts[1] - 1, parts[2]));
      const st = j.startTime || '07:30';
      const et = j.endTime || '08:50';
      const clsName = j.className || 'Kelas';
      const subj = j.subject || 'Mata Pelajaran';

      const duplicate = existing.some(
        (s) =>
          s.dayOfWeek === dow &&
          s.type === 'mengajar' &&
          s.startTime === st &&
          (s.className || '').toLowerCase() === clsName.toLowerCase()
      );

      if (!duplicate) {
        const matchedCls =
          db.classes.find((c) => c.id === j.classId) ||
          db.classes.find((c) => c.name.toLowerCase() === clsName.toLowerCase());
        existing.push({
          id: `sch_jrn_${dow}_${st.replace(':', '')}_${existing.length + 1}`,
          dayOfWeek: dow,
          type: 'mengajar',
          startTime: st,
          endTime: et,
          classId: matchedCls?.id || j.classId,
          className: matchedCls?.name || clsName,
          subject: subj,
          alarmLeadMinutes: 5,
          active: true,
          notes: j.jamKe ? `Jam Ke-${j.jamKe} (Sinkron dari Jurnal)` : 'Sinkron dari Jurnal',
        });
        addedCount++;
      }
    }

    // 2. Also extract any weekly slots from db.labuEntries not yet in schedules
    for (const lb of db.labuEntries || []) {
      const dow = lb.dayOfWeek;
      const clsName = lb.className || 'Kelas';
      const subj = lb.subject || 'Mata Pelajaran';
      const duplicate = existing.some(
        (s) =>
          s.dayOfWeek === dow &&
          s.type === 'mengajar' &&
          (s.className || '').toLowerCase() === clsName.toLowerCase() &&
          (s.subject || '').toLowerCase() === subj.toLowerCase()
      );
      if (!duplicate) {
        const matchedCls =
          db.classes.find((c) => c.id === lb.classId) ||
          db.classes.find((c) => c.name.toLowerCase() === clsName.toLowerCase());
        existing.push({
          id: `sch_labu_${dow}_${existing.length + 1}`,
          dayOfWeek: dow,
          type: 'mengajar',
          startTime: '07:30',
          endTime: '08:50',
          classId: matchedCls?.id || lb.classId,
          className: matchedCls?.name || clsName,
          subject: subj,
          alarmLeadMinutes: 5,
          active: true,
          notes: `Jam Ke-${lb.jamKe || '1-2'} (Sinkron dari Labu)`,
        });
        addedCount++;
      }
    }

    if (addedCount > 0) {
      onUpdateSchedules(existing);
      setSyncMessage(
        `Berhasil menyinkronkan ${addedCount} sesi jadwal mengajar mingguan otomatis dari Jurnal Mengajar & Labu.`
      );
    } else {
      setSyncMessage(
        'Seluruh pola kegiatan mengajar di Jurnal Mengajar & Labu sudah tercatat di Jadwal Mingguan.'
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Jadwal Mengajar</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Alarm suara otomatis menyapa nama Anda sebelum jam masuk &amp; tersinkron 2 arah dengan Jurnal/Labu
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSyncFromJournalAndLabu}
            className="min-h-[42px] px-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 glass:bg-teal-50/65 hover:bg-teal-100 dark:hover:bg-teal-900/70 border border-teal-200 dark:border-teal-800/70 text-teal-950 dark:text-teal-100 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            title="Susun/lengkapi jadwal mingguan otomatis dari data Jurnal Mengajar & Labu"
          >
            <RefreshCw className="w-3.5 h-3.5 text-teal-800 dark:text-teal-300" />
            Sinkron dari Jurnal &amp; Labu
          </button>
          <ExportButtons
            compact
            onExportPDF={() =>
              exportScheduleOfficial({
                format: 'pdf',
                branding: db.branding,
                profile: db.profile,
                schedules: db.schedules,
              })
            }
            onExportExcel={() =>
              exportScheduleOfficial({
                format: 'excel',
                branding: db.branding,
                profile: db.profile,
                schedules: db.schedules,
              })
            }
          />
          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Jadwal
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 px-4 py-3 text-xs text-emerald-950 dark:text-emerald-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span className="font-semibold">{syncMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-950 dark:hover:text-emerald-100 font-bold"
          >
            Tutup
          </button>
        </div>
      )}

      {(() => {
        const todayKaldik = isKaldikHolidayDate(db.academicCalendar, formatLocalDateISO());
        if (todayKaldik.allEvents.length === 0) return null;
        return (
          <div
            className={`rounded-2xl border px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
              todayKaldik.isHoliday
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-950'
            }`}
          >
            <div>
              <span className="font-bold">
                Rujukan Kaldik Pondok Hari Ini ({todayKaldik.isHoliday ? 'Hari Libur KBM' : 'Agenda Pondok'}):{' '}
              </span>
              <span>{todayKaldik.allEvents.map((e) => e.title).join(' · ')}</span>
            </div>
          </div>
        );
      })()}

      {/* Horizontal Day Selector */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-2 flex items-center gap-1.5 overflow-x-auto">
        {DAYS.map((day) => {
          const count = db.schedules.filter((s) => s.dayOfWeek === day).length;
          const isSelected = selectedDay === day;
          return (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`flex-1 min-w-[68px] min-h-[54px] rounded-xl px-2 py-2 text-center transition-colors ${
                isSelected
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
              }`}
            >
              <p className={`text-[11px] font-medium ${isSelected ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'}`}>
                {SHORT_DAY_NAMES[day]}
              </p>
              <p className="text-xs font-bold mt-0.5 tabular-nums">{count} sesi</p>
            </button>
          );
        })}
      </div>

      {/* Day Header & Copy Action */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
          Hari {DAY_NAMES[selectedDay]} · {daySchedules.length} jadwal
        </h2>
        {daySchedules.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setCopyTargets([]);
              setCopyModalOpen(true);
            }}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5"
          >
            <Copy className="w-3.5 h-3.5" />
            Salin jadwal {DAY_NAMES[selectedDay]} ke hari lain
          </button>
        )}
      </div>

      {/* Schedule List */}
      {daySchedules.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Belum ada jadwal untuk hari {DAY_NAMES[selectedDay]}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Ketuk tombol Tambah Jadwal atau tarik jadwal mingguan secara otomatis dari data Jurnal
            Mengajar &amp; Labu yang sudah ada.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={openNewModal}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Tambah Jadwal {DAY_NAMES[selectedDay]}
            </button>
            <button
              type="button"
              onClick={handleSyncFromJournalAndLabu}
              className="min-h-[44px] px-4 rounded-xl bg-teal-50 dark:bg-teal-950/50 glass:bg-teal-50/65 hover:bg-teal-100 dark:hover:bg-teal-900/70 border border-teal-200 dark:border-teal-800/70 text-teal-950 dark:text-teal-100 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4 text-teal-800 dark:text-teal-300" />
              Tarik Otomatis dari Jurnal &amp; Labu
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {daySchedules.map((item) => {
            const isBreak = item.type === 'istirahat';
            const isHome = item.type === 'pulang';
            return (
              <div
                key={item.id}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-opacity ${
                  isBreak
                    ? 'bg-amber-50/70 border-amber-200/80'
                    : isHome
                      ? 'bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border-slate-200 dark:border-slate-700 glass:border-white/75'
                      : 'bg-white dark:bg-slate-900 glass:bg-white/70 border-slate-200/90 dark:border-slate-800 glass:border-white/75'
                } ${item.active ? '' : 'opacity-60'}`}
              >
                <div className="flex items-start gap-4 min-w-0">
                  <div className="font-mono text-left shrink-0 min-w-[64px]">
                    <p className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">{item.startTime}</p>
                    <p className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">{item.endTime}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {item.type === 'mengajar'
                        ? `${item.className} · ${item.subject}`
                        : item.type === 'istirahat'
                          ? 'Istirahat'
                          : 'Waktu Pulang'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.notes ? `${item.notes} · ` : ''}
                      {item.alarmLeadMinutes === 0
                        ? 'Alarm tepat waktu'
                        : `Alarm ${item.alarmLeadMinutes} menit sebelumnya`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onTriggerAlarmPreview(item)}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 hover:text-emerald-900 text-xs font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5"
                    title="Uji tampilan & suara alarm"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    Uji Alarm
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 flex items-center justify-center text-slate-600 dark:text-slate-300"
                    aria-label="Edit jadwal"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 flex items-center justify-center text-slate-500 dark:text-slate-400"
                    aria-label="Hapus jadwal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.active}
                    onClick={() => handleToggleActive(item.id)}
                    className={`w-12 h-7 rounded-full p-0.5 transition-colors ${
                      item.active ? 'bg-emerald-700' : 'bg-slate-300'
                    }`}
                    title={item.active ? 'Nonaktifkan alarm' : 'Aktifkan alarm'}
                  >
                    <span
                      className={`block w-6 h-6 rounded-full bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl shadow-xs transition-transform ${
                        item.active ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Schedule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 glass:border-white/75 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Jadwal' : 'Tambah Jadwal'} · {DAY_NAMES[selectedDay]}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Jenis</label>
                <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 glass:bg-white/52">
                  {(['mengajar', 'istirahat', 'pulang'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      className={`min-h-[40px] rounded-lg text-xs font-semibold capitalize transition-colors ${
                        type === t ? 'bg-white dark:bg-slate-900 glass:bg-white/68 glass:backdrop-blur-xl text-emerald-900 dark:text-emerald-200 shadow-xs' : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Jam Mulai</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Jam Selesai</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm font-mono focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              </div>

              {type === 'mengajar' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">Kelas</label>
                    <div className="flex flex-wrap gap-2">
                      {db.classes.map((cls) => (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => setClassId(cls.id)}
                          className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold ${
                            classId === cls.id
                              ? 'border-emerald-700 bg-emerald-800 text-white'
                              : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65'
                          }`}
                        >
                          {cls.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                      Mata Pelajaran
                    </label>
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Ketik atau pilih mata pelajaran"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {DEFAULT_SUBJECTS.slice(0, 8).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSubject(s)}
                          className={`px-2.5 py-1 rounded-lg text-xs border ${
                            subject === s
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:text-emerald-200 font-medium'
                              : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Keterangan (opsional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Contoh: Istirahat & Shalat Dhuha"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3.5 text-sm focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Bunyikan Alarm
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {([0, 5, 10, 15] as const).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setAlarmLeadMinutes(mins)}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                        alarmLeadMinutes === mins
                          ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:text-emerald-200'
                          : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {mins === 0 ? 'Tepat waktu' : `${mins} menit sebelum`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3.5 space-y-2">
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Yang akan diucapkan alarm:</p>
                <p className="text-xs italic text-slate-800 dark:text-slate-200">
                  “{buildAlarmSpeechText(draftPreviewItem, db.profile)}”
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playAlarmChime(db.profile.alarmVolume);
                    window.setTimeout(() => {
                      speakIndonesian(
                        buildAlarmSpeechText(draftPreviewItem, db.profile),
                        db.profile.alarmVolume,
                        db.profile.voiceRate
                      );
                    }, 500);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-100"
                >
                  <Volume2 className="w-4 h-4" />
                  Dengarkan Pratinjau Suara
                </button>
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
                Simpan Jadwal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Copy Schedule to Other Days Modal */}
      {copyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Salin Jadwal Hari {DAY_NAMES[selectedDay]}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pilih hari tujuan. Jadwal yang sudah ada di hari tujuan akan diganti dengan jadwal hari {DAY_NAMES[selectedDay]}.
            </p>
            <div className="grid grid-cols-3 gap-2">
              {DAYS.filter((d) => d !== selectedDay).map((d) => {
                const checked = copyTargets.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() =>
                      setCopyTargets((prev) =>
                        checked ? prev.filter((x) => x !== d) : [...prev, d]
                      )
                    }
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      checked
                        ? 'border-emerald-700 bg-emerald-800 text-white'
                        : 'border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/70 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {DAY_NAMES[d]}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={copyTargets.length === 0}
                onClick={handleCopySchedule}
                className="min-h-[42px] px-5 rounded-xl bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold"
              >
                Salin ke {copyTargets.length} Hari
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
