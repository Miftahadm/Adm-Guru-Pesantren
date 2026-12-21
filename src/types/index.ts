/**
 * Core Domain Types for Adm Guru Pesantren Trubus Iman
 * All records are stored locally on the user's device (offline-first).
 */

export type Gender = 'L' | 'P';

export type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6 | 7; // 1 = Senin ... 7 = Ahad

export type NavTab =
  | 'dashboard'
  | 'schedule'
  | 'attendance'
  | 'grades'
  | 'more'
  | 'journal'
  | 'labu'
  | 'perangkat'
  | 'banksoal'
  | 'kalender'
  | 'konseling'
  | 'supervisi'
  | 'students'
  | 'extracurricular'
  | 'reminders'
  | 'reports'
  | 'backup'
  | 'admin'
  | 'versions'
  | 'guide';

export interface TeacherProfile {
  fullName: string;
  nickName: string; // Used in greetings & voice alarm TTS
  gender: Gender;
  nipNiy: string;
  schoolName: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  photoDataUrl?: string | null; // Gambar / foto data diri guru
  onboardingCompleted: boolean;
  alarmSoundEnabled: boolean;
  alarmVolume: number; // 0 to 1
  voiceRate: number; // 0.7 to 1.3
  notificationPermission: 'default' | 'granted' | 'denied';
  uiTheme?: 'default' | 'dark' | 'glass';
}

export interface ClassRoom {
  id: string;
  level: string; // e.g., "Kelas 7", "Kelas 10", "KMI 1"
  rombel: string; // e.g., "A", "B", "IPA 1", or ""
  name: string; // Computed display name e.g., "Kelas 7A"
  subjects: string[]; // Subjects taught in this class
}

export interface Student {
  id: string;
  classId: string;
  nis: string;
  name: string;
  gender: Gender;
  bsiAccount?: string;
  bsiAccountName?: string;
}

export interface StudentBsiInfo {
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  updatedAt?: string;
  extraRecords?: Array<{
    nis?: string;
    studentName?: string;
    className?: string;
    accountNumber: string;
    accountName?: string;
  }>;
}

export type ScheduleType = 'mengajar' | 'istirahat' | 'pulang';

export interface ScheduleItem {
  id: string;
  dayOfWeek: DayOfWeek;
  type: ScheduleType;
  startTime: string; // "HH:mm"
  endTime: string; // "HH:mm"
  classId?: string;
  className?: string;
  subject?: string;
  alarmLeadMinutes: 0 | 5 | 10 | 15;
  active: boolean;
  notes?: string;
}

export type AttendanceStatus = 'H' | 'S' | 'I' | 'A';

export interface AttendanceRecord {
  id: string; // `${date}_${classId}_${subject}`
  date: string; // "YYYY-MM-DD"
  classId: string;
  subject: string; // "Harian" or subject name
  entries: Record<string, AttendanceStatus>; // studentId -> status
  updatedAt: string;
}

export interface GradeColumn {
  id: string;
  label: string; // e.g., "T1", "T2", "PH1"
  title: string; // Optional description e.g., "Latihan Bab 1"
  date: string;
}

export interface GradeSheet {
  id: string; // `${classId}_${subject}_${semester}_${academicYear}`
  classId: string;
  subject: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  taskColumns: GradeColumn[];
  dailyColumns: GradeColumn[];
  taskScores: Record<string, Record<string, number | null>>; // studentId -> columnId -> score
  dailyScores: Record<string, Record<string, number | null>>; // studentId -> columnId -> score
  examScores: Record<string, { uts: number | null; uas: number | null }>; // studentId -> UTS/UAS
  kkm?: number; // Kriteria Ketuntasan Minimal (default 75)
  updatedAt: string;
}

/**
 * Jurnal Mengajar supports 2 distinct modes:
 * 1. 'in_class' ("Di Kelas"): standard classroom teaching journal
 * 2. 'non_class' ("Non Kelas"): editable/addable/deletable non-teaching teacher activities
 */
export type JournalCategory = 'in_class' | 'non_class';

export interface JournalEntry {
  id: string;
  date: string; // "YYYY-MM-DD"
  category: JournalCategory;
  // Fields for 'in_class'
  classId?: string;
  className?: string;
  subject?: string;
  material?: string;
  // Fields for 'non_class'
  nonClassType?: string; // e.g., "Piket Guru", "Rapat Dewan Asatidz", "Pembinaan Asrama"
  location?: string;
  // Optional Laporan Kinerja / Terusan Excel fields
  jamKe?: string; // e.g., "1-2", "3", "5-6"
  hasil?: string; // e.g., "Terlaksana"
  volume?: string; // e.g., "1 Keg"
  absensiS?: string;
  absensiI?: string;
  absensiA?: string;
  ket?: string;
  sourceBatch?: 'manual' | 'import_excel' | 'terusan';
  // Bukti Fisik / Lampiran Dokumentasi Foto Kegiatan
  photoDataUrl?: string | null;
  photoCaption?: string;
  // Shared fields
  startTime: string;
  endTime: string;
  activity: string;
  notes: string;
  reminderEnabled: boolean;
  reminderDate?: string;
  reminderTime?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Identity & signature metadata for official "Laporan Kinerja Harian / Terusan" Excel import & export
 */
export interface JournalReportMeta {
  namaGuru: string;
  npk: string;
  noSertifikasi: string;
  pangkatGol: string;
  pendidikan: string;
  statusGuru: string;
  pegIdGuru: string;
  namaMadrasah: string;
  alamatMadrasah: string;
  jumlahRuangKelas: string;
  statusMadrasah: string;
  internet: string;
  kepalaMadrasah: string;
  pegIdKepala: string;
  pengawasMadrasah: string;
  nipPengawas: string;
  kotaTtd: string;
}

export interface ExtracurricularProgram {
  id: string;
  name: string;
  type: 'Ekstrakurikuler' | 'Les' | 'Halaqah';
  scheduleText: string;
  mentorName: string;
  members: Array<{
    id: string;
    name: string;
    className: string;
    gender: Gender;
  }>;
  attendance: Array<{
    id: string;
    date: string;
    entries: Record<string, AttendanceStatus>;
  }>;
  journals: Array<{
    id: string;
    date: string;
    topic: string;
    activity: string;
    notes: string;
  }>;
}

export type ReminderFrequency = 'once' | 'daily' | 'weekly';

export interface ReminderNote {
  id: string;
  title: string;
  description: string;
  frequency: ReminderFrequency;
  date?: string; // For 'once'
  dayOfWeek?: DayOfWeek; // For 'weekly'
  time: string; // "HH:mm"
  active: boolean;
  createdAt: string;
}

/**
 * Admin-managed branding and official school letterhead (Kop Surat)
 * Protected by Admin access verification
 */
export interface AdminBranding {
  appName: string;
  logoDataUrl: string | null; // Custom uploaded/URL app logo
  thumbnailDataUrl: string | null; // Custom uploaded/URL online OG thumbnail
  foundationName: string; // Kop Surat line 1
  institutionName: string; // Kop Surat line 2
  institutionSubtitle: string; // Kop Surat line 3
  address: string;
  contactInfo: string;
  principalName: string;
  principalTitle: string;
  principalNip: string;
  city: string;
  apkDownloadUrl: string | null;
  apkFileName: string;
  apkUploadedAt: string | null;
  apkFileSize: number | null;
  updatedAt: string;
}

export type VersionChangeType = 'Added' | 'Updated' | 'Fixed' | 'Admin';

export interface VersionChangeItem {
  type: VersionChangeType;
  summary: string;
}

export interface VersionRecord {
  version: string; // Semantic version e.g., "1.2.0"
  releasedAt: string; // ISO date or timestamp
  recordedOnDeviceAt: string; // Automated local device timestamp
  title: string;
  source: 'system_release' | 'auto_migration' | 'admin_update';
  changes: VersionChangeItem[];
}

export type AppMode = 'offline' | 'online';

export interface CentralAnnouncement {
  id: string;
  title: string;
  body: string;
  date: string;
  priority: 'penting' | 'info';
  author: string;
}

export interface GitHubSyncConfig {
  mode: AppMode;
  repoOwner: string;
  repoName: string;
  branch: string;
  manifestPath: string;
  customSyncUrl: string | null;
  lastSyncAt: string | null;
  lastSyncedRemoteVersion: string | null;
  lastSyncStatus: 'idle' | 'syncing' | 'success' | 'error';
  lastSyncMessage: string | null;
  latestReleaseUrl: string | null;
  githubToken?: string;
  autoBackupIntervalDays?: number;
}

export interface ReportPageSettings {
  kopMode: 'text' | 'image';
  kopImageDataUrl: string | null;
  kopLines: string[];
  paperSize: PaperSize;
  orientation: PageOrientation;
  includeSignature: boolean;
  includePengawas: boolean;
  fontSize: 'compact' | 'normal';
  guruSignatureDataUrl?: string | null;
  kepalaSignatureDataUrl?: string | null;
  pengawasSignatureDataUrl?: string | null;
  stempelDataUrl?: string | null;
}

export interface LabuEntry {
  id: string;
  year: number;
  monthIndex: number; // 0 = Januari ... 11 = Desember
  dayOfWeek: DayOfWeek;
  jumlahJam: number;
  jamKe: string;
  classId?: string;
  className: string;
  subject: string; // Kolom KET (Mata Pelajaran)
  muridL: number;
  muridP: number;
  muridTotal: number;
  guruSakit: number;
  guruIzin: number;
  guruAlpa: number;
  siswaSakit: number;
  siswaIzin: number;
  siswaAlpa: number;
  sourceBatch?: 'manual' | 'import_excel' | 'terusan' | 'auto_sync';
}

export interface LabuMonthlyExtra {
  monthKey: string; // e.g. "2026-10"
  tahunAjaran: string;
  tugasTambahanLabel: string;
  tugasTambahanJam: number;
  tugasTambahanAutoSynced?: boolean;
}

export type PerangkatAjarType = 'prota' | 'promes' | 'modul';

export interface PerangkatAjarItem {
  id: string;
  type: PerangkatAjarType;
  classId?: string;
  className: string;
  subject: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  babOrKompetensi: string;
  topic: string; // Materi Pokok (terhubung otomatis ke pilihan materi Jurnal Mengajar)
  alokasiJam: number; // JP
  alokasiJp?: number; // Alias JP
  pekanKe?: string; // Pekan / Bulan pelaksanaan
  targetBulan?: number; // 0 = Januari ... 11 = Desember (untuk Promes)
  targetMinggu?: number; // Minggu ke 1..5 (untuk Promes)
  tujuanPembelajaran: string;
  langkahKegiatan: string;
  asesmen: string;
  mediaSumber?: string;
  profilPelajar: string;
  updatedAt: string;
}

export type AcademicEventCategory = 'libur_nasional' | 'libur_pesantren' | 'ujian' | 'agenda';

export interface AcademicCalendarEvent {
  id: string;
  title: string;
  startDate: string; // "YYYY-MM-DD"
  endDate: string; // "YYYY-MM-DD"
  category: AcademicEventCategory;
  skipInTerusan: boolean; // Jika true, Terusan Otomatis Jurnal melewati tanggal ini
  notes: string;
  createdAt?: string;
}

export type CounselingCategory = 'adab' | 'prestasi' | 'tahfidz' | 'pelanggaran' | 'pembinaan';

export interface StudentCounselingRecord {
  id: string;
  date: string; // "YYYY-MM-DD"
  studentId: string;
  studentName: string;
  classId: string;
  className: string;
  category: CounselingCategory;
  title: string;
  description: string;
  followUp: string;
  points: number; // +poin prestasi/tahfidz/adab atau -poin pelanggaran
  parentPhone?: string;
  createdAt: string;
}

export type ExamCategory = 'UH' | 'PTS' | 'PAS' | 'Latihan';
export type CognitiveLevel =
  | 'C1 (Mengingat)'
  | 'C2 (Memahami)'
  | 'C3 (Menerapkan)'
  | 'C4 (Analisis - HOTS)'
  | 'C5 (Evaluasi - HOTS)'
  | 'C6 (Kreasi - HOTS)';
export type QuestionForm = 'Pilihan Ganda' | 'Uraian' | 'Isian Singkat';

export interface QuestionBankItem {
  id: string;
  questionNumber: number;
  classId?: string;
  className: string;
  subject: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  examType: ExamCategory;
  babOrKompetensi: string;
  topic: string;
  indicator: string;
  cognitiveLevel: CognitiveLevel;
  questionForm: QuestionForm;
  stimulus?: string;
  questionText: string;
  optionA?: string;
  optionB?: string;
  optionC?: string;
  optionD?: string;
  answerKey: string;
  scoreWeight: number;
  updatedAt: string;
}

export interface RemedialEnrichmentRecord {
  id: string;
  date: string; // "YYYY-MM-DD"
  classId: string;
  className: string;
  subject: string;
  semester: 'Ganjil' | 'Genap';
  academicYear: string;
  programType: 'Remedial' | 'Pengayaan';
  assessmentName: string; // e.g. "PH 1", "PTS", "PAS", "Nilai Akhir"
  studentId: string;
  studentName: string;
  kkm: number;
  initialScore: number;
  followUpMethod: string;
  finalScore: number;
  status: 'Tuntas' | 'Proses';
  notes: string;
  updatedAt: string;
}

export type ArchiveDocumentCategory =
  | 'SK Mengajar'
  | 'Surat Tugas'
  | 'Sertifikat Diklat'
  | 'Piagam / Penghargaan'
  | 'Dokumen Supervisi';

export interface TeacherArchiveItem {
  id: string;
  title: string;
  category: ArchiveDocumentCategory;
  documentNumber: string;
  issuedBy: string;
  issueDate: string; // "YYYY-MM-DD"
  validUntil?: string;
  academicYear: string;
  semester: 'Ganjil' | 'Genap';
  fileName?: string;
  fileType?: 'image' | 'pdf' | 'none';
  fileDataUrl?: string | null;
  notes: string;
  updatedAt: string;
}

export interface DynamicGuideStepItem {
  stepNumber: number;
  title: string;
  detail: string;
  badge: string;
}

export interface DynamicGuideChapter {
  id: string;
  order: number;
  title: string;
  shortTitle: string;
  category: 'Utama' | 'Akademik & KBM' | 'Laporan & Otomasi' | 'Pembaruan Terbaru';
  targetTab: NavTab;
  openProfileModal?: boolean;
  durationSec: number;
  accentColor: string;
  iconName:
    | 'home'
    | 'globe'
    | 'calendar'
    | 'perangkat'
    | 'banksoal'
    | 'users'
    | 'attendance'
    | 'grades'
    | 'journal'
    | 'labu'
    | 'kalender'
    | 'konseling'
    | 'supervisi'
    | 'reports'
    | 'sparkles';
  summary: string;
  narrationScript: string;
  highlights: string[];
  steps: DynamicGuideStepItem[];
  updatedInVersion?: string;
}

export interface AppDatabase {
  schemaVersion: number;
  installedAppVersion: string;
  lastBackupAt: string | null;
  profile: TeacherProfile;
  classes: ClassRoom[];
  students: Student[];
  bsiInfo?: StudentBsiInfo | null;
  schedules: ScheduleItem[];
  attendances: AttendanceRecord[];
  gradeSheets: GradeSheet[];
  remedialRecords?: RemedialEnrichmentRecord[];
  journals: JournalEntry[];
  journalReportMeta?: JournalReportMeta;
  journalSettings?: ReportPageSettings;
  labuEntries?: LabuEntry[];
  labuMonthlyExtras?: Record<string, LabuMonthlyExtra>;
  labuSettings?: ReportPageSettings;
  perangkatAjar?: PerangkatAjarItem[];
  questionBank?: QuestionBankItem[];
  academicCalendar?: AcademicCalendarEvent[];
  counselingRecords?: StudentCounselingRecord[];
  teacherArchives?: TeacherArchiveItem[];
  supervisionNotes?: Record<string, string>;
  nonClassTypes: string[]; // Customizable list of non-class activity types (editable/addable/deletable)
  subjects?: string[]; // Central subject database (teachers can add via Tambah Mapel; only Admin can edit/delete)
  extracurriculars: ExtracurricularProgram[];
  reminders: ReminderNote[];
  branding: AdminBranding;
  syncConfig: GitHubSyncConfig;
  announcements: CentralAnnouncement[];
  versionHistory: VersionRecord[];
  dynamicGuideChapters?: DynamicGuideChapter[];
}

export type PaperSize = 'a4' | 'f4';
export type PageOrientation = 'portrait' | 'landscape';

export interface ExportOptions {
  paperSize: PaperSize;
  orientation: PageOrientation;
  includeSignature?: boolean;
}

