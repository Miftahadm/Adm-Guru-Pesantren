import React, { useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileCode2,
  Globe,
  Image as ImageIcon,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_SUBJECTS } from '../data/defaultData';
import {
  AdminBranding,
  AppDatabase,
  CentralAnnouncement,
  GitHubSyncConfig,
  VersionChangeItem,
  VersionChangeType,
} from '../types';
import { appendAutomatedVersionRecord } from '../utils/versioning';
import { deleteApkBlob, downloadTwaManifest, loadApkBlob, saveApkBlob } from '../utils/storage';
import { downloadCentralSyncJson, resolveSyncEndpoint } from '../utils/githubSync';
import { ADMIN_EMAIL, CloudSyncState } from '../utils/cloudSync';
import {
  ADMIN_LOCKOUT_MESSAGE,
  clearAdminLockout,
  isSafeHttpUrl,
  isSafeImageSource,
  MAX_ADMIN_LOGIN_ATTEMPTS,
  readAdminLockoutState,
  recordAdminFailedAttempt,
  verifyAdminPasscode,
} from '../utils/security';
import {
  GlobalMasterInfo,
  GlobalPublishStatus,
  GlobalRosterInfo,
} from '../hooks/useAppStore';
import { BrandLogo } from '../components/BrandLogo';

interface AdminPanelPageProps {
  db: AppDatabase;
  onUpdateDatabase: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onSyncNow: () => void;
  isSyncing: boolean;
  authUser?: User | null;
  isCloudAdmin?: boolean;
  cloudSyncStatus?: CloudSyncState;
  globalMasterInfo?: GlobalMasterInfo | null;
  globalRosterInfo?: GlobalRosterInfo | null;
  globalPublishStatus?: GlobalPublishStatus;
  globalPublishError?: string | null;
  onPublishMasterConfig?: (overrideDb?: AppDatabase) => Promise<{ ok: boolean; message: string }>;
  onPublishMasterRoster?: (autoApply: boolean) => Promise<{ ok: boolean; message: string }>;
  onLoginAdminGoogle?: () => void;
}

/**
 * Compresses an uploaded raster image file cleanly to a web-safe Data URL using HTMLCanvasElement
 * so it persists reliably in offline IndexedDB/LocalStorage and embeds cleanly into PDFs.
 */
async function readAndOptimizeImage(file: File, maxDim: number): Promise<string> {
  const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif']);
  if (!allowedTypes.has(file.type.toLowerCase())) {
    throw new Error('Format gambar tidak didukung. Gunakan PNG, JPG, WebP, atau GIF.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outputMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(outputMime, 0.88));
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export const AdminPanelPage: React.FC<AdminPanelPageProps> = ({
  db,
  onUpdateDatabase,
  onSyncNow,
  isSyncing,
  authUser = null,
  isCloudAdmin = false,
  cloudSyncStatus = 'idle',
  globalMasterInfo = null,
  globalRosterInfo = null,
  globalPublishStatus = 'idle',
  globalPublishError = null,
  onPublishMasterConfig,
  onPublishMasterRoster,
  onLoginAdminGoogle,
}) => {
  const [authenticated, setAuthenticated] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [lockState, setLockState] = useState(() => readAdminLockoutState());

  // Editable branding & GitHub sync draft
  const [draft, setDraft] = useState<AdminBranding>(db.branding);
  const [syncDraft, setSyncDraft] = useState<GitHubSyncConfig>(db.syncConfig);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPriority, setAnnPriority] = useState<'penting' | 'info'>('info');
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [thumbUrlInput, setThumbUrlInput] = useState('');
  const [hasLocalApkBlob, setHasLocalApkBlob] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [autoApplyRoster, setAutoApplyRoster] = useState<boolean>(
    globalRosterInfo?.autoApply ?? true
  );
  const [cloudActionMsg, setCloudActionMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Manual Admin Release Note builder (auto-increments SemVer)
  const [bumpType, setBumpType] = useState<'patch' | 'minor' | 'major'>('patch');
  const [releaseTitle, setReleaseTitle] = useState('');
  const [changeType, setChangeType] = useState<VersionChangeType>('Updated');
  const [changeText, setChangeText] = useState('');
  const [pendingChanges, setPendingChanges] = useState<VersionChangeItem[]>([]);

  // Admin-only Subject Database state
  const [subjectSearch, setSubjectSearch] = useState('');
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [editingSubjectOld, setEditingSubjectOld] = useState<string | null>(null);
  const [editingSubjectNew, setEditingSubjectNew] = useState('');
  const [confirmDeleteSubject, setConfirmDeleteSubject] = useState<string | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const thumbInputRef = useRef<HTMLInputElement>(null);
  const apkInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!authenticated) return;
    loadApkBlob().then((b) => setHasLocalApkBlob(Boolean(b)));
  }, [authenticated]);

  React.useEffect(() => {
    if (globalRosterInfo && typeof globalRosterInfo.autoApply === 'boolean') {
      setAutoApplyRoster(globalRosterInfo.autoApply);
    }
  }, [globalRosterInfo]);

  const formatTimestamp = (iso?: string) => {
    if (!iso) return 'Belum pernah diterbitkan';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  const triggerAutoPublish = (nextDb: AppDatabase) => {
    if (!isCloudAdmin || !onPublishMasterConfig) return;
    void onPublishMasterConfig(nextDb).then((res) => {
      setCloudActionMsg({ ok: res.ok, text: res.message });
    });
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const currentLock = readAdminLockoutState();
    if (currentLock.locked) {
      setLockState(currentLock);
      setAuthError(ADMIN_LOCKOUT_MESSAGE);
      setPasswordInput('');
      return;
    }
    setIsVerifying(true);
    try {
      const ok = await verifyAdminPasscode(passwordInput);
      if (ok) {
        setLockState(clearAdminLockout());
        setAuthenticated(true);
        setAuthError('');
        setPasswordInput('');
        setDraft(db.branding);
        setSyncDraft(db.syncConfig);
      } else {
        const nextLock = recordAdminFailedAttempt();
        setLockState(nextLock);
        setPasswordInput('');
        if (nextLock.locked) {
          setAuthError(ADMIN_LOCKOUT_MESSAGE);
        } else {
          const remaining = Math.max(0, MAX_ADMIN_LOGIN_ATTEMPTS - nextLock.failedAttempts);
          setAuthError(
            `Password Admin salah. Sisa ${remaining} kesempatan lagi sebelum akses dikunci.`
          );
        }
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndOptimizeImage(file, 512);
      setDraft((prev) => ({ ...prev, logoDataUrl: dataUrl }));
      setFeedback('Pratinjau logo diperbarui. Klik "Simpan Perubahan Branding" untuk menerapkan.');
    } catch {
      setFeedback('Gagal memproses file logo.');
    }
    e.target.value = '';
  };

  const handleThumbFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readAndOptimizeImage(file, 1200);
      setDraft((prev) => ({ ...prev, thumbnailDataUrl: dataUrl }));
      setFeedback('Pratinjau thumbnail online diperbarui. Klik "Simpan Perubahan Branding" untuk menerapkan.');
    } catch {
      setFeedback('Gagal memproses file thumbnail.');
    }
    e.target.value = '';
  };

  const handleApkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ok = await saveApkBlob(file);
    if (ok) {
      const nowIso = new Date().toISOString();
      const updatedBranding: AdminBranding = {
        ...draft,
        apkFileName: file.name.endsWith('.apk') ? file.name : `${file.name}.apk`,
        apkFileSize: file.size,
        apkUploadedAt: nowIso,
        updatedAt: nowIso,
      };
      setDraft(updatedBranding);
      setHasLocalApkBlob(true);
      const applyApkVersion = (prev: AppDatabase) =>
        appendAutomatedVersionRecord(
          { ...prev, branding: updatedBranding },
          {
            bump: 'patch',
            title: 'Unggah File APK Android Resmi',
            source: 'admin_update',
            changes: [
              {
                type: 'Admin',
                summary: `Admin mengunggah file APK "${updatedBranding.apkFileName}" (${(
                  file.size /
                  (1024 * 1024)
                ).toFixed(2)} MB) untuk fitur Share APK (WA) di Beranda.`,
              },
            ],
          }
        );
      onUpdateDatabase(applyApkVersion);
      triggerAutoPublish(applyApkVersion(db));
      setFeedback(`File APK "${updatedBranding.apkFileName}" berhasil disimpan di perangkat dan siap diunduh otomatis dari tombol Share APK (WA) di Beranda.`);
    } else {
      setFeedback('Gagal menyimpan file APK ke penyimpanan perangkat (IndexedDB).');
    }
    e.target.value = '';
  };

  const handleDeleteApk = async () => {
    await deleteApkBlob();
    setHasLocalApkBlob(false);
    const updatedBranding: AdminBranding = {
      ...draft,
      apkDownloadUrl: null,
      apkUploadedAt: null,
      apkFileSize: null,
      updatedAt: new Date().toISOString(),
    };
    setDraft(updatedBranding);
    const nextDb: AppDatabase = { ...db, branding: updatedBranding };
    onUpdateDatabase((prev) => ({ ...prev, branding: updatedBranding }));
    triggerAutoPublish(nextDb);
    setFeedback('File/tautan APK Android berhasil dihapus dari konfigurasi Admin.');
  };

  const handleSaveBranding = () => {
    const changes: VersionChangeItem[] = [];
    if (draft.logoDataUrl !== db.branding.logoDataUrl) {
      changes.push({
        type: 'Admin',
        summary: draft.logoDataUrl
          ? 'Admin memperbarui gambar Logo Aplikasi dan Kop Surat.'
          : 'Admin mengembalikan Logo Aplikasi ke logo default Pesantren Trubus Iman.',
      });
    }
    if (draft.thumbnailDataUrl !== db.branding.thumbnailDataUrl) {
      changes.push({
        type: 'Admin',
        summary: draft.thumbnailDataUrl
          ? 'Admin memperbarui gambar Thumbnail Online (OG Share Preview) aplikasi.'
          : 'Admin mengembalikan Thumbnail Online ke bawaan.',
      });
    }
    if (
      draft.institutionName !== db.branding.institutionName ||
      draft.foundationName !== db.branding.foundationName ||
      draft.address !== db.branding.address ||
      draft.principalName !== db.branding.principalName ||
      draft.appName !== db.branding.appName
    ) {
      changes.push({
        type: 'Updated',
        summary: 'Admin memperbarui identitas resmi Kop Surat & tanda tangan Pesantren Trubus Iman.',
      });
    }
    if (
      draft.apkDownloadUrl !== db.branding.apkDownloadUrl ||
      draft.apkFileName !== db.branding.apkFileName
    ) {
      changes.push({
        type: 'Admin',
        summary: 'Admin memperbarui tautan unduhan/nama file APK Android untuk fitur Share WA.',
      });
    }

    if (draft.apkDownloadUrl && !isSafeHttpUrl(draft.apkDownloadUrl)) {
      setFeedback('Tautan unduhan APK harus menggunakan protokol http:// atau https:// yang valid.');
      return;
    }
    if (draft.logoDataUrl && !isSafeImageSource(draft.logoDataUrl)) {
      setFeedback('URL logo tidak aman atau format tidak didukung. Gunakan PNG/JPG/WebP atau https://.');
      return;
    }
    if (draft.thumbnailDataUrl && !isSafeImageSource(draft.thumbnailDataUrl)) {
      setFeedback('URL thumbnail tidak aman atau format tidak didukung. Gunakan PNG/JPG/WebP atau https://.');
      return;
    }

    const finalBranding: AdminBranding = {
      ...draft,
      updatedAt: new Date().toISOString(),
    };

    const updatedBase = { ...db, branding: finalBranding };
    const nextDb =
      changes.length > 0
        ? appendAutomatedVersionRecord(updatedBase, {
            bump: 'patch',
            title: 'Pembaruan Branding & Konfigurasi Admin',
            source: 'admin_update',
            changes,
          })
        : updatedBase;

    onUpdateDatabase((prev) => {
      const merged = { ...prev, branding: finalBranding };
      if (changes.length > 0) {
        return appendAutomatedVersionRecord(merged, {
          bump: 'patch',
          title: 'Pembaruan Branding & Konfigurasi Admin',
          source: 'admin_update',
          changes,
        });
      }
      return merged;
    });

    triggerAutoPublish(nextDb);

    setFeedback(
      changes.length > 0
        ? isCloudAdmin
          ? 'Perubahan branding disimpan, dicatat ke Riwayat Versi, dan sedang diterbitkan ke semua perangkat.'
          : 'Perubahan branding berhasil disimpan dan otomatis dicatat ke Riwayat Versi Aplikasi.'
        : isCloudAdmin
          ? 'Konfigurasi disimpan dan sedang disinkronkan ke semua perangkat.'
          : 'Konfigurasi berhasil disimpan.'
    );
  };

  const handleSaveGitHubConfig = () => {
    const patchSync = (prev: AppDatabase) =>
      appendAutomatedVersionRecord(
        {
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            repoOwner: syncDraft.repoOwner.trim(),
            repoName: syncDraft.repoName.trim(),
            branch: syncDraft.branch.trim() || 'main',
            manifestPath: syncDraft.manifestPath.trim() || 'public/sync/central-data.json',
            customSyncUrl: syncDraft.customSyncUrl?.trim() || null,
          },
        },
        {
          bump: 'patch',
          title: 'Konfigurasi Sinkronisasi GitHub Pusat',
          source: 'admin_update',
          changes: [
            {
              type: 'Admin',
              summary: `Admin memperbarui sumber sinkronisasi Mode Online: ${
                resolveSyncEndpoint(syncDraft).sourceLabel
              }.`,
            },
          ],
        }
      );

    onUpdateDatabase(patchSync);
    triggerAutoPublish(patchSync(db));
    setFeedback(
      isCloudAdmin
        ? 'Konfigurasi sinkronisasi disimpan dan otomatis diterbitkan ke semua perangkat.'
        : 'Konfigurasi Repository GitHub untuk Mode Online berhasil disimpan.'
    );
  };

  const handleAddAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    const created: CentralAnnouncement = {
      id: `ann_${Date.now()}`,
      title: annTitle.trim(),
      body: annBody.trim(),
      date: new Date().toISOString().slice(0, 10),
      priority: annPriority,
      author: `Admin ${draft.institutionName || 'Pesantren Trubus Iman'}`,
    };
    const nextDb: AppDatabase = {
      ...db,
      announcements: [created, ...db.announcements],
    };
    onUpdateDatabase((prev) => ({
      ...prev,
      announcements: [created, ...prev.announcements],
    }));
    triggerAutoPublish(nextDb);
    setAnnTitle('');
    setAnnBody('');
    setFeedback(
      isCloudAdmin
        ? 'Pengumuman pusat ditambahkan dan otomatis diterbitkan ke semua perangkat.'
        : 'Pengumuman pusat ditambahkan. Masuk akun Admin Google untuk terbit real-time atau unduh central-data.json.'
    );
  };

  const handleDeleteAnnouncement = (id: string) => {
    const nextDb: AppDatabase = {
      ...db,
      announcements: db.announcements.filter((a) => a.id !== id),
    };
    onUpdateDatabase((prev) => ({
      ...prev,
      announcements: prev.announcements.filter((a) => a.id !== id),
    }));
    triggerAutoPublish(nextDb);
  };

  const handleAddPendingChange = () => {
    if (!changeText.trim()) return;
    setPendingChanges((prev) => [...prev, { type: changeType, summary: changeText.trim() }]);
    setChangeText('');
  };

  const adminSubjectList = React.useMemo(() => {
    const raw = Array.isArray(db.subjects) ? db.subjects : DEFAULT_SUBJECTS;
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of raw) {
      const clean = s.trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        list.push(clean);
      }
    }
    return list;
  }, [db.subjects]);

  const filteredAdminSubjects = React.useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return adminSubjectList;
    return adminSubjectList.filter((s) => s.toLowerCase().includes(q));
  }, [adminSubjectList, subjectSearch]);

  const handleAdminAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newSubjectInput.trim();
    if (!clean || clean.toLowerCase() === 'harian') return;
    if (adminSubjectList.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setFeedback(`Mapel "${clean}" sudah ada di database.`);
      return;
    }
    const applyAdd = (prev: AppDatabase): AppDatabase => {
      const current = Array.isArray(prev.subjects) ? prev.subjects : DEFAULT_SUBJECTS;
      if (current.some((s) => s.toLowerCase() === clean.toLowerCase())) return prev;
      return { ...prev, subjects: [...current, clean] };
    };
    onUpdateDatabase(applyAdd);
    triggerAutoPublish(applyAdd(db));
    setNewSubjectInput('');
    setFeedback(`Mapel "${clean}" ditambahkan ke database mata pelajaran.`);
  };

  const handleAdminSaveEditSubject = () => {
    if (!editingSubjectOld) return;
    const nextName = editingSubjectNew.trim();
    if (!nextName || nextName.toLowerCase() === 'harian') return;
    const duplicate = adminSubjectList.some(
      (s) => s.toLowerCase() === nextName.toLowerCase() && s !== editingSubjectOld
    );
    if (duplicate) {
      setFeedback(`Mapel "${nextName}" sudah ada di database.`);
      return;
    }

    const oldName = editingSubjectOld;
    const applyRename = (prev: AppDatabase): AppDatabase => {
      const base = Array.isArray(prev.subjects) ? prev.subjects : DEFAULT_SUBJECTS;
      const nextSubjects = base.map((s) => (s === oldName ? nextName : s));
      return {
        ...prev,
        subjects: nextSubjects,
        classes: prev.classes.map((cls) => ({
          ...cls,
          subjects: Array.from(
            new Set(cls.subjects.map((s) => (s === oldName ? nextName : s)))
          ),
        })),
        schedules: prev.schedules.map((sch) =>
          sch.subject === oldName ? { ...sch, subject: nextName } : sch
        ),
        attendances: prev.attendances.map((att) =>
          att.subject === oldName ? { ...att, subject: nextName } : att
        ),
        gradeSheets: prev.gradeSheets.map((gs) =>
          gs.subject === oldName ? { ...gs, subject: nextName } : gs
        ),
        journals: prev.journals.map((j) =>
          j.subject === oldName ? { ...j, subject: nextName } : j
        ),
        perangkatAjar: prev.perangkatAjar?.map((p) =>
          p.subject === oldName ? { ...p, subject: nextName } : p
        ),
        questionBank: prev.questionBank?.map((q) =>
          q.subject === oldName ? { ...q, subject: nextName } : q
        ),
        remedialRecords: prev.remedialRecords?.map((r) =>
          r.subject === oldName ? { ...r, subject: nextName } : r
        ),
      };
    };

    onUpdateDatabase(applyRename);
    triggerAutoPublish(applyRename(db));
    setEditingSubjectOld(null);
    setEditingSubjectNew('');
    setFeedback(`Mapel "${oldName}" berhasil diubah menjadi "${nextName}".`);
  };

  const handleAdminDeleteSubject = (target: string) => {
    const applyDelete = (prev: AppDatabase): AppDatabase => {
      const base = Array.isArray(prev.subjects) ? prev.subjects : DEFAULT_SUBJECTS;
      return {
        ...prev,
        subjects: base.filter((s) => s !== target),
        classes: prev.classes.map((cls) => ({
          ...cls,
          subjects: cls.subjects.filter((s) => s !== target),
        })),
      };
    };
    onUpdateDatabase(applyDelete);
    triggerAutoPublish(applyDelete(db));
    setConfirmDeleteSubject(null);
    setFeedback(`Mapel "${target}" dihapus dari database mata pelajaran.`);
  };

  const handlePublishCustomRelease = (e: React.FormEvent) => {
    e.preventDefault();
    if (!releaseTitle.trim() || pendingChanges.length === 0) return;
    const applyRelease = (prev: AppDatabase) =>
      appendAutomatedVersionRecord(prev, {
        bump: bumpType,
        title: releaseTitle.trim(),
        source: 'admin_update',
        changes: pendingChanges,
      });
    onUpdateDatabase(applyRelease);
    triggerAutoPublish(applyRelease(db));
    setReleaseTitle('');
    setPendingChanges([]);
    setFeedback(
      isCloudAdmin
        ? 'Versi pembaruan baru dicatat dan otomatis diterbitkan ke semua perangkat.'
        : 'Versi pembaruan baru berhasil dicatat otomatis ke Riwayat Versi Aplikasi.'
    );
  };

  if (!authenticated) {
    const isLocked = lockState.locked;
    return (
      <div className="max-w-md mx-auto py-8">
        <form
          onSubmit={handleLogin}
          className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-6 sm:p-7 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-3.5">
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${isLocked ? 'bg-rose-700 text-white' : 'bg-emerald-900 text-amber-400'}`}>
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Panel Admin Aplikasi</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Kelola Logo Aplikasi, Thumbnail Online &amp; Kop Surat Resmi
              </p>
            </div>
          </div>

          {isLocked ? (
            <div
              role="alert"
              className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-bold leading-snug">{ADMIN_LOCKOUT_MESSAGE}</p>
                  <p className="text-xs text-rose-700/90 dark:text-rose-300/90">
                    Batas percobaan login Admin ({MAX_ADMIN_LOGIN_ATTEMPTS} kali) telah habis. Akses formulir dikunci untuk menjaga keamanan aplikasi.
                  </p>
                </div>
              </div>
              {isCloudAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setLockState(clearAdminLockout());
                    setAuthError('');
                  }}
                  className="w-full min-h-[38px] rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                >
                  Buka Kunci (Terverifikasi sebagai {ADMIN_EMAIL})
                </button>
              )}
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Password Admin
                  </label>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    Sisa percobaan: {Math.max(0, MAX_ADMIN_LOGIN_ATTEMPTS - lockState.failedAttempts)}/{MAX_ADMIN_LOGIN_ATTEMPTS}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="off"
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      if (authError && !lockState.locked) setAuthError('');
                    }}
                    placeholder="Masukkan password admin"
                    className="w-full min-h-[46px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 pl-4 pr-12 text-sm font-mono tracking-widest focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 dark:text-slate-500 hover:text-slate-700"
                    aria-label="Tampilkan password"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {authError && (
                  <p role="alert" className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                    {authError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isVerifying}
                className="w-full min-h-[46px] rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-70 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {isVerifying && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Masuk Panel Admin</span>
              </button>
            </>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-emerald-900 text-amber-400 flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">Panel Admin</h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Mode Administrator aktif · Perubahan otomatis tercatat di Riwayat Versi (v{db.installedAppVersion})
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setAuthenticated(false)}
          className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <LogOut className="w-4 h-4" />
          Kunci Panel Admin
        </button>
      </div>

      {feedback && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 border border-emerald-300 dark:border-emerald-700/80 px-4 py-3 text-xs sm:text-sm text-emerald-950 dark:text-emerald-100 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* 0. Pusat Kontrol Cloud Real-Time (Semua Perangkat) */}
      <section className="rounded-2xl bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#047857] text-white p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 ring-1 ring-white/20 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Pusat Kontrol Cloud Real-Time (Semua Perangkat)
              </h2>
              <p className="text-xs text-emerald-100/90 mt-0.5 leading-relaxed">
                Terbitkan branding, logo, pengumuman pusat, dan Master Data Siswa/Kelas/BSI agar
                otomatis diterima online oleh semua perangkat guru secara langsung.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold shrink-0 self-start ${
              isCloudAdmin
                ? 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40'
                : 'bg-amber-400/20 text-amber-100 ring-1 ring-amber-300/40'
            }`}
          >
            <Cloud className="w-3.5 h-3.5" />
            {isCloudAdmin
              ? 'Cloud Admin Aktif'
              : authUser
                ? 'Bukan Akun Admin Pusat'
                : 'Belum Masuk Akun Admin'}
          </span>
        </div>

        {!isCloudAdmin && (
          <div className="rounded-xl bg-white/10 border border-white/20 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-emerald-50 leading-relaxed">
              Untuk menerbitkan perubahan ke semua perangkat secara real-time, masuk dengan akun
              Google Admin resmi (<strong className="text-white">{ADMIN_EMAIL}</strong>).
              {authUser?.email ? ` Saat ini masuk sebagai ${authUser.email}.` : ''}
            </p>
            {onLoginAdminGoogle && (
              <button
                type="button"
                onClick={onLoginAdminGoogle}
                className="min-h-[38px] px-4 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-emerald-950 dark:text-emerald-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 text-xs font-bold shrink-0 whitespace-nowrap"
              >
                Masuk dengan Akun Admin Google
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Card 1: Master Config */}
          <div className="rounded-xl bg-white/10 border border-white/15 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-white">Konfigurasi &amp; Pengumuman Pusat</p>
                <p className="text-[11px] text-emerald-100/80 mt-0.5">
                  Logo, nama aplikasi, Kop Surat, tautan APK, pengumuman &amp; riwayat versi
                </p>
              </div>
              <span className="text-[11px] font-mono bg-white/15 px-2 py-0.5 rounded-lg text-amber-200 shrink-0">
                Rev #{globalMasterInfo?.revision ?? 0}
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/80">
              Terakhir terbit: {formatTimestamp(globalMasterInfo?.updatedAtIso)}
            </p>
            <button
              type="button"
              disabled={!isCloudAdmin || globalPublishStatus === 'publishing' || !onPublishMasterConfig}
              onClick={() => {
                if (!onPublishMasterConfig) return;
                setCloudActionMsg(null);
                void onPublishMasterConfig(db).then((res) => {
                  setCloudActionMsg({ ok: res.ok, text: res.message });
                });
              }}
              className="w-full min-h-[40px] px-4 rounded-xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-emerald-950 dark:text-emerald-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {globalPublishStatus === 'publishing' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
              <span>Terbitkan Konfigurasi ke Semua Perangkat</span>
            </button>
          </div>

          {/* Card 2: Master Roster */}
          <div className="rounded-xl bg-white/10 border border-white/15 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-amber-300" />
                  Master Data Siswa, Kelas &amp; BSI
                </p>
                <p className="text-[11px] text-emerald-100/80 mt-0.5">
                  Data lokal saat ini: {db.students.length} siswa · {db.classes.length} kelas
                </p>
              </div>
              <span className="text-[11px] font-mono bg-white/15 px-2 py-0.5 rounded-lg text-amber-200 shrink-0">
                Rev #{globalRosterInfo?.revision ?? 0}
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/80">
              Terakhir terbit: {formatTimestamp(globalRosterInfo?.updatedAtIso)}
              {globalRosterInfo
                ? ` (${globalRosterInfo.studentCount} siswa · ${globalRosterInfo.classCount} kelas)`
                : ''}
            </p>
            <label className="flex items-center gap-2 text-[11px] text-emerald-50 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoApplyRoster}
                onChange={(e) => setAutoApplyRoster(e.target.checked)}
                className="rounded border-white/40 text-emerald-600 focus:ring-amber-300"
              />
              <span>Otomatis terapkan Data Siswa, Kelas &amp; BSI ke semua perangkat guru</span>
            </label>
            <button
              type="button"
              disabled={!isCloudAdmin || globalPublishStatus === 'publishing' || !onPublishMasterRoster}
              onClick={() => {
                if (!onPublishMasterRoster) return;
                setCloudActionMsg(null);
                void onPublishMasterRoster(autoApplyRoster).then((res) => {
                  setCloudActionMsg({ ok: res.ok, text: res.message });
                });
              }}
              className="w-full min-h-[40px] px-4 rounded-xl bg-amber-400 text-emerald-950 hover:bg-amber-300 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {globalPublishStatus === 'publishing' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Users className="w-4 h-4" />
              )}
              <span>Terbitkan Data Siswa, Kelas &amp; BSI</span>
            </button>
          </div>
        </div>

        {(cloudActionMsg || (globalPublishStatus === 'error' && globalPublishError)) && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 ${
              cloudActionMsg?.ok
                ? 'bg-emerald-950/40 border border-emerald-300/40 text-emerald-50'
                : 'bg-rose-950/50 border border-rose-300/50 text-rose-100'
            }`}
          >
            {cloudActionMsg?.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
            )}
            <span>{cloudActionMsg?.text || globalPublishError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/80 pt-1">
          <span>
            Status koneksi cloud perangkat ini:{' '}
            <strong className="text-white">
              {cloudSyncStatus === 'synced'
                ? 'Tersinkron'
                : cloudSyncStatus === 'syncing'
                  ? 'Menyinkronkan...'
                  : cloudSyncStatus === 'offline'
                    ? 'Offline'
                    : cloudSyncStatus === 'error'
                      ? 'Perlu Sinkron Ulang'
                      : 'Siaga'}
            </strong>
          </span>
          <span>Perubahan Admin otomatis terbit bila masuk sebagai {ADMIN_EMAIL}.</span>
        </div>
      </section>

      {/* Visual Branding Grid: Logo + Online OG Thumbnail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Edit Gambar Logo Aplikasi */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Gambar Logo Aplikasi</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tampil di Header, Beranda, Favicon, dan Kop Surat PDF Resmi
              </p>
            </div>
            <ImageIcon className="w-5 h-5 text-emerald-800 dark:text-emerald-300 shrink-0" />
          </div>

          <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200/80 dark:border-slate-800 glass:border-white/70">
            <BrandLogo logoDataUrl={draft.logoDataUrl} size="xl" />
            <div className="space-y-2 flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {draft.logoDataUrl ? 'Menggunakan Logo Kustom Admin' : 'Menggunakan Logo Bawaan Trubus Iman'}
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleLogoFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Unggah Logo
                </button>
                {draft.logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((prev) => ({ ...prev, logoDataUrl: null }))}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={logoUrlInput}
              onChange={(e) => setLogoUrlInput(e.target.value)}
              placeholder="Atau tempel URL gambar logo (https://...)"
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const candidate = logoUrlInput.trim();
                if (!candidate) return;
                if (!isSafeImageSource(candidate)) {
                  setFeedback('URL logo harus berupa tautan http://, https://, atau path gambar yang aman.');
                  return;
                }
                setDraft((prev) => ({ ...prev, logoDataUrl: candidate }));
                setLogoUrlInput('');
              }}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              Terapkan URL
            </button>
          </div>
        </section>

        {/* 2. Edit Thumbnail Gambar Online Aplikasi */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Thumbnail Gambar Online (OG)</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pratinjau tautan saat dibagikan via WhatsApp, Telegram, atau media sosial
              </p>
            </div>
            <Globe className="w-5 h-5 text-emerald-800 dark:text-emerald-300 shrink-0" />
          </div>

          {/* Live Social Share Card Preview */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 glass:border-white/75 overflow-hidden bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45">
            <div className="aspect-[1200/630] bg-emerald-900 relative overflow-hidden">
              <img
                src={draft.thumbnailDataUrl || '/og-thumbnail.png'}
                alt="Thumbnail Online Aplikasi"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="p-3 bg-white dark:bg-slate-900 glass:bg-white/68 border-t border-slate-200 dark:border-slate-700 glass:border-white/75">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{draft.appName}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {draft.institutionName} · Aplikasi Administrasi Guru Offline-First
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={thumbInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleThumbFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => thumbInputRef.current?.click()}
              className="min-h-[40px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Unggah Thumbnail (16:9)
            </button>
            {draft.thumbnailDataUrl && (
              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, thumbnailDataUrl: null }))}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Default
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              value={thumbUrlInput}
              onChange={(e) => setThumbUrlInput(e.target.value)}
              placeholder="Atau tempel URL thumbnail online (https://...)"
              className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                const candidate = thumbUrlInput.trim();
                if (!candidate) return;
                if (!isSafeImageSource(candidate)) {
                  setFeedback('URL thumbnail harus berupa tautan http://, https://, atau path gambar yang aman.');
                  return;
                }
                setDraft((prev) => ({ ...prev, thumbnailDataUrl: candidate }));
                setThumbUrlInput('');
              }}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
            >
              Terapkan URL
            </button>
          </div>
        </section>
      </div>

      {/* 3. Kop Surat Resmi Pesantren Trubus Iman Settings */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Identitas Kop Surat &amp; Tanda Tangan Resmi
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Digunakan otomatis pada seluruh dokumen ekspor PDF dan Excel resmi Pesantren Trubus Iman
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nama Aplikasi</label>
            <input
              type="text"
              value={draft.appName}
              onChange={(e) => setDraft((p) => ({ ...p, appName: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nama Yayasan (Kop Baris 1)</label>
            <input
              type="text"
              value={draft.foundationName}
              onChange={(e) => setDraft((p) => ({ ...p, foundationName: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nama Pesantren / Sekolah (Kop Baris 2)</label>
            <input
              type="text"
              value={draft.institutionName}
              onChange={(e) => setDraft((p) => ({ ...p, institutionName: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Kota / Kabupaten (Tanggal Tanda Tangan)</label>
            <input
              type="text"
              value={draft.city}
              onChange={(e) => setDraft((p) => ({ ...p, city: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Alamat Lengkap</label>
            <input
              type="text"
              value={draft.address}
              onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Kontak / Website / Email</label>
            <input
              type="text"
              value={draft.contactInfo}
              onChange={(e) => setDraft((p) => ({ ...p, contactInfo: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nama Pimpinan / Kepala Sekolah</label>
            <input
              type="text"
              value={draft.principalName}
              onChange={(e) => setDraft((p) => ({ ...p, principalName: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">NIY / NIP Pimpinan</label>
            <input
              type="text"
              value={draft.principalNip}
              onChange={(e) => setDraft((p) => ({ ...p, principalNip: e.target.value }))}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm font-mono"
            />
          </div>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={handleSaveBranding}
            className="min-h-[46px] px-6 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-xs"
          >
            <Save className="w-4 h-4" />
            Simpan Perubahan Branding, Kop Surat &amp; Tautan APK
          </button>
        </div>
      </section>

      {/* 3B. File APK Android Management for Dashboard Share (WA) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Paket File APK Android (Tombol Share WA di Beranda)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Unggah file .apk resmi atau masukkan tautan unduhan langsung agar tombol Share APK (WA) di Beranda otomatis mengunduh file APK.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Status Paket APK Saat Ini</p>
            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate mt-0.5">
              {hasLocalApkBlob
                ? `${draft.apkFileName} (Tersimpan Lokal)`
                : draft.apkDownloadUrl
                  ? `${draft.apkFileName} (Tautan Unduhan Online)`
                  : 'Belum ada file .apk yang diunggah'}
            </p>
            {draft.apkFileSize && hasLocalApkBlob && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                Ukuran: {(draft.apkFileSize / (1024 * 1024)).toFixed(2)} MB
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={apkInputRef}
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              onChange={handleApkUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => apkInputRef.current?.click()}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Unggah File .APK
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTwaManifest(
                  draft.appName,
                  db.installedAppVersion,
                  typeof window !== 'undefined' ? window.location.origin : 'https://trubusiman.ponpes.id'
                )
              }
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              twa-manifest.json
            </button>
            {(hasLocalApkBlob || draft.apkDownloadUrl) && (
              <button
                type="button"
                onClick={handleDeleteApk}
                className="min-h-[40px] px-3 rounded-xl border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Nama File Unduhan (.apk)
            </label>
            <input
              type="text"
              value={draft.apkFileName || ''}
              onChange={(e) => setDraft((p) => ({ ...p, apkFileName: e.target.value }))}
              placeholder="Adm_Guru_Pesantren_Trubus_Iman.apk"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Tautan Unduh Langsung APK Online (opsional)
            </label>
            <input
              type="url"
              value={draft.apkDownloadUrl || ''}
              onChange={(e) =>
                setDraft((p) => ({ ...p, apkDownloadUrl: e.target.value.trim() || null }))
              }
              placeholder="https://.../Adm_Guru_Pesantren_Trubus_Iman.apk"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
            />
          </div>
        </div>

        <div className="pt-1">
          <button
            type="button"
            onClick={handleSaveBranding}
            className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Simpan Pengaturan APK
          </button>
        </div>
      </section>

      {/* 3C. Dual Mode GitHub Online Sync & Central Announcements Publisher */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Sinkronisasi GitHub &amp; Data Pusat (Mode Online)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Saat guru menekan tombol <strong>Online</strong>, aplikasi otomatis menarik pembaruan aplikasi, data santri inti, dan pengumuman pusat dari repository GitHub ini.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => downloadCentralSyncJson(db)}
            className="min-h-[40px] px-4 rounded-xl border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 text-emerald-900 dark:text-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            Unduh central-data.json untuk GitHub
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              GitHub Owner / Organisasi
            </label>
            <input
              type="text"
              value={syncDraft.repoOwner}
              onChange={(e) => setSyncDraft((p) => ({ ...p, repoOwner: e.target.value }))}
              placeholder="pesantren-trubus-iman"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Nama Repository
            </label>
            <input
              type="text"
              value={syncDraft.repoName}
              onChange={(e) => setSyncDraft((p) => ({ ...p, repoName: e.target.value }))}
              placeholder="adm-guru-trubus-iman"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Branch</label>
            <input
              type="text"
              value={syncDraft.branch}
              onChange={(e) => setSyncDraft((p) => ({ ...p, branch: e.target.value }))}
              placeholder="main"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Path Manifest JSON
            </label>
            <input
              type="text"
              value={syncDraft.manifestPath}
              onChange={(e) => setSyncDraft((p) => ({ ...p, manifestPath: e.target.value }))}
              placeholder="public/sync/central-data.json"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
            Atau URL JSON Sinkronisasi Langsung HTTPS (opsional, menimpa konfigurasi repo di atas)
          </label>
          <input
            type="url"
            value={syncDraft.customSyncUrl || ''}
            onChange={(e) =>
              setSyncDraft((p) => ({ ...p, customSyncUrl: e.target.value || null }))
            }
            placeholder="https://raw.githubusercontent.com/owner/repo/main/public/sync/central-data.json"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs font-mono"
          />
          <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
            Sumber aktif: {resolveSyncEndpoint(syncDraft).sourceLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveGitHubConfig}
            className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-4 h-4" />
            Simpan Konfigurasi GitHub
          </button>
          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-slate-800 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Menyinkronkan...' : 'Uji Sinkronisasi Sekarang'}
          </button>
        </div>

        {/* Central Announcements Manager */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 glass:border-white/60 space-y-3">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-amber-700 dark:text-amber-400" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Kelola Pengumuman / Info Pusat ({db.announcements.length})
            </h3>
          </div>

          <form onSubmit={handleAddAnnouncement} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <select
              value={annPriority}
              onChange={(e) => setAnnPriority(e.target.value as 'penting' | 'info')}
              className="sm:col-span-3 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl"
            >
              <option value="info">Info Pusat</option>
              <option value="penting">Penting</option>
            </select>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Judul pengumuman pusat..."
              className="sm:col-span-9 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs"
            />
            <textarea
              rows={2}
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Isi pengumuman atau informasi penting dari Pesantren Trubus Iman..."
              className="sm:col-span-10 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 p-2.5 text-xs"
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
            >
              Tambah Info
            </button>
          </form>

          {db.announcements.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55">
              {db.announcements.map((a) => (
                <div key={a.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      [{a.priority === 'penting' ? 'Penting' : 'Info'}] {a.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">{a.body}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteAnnouncement(a.id)}
                    className="w-8 h-8 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 text-slate-400 dark:text-slate-500 flex items-center justify-center shrink-0"
                    aria-label="Hapus pengumuman"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3D. Database Mata Pelajaran (Khusus Admin: Edit & Hapus) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Database Mata Pelajaran ({adminSubjectList.length} Mapel)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Mapel baru dari fitur Absensi &amp; Nilai otomatis masuk ke sini. Hanya Admin yang dapat mengedit nama atau menghapus mapel.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="relative sm:col-span-5">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={subjectSearch}
              onChange={(e) => setSubjectSearch(e.target.value)}
              placeholder="Cari mapel di database..."
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 pl-9 pr-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
          </div>

          <form onSubmit={handleAdminAddSubject} className="sm:col-span-7 flex gap-2">
            <input
              type="text"
              value={newSubjectInput}
              onChange={(e) => setNewSubjectInput(e.target.value)}
              placeholder="Tambah mata pelajaran baru..."
              className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs focus:border-emerald-700 dark:focus:border-emerald-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newSubjectInput.trim()}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah
            </button>
          </form>
        </div>

        {filteredAdminSubjects.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
            Tidak ada mata pelajaran yang sesuai dengan pencarian.
          </p>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 divide-y divide-slate-100 dark:divide-slate-800 glass:divide-white/55 max-h-80 overflow-y-auto">
            {filteredAdminSubjects.map((subj, idx) => {
              const isEditing = editingSubjectOld === subj;
              const isConfirmDelete = confirmDeleteSubject === subj;
              return (
                <div
                  key={subj}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/70 glass:hover:bg-white/60"
                >
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-2 min-w-[200px]">
                      <input
                        type="text"
                        value={editingSubjectNew}
                        onChange={(e) => setEditingSubjectNew(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAdminSaveEditSubject();
                          } else if (e.key === 'Escape') {
                            setEditingSubjectOld(null);
                            setEditingSubjectNew('');
                          }
                        }}
                        autoFocus
                        className="flex-1 min-h-[36px] rounded-lg border border-emerald-600 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleAdminSaveEditSubject}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubjectOld(null);
                          setEditingSubjectNew('');
                        }}
                        className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 flex items-center justify-center"
                        aria-label="Batal edit"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 w-5 text-right tabular-nums">
                          {idx + 1}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {subj}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isConfirmDelete ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAdminDeleteSubject(subj)}
                              className="min-h-[32px] px-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSubject(null)}
                              className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 glass:border-white/75 bg-white dark:bg-slate-900 glass:bg-white/68 text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              Batal
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubjectOld(subj);
                                setEditingSubjectNew(subj);
                                setConfirmDeleteSubject(null);
                              }}
                              className="w-8 h-8 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/60 glass:hover:bg-emerald-50/80 hover:text-emerald-800 text-slate-500 dark:text-slate-400 flex items-center justify-center"
                              title={`Edit mapel ${subj}`}
                              aria-label={`Edit mapel ${subj}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteSubject(subj);
                                setEditingSubjectOld(null);
                              }}
                              className="w-8 h-8 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 hover:text-rose-700 dark:hover:text-rose-300 text-slate-400 dark:text-slate-500 flex items-center justify-center"
                              title={`Hapus mapel ${subj}`}
                              aria-label={`Hapus mapel ${subj}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Catat Rilis Versi Baru (Auto-SemVer) */}
      <form
        onSubmit={handlePublishCustomRelease}
        className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-amber-700 dark:text-amber-400" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Catat Pembaruan Versi Aplikasi (Otomasi SemVer)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Versi saat ini: <span className="font-mono font-semibold">v{db.installedAppVersion}</span> · Sistem otomatis menaikkan nomor versi dan mencatat tanggal rilis
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tingkat Versi</label>
            <select
              value={bumpType}
              onChange={(e) => setBumpType(e.target.value as 'patch' | 'minor' | 'major')}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl"
            >
              <option value="patch">Patch (Perbaikan / Update Kecil)</option>
              <option value="minor">Minor (Penambahan Fitur Baru)</option>
              <option value="major">Major (Pembaruan Besar)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Judul Pembaruan</label>
            <input
              type="text"
              value={releaseTitle}
              onChange={(e) => setReleaseTitle(e.target.value)}
              placeholder="Contoh: Pembaruan Kurikulum Semester Genap & Format Kop Baru"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={changeType}
            onChange={(e) => setChangeType(e.target.value as VersionChangeType)}
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-xs bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl sm:w-36"
          >
            <option value="Added">Penambahan</option>
            <option value="Updated">Pembaruan</option>
            <option value="Fixed">Perbaikan</option>
            <option value="Admin">Admin</option>
          </select>
          <input
            type="text"
            value={changeText}
            onChange={(e) => setChangeText(e.target.value)}
            placeholder="Tulis detail perubahan lalu klik + Tambah Poin"
            className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 px-3 text-sm"
          />
          <button
            type="button"
            onClick={handleAddPendingChange}
            className="min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-600 glass:border-white/80 bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 hover:bg-slate-100 dark:hover:bg-slate-700 glass:hover:bg-white/70 text-xs font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tambah Poin
          </button>
        </div>

        {pendingChanges.length > 0 && (
          <ul className="rounded-xl bg-slate-50 dark:bg-slate-800/80 glass:bg-white/45 border border-slate-200 dark:border-slate-700 glass:border-white/75 p-3 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
            {pendingChanges.map((item, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <span>
                  <strong className="text-emerald-900 dark:text-emerald-200">[{item.type}]</strong> {item.summary}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingChanges((p) => p.filter((_, idx) => idx !== i))}
                  className="text-rose-600 dark:text-rose-400 hover:underline shrink-0"
                >
                  Hapus
                </button>
              </li>
            ))}
          </ul>
        )}

        <button
          type="submit"
          disabled={!releaseTitle.trim() || pendingChanges.length === 0}
          className="min-h-[44px] px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-semibold"
        >
          Terbitkan &amp; Catat Versi Baru
        </button>
      </form>
    </div>
  );
};
