export type UiThemeMode = 'default' | 'dark' | 'glass';

export const UI_THEME_STORAGE_KEY = 'adm_ngajar_ui_theme';

export const UI_THEME_OPTIONS: Array<{
  id: UiThemeMode;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'default',
    label: 'Default (Terang)',
    shortLabel: 'Default',
    description: 'Tampilan bersih putih-emerald standar untuk siang hari.',
  },
  {
    id: 'dark',
    label: 'Dark Mode',
    shortLabel: 'Dark',
    description: 'Latar gelap slate yang nyaman untuk mata di malam hari.',
  },
  {
    id: 'glass',
    label: 'Glassmorphism',
    shortLabel: 'Glass',
    description: 'Panel kaca buram transparan di atas gradasi lembut.',
  },
];

const THEME_COLOR_MAP: Record<UiThemeMode, string> = {
  default: '#065F46',
  dark: '#0B1120',
  glass: '#0F766E',
};

export function isValidUiTheme(value: unknown): value is UiThemeMode {
  return value === 'default' || value === 'dark' || value === 'glass';
}

export function readStoredUiTheme(): UiThemeMode {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = window.localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (isValidUiTheme(raw)) return raw;
  } catch {
    // Ignore storage read errors
  }
  return 'default';
}

export function applyUiThemeToDocument(mode: UiThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('dark', 'glass');
  if (mode === 'dark') {
    root.classList.add('dark');
  } else if (mode === 'glass') {
    root.classList.add('glass');
  }
  root.setAttribute('data-ui-theme', mode);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', THEME_COLOR_MAP[mode]);
  }
}

export function saveUiTheme(mode: UiThemeMode): void {
  applyUiThemeToDocument(mode);
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
}
