import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudUpload,
  Download,
  HardDrive,
  KeyRound,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Upload,
} from 'lucide-react';
import { AppDatabase } from '../types';
import { createInitialDatabase } from '../data/defaultData';
import { downloadBackupFile, parseBackupFile } from '../utils/storage';
import { downloadCentralSyncJson, pushDatabaseToGitHub } from '../utils/githubSync';

interface BackupPageProps {
  db: AppDatabase;
  onMarkBackedUp: () => void;
  onRestoreDatabase: (restored: AppDatabase) => void;
  onUpdateDatabase?: (updater: (prev: AppDatabase) => AppDatabase) => void;
  onSyncNow?: () => void;
  isSyncing?: boolean;
}

export const BackupPage: React.FC<BackupPageProps> = ({
  db,
  onMarkBackedUp,
  onRestoreDatabase,
  onUpdateDatabase,
  onSyncNow,
  isSyncing = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const [repoOwner, setRepoOwner] = useState(db.syncConfig.repoOwner || '');
  const [repoName, setRepoName] = useState(db.syncConfig.repoName || '');
  const [branch, setBranch] = useState(db.syncConfig.branch || 'main');
  const [manifestPath, setManifestPath] = useState(
    db.syncConfig.manifestPath || 'public/sync/central-data.json'
  );
  const [githubToken, setGithubToken] = useState(db.syncConfig.githubToken || '');
  const [isPushing, setIsPushing] = useState(false);

  const autoIntervalDays = db.syncConfig.autoBackupIntervalDays || 7;
  const daysSinceBackup = db.lastBackupAt
    ? Math.floor((Date.now() - new Date(db.lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const isBackupOverdue = daysSinceBackup === null || daysSinceBackup >= autoIntervalDays;

  const handleDownloadBackup = () => {
    try {
      const filename = downloadBackupFile(db);
      onMarkBackedUp();
      setStatusMessage({
        type: 'success',
        text: `File cadangan "${filename}" berhasil disimpan. Simpan di Google Drive atau kirim ke WhatsApp sendiri agar aman saat pindah perangkat (HP ↔ Laptop).`,
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Gagal membuat file cadangan. Coba ulangi beberapa saat lagi.',
      });
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage(null);
    try {
      const restored = await parseBackupFile(file);
      onRestoreDatabase(restored);
      setStatusMessage({
        type: 'success',
        text: `Data dari "${file.name}" berhasil dipulihkan (${restored.students.length} santri, ${restored.journals.length} jurnal, ${restored.schedules.length} jadwal, ${(restored.questionBank || []).length} soal).`,
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memulihkan file cadangan.',
      });
    }
    e.target.value = '';
  };

  const handleSaveSyncConfig = () => {
    if (!onUpdateDatabase) return;
    onUpdateDatabase((prev) => ({
      ...prev,
      syncConfig: {
        ...prev.syncConfig,
        repoOwner: repoOwner.trim(),
        repoName: repoName.trim(),
        branch: branch.trim() || 'main',
        manifestPath: manifestPath.trim() || 'public/sync/central-data.json',
        githubToken: githubToken.trim(),
      },
    }));
    setStatusMessage({
      type: 'success',
      text: 'Konfigurasi Sinkronisasi 2 Arah GitHub berhasil disimpan di perangkat ini.',
    });
  };

  const handlePushToGitHub = async () => {
    setIsPushing(true);
    setStatusMessage(null);
    const updatedDb: AppDatabase = {
      ...db,
      syncConfig: {
        ...db.syncConfig,
        repoOwner: repoOwner.trim(),
        repoName: repoName.trim(),
        branch: branch.trim() || 'main',
        manifestPath: manifestPath.trim() || 'public/sync/central-data.json',
        githubToken: githubToken.trim(),
      },
    };
    if (onUpdateDatabase) {
      onUpdateDatabase(() => updatedDb);
    }
    try {
      const res = await pushDatabaseToGitHub(updatedDb, githubToken.trim());
      if (res.ok) {
        onMarkBackedUp();
      }
      setStatusMessage({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setIsPushing(false);
    }
  };

  const handleResetDemo = () => {
    const fresh = createInitialDatabase();
    onRestoreDatabase(fresh);
    setConfirmReset(false);
    setStatusMessage({
      type: 'success',
      text: 'Seluruh data di perangkat telah diatur ulang ke contoh awal Pesantren Trubus Iman.',
    });
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">
          Cadangan, Pulihkan &amp; Sinkronisasi 2 Arah Antar-Perangkat
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Lindungi data lokal (IndexedDB) dengan pengingat auto-backup berkala &amp; sinkronisasi 2 arah HP ↔ Laptop
        </p>
      </div>

      {/* Auto-Backup Health & Reminder Banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isBackupOverdue
            ? 'bg-amber-50 border-amber-300 text-amber-950'
            : 'bg-emerald-50 border-emerald-200/80 text-emerald-950'
        }`}
      >
        <div className="flex items-start gap-3">
          {isBackupOverdue ? (
            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-5 h-5 text-emerald-800 dark:text-emerald-300 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs sm:text-sm font-bold">
                {isBackupOverdue
                  ? daysSinceBackup === null
                    ? 'Pengingat Keamanan Data: Perangkat ini belum pernah dicadangkan!'
                    : `Pengingat Auto-Backup: Sudah ${daysSinceBackup} hari sejak cadangan terakhir`
                  : `Status Cadangan Aman (${daysSinceBackup === 0 ? 'Hari ini' : `${daysSinceBackup} hari lalu`})`}
              </p>
              {onUpdateDatabase && (
                <select
                  value={autoIntervalDays}
                  onChange={(e) => {
                    const days = Number(e.target.value) || 7;
                    onUpdateDatabase((prev) => ({
                      ...prev,
                      syncConfig: {
                        ...prev.syncConfig,
                        autoBackupIntervalDays: days,
                      },
                    }));
                  }}
                  className="h-7 px-2 rounded-lg border border-slate-300 dark:border-slate-600 glass:border-white/80 bg-white dark:bg-slate-900 glass:bg-white/68 text-[11px] font-semibold text-slate-800 dark:text-slate-200"
                >
                  <option value={3}>Ingatkan tiap 3 Hari</option>
                  <option value={7}>Ingatkan tiap 7 Hari</option>
                  <option value={14}>Ingatkan tiap 14 Hari</option>
                  <option value={30}>Ingatkan tiap 30 Hari</option>
                </select>
              )}
            </div>
            <p className="text-xs leading-relaxed opacity-90">
              Karena aplikasi bekerja 100% offline-first di memori perangkat, unduh file cadangan{' '}
              <code>.agti.json</code> atau lakukan <strong>Push 2 Arah ke GitHub</strong> setiap selesai mengisi nilai/jurnal mingguan.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center"
        >
          <Download className="w-3.5 h-3.5" />
          Cadangkan Sekarang
        </button>
      </div>

      {statusMessage && (
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 text-xs sm:text-sm ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-rose-50 border-rose-300 text-rose-950'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Create Backup Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 text-emerald-800 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                1. Buat File Cadangan Lengkap (.agti.json)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {db.lastBackupAt
                  ? `Terakhir dicadangkan: ${new Date(db.lastBackupAt).toLocaleString('id-ID')}`
                  : 'Belum pernah dicadangkan pada perangkat ini'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                Mencakup {db.classes.length} kelas · {db.students.length} santri · {db.schedules.length}{' '}
                jadwal · {db.journals.length} jurnal · {(db.questionBank || []).length} bank soal ·{' '}
                {(db.remedialRecords || []).length} remedial · {(db.teacherArchives || []).length} arsip SK
              </p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleDownloadBackup}
          className="w-full min-h-[46px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Download className="w-4 h-4" />
          Simpan File Cadangan (.agti.json) ke Perangkat
        </button>
      </div>

      {/* Restore Backup Card */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            2. Pulihkan / Pindah Data ke Perangkat Baru (HP ↔ Laptop)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pilih file cadangan (<code>.agti.json</code> atau <code>central-data.json</code>) dari HP atau Laptop Anda untuk memulihkan seluruh data.
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.agti.json"
          onChange={handleRestoreFile}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-600 glass:border-white/80 bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-slate-800 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Upload className="w-4 h-4" />
          Pilih File Cadangan (.agti.json) untuk Dipulihkan
        </button>
      </div>

      {/* 2-Way Multi-Device GitHub Sync Card (Push & Pull) */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 glass:bg-indigo-50/65 text-indigo-800 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                3. Sinkronisasi 2 Arah Antar-Perangkat via GitHub (Push &amp; Pull)
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 glass:bg-indigo-50/65 border border-indigo-200 dark:border-indigo-800/70 text-indigo-800 dark:text-indigo-300 text-[10px] font-bold">
                HP ↔ Laptop 2 Arah
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Unggah (<strong>Push</strong>) seluruh data perangkat ini langsung ke repository GitHub Anda, lalu tarik (<strong>Pull / Mode Online</strong>) dari perangkat lain tanpa kehilangan data.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              GitHub Repo Owner (Username / Org)
            </label>
            <input
              type="text"
              value={repoOwner}
              onChange={(e) => setRepoOwner(e.target.value)}
              placeholder="Contoh: trubusiman-admin"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              GitHub Repo Name
            </label>
            <input
              type="text"
              value={repoName}
              onChange={(e) => setRepoName(e.target.value)}
              placeholder="Contoh: adm-guru-trubus-iman"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">Branch</label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="main"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              Path File Manifest JSON
            </label>
            <input
              type="text"
              value={manifestPath}
              onChange={(e) => setManifestPath(e.target.value)}
              placeholder="public/sync/central-data.json"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
              GitHub Personal Access Token (PAT - Tersimpan Lokal di Perangkat Ini Saja)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-3" />
              <input
                type="password"
                value={githubToken}
                onChange={(e) => setGithubToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxxxxxxxxxx (Diperlukan untuk Push langsung ke GitHub)"
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs font-mono"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handlePushToGitHub}
            disabled={isPushing}
            className="min-h-[42px] px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <CloudUpload className="w-4 h-4" />
            {isPushing ? 'Mengunggah ke GitHub...' : 'Push Data Perangkat Ini ke GitHub'}
          </button>

          {onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/55 glass:bg-emerald-50/65 hover:bg-emerald-100 dark:hover:bg-emerald-900/70 glass:hover:bg-emerald-100/85 border border-emerald-200 dark:border-emerald-800/70 glass:border-emerald-200/80 text-emerald-900 dark:text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Menarik Data...' : 'Pull / Tarik Data dari GitHub'}
            </button>
          )}

          <button
            type="button"
            onClick={() => downloadCentralSyncJson(db)}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-slate-700 dark:text-slate-300 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh central-data.json
          </button>

          {onUpdateDatabase && (
            <button
              type="button"
              onClick={handleSaveSyncConfig}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/65 text-slate-700 dark:text-slate-300 text-xs font-semibold"
            >
              Simpan Konfigurasi
            </button>
          )}
        </div>
      </div>

      {/* Reset Local Data */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-xl border border-slate-200/90 dark:border-slate-800 glass:border-white/75 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Atur Ulang Data Perangkat</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Mengembalikan aplikasi ke data contoh awal Pesantren Trubus Iman. Pastikan Anda sudah menyimpan cadangan terlebih dahulu.
        </p>
        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="min-h-[42px] px-4 rounded-xl border border-rose-200 dark:border-rose-800/70 glass:border-rose-200/80 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/60 glass:hover:bg-rose-50/80 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-4 h-4" />
            Reset ke Data Awal
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleResetDemo}
              className="min-h-[42px] px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
            >
              Ya, Reset Semua Data Sekarang
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/75 text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Batal
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
