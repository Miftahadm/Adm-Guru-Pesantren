import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Cloud,
  HardDrive,
  Laptop,
  Link2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface AuthScreenProps {
  loading: boolean;
  error: string | null;
  logoDataUrl?: string | null;
  onGoogleLogin: () => void;
  onEnterOfflineMode: () => void;
  onOpenAdmin?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  loading,
  error,
  logoDataUrl = null,
  onGoogleLogin,
  onEnterOfflineMode,
  onOpenAdmin,
}) => {
  const [authRequiredNotice, setAuthRequiredNotice] = useState<string | null>(null);

  const handleLockedIntegrationClick = (featureName: string) => {
    setAuthRequiredNotice(
      `Fitur "${featureName}" hanya dapat digunakan setelah Anda masuk atau mendaftar dengan Akun Google Adm. Ngajar.`
    );
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-md mx-auto space-y-5">
        <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm overflow-hidden">
          {/* Top Emerald Banner */}
          <div className="bg-gradient-to-br from-[#064E3B] via-[#065F46] to-[#047857] text-white px-6 pt-7 pb-6 text-center">
            <div className="inline-flex p-1.5 rounded-2xl bg-white/10 ring-1 ring-white/20 mb-3">
              <BrandLogo
                logoDataUrl={logoDataUrl}
                size="lg"
                onClick={onOpenAdmin}
                title="Buka Panel Admin"
              />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Adm. Ngajar
            </h1>
            <p className="mt-1 text-xs text-emerald-100/90 leading-relaxed">
              Portal Administrasi Guru Terpadu · Daftar &amp; Masuk dengan Akun Google Pribadi
            </p>

            {/* Scan QR Integrasi (Camera) & LinkQue — gated behind Adm. Ngajar account */}
            <div className="mt-4 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                onClick={() => handleLockedIntegrationClick('Scan QR Integrasi')}
                className="min-h-[40px] px-3.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
                title="Masuk dengan Akun Google Adm. Ngajar untuk menggunakan Scan QR Integrasi"
                aria-label="Scan QR Integrasi (Perlu Akun Adm. Ngajar)"
              >
                <span className="w-6 h-6 rounded-lg bg-amber-400/90 text-slate-950 flex items-center justify-center shrink-0">
                  <Camera className="w-3.5 h-3.5" />
                </span>
                <span>Scan QR Integrasi</span>
                <Lock className="w-3 h-3 text-emerald-200 shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => handleLockedIntegrationClick('LinkQue')}
                className="min-h-[40px] px-4 rounded-xl bg-amber-400/90 hover:bg-amber-300 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                title="Masuk dengan Akun Google Adm. Ngajar untuk menyalin LinkQue"
                aria-label="LinkQue (Perlu Akun Adm. Ngajar)"
              >
                <Link2 className="w-4 h-4 shrink-0" />
                <span>LinkQue</span>
                <Lock className="w-3 h-3 text-slate-800/80 shrink-0" />
              </button>
            </div>

            {authRequiredNotice ? (
              <div
                role="alert"
                className="mt-3 rounded-xl bg-emerald-950/60 border border-amber-300/40 px-3.5 py-2.5 text-[11px] text-amber-50 leading-relaxed space-y-2"
              >
                <p>{authRequiredNotice}</p>
                <button
                  type="button"
                  onClick={onGoogleLogin}
                  disabled={loading}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Masuk Akun Google Sekarang
                </button>
              </div>
            ) : (
              <p className="mt-2.5 text-[10px] text-emerald-200/85">
                Fitur integrasi <strong>Data &amp; Input SPP</strong> aktif setelah masuk akun Adm. Ngajar
              </p>
            )}
          </div>

          <div className="p-6 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-start gap-2.5 text-xs text-slate-600">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900">1 Akun = 1 Ruang Data Guru:</strong> Guru baru
                  otomatis terdaftar saat pertama kali masuk dengan Google.
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-slate-600">
                <div className="flex items-center gap-0.5 text-emerald-700 shrink-0 mt-0.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  <Laptop className="w-3.5 h-3.5" />
                </div>
                <span>
                  <strong className="text-slate-900">Buka di Perangkat Manapun:</strong> Masuk di
                  HP, Tablet, atau Laptop dengan email Google yang sama untuk mengakses data yang
                  sama secara otomatis.
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900">Terisolasi &amp; Tetap Jalan Offline:</strong>{' '}
                  Data guru tidak tercampur dengan guru lain dan tetap dapat diisi tanpa sinyal.
                </span>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={loading}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-70 text-white font-semibold text-sm inline-flex items-center justify-center gap-3 shadow-xs transition-colors"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Menghubungkan Akun Google...</span>
                </>
              ) : (
                <>
                  <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                  </span>
                  <span>Masuk / Daftar dengan Akun Google</span>
                </>
              )}
            </button>

            <div className="relative flex items-center py-1">
              <div className="flex-grow border-t border-slate-200" />
              <span className="shrink mx-3 text-[11px] font-medium text-slate-400">atau</span>
              <div className="flex-grow border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={onEnterOfflineMode}
              disabled={loading}
              className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <HardDrive className="w-4 h-4 text-slate-500" />
              <span>Gunakan Mode Offline Perangkat (Tanpa Cloud)</span>
            </button>

            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-emerald-900 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Jika sebelumnya Anda sudah memiliki data di perangkat ini, saat mendaftar Google
                pertama kali data lokal dapat langsung tersimpan ke akun Google Anda.
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <Cloud className="w-3.5 h-3.5" /> Sinkronisasi Cloud Guru
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Offline-First PWA
          </span>
        </div>
      </div>
    </div>
  );
};
