import React from 'react';
import { Check, Layers, Moon, Sun } from 'lucide-react';
import { UI_THEME_OPTIONS, UiThemeMode } from '../utils/uiTheme';

interface ThemeModeSwitcherProps {
  value: UiThemeMode;
  onChange: (mode: UiThemeMode) => void;
  variant?: 'sidebar' | 'auth' | 'cards';
  className?: string;
}

const MODE_ICONS: Record<UiThemeMode, React.ComponentType<{ className?: string }>> = {
  default: Sun,
  dark: Moon,
  glass: Layers,
};

function ModePreview({ mode }: { mode: UiThemeMode }) {
  if (mode === 'dark') {
    return (
      <div
        aria-hidden="true"
        className="w-full h-16 rounded-lg bg-[#0B1120] border border-slate-700/80 p-2 flex flex-col justify-between overflow-hidden"
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="h-2 w-10 rounded-sm bg-emerald-500/80" />
          <div className="h-2 w-5 rounded-sm bg-slate-700" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <div className="h-6 rounded-md bg-slate-900 border border-slate-700/80" />
          <div className="h-6 rounded-md bg-slate-800 border border-slate-700/80" />
          <div className="h-6 rounded-md bg-slate-900 border border-slate-700/80" />
        </div>
      </div>
    );
  }

  if (mode === 'glass') {
    return (
      <div
        aria-hidden="true"
        className="w-full h-16 rounded-lg border border-white/70 p-2 flex flex-col justify-between overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 15% 20%, rgba(16,185,129,0.42), transparent 55%), radial-gradient(circle at 85% 25%, rgba(56,189,248,0.35), transparent 55%), radial-gradient(circle at 55% 95%, rgba(251,191,36,0.32), transparent 55%), #ecfdf5',
        }}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="h-2 w-10 rounded-sm bg-emerald-900/75" />
          <div className="h-2 w-5 rounded-sm bg-white/70" />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <div className="h-6 rounded-md bg-white/60 border border-white/80 backdrop-blur-xs" />
          <div className="h-6 rounded-md bg-white/50 border border-white/75 backdrop-blur-xs" />
          <div className="h-6 rounded-md bg-white/60 border border-white/80 backdrop-blur-xs" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="w-full h-16 rounded-lg bg-[#F6F8F7] border border-slate-200 p-2 flex flex-col justify-between overflow-hidden"
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="h-2 w-10 rounded-sm bg-emerald-800" />
        <div className="h-2 w-5 rounded-sm bg-slate-200" />
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <div className="h-6 rounded-md bg-white border border-slate-200" />
        <div className="h-6 rounded-md bg-emerald-50 border border-emerald-200" />
        <div className="h-6 rounded-md bg-white border border-slate-200" />
      </div>
    </div>
  );
}

export const ThemeModeSwitcher: React.FC<ThemeModeSwitcherProps> = ({
  value,
  onChange,
  variant = 'sidebar',
  className = '',
}) => {
  if (variant === 'cards') {
    return (
      <div className={`grid grid-cols-1 sm:grid-cols-3 gap-3 ${className}`} role="radiogroup" aria-label="Pilih gaya tampilan UI">
        {UI_THEME_OPTIONS.map((opt) => {
          const Icon = MODE_ICONS[opt.id];
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={`text-left rounded-xl border p-3 transition-all space-y-2.5 cursor-pointer ${
                active
                  ? 'border-emerald-700 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/50 glass:border-emerald-700 glass:bg-white/75 ring-1 ring-emerald-700/20'
                  : 'border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-500 glass:border-white/70 glass:bg-white/45 glass:hover:bg-white/65'
              }`}
            >
              <ModePreview mode={opt.id} />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <span className="truncate">{opt.label}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {opt.description}
                  </p>
                </div>
                {active && (
                  <span className="w-5 h-5 rounded-full bg-emerald-800 dark:bg-emerald-500 text-white dark:text-slate-950 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  if (variant === 'auth') {
    return (
      <div
        role="radiogroup"
        aria-label="Pilih gaya tampilan"
        className={`inline-flex items-center gap-1 p-1 rounded-xl bg-white/90 border border-slate-200 shadow-xs dark:bg-slate-900 dark:border-slate-700 glass:bg-white/55 glass:border-white/75 glass:backdrop-blur-md ${className}`}
      >
        {UI_THEME_OPTIONS.map((opt) => {
          const Icon = MODE_ICONS[opt.id];
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt.id)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-800 text-white dark:bg-emerald-600 glass:bg-emerald-800/90 glass:text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800 glass:text-slate-700 glass:hover:bg-white/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{opt.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Gaya tampilan"
      className={`grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 glass:bg-white/45 glass:border glass:border-white/65 ${className}`}
    >
      {UI_THEME_OPTIONS.map((opt) => {
        const Icon = MODE_ICONS[opt.id];
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.id)}
            title={opt.label}
            className={`min-h-[32px] px-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
              active
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-950 dark:text-emerald-300 glass:bg-white/85 glass:text-emerald-950'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 glass:text-slate-700 glass:hover:text-slate-950'
            }`}
          >
            <Icon className="w-3 h-3 shrink-0" />
            <span>{opt.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
};
