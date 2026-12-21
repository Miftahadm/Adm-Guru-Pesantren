export const MAX_ADMIN_LOGIN_ATTEMPTS = 2;
export const ADMIN_LOCKOUT_MESSAGE = "Mohon ma'af, ini hanya untuk Admin. Terima kasih";

const ADMIN_LOCKOUT_KEY = 'adm_ngajar_admin_lockout_v1';
const ADMIN_PASSCODE_SALT = 'adm_ngajar_gate_v1::';
const ADMIN_PASSCODE_SHA256 =
  'c9b1a26a5248aa586401186eac1d9203e6aa038ea1ada184f252f3c25d9d55c4';

export interface AdminLockoutState {
  failedAttempts: number;
  locked: boolean;
  lockedAt?: string;
}

export function readAdminLockoutState(): AdminLockoutState {
  try {
    const raw = localStorage.getItem(ADMIN_LOCKOUT_KEY);
    if (!raw) return { failedAttempts: 0, locked: false };
    const parsed = JSON.parse(raw) as Partial<AdminLockoutState>;
    const failedAttempts =
      typeof parsed.failedAttempts === 'number' && Number.isFinite(parsed.failedAttempts)
        ? Math.max(0, Math.floor(parsed.failedAttempts))
        : 0;
    const locked = Boolean(parsed.locked) || failedAttempts >= MAX_ADMIN_LOGIN_ATTEMPTS;
    return {
      failedAttempts,
      locked,
      lockedAt: typeof parsed.lockedAt === 'string' ? parsed.lockedAt : undefined,
    };
  } catch {
    return { failedAttempts: 0, locked: false };
  }
}

export function recordAdminFailedAttempt(): AdminLockoutState {
  const prev = readAdminLockoutState();
  const failedAttempts = prev.failedAttempts + 1;
  const locked = failedAttempts >= MAX_ADMIN_LOGIN_ATTEMPTS;
  const next: AdminLockoutState = {
    failedAttempts,
    locked,
    lockedAt: locked ? prev.lockedAt || new Date().toISOString() : undefined,
  };
  try {
    localStorage.setItem(ADMIN_LOCKOUT_KEY, JSON.stringify(next));
  } catch {
    // Keep enforcing lockout in React state even if storage is unavailable
  }
  return next;
}

export function clearAdminLockout(): AdminLockoutState {
  try {
    localStorage.removeItem(ADMIN_LOCKOUT_KEY);
  } catch {
    // ignore storage errors
  }
  return { failedAttempts: 0, locked: false };
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

async function sha256Hex(value: string): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyAdminPasscode(rawInput: string): Promise<boolean> {
  const normalized = rawInput.trim();
  if (!normalized) return false;
  const hashed = await sha256Hex(`${ADMIN_PASSCODE_SALT}${normalized}`);
  if (!hashed) return false;
  return constantTimeEqual(hashed, ADMIN_PASSCODE_SHA256);
}

/**
 * Validates that a URL uses only http: or https: scheme (blocks javascript:, data:, vbscript:, etc.).
 */
export function isSafeHttpUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validates that an image source is either a safe http/https URL, a relative app asset path,
 * or a raster data URL (explicitly excluding image/svg+xml data URLs to prevent embedded scripts).
 */
export function isSafeImageSource(rawSrc: string | null | undefined): boolean {
  if (!rawSrc) return false;
  const trimmed = rawSrc.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  return isSafeHttpUrl(trimmed);
}

/**
 * Strips path separators and unsafe characters from user-controlled download filenames.
 */
export function sanitizeFileName(rawName: string | null | undefined, fallback: string): string {
  const cleaned = String(rawName || '')
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim();
  return cleaned || fallback;
}
