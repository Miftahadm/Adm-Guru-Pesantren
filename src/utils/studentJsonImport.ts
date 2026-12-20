import { AppDatabase, ClassRoom, Gender, Student, StudentBsiInfo } from '../types';

export interface ParsedJsonClass {
  id?: string;
  name: string;
  level: string;
  rombel: string;
  subjects?: string[];
}

export interface ParsedJsonStudent {
  id?: string;
  nis: string;
  name: string;
  className: string;
  gender: Gender;
  bsiAccount?: string;
  bsiAccountName?: string;
}

export interface ParsedStudentJsonResult {
  classes: ParsedJsonClass[];
  students: ParsedJsonStudent[];
  bsiInfo: StudentBsiInfo | null;
  bsiCount: number;
}

const DEFAULT_SUBJECTS = ['Matematika', 'Bahasa Indonesia', 'Bahasa Arab', 'Fiqih'];

function normalizeText(value: unknown): string {
  return String(value ?? '').trim();
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normalizeGender(raw: unknown): Gender {
  const v = normalizeText(raw).toUpperCase();
  if (
    v.startsWith('P') ||
    v === 'FEMALE' ||
    v === 'PEREMPUAN' ||
    v === 'WANITA' ||
    v === 'AKHWAT' ||
    v === 'PUTRI' ||
    v === 'F'
  ) {
    return 'P';
  }
  return 'L';
}

function splitClassName(className: string): { level: string; rombel: string; name: string } {
  const clean = className.trim().replace(/\s+/g, ' ');
  const match = clean.match(/^(Kelas\s+\d+|KMI\s+\d+|\d+)\s*([A-Za-z0-9\-]*)$/i);
  if (match) {
    return {
      level: match[1].trim(),
      rombel: (match[2] || '').trim().toUpperCase(),
      name: clean,
    };
  }
  return { level: clean, rombel: '', name: clean };
}

function extractBsiAccountFromObject(obj: Record<string, unknown>): {
  accountNumber?: string;
  accountName?: string;
} {
  const directCandidates = [
    obj.bsiAccount,
    obj.bsi_account,
    obj.noBsi,
    obj.no_bsi,
    obj.bsiVa,
    obj.bsi_va,
    obj.vaBsi,
    obj.va_bsi,
    obj.rekeningBsi,
    obj.rekening_bsi,
    obj.bsiNumber,
    obj.bsi_number,
    obj.virtualAccount,
    obj.virtual_account,
    obj.noRekening,
    obj.no_rekening,
    obj.rekening,
    obj.accountNumber,
    obj.account_number,
  ];

  let accountNumber = '';
  let accountName = normalizeText(
    obj.bsiAccountName ??
      obj.bsi_account_name ??
      obj.bsiName ??
      obj.bsi_name ??
      obj.namaBsi ??
      obj.nama_bsi ??
      obj.atasNamaBsi ??
      obj.atas_nama_bsi ??
      obj.accountName ??
      obj.account_name
  );

  for (const cand of directCandidates) {
    if (typeof cand === 'string' || typeof cand === 'number') {
      const str = String(cand).trim();
      if (str) {
        accountNumber = str;
        break;
      }
    }
  }

  // Handle nested `bsi: { ... }` or `bsi: "7123..."`
  const nestedBsi = obj.bsi;
  if (!accountNumber && nestedBsi !== undefined && nestedBsi !== null) {
    if (typeof nestedBsi === 'string' || typeof nestedBsi === 'number') {
      const str = String(nestedBsi).trim();
      if (str) accountNumber = str;
    } else if (typeof nestedBsi === 'object' && !Array.isArray(nestedBsi)) {
      const b = nestedBsi as Record<string, unknown>;
      accountNumber = normalizeText(
        b.va ??
          b.noVa ??
          b.no_va ??
          b.noBsi ??
          b.no_bsi ??
          b.accountNumber ??
          b.account_number ??
          b.number ??
          b.nomor ??
          b.rekening ??
          b.noRekening ??
          b.no_rekening ??
          b.virtualAccount ??
          b.virtual_account ??
          b.kode
      );
      if (!accountName) {
        accountName = normalizeText(
          b.name ??
            b.nama ??
            b.accountName ??
            b.account_name ??
            b.atasNama ??
            b.atas_nama ??
            b.pemilik
        );
      }
    }
  }

  return {
    accountNumber: accountNumber ? accountNumber.slice(0, 64) : undefined,
    accountName: accountName ? accountName.slice(0, 120) : undefined,
  };
}

function getArrayField(obj: Record<string, unknown>, keys: string[]): unknown[] | null {
  for (const key of keys) {
    if (Array.isArray(obj[key])) {
      return obj[key] as unknown[];
    }
  }
  return null;
}

/**
 * Parses a JSON string containing Data Siswa, Kelas, and optional BSI records.
 * Supports nested export formats, flat arrays, and separate `classes` / `students` / `bsi` keys.
 */
export function parseStudentRosterJson(rawText: string): ParsedStudentJsonResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Isi JSON kosong. Unggah file .json atau tempel data JSON terlebih dahulu.');
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(trimmed);
  } catch {
    throw new Error('Format JSON tidak valid. Pastikan tanda kurung dan tanda kutip sudah benar.');
  }

  // Unwrap wrapper object like { data: { students, classes, bsi } }
  let root: unknown = parsedRaw;
  if (
    parsedRaw &&
    typeof parsedRaw === 'object' &&
    !Array.isArray(parsedRaw) &&
    'data' in parsedRaw
  ) {
    const inner = (parsedRaw as Record<string, unknown>).data;
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      const innerObj = inner as Record<string, unknown>;
      if (
        'students' in innerObj ||
        'santri' in innerObj ||
        'siswa' in innerObj ||
        'classes' in innerObj ||
        'kelas' in innerObj ||
        'bsi' in innerObj
      ) {
        root = innerObj;
      }
    }
  }

  const classes: ParsedJsonClass[] = [];
  const classNameById = new Map<string, string>();
  const classSeen = new Set<string>();

  const registerClass = (cls: ParsedJsonClass) => {
    const key = normalizeKey(cls.name);
    if (!key) return;
    if (cls.id) {
      classNameById.set(cls.id.trim(), cls.name);
    }
    if (classSeen.has(key)) return;
    classSeen.add(key);
    classes.push(cls);
  };

  const studentsRawArr: unknown[] = [];
  let bsiRawValue: unknown = undefined;

  if (Array.isArray(root)) {
    studentsRawArr.push(...root);
  } else if (root && typeof root === 'object') {
    const obj = root as Record<string, unknown>;

    const rawClasses = getArrayField(obj, [
      'classes',
      'kelas',
      'rombel',
      'daftarKelas',
      'daftar_kelas',
    ]);
    if (rawClasses) {
      for (const item of rawClasses) {
        if (typeof item === 'string') {
          const cleanName = item.trim();
          if (cleanName) {
            const parts = splitClassName(cleanName);
            registerClass({ name: parts.name, level: parts.level, rombel: parts.rombel });
          }
        } else if (item && typeof item === 'object') {
          const c = item as Record<string, unknown>;
          const name = normalizeText(c.name ?? c.nama ?? c.kelas ?? c.namaKelas ?? c.nama_kelas);
          if (!name) continue;
          const parts = splitClassName(name);
          const subjectsArr = Array.isArray(c.subjects ?? c.mapel)
            ? ((c.subjects ?? c.mapel) as unknown[])
                .map((s) => normalizeText(s))
                .filter(Boolean)
            : undefined;
          registerClass({
            id: normalizeText(c.id ?? c.classId ?? c.class_id ?? c.kode) || undefined,
            name: parts.name,
            level: normalizeText(c.level ?? c.tingkat) || parts.level,
            rombel: normalizeText(c.rombel) || parts.rombel,
            subjects: subjectsArr && subjectsArr.length > 0 ? subjectsArr : undefined,
          });
        }
      }
    }

    const foundStudents = getArrayField(obj, [
      'students',
      'santri',
      'siswa',
      'dataSiswa',
      'data_siswa',
      'dataSantri',
      'data_santri',
      'data',
      'items',
      'records',
    ]);
    if (foundStudents) {
      studentsRawArr.push(...foundStudents);
    }

    for (const bsiKey of [
      'bsi',
      'bsiInfo',
      'bsi_info',
      'bsiAccounts',
      'bsi_accounts',
      'rekeningBsi',
      'rekening_bsi',
      'vaBsi',
      'va_bsi',
      'virtualAccounts',
      'virtual_accounts',
      'bsiMap',
    ]) {
      if (obj[bsiKey] !== undefined && obj[bsiKey] !== null) {
        bsiRawValue = obj[bsiKey];
        break;
      }
    }
  } else {
    throw new Error('Struktur JSON harus berupa objek atau array daftar siswa.');
  }

  // Parse separate BSI structure (can be array of per-student BSI, map keyed by NIS/name, or institution bank info)
  const bsiByNis = new Map<string, { accountNumber: string; accountName?: string }>();
  const bsiById = new Map<string, { accountNumber: string; accountName?: string }>();
  const bsiByName = new Map<string, { accountNumber: string; accountName?: string }>();
  const extraRecords: NonNullable<StudentBsiInfo['extraRecords']> = [];
  let bankLevelInfo: Pick<StudentBsiInfo, 'bankName' | 'accountNumber' | 'accountName'> | null =
    null;

  if (Array.isArray(bsiRawValue)) {
    for (const item of bsiRawValue) {
      if (!item || typeof item !== 'object') continue;
      const b = item as Record<string, unknown>;
      const acc = extractBsiAccountFromObject(b);
      if (!acc.accountNumber) continue;
      const nisKey = normalizeKey(normalizeText(b.nis ?? b.nisn ?? b.idSantri ?? b.id_santri));
      const idKey = normalizeText(b.studentId ?? b.student_id ?? b.id);
      const nameKey = normalizeKey(
        normalizeText(b.studentName ?? b.nama ?? b.name ?? b.namaSantri ?? b.namaSiswa)
      );
      if (nisKey) bsiByNis.set(nisKey, { accountNumber: acc.accountNumber, accountName: acc.accountName });
      if (idKey) bsiById.set(idKey, { accountNumber: acc.accountNumber, accountName: acc.accountName });
      if (nameKey) bsiByName.set(nameKey, { accountNumber: acc.accountNumber, accountName: acc.accountName });
      extraRecords.push({
        nis: nisKey ? normalizeText(b.nis ?? b.nisn) : undefined,
        studentName: normalizeText(b.studentName ?? b.nama ?? b.name ?? b.namaSantri ?? b.namaSiswa) || undefined,
        className: normalizeText(b.className ?? b.kelas ?? b.namaKelas) || undefined,
        accountNumber: acc.accountNumber,
        accountName: acc.accountName,
      });
    }
  } else if (typeof bsiRawValue === 'string' || typeof bsiRawValue === 'number') {
    const str = String(bsiRawValue).trim();
    if (str) {
      bankLevelInfo = {
        bankName: 'Bank Syariah Indonesia (BSI)',
        accountNumber: str,
      };
    }
  } else if (bsiRawValue && typeof bsiRawValue === 'object') {
    const bObj = bsiRawValue as Record<string, unknown>;
    const topAcc = extractBsiAccountFromObject(bObj);
    if (topAcc.accountNumber) {
      bankLevelInfo = {
        bankName: normalizeText(bObj.bankName ?? bObj.bank_name ?? bObj.bank) || 'Bank Syariah Indonesia (BSI)',
        accountNumber: topAcc.accountNumber,
        accountName: topAcc.accountName,
      };
    } else {
      // Treat as dictionary keyed by NIS / studentId / student name
      for (const [key, val] of Object.entries(bObj)) {
        const cleanKey = key.trim();
        if (!cleanKey) continue;
        let accountNumber = '';
        let accountName: string | undefined;
        if (typeof val === 'string' || typeof val === 'number') {
          accountNumber = String(val).trim();
        } else if (val && typeof val === 'object') {
          const extracted = extractBsiAccountFromObject(val as Record<string, unknown>);
          accountNumber = extracted.accountNumber || '';
          accountName = extracted.accountName;
        }
        if (!accountNumber) continue;
        const normKey = normalizeKey(cleanKey);
        bsiByNis.set(normKey, { accountNumber, accountName });
        bsiById.set(cleanKey, { accountNumber, accountName });
        bsiByName.set(normKey, { accountNumber, accountName });
        extraRecords.push({
          nis: /^[0-9.\-\/]+$/.test(cleanKey) ? cleanKey : undefined,
          studentName: !/^[0-9.\-\/]+$/.test(cleanKey) ? cleanKey : undefined,
          accountNumber,
          accountName,
        });
      }
    }
  }

  const students: ParsedJsonStudent[] = [];
  let bsiCount = 0;

  for (const item of studentsRawArr) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const name = normalizeText(
      row.name ??
        row.nama ??
        row.namaSantri ??
        row.nama_santri ??
        row.namaSiswa ??
        row.nama_siswa ??
        row.studentName ??
        row.fullName
    ).slice(0, 120);
    if (!name) continue;

    const rawClassId = normalizeText(row.classId ?? row.class_id);
    const rawClassName = normalizeText(
      row.className ?? row.class_name ?? row.kelas ?? row.namaKelas ?? row.nama_kelas ?? row.class ?? row.rombel
    );
    const resolvedClassName =
      rawClassName || (rawClassId ? classNameById.get(rawClassId) || rawClassId : '') || 'Umum';

    const parts = splitClassName(resolvedClassName);
    registerClass({
      id: rawClassId || undefined,
      name: parts.name,
      level: parts.level,
      rombel: parts.rombel,
    });

    const id = normalizeText(row.id ?? row.studentId ?? row.student_id) || undefined;
    const nis = normalizeText(
      row.nis ?? row.nisn ?? row.idSantri ?? row.id_santri ?? row.kode ?? row.noInduk ?? row.no_induk
    ).slice(0, 40);

    const inlineBsi = extractBsiAccountFromObject(row);
    const matchedBsi =
      (inlineBsi.accountNumber ? inlineBsi : undefined) ||
      (nis ? bsiByNis.get(normalizeKey(nis)) : undefined) ||
      (id ? bsiById.get(id) : undefined) ||
      bsiByName.get(normalizeKey(name));

    if (matchedBsi?.accountNumber) {
      bsiCount += 1;
    }

    students.push({
      id,
      nis,
      name,
      className: parts.name,
      gender: normalizeGender(
        row.gender ?? row.jk ?? row.jenisKelamin ?? row.jenis_kelamin ?? row.sex ?? row.kelamin
      ),
      bsiAccount: matchedBsi?.accountNumber,
      bsiAccountName: matchedBsi?.accountName,
    });
  }

  if (classes.length === 0 && students.length === 0 && !bankLevelInfo && extraRecords.length === 0) {
    throw new Error(
      'Tidak ditemukan data Siswa, Kelas, atau BSI yang dikenali di dalam file JSON tersebut.'
    );
  }

  const bsiInfo: StudentBsiInfo | null =
    bankLevelInfo || extraRecords.length > 0 || bsiCount > 0
      ? {
          bankName: bankLevelInfo?.bankName || 'Bank Syariah Indonesia (BSI)',
          accountNumber: bankLevelInfo?.accountNumber,
          accountName: bankLevelInfo?.accountName,
          updatedAt: new Date().toISOString(),
          extraRecords: extraRecords.length > 0 ? extraRecords : undefined,
        }
      : null;

  return {
    classes,
    students,
    bsiInfo,
    bsiCount: bsiCount || extraRecords.length || (bankLevelInfo?.accountNumber ? 1 : 0),
  };
}

/**
 * Applies parsed JSON Data Siswa, Kelas, and BSI into AppDatabase.
 * - 'merge' preserves existing IDs so Absensi & Daftar Nilai stay intact.
 * - 'replace' replaces Classes, Students, and BSI cleanly across all devices.
 */
export function applyStudentJsonImport(
  db: AppDatabase,
  parsed: ParsedStudentJsonResult,
  mode: 'merge' | 'replace'
): {
  nextClasses: ClassRoom[];
  nextStudents: Student[];
  nextBsiInfo: StudentBsiInfo | null;
  addedClasses: number;
  addedStudents: number;
  updatedStudents: number;
} {
  const nextClasses: ClassRoom[] = mode === 'replace' ? [] : [...db.classes];
  const nextStudents: Student[] = mode === 'replace' ? [] : [...db.students];

  const classByKey = new Map<string, ClassRoom>();
  for (const c of nextClasses) {
    classByKey.set(normalizeKey(c.name), c);
  }

  let addedClasses = 0;
  const ensureClass = (cls: ParsedJsonClass): ClassRoom => {
    const key = normalizeKey(cls.name);
    const existing = classByKey.get(key);
    if (existing) {
      if (cls.subjects && cls.subjects.length > 0 && mode === 'merge') {
        const mergedSubjects = Array.from(new Set([...existing.subjects, ...cls.subjects]));
        if (mergedSubjects.length !== existing.subjects.length) {
          existing.subjects = mergedSubjects;
        }
      }
      return existing;
    }
    const slug =
      key
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 24) || 'kelas';
    const created: ClassRoom = {
      id: cls.id || `cls_json_${slug}_${nextClasses.length + 1}`,
      level: cls.level || cls.name,
      rombel: cls.rombel || '',
      name: cls.name,
      subjects: cls.subjects && cls.subjects.length > 0 ? cls.subjects : [...DEFAULT_SUBJECTS],
    };
    nextClasses.push(created);
    classByKey.set(key, created);
    addedClasses += 1;
    return created;
  };

  for (const c of parsed.classes) {
    ensureClass(c);
  }

  const studentByNis = new Map<string, number>();
  const studentByNameClass = new Map<string, number>();
  nextStudents.forEach((s, idx) => {
    if (s.nis?.trim()) {
      studentByNis.set(normalizeKey(s.nis), idx);
    }
    studentByNameClass.set(`${s.classId}::${normalizeKey(s.name)}`, idx);
  });

  let addedStudents = 0;
  let updatedStudents = 0;

  for (const ext of parsed.students) {
    const parts = splitClassName(ext.className);
    const cls = ensureClass({ name: parts.name, level: parts.level, rombel: parts.rombel });
    const nisKey = ext.nis ? normalizeKey(ext.nis) : '';
    const nameKey = `${cls.id}::${normalizeKey(ext.name)}`;

    const existingIdx =
      (nisKey && studentByNis.has(nisKey) ? studentByNis.get(nisKey) : undefined) ??
      studentByNameClass.get(nameKey);

    if (existingIdx !== undefined) {
      const prev = nextStudents[existingIdx];
      const nextStu: Student = {
        ...prev,
        classId: cls.id,
        nis: ext.nis || prev.nis,
        name: ext.name,
        gender: ext.gender,
        bsiAccount: ext.bsiAccount ?? prev.bsiAccount,
        bsiAccountName: ext.bsiAccountName ?? prev.bsiAccountName,
      };
      if (
        nextStu.classId !== prev.classId ||
        nextStu.nis !== prev.nis ||
        nextStu.name !== prev.name ||
        nextStu.gender !== prev.gender ||
        nextStu.bsiAccount !== prev.bsiAccount ||
        nextStu.bsiAccountName !== prev.bsiAccountName
      ) {
        nextStudents[existingIdx] = nextStu;
        updatedStudents += 1;
      }
      studentByNameClass.set(`${nextStu.classId}::${normalizeKey(nextStu.name)}`, existingIdx);
      if (nextStu.nis?.trim()) {
        studentByNis.set(normalizeKey(nextStu.nis), existingIdx);
      }
    } else {
      const created: Student = {
        id:
          ext.id ||
          `stu_json_${Date.now()}_${addedStudents}_${Math.random().toString(36).slice(2, 6)}`,
        classId: cls.id,
        nis: ext.nis,
        name: ext.name,
        gender: ext.gender,
        ...(ext.bsiAccount ? { bsiAccount: ext.bsiAccount } : {}),
        ...(ext.bsiAccountName ? { bsiAccountName: ext.bsiAccountName } : {}),
      };
      const idx = nextStudents.length;
      nextStudents.push(created);
      studentByNameClass.set(nameKey, idx);
      if (nisKey) {
        studentByNis.set(nisKey, idx);
      }
      addedStudents += 1;
    }
  }

  const nextBsiInfo: StudentBsiInfo | null =
    mode === 'replace'
      ? parsed.bsiInfo
      : parsed.bsiInfo
        ? {
            ...(db.bsiInfo || {}),
            ...parsed.bsiInfo,
            accountNumber: parsed.bsiInfo.accountNumber || db.bsiInfo?.accountNumber,
            accountName: parsed.bsiInfo.accountName || db.bsiInfo?.accountName,
            extraRecords: parsed.bsiInfo.extraRecords || db.bsiInfo?.extraRecords,
          }
        : db.bsiInfo || null;

  return {
    nextClasses,
    nextStudents,
    nextBsiInfo,
    addedClasses,
    addedStudents,
    updatedStudents,
  };
}

/**
 * Exports Data Siswa, Kelas, and BSI as a downloadable JSON file
 * that is 100% compatible with `parseStudentRosterJson` / Impor JSON Siswa.
 */
export function exportStudentRosterJson(db: AppDatabase): {
  filename: string;
  studentCount: number;
  classCount: number;
  bsiCount: number;
} {
  const classNameById = new Map(db.classes.map((c) => [c.id, c.name]));
  const studentsPayload = db.students.map((s) => ({
    id: s.id,
    nis: s.nis,
    name: s.name,
    classId: s.classId,
    className: classNameById.get(s.classId) || 'Umum',
    gender: s.gender,
    ...(s.bsiAccount ? { bsiAccount: s.bsiAccount } : {}),
    ...(s.bsiAccountName ? { bsiAccountName: s.bsiAccountName } : {}),
  }));

  const bsiCount = studentsPayload.filter((s) => Boolean(s.bsiAccount)).length;
  const payload = {
    type: 'adm_ngajar_students_classes_bsi',
    version: '1.0',
    exportedAt: new Date().toISOString(),
    schoolName: db.profile.schoolName,
    academicYear: db.profile.academicYear,
    classes: db.classes.map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      rombel: c.rombel,
      subjects: c.subjects,
    })),
    students: studentsPayload,
    bsi: db.bsiInfo || null,
  };

  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = `Data_Siswa_Kelas_BSI_${dateStamp}.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    filename,
    studentCount: studentsPayload.length,
    classCount: db.classes.length,
    bsiCount: bsiCount || (db.bsiInfo?.accountNumber ? 1 : 0),
  };
}
