import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  DownloadCloud,
  ExternalLink,
  ImageUp,
  Link2,
  Loader2,
  QrCode,
  RefreshCw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  clearSppIntegration,
  ExternalRosterPayload,
  fetchRosterFromExternalUrl,
  parseIntegrationQrPayload,
  parseStudentRosterFromPayload,
  saveSppIntegration,
  SppIntegrationConfig,
} from '../utils/sppIntegration';

interface QrIntegrationModalProps {
  open: boolean;
  currentIntegration: SppIntegrationConfig | null;
  onClose: () => void;
  onConnected: (config: SppIntegrationConfig) => void;
  onDisconnected: () => void;
  onOpenSppViewer: () => void;
  onImportRoster?: (payload: ExternalRosterPayload) => {
    addedClasses: number;
    addedStudents: number;
    updatedStudents: number;
  };
}

export const QrIntegrationModal: React.FC<QrIntegrationModalProps> = ({
  open,
  currentIntegration,
  onClose,
  onConnected,
  onDisconnected,
  onOpenSppViewer,
  onImportRoster,
}) => {
  const [mode, setMode] = useState<'camera' | 'manual' | 'roster'>('camera');
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualApiUrl, setManualApiUrl] = useState('');
  const [rosterInput, setRosterInput] = useState('');
  const [syncingApi, setSyncingApi] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedText = useCallback(
    (rawText: string, source: 'qr_scan' | 'manual', customName?: string, apiUrlOverride?: string) => {
      const parsed = parseIntegrationQrPayload(rawText);
      if (!parsed) {
        setErrorMessage(
          'Kode QR atau tautan tidak valid. Pastikan QR berisi tautan HTTP/HTTPS aplikasi Data & Input SPP atau JSON daftar santri/kelas.'
        );
        return false;
      }

      let rosterFeedback = '';
      let syncedClasses = currentIntegration?.syncedClassesCount ?? 0;
      let syncedStudents = currentIntegration?.syncedStudentsCount ?? 0;
      let lastSyncAt = currentIntegration?.lastRosterSyncAt || null;

      if (parsed.roster && onImportRoster) {
        const res = onImportRoster(parsed.roster);
        syncedClasses = parsed.roster.classes?.length || res.addedClasses || syncedClasses;
        syncedStudents = parsed.roster.students.length;
        lastSyncAt = new Date().toISOString();
        rosterFeedback = ` · Data santri/kelas disinkronkan (+${res.addedStudents} santri, +${res.addedClasses} kelas baru ke Absensi & Nilai).`;
      }

      if (parsed.appUrl) {
        const saved = saveSppIntegration({
          appUrl: parsed.appUrl,
          appName: customName?.trim() || parsed.appName,
          linkedAt: new Date().toISOString(),
          source,
          studentsApiUrl: apiUrlOverride?.trim() || parsed.studentsApiUrl || null,
          lastRosterSyncAt: lastSyncAt,
          syncedClassesCount: syncedClasses,
          syncedStudentsCount: syncedStudents,
        });
        if (!saved) {
          setErrorMessage('Gagal menyimpan integrasi karena URL tidak aman atau tidak valid.');
          return false;
        }
        onConnected(saved);
        setStatusMessage(`Berhasil terhubung ke ${saved.appName}!${rosterFeedback}`);
      } else if (rosterFeedback) {
        setStatusMessage(`Impor berhasil!${rosterFeedback}`);
      }

      stopCamera();
      setErrorMessage('');
      return true;
    },
    [currentIntegration, onConnected, onImportRoster, stopCamera]
  );

  useEffect(() => {
    if (!open || mode !== 'camera') {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraState('starting');
    setCameraError('');
    setErrorMessage('');

    const start = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setCameraState('error');
          setCameraError(
            'Browser/perangkat ini tidak mendukung akses kamera langsung. Silakan unggah gambar QR atau tempel tautan secara manual.'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        setCameraState('active');

        const scanFrame = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
            const width = v.videoWidth;
            const height = v.videoHeight;
            if (width > 0 && height > 0) {
              c.width = width;
              c.height = height;
              const ctx = c.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, width, height);
                const imageData = ctx.getImageData(0, 0, width, height);
                const result = jsQR(imageData.data, imageData.width, imageData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (result?.data) {
                  const ok = handleDecodedText(result.data, 'qr_scan');
                  if (ok) return;
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(scanFrame);
        };

        rafRef.current = window.requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraState('error');
          setCameraError(
            'Izin kamera ditolak atau kamera sedang dipakai aplikasi lain. Silakan izinkan akses kamera atau gunakan tab Gambar / LinkQue.'
          );
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, mode, handleDecodedText, stopCamera]);

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage('');
    setStatusMessage('');

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setErrorMessage('Gagal membaca gambar QR.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = jsQR(imageData.data, imageData.width, imageData.height);
        if (!result?.data) {
          setErrorMessage('QR Code tidak terdeteksi pada gambar tersebut. Coba gambar yang lebih jelas.');
          return;
        }
        handleDecodedText(result.data, 'qr_scan', manualName, manualApiUrl);
      };
      img.onerror = () => setErrorMessage('File gambar tidak valid.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage('');
    handleDecodedText(manualInput, 'manual', manualName, manualApiUrl);
  };

  const handleRosterImportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportRoster) return;
    setErrorMessage('');
    setStatusMessage('');
    const parsed = parseStudentRosterFromPayload(rosterInput);
    if (!parsed || (parsed.students.length === 0 && !parsed.classes?.length)) {
      setErrorMessage(
        'Format data tidak dikenali. Gunakan JSON daftar santri/kelas atau CSV (NIS, Nama, Kelas, L/P).'
      );
      return;
    }
    const res = onImportRoster(parsed);
    setStatusMessage(
      `Sinkron selesai! +${res.addedStudents} santri & +${res.addedClasses} kelas baru (${res.updatedStudents} diperbarui) siap dipakai di Absensi Kelas & Daftar Nilai.`
    );
    setRosterInput('');
  };

  const handleFetchFromApi = async () => {
    if (!currentIntegration || !onImportRoster) return;
    const endpoint = currentIntegration.studentsApiUrl || currentIntegration.appUrl;
    setSyncingApi(true);
    setErrorMessage('');
    setStatusMessage('');
    try {
      const payload = await fetchRosterFromExternalUrl(endpoint);
      if (!payload || (payload.students.length === 0 && !payload.classes?.length)) {
        setErrorMessage(
          'Endpoint tidak mengembalikan data JSON santri/kelas. Tempel data JSON/CSV secara manual di bawah.'
        );
        return;
      }
      const res = onImportRoster(payload);
      setStatusMessage(
        `Berhasil menarik +${res.addedStudents} santri & +${res.addedClasses} kelas baru (${res.updatedStudents} diperbarui) ke Absensi Kelas & Daftar Nilai.`
      );
    } catch (err) {
      setErrorMessage(
        `Gagal menarik dari endpoint (${err instanceof Error ? err.message : 'CORS/jaringan'}). Tempel data JSON/CSV dari aplikasi SPP di bawah.`
      );
    } finally {
      setSyncingApi(false);
    }
  };

  const handleDisconnect = () => {
    clearSppIntegration();
    setStatusMessage('');
    setErrorMessage('');
    onDisconnected();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Scan QR Integrasi"
    >
      <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#064E3B] to-[#065F46] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight truncate">
                Scan QR Integrasi · Data &amp; Input SPP
              </h2>
              <p className="text-[11px] text-emerald-100/90 truncate">
                Tarik nama santri/siswa &amp; kelas ke Absensi &amp; Nilai
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Active Integration Card */}
          {currentIntegration && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-emerald-950 truncate">
                    Terhubung: {currentIntegration.appName}
                  </p>
                  <p className="text-[11px] text-emerald-800/90 break-all mt-0.5">
                    {currentIntegration.appUrl}
                  </p>
                  {currentIntegration.lastRosterSyncAt && (
                    <p className="text-[10px] text-emerald-700 mt-1 font-medium">
                      Sinkron santri terakhir:{' '}
                      {new Date(currentIntegration.lastRosterSyncAt).toLocaleString('id-ID')}
                      {typeof currentIntegration.syncedStudentsCount === 'number' &&
                      currentIntegration.syncedStudentsCount > 0
                        ? ` (${currentIntegration.syncedStudentsCount} santri)`
                        : ''}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenSppViewer}
                  className="flex-1 min-h-[38px] px-3 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Buka Data &amp; Input SPP
                </button>
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="min-h-[38px] px-3 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1"
                  title="Putuskan integrasi"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Putus
                </button>
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
            <button
              type="button"
              onClick={() => {
                setMode('camera');
                setErrorMessage('');
              }}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                mode === 'camera'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              Kamera QR
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('manual');
                setErrorMessage('');
              }}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                mode === 'manual'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              LinkQue
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('roster');
                setErrorMessage('');
              }}
              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors ${
                mode === 'roster'
                  ? 'bg-white text-emerald-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              Santri/Kelas
            </button>
          </div>

          {statusMessage && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 leading-relaxed">
              {errorMessage}
            </div>
          )}

          {mode === 'camera' ? (
            <div className="space-y-3">
              <div className="relative w-full aspect-square max-h-[260px] mx-auto rounded-2xl bg-slate-900 overflow-hidden border border-slate-300 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraState === 'active' ? 'block' : 'hidden'}`}
                />
                <canvas ref={canvasRef} className="hidden" />

                {cameraState === 'active' && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-44 h-44 rounded-2xl border-2 border-amber-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] relative">
                      <div className="absolute inset-x-3 top-1/2 h-0.5 bg-amber-300/90 animate-pulse" />
                    </div>
                  </div>
                )}

                {cameraState === 'starting' && (
                  <div className="text-center text-white space-y-2 p-6">
                    <Loader2 className="w-8 h-8 animate-spin mx-auto text-emerald-300" />
                    <p className="text-xs font-medium">Mengaktifkan kamera pemindai QR...</p>
                  </div>
                )}

                {cameraState === 'error' && (
                  <div className="text-center text-slate-200 space-y-3 p-5">
                    <Camera className="w-8 h-8 mx-auto text-amber-300" />
                    <p className="text-xs leading-relaxed">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => setMode('manual')}
                      className="min-h-[36px] px-3.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ImageUp className="w-3.5 h-3.5" />
                      Gunakan Gambar / Input Tautan
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[11px] text-slate-500 text-center leading-relaxed">
                Arahkan kamera ke QR Code dari aplikasi lain untuk menghubungkan{' '}
                <strong>Data &amp; Input SPP</strong> serta menarik{' '}
                <strong>nama santri/siswa &amp; kelas</strong> ke Absensi &amp; Penilaian.
              </p>
            </div>
          ) : mode === 'manual' ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[42px] px-4 rounded-xl border border-dashed border-emerald-400 bg-emerald-50/60 hover:bg-emerald-50 text-emerald-900 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <ImageUp className="w-4 h-4" />
                  Pilih Gambar QR Code dari Galeri
                </button>
              </div>

              <form onSubmit={handleManualSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Nama Aplikasi (Opsional)
                  </label>
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Contoh: Sistem Keuangan & SPP Trubus"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tautan Integrasi / URL Fitur Data &amp; Input SPP
                  </label>
                  <input
                    type="url"
                    required
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                    placeholder="https://contoh-aplikasi-spp.app/"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    URL API Daftar Santri &amp; Kelas (Opsional)
                  </label>
                  <input
                    type="url"
                    value={manualApiUrl}
                    onChange={(e) => setManualApiUrl(e.target.value)}
                    placeholder="https://contoh-aplikasi-spp.app/api/santri.json"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" />
                  Hubungkan Fitur Data &amp; Input SPP
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Sinkronkan daftar <strong>nama santri/siswa dan kelas</strong> dari aplikasi SPP
                agar langsung tersedia di sistem <strong>Absensi Kelas</strong> dan{' '}
                <strong>Daftar Nilai</strong> tanpa menghapus data yang sudah ada.
              </p>

              {currentIntegration && onImportRoster && (
                <button
                  type="button"
                  onClick={() => {
                    void handleFetchFromApi();
                  }}
                  disabled={syncingApi}
                  className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  {syncingApi ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <DownloadCloud className="w-4 h-4" />
                  )}
                  Tarik Otomatis dari {currentIntegration.appName}
                </button>
              )}

              <form onSubmit={handleRosterImportSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tempel Data Santri &amp; Kelas (Format JSON atau CSV)
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={rosterInput}
                    onChange={(e) => setRosterInput(e.target.value)}
                    placeholder={`Contoh CSV:\n20260101, Ahmad Fauzi, Kelas 7A, L\n20260102, Siti Aisyah, Kelas 7A, P\n\nAtau JSON:\n{"students":[{"nis":"20260101","name":"Ahmad Fauzi","className":"Kelas 7A","gender":"L"}]}`}
                    className="w-full rounded-xl border border-slate-200 p-3 text-xs font-mono focus:border-emerald-700 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[42px] rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                >
                  <Users className="w-4 h-4" />
                  Masukkan ke Absensi &amp; Daftar Nilai
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
