import React from 'react';
import {
  CheckCircle2,
  Cloud,
  HardDrive,
  Laptop,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { UiThemeMode } from '../utils/uiTheme';
import { BrandLogo } from './BrandLogo';
import { ThemeModeSwitcher } from './ThemeModeSwitcher';

interface AuthScreenProps {
  loading: boolean;
  error: string | null;
  appName?: string;
  logoDataUrl?: string | null;
  onGoogleLogin: () => void;
  onEnterOfflineMode: () => void;
  onOpenAdmin?: () => void;
  uiTheme: UiThemeMode;
  onChangeUiTheme: (mode: UiThemeMode) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  loading,
  error,
  appName = 'Adm. Ngajar',
  logoDataUrl = null,
  onGoogleLogin,
  onEnterOfflineMode,
  onOpenAdmin,
  uiTheme,
  onChangeUiTheme,
}) => {
  return (
    <div className="min-h-screen bg-[#F6F8F7] dark:bg-[#0B1120] glass:bg-transparent flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-md mx-auto space-y-4">
        <div className="flex justify-center">
          <ThemeModeSwitcher
            value={uiTheme}
            onChange={onChangeUiTheme}
            variant="auth"
          />
        </div>

        <div className="rounded-3xl bg-white dark:bg-slate-900 glass:bg-white/62 glass:backdrop-blur-2xl border border-slate-200/90 dark:border-slate-800 glass:border-white/80 shadow-sm glass:shadow-xl overflow-hidden">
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
            <h1 className="text-xl font-bold tracking-tight text-white">
              {appName}
            </h1>
            <p className="mt-1 text-xs text-emerald-100/90 leading-relaxed">
              Portal Administrasi Guru Terpadu · Daftar &amp; Masuk dengan Akun Google Pribadi
            </p>
          </div>

          <div className="p-6 space-y-5">
            <div className="space-y-2.5">
              <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">1 Akun = 1 Ruang Data Guru:</strong> Guru baru
                  otomatis terdaftar saat pertama kali masuk dengan Google.
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5">
                  <Smartphone className="w-3.5 h-3.5" />
                  <Laptop className="w-3.5 h-3.5" />
                </div>
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Buka di Perangkat Manapun:</strong> Masuk di
                  HP, Tablet, atau Laptop dengan email Google yang sama untuk mengakses data yang
                  sama secara otomatis.
                </span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <Lock className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">Terisolasi &amp; Tetap Jalan Offline:</strong>{' '}
                  Data guru tidak tercampur dengan guru lain dan tetap dapat diisi tanpa sinyal.
                </span>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200 leading-relaxed"
              >
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={loading}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-70 text-white font-semibold text-sm inline-flex items-center justify-center gap-3 shadow-xs transition-colors"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Menghubungkan Akun Google...</span>
                </>
              ) : (
                <>
                  <span className="w-6 h-6 rounded-full bg-white dark:bg-slate-900 glass:bg-white/70 flex items-center justify-center shrink-0">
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
              <div className="flex-grow border-t border-slate-200 dark:border-slate-700 glass:border-slate-400/35" />
              <span className="shrink mx-3 text-[11px] font-medium text-slate-400 dark:text-slate-500 glass:text-slate-600">atau</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-700 glass:border-slate-400/35" />
            </div>

            <button
              type="button"
              onClick={onEnterOfflineMode}
              disabled={loading}
              className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 glass:border-white/80 glass:bg-white/50 hover:bg-slate-50 dark:hover:bg-slate-800 glass:hover:bg-white/75 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <HardDrive className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Gunakan Mode Offline Perangkat (Tanpa Cloud)</span>
            </button>

            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/45 glass:bg-emerald-50/60 border border-emerald-200/70 dark:border-emerald-800/60 glass:border-white/75 px-3.5 py-2.5 flex items-start gap-2.5 text-[11px] text-emerald-900 dark:text-emerald-200 leading-relaxed">
              <ShieldCheck className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Jika sebelumnya Anda sudah memiliki data di perangkat ini, saat mendaftar Google
                pertama kali data lokal dapat langsung tersimpan ke akun Google Anda.
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 text-[11px] text-slate-400 dark:text-slate-500 glass:text-slate-600">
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
