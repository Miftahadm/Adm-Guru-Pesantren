import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ExternalRosterPayload,
  fetchRosterFromExternalUrl,
  parseStudentRosterFromPayload,
  SppIntegrationConfig,
} from '../utils/sppIntegration';

interface SppViewerModalProps {
  open: boolean;
  integration: SppIntegrationConfig | null;
  onClose: () => void;
  onManage?: () => void;
  onImportRoster?: (payload: ExternalRosterPayload) => {
    addedClasses: number;
    addedStudents: number;
    updatedStudents: number;
  };
}

export const SppViewerModal: React.FC<SppViewerModalProps> = ({
  open,
  integration,
  onClose,
  onManage,
  onImportRoster,
}) => {
  const [reloadKey, setReloadKey] = useState(0);
  const [syncingRoster, setSyncingRoster] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const allowedOrigin = useMemo(() => {
    if (!integration?.appUrl) return null;
    try {
      return new URL(integration.appUrl).origin;
    } catch {
      return null;
    }
  }, [integration?.appUrl]);

  // Listen for postMessage roster sync ONLY from the connected integration's exact origin
  useEffect(() => {
    if (!open || !integration || !allowedOrigin || !onImportRoster) return;

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== allowedOrigin) return;
      const payload = parseStudentRosterFromPayload(event.data);
      if (!payload || payload.students.length === 0) return;

      const summary = onImportRoster(payload);
      setSyncError(null);
      setSyncMessage(
        `Sinkron otomatis: +${summary.addedStudents} santri, +${summary.addedClasses} kelas baru (${summary.updatedStudents} diperbarui) ke Absensi & Daftar Nilai.`
      );
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [open, integration, allowedOrigin, onImportRoster]);

  const handleFetchRoster = async () => {
    if (!integration || !onImportRoster) return;
    const targetUrl = integration.studentsApiUrl || integration.appUrl;
    setSyncingRoster(true);
    setSyncMessage(null);
    setSyncError(null);
    try {
      const payload = await fetchRosterFromExternalUrl(targetUrl);
      if (!payload || (payload.students.length === 0 && !payload.classes?.length)) {
        setSyncError(
          'Endpoint tidak mengirim JSON data santri/kelas. Gunakan tombol Atur Integrasi untuk mengimpor data JSON/CSV atau kirim via aplikasi SPP.'
        );
        return;
      }
      const summary = onImportRoster(payload);
      setSyncMessage(
        `Berhasil menarik data: +${summary.addedStudents} santri, +${summary.addedClasses} kelas baru (${summary.updatedStudents} diperbarui) siap dipakai di Absensi & Daftar Nilai.`
      );
    } catch (err) {
      setSyncError(
        `Gagal menarik data langsung (${err instanceof Error ? err.message : 'CORS/jaringan'}). Anda dapat mengimpor JSON/CSV lewat tombol Atur Integrasi.`
      );
    } finally {
      setSyncingRoster(false);
    }
  };

  if (!open || !integration) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex flex-col">
      {/* Top Toolbar */}
      <div className="bg-emerald-950 text-white px-4 py-3 flex items-center justify-between gap-3 border-b border-emerald-800/80 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-emerald-800 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold truncate leading-tight">
              Data &amp; Input SPP
            </h2>
            <p className="text-[11px] text-emerald-200/85 truncate">
              {integration.appName} · {integration.appUrl}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onImportRoster && (
            <button
              type="button"
              onClick={() => {
                void handleFetchRoster();
              }}
              disabled={syncingRoster}
              className="min-h-[36px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-70 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              title="Tarik nama santri/siswa & kelas ke Absensi dan Sistem Penilaian"
            >
              {syncingRoster ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span className="hidden md:inline">Tarik Santri &amp; Kelas</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
            title="Muat ulang halaman Data & Input SPP"
            aria-label="Muat ulang"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <a
            href={integration.appUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[36px] px-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
            title="Buka aplikasi SPP di tab baru"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Buka Penuh</span>
          </a>
          {onManage && (
            <button
              type="button"
              onClick={onManage}
              className="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white hidden sm:inline-flex items-center"
            >
              Atur Integrasi
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-rose-600/80 flex items-center justify-center text-white"
            aria-label="Tutup tampilan Data & Input SPP"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sync status / helper bar */}
      <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-1.5 text-[11px] text-emerald-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {syncMessage ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-900">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            {syncMessage}
          </span>
        ) : syncError ? (
          <span className="font-medium text-rose-800">{syncError}</span>
        ) : (
          <span className="truncate">
            Terhubung dengan <strong>{integration.appName}</strong> · Data santri/siswa &amp; kelas
            yang ditarik langsung siap digunakan di <strong>Absensi Kelas</strong> &amp;{' '}
            <strong>Daftar Nilai</strong>.
          </span>
        )}
      </div>

      {/* Embedded External App */}
      <div className="flex-1 bg-white relative">
        <iframe
          key={`${integration.appUrl}_${reloadKey}`}
          src={integration.appUrl}
          title="Data & Input SPP"
          className="w-full h-full border-0"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </div>
  );
};
