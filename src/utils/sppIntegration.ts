/**
 * Helper utilities for integrating Adm. Ngajar with an external app
 * providing "Data & Input SPP" via QR Scan, LinkQue URL sharing,
 * or cross-window postMessage roster sync for Absensi & Daftar Nilai.
 */
import { AppDatabase, ClassRoom, Gender, Student } from '../types';

const SPP_INTEGRATION_LS_KEY = 'adm_ngajar_spp_integration_v1';

export interface SppIntegrationConfig {
  appUrl: string;
  appName: string;
  linkedAt: string;
  source: 'qr_scan' | 'url_param' | 'manual';
  studentsApiUrl?: string | null;
  lastRosterSyncAt?: string | null;
  syncedClassesCount?: number;
  syncedStudentsCount?: number;
}

export interface ExternalStudentRecord {
  nis?: string;
  name: string;
  className: string;
  gender?: Gender;
}

export interface ExternalRosterPayload {
  appName?: string;
  appUrl?: string;
  studentsApiUrl?: string;
  classes?: string[];
  students: ExternalStudentRecord[];
}

export function validateSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeGender(raw: unknown): Gender {
  const v = String(raw || '')
    .trim()
    .toUpperCase();
  if (v.startsWith('P') || v === 'FEMALE' || v === 'PEREMPUAN' || v === 'WANITA' || v === 'AKHWAT') {
    return 'P';
  }
  return 'L';
}

function extractStudentsArray(source: unknown): unknown[] | null {
  if (Array.isArray(source)) return source;
  if (!source || typeof source !== 'object') return null;
  const obj = source as Record<string, unknown>;
  for (const key of ['students', 'santri', 'siswa', 'roster', 'data', 'items']) {
    if (Array.isArray(obj[key])) {
      return obj[key] as unknown[];
    }
  }
  return null;
}

/**
 * Extracts student/class roster records from a JSON object/string or CSV lines
 * sent by an external "Data & Input SPP" application.
 */
export function parseStudentRosterFromPayload(raw: unknown): ExternalRosterPayload | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        obj = JSON.parse(trimmed);
      } catch {
        return null;
      }
    } else if (trimmed.includes(',') || trimmed.includes(';')) {
      // Lightweight CSV support: NIS, Nama, Kelas, JK
      const lines = trimmed
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) return null;
      const students: ExternalStudentRecord[] = [];
      for (const line of lines) {
        const delim = line.includes(';') ? ';' : ',';
        const parts = line.split(delim).map((p) => p.trim().replace(/^["']|["']$/g, ''));
        if (parts.length < 2) continue;
        // Skip header row
        const firstLower = parts[0].toLowerCase();
        const secondLower = (parts[1] || '').toLowerCase();
        if (
          firstLower === 'nis' ||
          firstLower === 'nama' ||
          secondLower === 'nama' ||
          secondLower === 'nama santri' ||
          secondLower === 'nama siswa'
        ) {
          continue;
        }
        if (parts.length >= 3) {
          const looksLikeNis = /^[0-9.\-\/]+$/.test(parts[0]);
          const nis = looksLikeNis ? parts[0] : '';
          const name = looksLikeNis ? parts[1] : parts[0];
          const className = looksLikeNis ? parts[2] : parts[1];
          const genderRaw = looksLikeNis ? parts[3] : parts[2];
          if (name && className) {
            students.push({
              nis,
              name: name.slice(0, 120),
              className: className.slice(0, 60),
              gender: normalizeGender(genderRaw),
            });
          }
        } else if (parts[0] && parts[1]) {
          students.push({
            name: parts[0].slice(0, 120),
            className: parts[1].slice(0, 60),
            gender: 'L',
          });
        }
      }
      return students.length > 0 ? { students } : null;
    } else {
      return null;
    }
  }

  const arr = extractStudentsArray(obj);
  const recordObj = obj && typeof obj === 'object' && !Array.isArray(obj)
    ? (obj as Record<string, unknown>)
    : null;

  const classesRaw =
    recordObj && Array.isArray(recordObj.classes)
      ? (recordObj.classes as unknown[])
          .map((c) => {
            if (typeof c === 'string') return c.trim();
            if (c && typeof c === 'object') {
              const co = c as Record<string, unknown>;
              return String(co.name || co.nama || co.kelas || '').trim();
            }
            return '';
          })
          .filter(Boolean)
      : recordObj && Array.isArray(recordObj.kelas)
        ? (recordObj.kelas as unknown[])
            .map((c) => (typeof c === 'string' ? c.trim() : ''))
            .filter(Boolean)
        : [];

  const students: ExternalStudentRecord[] = [];
  if (arr) {
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const name = String(
        row.name || row.nama || row.namaSantri || row.namaSiswa || row.studentName || ''
      )
        .trim()
        .slice(0, 120);
      const className = String(
        row.className || row.kelas || row.namaKelas || row.rombel || row.class || ''
      )
        .trim()
        .slice(0, 60);
      if (!name || !className) continue;
      const nis = String(row.nis || row.nisn || row.idSantri || row.kode || '')
        .trim()
        .slice(0, 40);
      students.push({
        nis: nis || undefined,
        name,
        className,
        gender: normalizeGender(row.gender ?? row.jk ?? row.jenisKelamin ?? row.sex),
      });
    }
  }

  if (students.length === 0 && classesRaw.length === 0) {
    return null;
  }

  const rawAppUrl = recordObj
    ? String(recordObj.sppUrl || recordObj.appUrl || recordObj.url || recordObj.link || '').trim()
    : '';
  const rawApiUrl = recordObj
    ? String(recordObj.studentsApiUrl || recordObj.apiUrl || recordObj.rosterUrl || '').trim()
    : '';

  return {
    appName: recordObj
      ? String(recordObj.appName || recordObj.name || recordObj.title || '').trim().slice(0, 80) ||
        undefined
      : undefined,
    appUrl: validateSafeHttpUrl(rawAppUrl) || undefined,
    studentsApiUrl: validateSafeHttpUrl(rawApiUrl) || undefined,
    classes: classesRaw.length > 0 ? classesRaw : undefined,
    students,
  };
}

function splitClassName(className: string): { level: string; rombel: string; name: string } {
  const clean = className.trim().replace(/\s+/g, ' ');
  const match = clean.match(/^(Kelas\s+\d+|KMI\s+\d+|\d+)\s*([A-Za-z0-9\-]*)$/i);
  if (match) {
    const level = match[1].trim();
    const rombel = (match[2] || '').trim().toUpperCase();
    return { level, rombel, name: clean };
  }
  return { level: clean, rombel: '', name: clean };
}

/**
 * Non-destructively merges external classes and students into AppDatabase
 * so existing Absensi & Daftar Nilai IDs remain preserved.
 */
export function mergeExternalRosterIntoDb(
  db: AppDatabase,
  payload: ExternalRosterPayload
): {
  nextDb: AppDatabase;
  addedClasses: number;
  addedStudents: number;
  updatedStudents: number;
  totalSyncedStudents: number;
  totalSyncedClasses: number;
} {
  const existingClasses = [...db.classes];
  const existingStudents = [...db.students];

  const classByKey = new Map<string, ClassRoom>();
  for (const c of existingClasses) {
    classByKey.set(c.name.trim().toLowerCase(), c);
  }

  let addedClasses = 0;
  const ensureClass = (rawClassName: string): ClassRoom => {
    const key = rawClassName.trim().toLowerCase();
    const found = classByKey.get(key);
    if (found) return found;

    const parts = splitClassName(rawClassName);
    const idSlug = key.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 24) || 'kelas';
    const created: ClassRoom = {
      id: `cls_spp_${idSlug}_${existingClasses.length + 1}`,
      level: parts.level,
      rombel: parts.rombel,
      name: parts.name,
      subjects: ['Matematika', 'Bahasa Indonesia', 'Bahasa Arab', 'Fiqih'],
    };
    existingClasses.push(created);
    classByKey.set(key, created);
    addedClasses += 1;
    return created;
  };

  for (const clsName of payload.classes || []) {
    if (clsName.trim()) {
      ensureClass(clsName);
    }
  }

  const studentByNis = new Map<string, number>();
  const studentByNameClass = new Map<string, number>();
  existingStudents.forEach((s, idx) => {
    if (s.nis && s.nis.trim()) {
      studentByNis.set(s.nis.trim().toLowerCase(), idx);
    }
    studentByNameClass.set(`${s.classId}::${s.name.trim().toLowerCase()}`, idx);
  });

  let addedStudents = 0;
  let updatedStudents = 0;
  const touchedClasses = new Set<string>(
    (payload.classes || []).map((c) => c.trim().toLowerCase()).filter(Boolean)
  );

  for (const ext of payload.students) {
    if (!ext.name.trim() || !ext.className.trim()) continue;
    const cls = ensureClass(ext.className);
    touchedClasses.add(cls.name.trim().toLowerCase());

    const nisKey = ext.nis ? ext.nis.trim().toLowerCase() : '';
    const nameKey = `${cls.id}::${ext.name.trim().toLowerCase()}`;

    const existingIdx =
      (nisKey && studentByNis.has(nisKey) ? studentByNis.get(nisKey) : undefined) ??
      studentByNameClass.get(nameKey);

    if (existingIdx !== undefined) {
      const prev = existingStudents[existingIdx];
      const next: Student = {
        ...prev,
        classId: cls.id,
        nis: ext.nis?.trim() || prev.nis,
        name: ext.name.trim(),
        gender: ext.gender || prev.gender,
      };
      if (
        next.classId !== prev.classId ||
        next.nis !== prev.nis ||
        next.name !== prev.name ||
        next.gender !== prev.gender
      ) {
        existingStudents[existingIdx] = next;
        updatedStudents += 1;
      }
      studentByNameClass.set(`${next.classId}::${next.name.trim().toLowerCase()}`, existingIdx);
      if (next.nis?.trim()) {
        studentByNis.set(next.nis.trim().toLowerCase(), existingIdx);
      }
    } else {
      const newStudent: Student = {
        id: `stu_spp_${Date.now()}_${addedStudents}_${Math.random().toString(36).slice(2, 6)}`,
        classId: cls.id,
        nis: ext.nis?.trim() || `SPP-${existingStudents.length + 1}`,
        name: ext.name.trim(),
        gender: ext.gender || 'L',
      };
      const idx = existingStudents.length;
      existingStudents.push(newStudent);
      studentByNameClass.set(nameKey, idx);
      if (nisKey) {
        studentByNis.set(nisKey, idx);
      }
      addedStudents += 1;
    }
  }

  return {
    nextDb: {
      ...db,
      classes: existingClasses,
      students: existingStudents,
    },
    addedClasses,
    addedStudents,
    updatedStudents,
    totalSyncedStudents: payload.students.length,
    totalSyncedClasses: touchedClasses.size,
  };
}

export async function fetchRosterFromExternalUrl(
  targetUrl: string
): Promise<ExternalRosterPayload | null> {
  const safeUrl = validateSafeHttpUrl(targetUrl);
  if (!safeUrl) return null;
  const response = await fetch(safeUrl, {
    method: 'GET',
    headers: { Accept: 'application/json, text/plain;q=0.8' },
  });
  if (!response.ok) {
    throw new Error(`Server mengembalikan status ${response.status}`);
  }
  const text = await response.text();
  return parseStudentRosterFromPayload(text);
}

export function parseIntegrationQrPayload(
  raw: string
): {
  appUrl: string;
  appName: string;
  studentsApiUrl?: string;
  roster?: ExternalRosterPayload;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. JSON payload format from another app (can contain URL and/or student/class roster)
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidateUrl = String(
        parsed.sppUrl || parsed.appUrl || parsed.url || parsed.link || ''
      ).trim();
      const safeUrl = validateSafeHttpUrl(candidateUrl);
      const roster = parseStudentRosterFromPayload(parsed);
      const rawApiUrl = String(
        parsed.studentsApiUrl || parsed.apiUrl || parsed.rosterUrl || ''
      ).trim();
      const safeApiUrl = validateSafeHttpUrl(rawApiUrl) || undefined;

      if (safeUrl || roster) {
        const rawName = String(
          parsed.appName || parsed.name || parsed.title || 'Aplikasi Data & Input SPP'
        ).trim();
        return {
          appUrl: safeUrl || safeApiUrl || '',
          appName: rawName.slice(0, 80) || 'Aplikasi Data & Input SPP',
          studentsApiUrl: safeApiUrl,
          roster: roster || undefined,
        };
      }
    } catch {
      // Fall through to URL parsing
    }
  }

  // 2. Direct URL (or URL with nested sppUrl / integrate / studentsApiUrl query parameter)
  const directUrl = validateSafeHttpUrl(trimmed);
  if (directUrl) {
    try {
      const u = new URL(directUrl);
      const nested =
        u.searchParams.get('sppUrl') ||
        u.searchParams.get('spp_url') ||
        u.searchParams.get('integrate');
      const apiParam =
        u.searchParams.get('studentsApiUrl') ||
        u.searchParams.get('rosterUrl') ||
        u.searchParams.get('apiUrl');
      const nestedSafe = nested ? validateSafeHttpUrl(nested) : null;
      const safeApiUrl = apiParam ? validateSafeHttpUrl(apiParam) || undefined : undefined;
      if (nestedSafe) {
        const nestedName = u.searchParams.get('appName') || u.searchParams.get('name');
        return {
          appUrl: nestedSafe,
          appName: (nestedName || 'Aplikasi Data & Input SPP').trim().slice(0, 80),
          studentsApiUrl: safeApiUrl,
        };
      }
      return {
        appUrl: directUrl,
        appName: `Data & Input SPP (${u.hostname})`,
        studentsApiUrl: safeApiUrl,
      };
    } catch {
      return {
        appUrl: directUrl,
        appName: 'Aplikasi Data & Input SPP',
      };
    }
  }

  return null;
}

export function getAdmNgajarLink(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function loadSppIntegration(): SppIntegrationConfig | null {
  try {
    const raw = localStorage.getItem(SPP_INTEGRATION_LS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SppIntegrationConfig>;
    if (!parsed || typeof parsed.appUrl !== 'string') return null;
    const safeUrl = validateSafeHttpUrl(parsed.appUrl);
    if (!safeUrl) return null;
    return {
      appUrl: safeUrl,
      appName: (parsed.appName || 'Aplikasi Data & Input SPP').slice(0, 80),
      linkedAt: parsed.linkedAt || new Date().toISOString(),
      source: parsed.source || 'manual',
      studentsApiUrl: parsed.studentsApiUrl ? validateSafeHttpUrl(parsed.studentsApiUrl) : null,
      lastRosterSyncAt: parsed.lastRosterSyncAt || null,
      syncedClassesCount: typeof parsed.syncedClassesCount === 'number' ? parsed.syncedClassesCount : 0,
      syncedStudentsCount:
        typeof parsed.syncedStudentsCount === 'number' ? parsed.syncedStudentsCount : 0,
    };
  } catch {
    return null;
  }
}

export function saveSppIntegration(config: SppIntegrationConfig): SppIntegrationConfig | null {
  const safeUrl = validateSafeHttpUrl(config.appUrl);
  if (!safeUrl) return null;
  const clean: SppIntegrationConfig = {
    appUrl: safeUrl,
    appName: (config.appName || 'Aplikasi Data & Input SPP').trim().slice(0, 80),
    linkedAt: config.linkedAt || new Date().toISOString(),
    source: config.source,
    studentsApiUrl: config.studentsApiUrl ? validateSafeHttpUrl(config.studentsApiUrl) : null,
    lastRosterSyncAt: config.lastRosterSyncAt || null,
    syncedClassesCount: config.syncedClassesCount ?? 0,
    syncedStudentsCount: config.syncedStudentsCount ?? 0,
  };
  try {
    localStorage.setItem(SPP_INTEGRATION_LS_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  return clean;
}

export function clearSppIntegration(): void {
  try {
    localStorage.removeItem(SPP_INTEGRATION_LS_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Checks if Adm. Ngajar was opened with an incoming integration query parameter
 * (e.g. ?sppUrl=https://...&appName=...&studentsApiUrl=...) and stores it safely.
 */
export function consumeIncomingIntegrationFromUrl(): SppIntegrationConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const url = new URL(window.location.href);
    const paramUrl =
      url.searchParams.get('sppUrl') ||
      url.searchParams.get('spp_url') ||
      url.searchParams.get('integrate');
    if (!paramUrl) return null;

    const parsed = parseIntegrationQrPayload(paramUrl);
    if (!parsed || !parsed.appUrl) return null;

    const customName = url.searchParams.get('appName') || url.searchParams.get('name');
    const apiUrl = url.searchParams.get('studentsApiUrl') || url.searchParams.get('rosterUrl');
    const saved = saveSppIntegration({
      appUrl: parsed.appUrl,
      appName: customName ? customName.trim().slice(0, 80) : parsed.appName,
      linkedAt: new Date().toISOString(),
      source: 'url_param',
      studentsApiUrl: apiUrl ? validateSafeHttpUrl(apiUrl) : parsed.studentsApiUrl || null,
    });

    url.searchParams.delete('sppUrl');
    url.searchParams.delete('spp_url');
    url.searchParams.delete('integrate');
    url.searchParams.delete('appName');
    url.searchParams.delete('studentsApiUrl');
    url.searchParams.delete('rosterUrl');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);

    return saved;
  } catch {
    return null;
  }
}
