import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutTeacher } from '../firebase';

const OFFLINE_GUEST_KEY = 'agti_offline_guest_mode';

function mapAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: string }).code) : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (code === 'auth/popup-closed-by-user') {
    return 'Jendela masuk Google ditutup sebelum selesai. Silakan klik tombol Masuk dengan Google lagi.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Pop-up login diblokir oleh browser. Izinkan pop-up untuk situs ini lalu coba lagi.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Permintaan masuk sebelumnya dibatalkan. Silakan ulangi masuk dengan Google.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Koneksi internet tidak stabil. Periksa jaringan atau gunakan Mode Offline Sementara.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Domain aplikasi belum terdaftar di Firebase Auth. Hubungi admin atau gunakan Mode Offline Sementara.';
  }
  return `Gagal masuk dengan akun Google (${code || msg}).`;
}

export function useTeacherAuth() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [offlineGuestMode, setOfflineGuestMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OFFLINE_GUEST_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        try {
          localStorage.removeItem(OFFLINE_GUEST_KEY);
        } catch {
          // ignore
        }
        setOfflineGuestMode(false);
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const signedInUser = await signInWithGoogle();
      try {
        localStorage.removeItem(OFFLINE_GUEST_KEY);
      } catch {
        // ignore
      }
      setOfflineGuestMode(false);
      setUser(signedInUser);
      return signedInUser;
    } catch (err) {
      setAuthError(mapAuthError(err));
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const enterOfflineMode = useCallback(() => {
    try {
      localStorage.setItem(OFFLINE_GUEST_KEY, '1');
    } catch {
      // ignore
    }
    setAuthError(null);
    setOfflineGuestMode(true);
  }, []);

  const exitOfflineModeToLogin = useCallback(() => {
    try {
      localStorage.removeItem(OFFLINE_GUEST_KEY);
    } catch {
      // ignore
    }
    setAuthError(null);
    setOfflineGuestMode(false);
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    try {
      localStorage.removeItem(OFFLINE_GUEST_KEY);
    } catch {
      // ignore
    }
    setOfflineGuestMode(false);
    await signOutTeacher();
    setUser(null);
  }, []);

  return {
    authReady,
    user,
    offlineGuestMode,
    authLoading,
    authError,
    loginWithGoogle,
    enterOfflineMode,
    exitOfflineModeToLogin,
    logout,
  };
}
