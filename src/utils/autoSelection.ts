import { AppDatabase } from '../types';
import { DEFAULT_SUBJECTS, getTodayDayOfWeek, OFFICIAL_TEACHERS } from '../data/defaultData';

/**
 * Matches teacher profile name against OFFICIAL_TEACHERS list (case-insensitive / partial prefix match)
 * so biodata like "Miftahur Rosyidin, S.Sy, S.H.I" automatically resolves to "MIFTAHUR ROSYIDIN".
 */
export function resolveDefaultTeacherName(fullName?: string): string {
  const raw = (fullName || '').trim();
  if (!raw) return OFFICIAL_TEACHERS[0] || '';
  const upper = raw.toUpperCase();

  const exact = OFFICIAL_TEACHERS.find((t) => t === upper);
  if (exact) return exact;

  // Strip titles after comma if any, e.g. "Miftahur Rosyidin, S.Sy, S.H.I"
  const baseName = upper.split(',')[0].trim();
  const baseMatch = OFFICIAL_TEACHERS.find(
    (t) => t === baseName || baseName.includes(t) || t.includes(baseName)
  );
  return baseMatch || raw;
}

/**
 * Builds the deduplicated list of teacher options (official list + active profile if custom).
 */
export function buildTeacherOptions(profileFullName?: string): string[] {
  const resolved = resolveDefaultTeacherName(profileFullName);
  const seen = new Set<string>();
  const list: string[] = [];

  const pushUnique = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const key = clean.toUpperCase();
    if (!seen.has(key)) {
      seen.add(key);
      list.push(clean);
    }
  };

  if (resolved) pushUnique(resolved);
  OFFICIAL_TEACHERS.forEach(pushUnique);
  return list;
}

/**
 * Resolves the centralized subject database list.
 */
export function getAllSubjectsFromDb(db: AppDatabase, activeClassId?: string): string[] {
  const baseList = Array.isArray(db.subjects) ? db.subjects : DEFAULT_SUBJECTS;
  const activeClass = db.classes.find((c) => c.id === activeClassId);
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (subj: string) => {
    const clean = subj.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (key === 'harian') return;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  };

  // Prioritize active class subjects first if still in central DB or defined on class, then rest of central DB
  if (activeClass?.subjects) {
    activeClass.subjects.forEach(pushUnique);
  }
  baseList.forEach(pushUnique);
  return result;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => Number(n) || 0);
  return h * 60 + m;
}

/**
 * Automatically determines active class & subject based on:
 * 1. Active teaching schedule for the given date's day of week (closest/current time slot)
 * 2. Latest in-class journal entry for the given date (or overall recent journal)
 * 3. Fallback to first class and default subject
 */
export function resolveSyncedClassAndSubject(params: {
  db: AppDatabase;
  dateISO?: string;
  preferHarianForAttendance?: boolean;
}): {
  teacherName: string;
  classId: string;
  subject: string;
  syncSourceLabel: string;
} {
  const { db, dateISO, preferHarianForAttendance = false } = params;
  const teacherName = resolveDefaultTeacherName(db.profile.fullName);

  const targetDate = dateISO ? new Date(`${dateISO}T12:00:00`) : new Date();
  const dow = getTodayDayOfWeek(Number.isNaN(targetDate.getTime()) ? new Date() : targetDate);
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. Check teaching schedules for this day of week
  const dayTeachingSchedules = db.schedules
    .filter((s) => s.active && s.type === 'mengajar' && s.dayOfWeek === dow && s.classId)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (dayTeachingSchedules.length > 0) {
    const activeSlot =
      dayTeachingSchedules.find((s) => {
        const start = timeToMinutes(s.startTime);
        const end = timeToMinutes(s.endTime);
        return nowMinutes >= start - 15 && nowMinutes <= end;
      }) ||
      dayTeachingSchedules.find((s) => timeToMinutes(s.startTime) >= nowMinutes) ||
      dayTeachingSchedules[0];

    const matchedClass = db.classes.find((c) => c.id === activeSlot.classId);
    if (matchedClass) {
      return {
        teacherName,
        classId: matchedClass.id,
        subject: activeSlot.subject || (preferHarianForAttendance ? 'Harian' : matchedClass.subjects[0] || 'Umum'),
        syncSourceLabel: `Jadwal (${activeSlot.startTime}–${activeSlot.endTime})`,
      };
    }
  }

  // 2. Check journal entries (matching date first, then most recent in-class journal)
  const inClassJournals = db.journals
    .filter((j) => j.category === 'in_class' && j.classId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));

  const dateJournal = dateISO ? inClassJournals.find((j) => j.date === dateISO) : undefined;
  const chosenJournal = dateJournal || inClassJournals[0];
  if (chosenJournal?.classId) {
    const matchedClass = db.classes.find((c) => c.id === chosenJournal.classId);
    if (matchedClass) {
      return {
        teacherName,
        classId: matchedClass.id,
        subject: chosenJournal.subject || (preferHarianForAttendance ? 'Harian' : matchedClass.subjects[0] || 'Umum'),
        syncSourceLabel: dateJournal ? 'Jurnal Hari Ini' : 'Jurnal Terakhir',
      };
    }
  }

  // 3. Fallback
  const fallbackClass = db.classes[0];
  const fallbackSubject = preferHarianForAttendance
    ? 'Harian'
    : fallbackClass?.subjects?.[0] || getAllSubjectsFromDb(db, fallbackClass?.id)[0] || 'Umum';

  return {
    teacherName,
    classId: fallbackClass?.id || '',
    subject: fallbackSubject,
    syncSourceLabel: 'Biodata & Default Kelas',
  };
}
