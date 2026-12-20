import { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AppDatabase } from '../types';
import { createInitialDatabase } from '../data/defaultData';
import {
  applyBrandingToDocument,
  loadDatabase,
  readRawDatabaseForScope,
  saveDatabase,
} from '../utils/storage';
import {
  applyModulesToDb,
  CloudSyncState,
  hasPendingCloudSync,
  loadOrRegisterTeacherWorkspace,
  pullAllModulesFromCloud,
  pushChangedModulesToCloud,
  setPendingCloudSync,
  subscribeToWorkspaceRevision,
} from '../utils/cloudSync';

interface UseAppStoreOptions {
  authReady: boolean;
  user: User | null;
  offlineGuestMode: boolean;
}

export function useAppStore(options?: Partial<UseAppStoreOptions>) {
  const { authReady = true, user = null, offlineGuestMode = true } = options || {};
  const [db, setDb] = useState<AppDatabase>(() => createInitialDatabase());
  const [loaded, setLoaded] = useState(false);
  const [upgradedFrom, setUpgradedFrom] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncState>('idle');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [isNewAccountCreated, setIsNewAccountCreated] = useState(false);

  const dbRef = useRef<AppDatabase>(db);
  const lastPushedDbRef = useRef<AppDatabase | null>(null);
  const syncRevisionRef = useRef<number>(1);
  const pushTimerRef = useRef<number | null>(null);
  const isPushingRef = useRef(false);

  dbRef.current = db;

  const activeUid = user?.uid || null;

  const flushCloudPush = useCallback(
    async (forceAll = false) => {
      if (!user) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setPendingCloudSync(user.uid, true);
        setCloudSyncStatus('offline');
        return;
      }
      if (isPushingRef.current) return;

      isPushingRef.current = true;
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      try {
        const nextRevision = await pushChangedModulesToCloud({
          user,
          prevDb: lastPushedDbRef.current,
          nextDb: dbRef.current,
          currentRevision: syncRevisionRef.current,
          forceAll,
        });
        syncRevisionRef.current = nextRevision;
        lastPushedDbRef.current = dbRef.current;
        setLastCloudSyncAt(new Date().toISOString());
        setCloudSyncStatus('synced');
      } catch (err) {
        setPendingCloudSync(user.uid, true);
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          setCloudSyncStatus('offline');
        } else {
          setCloudSyncStatus('error');
          setCloudSyncError(
            err instanceof Error ? err.message : 'Gagal menyinkronkan data ke cloud guru.'
          );
        }
      } finally {
        isPushingRef.current = false;
      }
    },
    [user]
  );

  // Hydrate scoped database when auth state resolves or teacher changes
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    if (pushTimerRef.current) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }

    if (!user && !offlineGuestMode) {
      readRawDatabaseForScope(undefined)
        .then((localRaw) => {
          if (!active) return;
          if (localRaw && typeof localRaw === 'object' && localRaw.profile) {
            setDb((prev) => ({
              ...prev,
              ...localRaw,
              branding: {
                ...prev.branding,
                ...(localRaw.branding || {}),
                appName:
                  !localRaw.branding?.appName ||
                  localRaw.branding.appName === 'Adm Guru Pesantren Trubus Iman'
                    ? 'Adm. Ngajar'
                    : localRaw.branding.appName,
              },
              syncConfig: { ...prev.syncConfig, ...(localRaw.syncConfig || {}) },
              announcements: Array.isArray(localRaw.announcements)
                ? localRaw.announcements
                : prev.announcements,
              versionHistory: Array.isArray(localRaw.versionHistory)
                ? localRaw.versionHistory
                : prev.versionHistory,
            }));
            if (localRaw.branding) {
              applyBrandingToDocument({
                ...dbRef.current.branding,
                ...localRaw.branding,
                appName:
                  !localRaw.branding.appName ||
                  localRaw.branding.appName === 'Adm Guru Pesantren Trubus Iman'
                    ? 'Adm. Ngajar'
                    : localRaw.branding.appName,
              });
            }
          }
          setLoaded(true);
          setCloudSyncStatus('idle');
          setCloudSyncError(null);
        })
        .catch(() => {
          if (!active) return;
          setLoaded(true);
          setCloudSyncStatus('idle');
          setCloudSyncError(null);
        });
      return () => {
        active = false;
      };
    }

    setLoaded(false);
    setCloudSyncError(null);

    if (user) {
      setCloudSyncStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing'
      );

      loadOrRegisterTeacherWorkspace(user)
        .then(({ database, syncRevision, isNewUser, upgradedFrom: prev }) => {
          if (!active) return;
          syncRevisionRef.current = syncRevision;
          lastPushedDbRef.current = database;
          setDb(database);
          setUpgradedFrom(prev);
          setIsNewAccountCreated(isNewUser);
          setLastCloudSyncAt(new Date().toISOString());
          setCloudSyncStatus('synced');
          setLoaded(true);
          applyBrandingToDocument(database.branding);
        })
        .catch(async (err) => {
          // Offline or transient Firestore error: gracefully fall back to UID-scoped local cache
          const localCached = await loadDatabase(user.uid);
          if (!active) return;
          lastPushedDbRef.current = localCached.database;
          setDb(localCached.database);
          setUpgradedFrom(localCached.upgradedFrom);
          setLoaded(true);
          applyBrandingToDocument(localCached.database.branding);
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setCloudSyncStatus('offline');
          } else {
            setCloudSyncStatus('error');
            setCloudSyncError(
              err instanceof Error
                ? err.message
                : 'Memakai data perangkat lokal; koneksi ke cloud belum berhasil.'
            );
          }
        });
    } else {
      // Offline guest mode (device local scope)
      loadDatabase().then(({ database, upgradedFrom: prev }) => {
        if (!active) return;
        lastPushedDbRef.current = database;
        setDb(database);
        setUpgradedFrom(prev);
        setCloudSyncStatus('offline');
        setLoaded(true);
        applyBrandingToDocument(database.branding);
      });
    }

    return () => {
      active = false;
    };
  }, [authReady, user, offlineGuestMode]);

  // Live cross-device listener on /users/{uid}.syncRevision
  useEffect(() => {
    if (!user || !loaded) return;

    const unsubscribe = subscribeToWorkspaceRevision(user.uid, (remoteRevision) => {
      if (remoteRevision <= syncRevisionRef.current) return;
      if (isPushingRef.current || hasPendingCloudSync(user.uid)) return;

      setCloudSyncStatus('syncing');
      pullAllModulesFromCloud(user.uid)
        .then(async (remoteModules) => {
          if (Object.keys(remoteModules).length === 0) return;
          const localCache = await readRawDatabaseForScope(user.uid);
          const merged = applyModulesToDb(dbRef.current, remoteModules, localCache);
          syncRevisionRef.current = remoteRevision;
          lastPushedDbRef.current = merged;
          setDb(merged);
          await saveDatabase(merged, user.uid);
          applyBrandingToDocument(merged.branding);
          setLastCloudSyncAt(new Date().toISOString());
          setCloudSyncStatus('synced');
        })
        .catch(() => {
          // Non-fatal on listener pull failure
        });
    });

    return () => unsubscribe();
  }, [user, loaded]);

  // Auto-flush pending cloud edits when device regains internet connectivity
  useEffect(() => {
    if (!user) return;
    const handleOnline = () => {
      if (hasPendingCloudSync(user.uid)) {
        void flushCloudPush(false);
      } else {
        setCloudSyncStatus('synced');
      }
    };
    const handleOffline = () => {
      setCloudSyncStatus('offline');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user, flushCloudPush]);

  useEffect(() => {
    if (!loaded) return;
    applyBrandingToDocument(db.branding);
  }, [db.branding, loaded]);

  useEffect(() => {
    return () => {
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
      }
    };
  }, []);

  const scheduleCloudPush = useCallback(
    (uid: string) => {
      setPendingCloudSync(uid, true);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setCloudSyncStatus('offline');
        return;
      }
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
      }
      pushTimerRef.current = window.setTimeout(() => {
        void flushCloudPush(false);
      }, 1200);
    },
    [flushCloudPush]
  );

  const updateDb = useCallback(
    (updater: (prev: AppDatabase) => AppDatabase) => {
      setDb((prev) => {
        const next = updater(prev);
        void saveDatabase(next, activeUid || undefined);
        if (activeUid) {
          scheduleCloudPush(activeUid);
        }
        return next;
      });
    },
    [activeUid, scheduleCloudPush]
  );

  const replaceDb = useCallback(
    (next: AppDatabase) => {
      setDb(next);
      void saveDatabase(next, activeUid || undefined);
      applyBrandingToDocument(next.branding);
      if (activeUid) {
        scheduleCloudPush(activeUid);
      }
    },
    [activeUid, scheduleCloudPush]
  );

  const syncNowWithCloud = useCallback(async () => {
    if (!user) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setCloudSyncStatus('offline');
      return;
    }

    if (hasPendingCloudSync(user.uid)) {
      await flushCloudPush(false);
      return;
    }

    setCloudSyncStatus('syncing');
    setCloudSyncError(null);
    try {
      const result = await loadOrRegisterTeacherWorkspace(user);
      syncRevisionRef.current = result.syncRevision;
      lastPushedDbRef.current = result.database;
      setDb(result.database);
      applyBrandingToDocument(result.database.branding);
      setLastCloudSyncAt(new Date().toISOString());
      setCloudSyncStatus('synced');
    } catch (err) {
      setCloudSyncStatus('error');
      setCloudSyncError(err instanceof Error ? err.message : 'Gagal sinkron dengan Cloud Akun.');
    }
  }, [user, flushCloudPush]);

  const dismissUpgradeNotice = useCallback(() => {
    setUpgradedFrom(null);
  }, []);

  const dismissNewAccountNotice = useCallback(() => {
    setIsNewAccountCreated(false);
  }, []);

  return {
    db,
    loaded,
    upgradedFrom,
    cloudSyncStatus,
    cloudSyncError,
    lastCloudSyncAt,
    isNewAccountCreated,
    syncNowWithCloud,
    updateDb,
    replaceDb,
    dismissUpgradeNotice,
    dismissNewAccountNotice,
  };
}
