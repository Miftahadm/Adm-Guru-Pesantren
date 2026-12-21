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
import { clearLegacyTemplateBiodata } from '../utils/versioning';
import {
  applyGlobalMasterRosterToDb,
  applyGlobalMasterToDb,
  applyModulesToDb,
  CloudSyncState,
  getLastAppliedGlobalMasterRev,
  getLastAppliedGlobalRosterRev,
  GlobalMasterConfigDoc,
  GlobalMasterRosterDoc,
  hasPendingCloudSync,
  isAdminAccount,
  loadOrRegisterTeacherWorkspace,
  publishGlobalMasterConfig,
  publishGlobalMasterRoster,
  pullAllModulesFromCloud,
  pushChangedModulesToCloud,
  seedCloudModuleHashes,
  setLastAppliedGlobalMasterRev,
  setLastAppliedGlobalRosterRev,
  setPendingCloudSync,
  subscribeToGlobalMasterConfig,
  subscribeToGlobalMasterRoster,
  subscribeToWorkspaceRevision,
} from '../utils/cloudSync';

export const OFFLINE_GUEST_SCOPE = 'offline_guest';

export interface GlobalMasterInfo {
  revision: number;
  updatedAtIso?: string;
  updatedBy?: string;
}

export interface GlobalRosterInfo {
  revision: number;
  autoApply: boolean;
  studentCount: number;
  classCount: number;
  updatedAtIso?: string;
  updatedBy?: string;
}

export type GlobalPublishStatus = 'idle' | 'publishing' | 'published' | 'error';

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
  const [globalMasterInfo, setGlobalMasterInfo] = useState<GlobalMasterInfo | null>(null);
  const [globalRosterInfo, setGlobalRosterInfo] = useState<GlobalRosterInfo | null>(null);
  const [globalPublishStatus, setGlobalPublishStatus] = useState<GlobalPublishStatus>('idle');
  const [globalPublishError, setGlobalPublishError] = useState<string | null>(null);

  const dbRef = useRef<AppDatabase>(db);
  const lastPushedDbRef = useRef<AppDatabase | null>(null);
  const syncRevisionRef = useRef<number>(1);
  const pushTimerRef = useRef<number | null>(null);
  const localSaveTimerRef = useRef<number | null>(null);
  const pendingLocalSaveRef = useRef<{ data: AppDatabase; scope?: string } | null>(null);
  const isPushingRef = useRef(false);
  const dirtyDuringPushRef = useRef(false);
  const latestGlobalMasterRef = useRef<GlobalMasterConfigDoc | null>(null);
  const latestGlobalRosterRef = useRef<GlobalMasterRosterDoc | null>(null);
  const lastVisibilitySyncAtRef = useRef<number>(0);

  dbRef.current = db;

  const activeUid = user?.uid || null;
  const activeScope = activeUid || (offlineGuestMode ? OFFLINE_GUEST_SCOPE : undefined);
  const isCloudAdmin = isAdminAccount(user);

  const flushLocalSave = useCallback(() => {
    if (localSaveTimerRef.current) {
      window.clearTimeout(localSaveTimerRef.current);
      localSaveTimerRef.current = null;
    }
    const pending = pendingLocalSaveRef.current;
    if (!pending) return;
    pendingLocalSaveRef.current = null;
    void saveDatabase(pending.data, pending.scope);
  }, []);

  const scheduleLocalSave = useCallback((next: AppDatabase, scope?: string) => {
    pendingLocalSaveRef.current = { data: next, scope };
    if (localSaveTimerRef.current) {
      window.clearTimeout(localSaveTimerRef.current);
    }
    localSaveTimerRef.current = window.setTimeout(() => {
      localSaveTimerRef.current = null;
      const pending = pendingLocalSaveRef.current;
      if (!pending) return;
      pendingLocalSaveRef.current = null;
      void saveDatabase(pending.data, pending.scope);
    }, 250);
  }, []);

  const flushCloudPush = useCallback(
    async (forceAll = false) => {
      if (!user) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setPendingCloudSync(user.uid, true);
        setCloudSyncStatus('offline');
        return;
      }
      if (isPushingRef.current) {
        dirtyDuringPushRef.current = true;
        return;
      }

      isPushingRef.current = true;
      dirtyDuringPushRef.current = false;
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
        if (dirtyDuringPushRef.current) {
          dirtyDuringPushRef.current = false;
          if (pushTimerRef.current) {
            window.clearTimeout(pushTimerRef.current);
          }
          pushTimerRef.current = window.setTimeout(() => {
            void flushCloudPush(false);
          }, 500);
        }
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
    dirtyDuringPushRef.current = false;
    flushLocalSave();

    if (!user && !offlineGuestMode) {
      readRawDatabaseForScope(undefined)
        .then((localRaw) => {
          if (!active) return;
          if (localRaw && typeof localRaw === 'object' && localRaw.profile) {
            setDb((prev) => {
              const mergedLocal: AppDatabase = {
                ...prev,
                ...localRaw,
                branding: { ...prev.branding, ...(localRaw.branding || {}) },
                syncConfig: { ...prev.syncConfig, ...(localRaw.syncConfig || {}) },
                announcements: Array.isArray(localRaw.announcements)
                  ? localRaw.announcements
                  : prev.announcements,
                versionHistory: Array.isArray(localRaw.versionHistory)
                  ? localRaw.versionHistory
                  : prev.versionHistory,
              };
              const pendingMaster = latestGlobalMasterRef.current;
              const finalDb = pendingMaster
                ? applyGlobalMasterToDb(mergedLocal, pendingMaster)
                : mergedLocal;
              applyBrandingToDocument(finalDb.branding);
              return finalDb;
            });
          } else if (latestGlobalMasterRef.current) {
            const pendingMaster = latestGlobalMasterRef.current;
            setDb((prev) => {
              const next = applyGlobalMasterToDb(prev, pendingMaster);
              applyBrandingToDocument(next.branding);
              return next;
            });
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

          let nextDb = database;
          const pendingMaster = latestGlobalMasterRef.current;
          if (pendingMaster && pendingMaster.revision > getLastAppliedGlobalMasterRev()) {
            nextDb = applyGlobalMasterToDb(nextDb, pendingMaster);
            setLastAppliedGlobalMasterRev(pendingMaster.revision);
            void saveDatabase(nextDb, user.uid);
          }

          setDb(nextDb);
          setUpgradedFrom(prev);
          setIsNewAccountCreated(isNewUser);
          setLastCloudSyncAt(new Date().toISOString());
          setCloudSyncStatus('synced');
          setLoaded(true);
          applyBrandingToDocument(nextDb.branding);
        })
        .catch(async (err) => {
          // Offline or transient Firestore error: gracefully fall back to UID-scoped local cache
          const localCached = await loadDatabase(user.uid);
          if (!active) return;
          let nextDb = localCached.database;
          const pendingMaster = latestGlobalMasterRef.current;
          if (pendingMaster && pendingMaster.revision > getLastAppliedGlobalMasterRev()) {
            nextDb = applyGlobalMasterToDb(nextDb, pendingMaster);
            setLastAppliedGlobalMasterRev(pendingMaster.revision);
          }
          lastPushedDbRef.current = localCached.database;
          setDb(nextDb);
          setUpgradedFrom(localCached.upgradedFrom);
          setLoaded(true);
          applyBrandingToDocument(nextDb.branding);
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
      // Offline guest mode uses its own clean isolated local scope so new users start with blank biodata
      loadDatabase(OFFLINE_GUEST_SCOPE).then(({ database, upgradedFrom: prev }) => {
        if (!active) return;
        const cleaned = clearLegacyTemplateBiodata(database);
        let nextDb = cleaned.database;
        const pendingMaster = latestGlobalMasterRef.current;
        if (pendingMaster && pendingMaster.revision > getLastAppliedGlobalMasterRev()) {
          nextDb = applyGlobalMasterToDb(nextDb, pendingMaster);
          setLastAppliedGlobalMasterRev(pendingMaster.revision);
        }
        if (cleaned.cleared || nextDb !== database) {
          void saveDatabase(nextDb, OFFLINE_GUEST_SCOPE);
        }
        lastPushedDbRef.current = nextDb;
        setDb(nextDb);
        setUpgradedFrom(prev);
        setCloudSyncStatus('offline');
        setLoaded(true);
        applyBrandingToDocument(nextDb.branding);
      });
    }

    return () => {
      active = false;
    };
  }, [authReady, user, offlineGuestMode, flushLocalSave]);

  // Live listener on /global_config/master (works even before login so all devices share Admin branding)
  useEffect(() => {
    if (!authReady) return;
    let active = true;

    const unsubscribe = subscribeToGlobalMasterConfig(
      (master) => {
        if (!active) return;
        latestGlobalMasterRef.current = master;
        setGlobalMasterInfo({
          revision: master.revision,
          updatedAtIso: master.updatedAtIso,
          updatedBy: master.updatedBy,
        });

        const shouldApply =
          master.revision > getLastAppliedGlobalMasterRev() || (!user && !offlineGuestMode);
        if (!shouldApply) return;

        setDb((prev) => {
          const next = applyGlobalMasterToDb(prev, master);
          applyBrandingToDocument(next.branding);
          if (loaded) {
            void saveDatabase(next, activeScope);
          }
          return next;
        });
        if (loaded && master.revision > getLastAppliedGlobalMasterRev()) {
          setLastAppliedGlobalMasterRev(master.revision);
        }
      },
      () => {
        // Non-fatal: keep cached/default branding when offline or before config exists
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [authReady, user, offlineGuestMode, loaded, activeScope]);

  // Live listener on /global_config/master_roster (verified signed-in users only)
  useEffect(() => {
    if (!user || !loaded) return;
    let active = true;

    const unsubscribe = subscribeToGlobalMasterRoster(
      (roster) => {
        if (!active) return;
        latestGlobalRosterRef.current = roster;
        setGlobalRosterInfo({
          revision: roster.revision,
          autoApply: roster.autoApply,
          studentCount: roster.students.length,
          classCount: roster.classes.length,
          updatedAtIso: roster.updatedAtIso,
          updatedBy: roster.updatedBy,
        });

        const canAutoApply =
          roster.autoApply &&
          roster.revision > getLastAppliedGlobalRosterRev(user.uid) &&
          (!isAdminAccount(user) || !hasPendingCloudSync(user.uid));

        if (!canAutoApply) return;

        setDb((prev) => {
          const next = applyGlobalMasterRosterToDb(prev, roster);
          void saveDatabase(next, user.uid);
          return next;
        });
        setLastAppliedGlobalRosterRev(roster.revision, user.uid);
      },
      () => {
        // Non-fatal if offline or no master roster published yet
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [user, loaded]);

  // Live cross-device listener on /users/{uid}.syncRevision
  useEffect(() => {
    if (!user || !loaded) return;
    let active = true;

    const unsubscribe = subscribeToWorkspaceRevision(
      user.uid,
      (remoteRevision) => {
        if (!active) return;
        if (remoteRevision <= syncRevisionRef.current) return;
        if (isPushingRef.current || hasPendingCloudSync(user.uid)) return;

        setCloudSyncStatus('syncing');
        pullAllModulesFromCloud(user.uid)
          .then(async (remoteModules) => {
            if (!active) return;
            if (Object.keys(remoteModules).length === 0) return;
            const localCache = await readRawDatabaseForScope(user.uid);
            if (!active) return;
            const merged = applyModulesToDb(dbRef.current, remoteModules, localCache);
            syncRevisionRef.current = remoteRevision;
            lastPushedDbRef.current = merged;
            seedCloudModuleHashes(user.uid, merged);
            setDb(merged);
            await saveDatabase(merged, user.uid);
            if (!active) return;
            applyBrandingToDocument(merged.branding);
            setLastCloudSyncAt(new Date().toISOString());
            setCloudSyncStatus('synced');
          })
          .catch((err) => {
            if (!active) return;
            setCloudSyncStatus(
              typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error'
            );
            setCloudSyncError(
              err instanceof Error ? err.message : 'Gagal menarik perubahan terbaru dari cloud.'
            );
          });
      },
      (err) => {
        if (!active) return;
        const offline = typeof navigator !== 'undefined' && !navigator.onLine;
        setCloudSyncStatus(offline ? 'offline' : 'error');
        if (!offline) {
          setCloudSyncError(err.message || 'Koneksi sinkronisasi cloud terputus sementara.');
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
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

  // Flush debounced local writes on hide/close, and check cloud sync when returning to tab
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushLocalSave();
        return;
      }
      if (
        document.visibilityState === 'visible' &&
        user &&
        loaded &&
        typeof navigator !== 'undefined' &&
        navigator.onLine
      ) {
        if (hasPendingCloudSync(user.uid)) {
          void flushCloudPush(false);
        } else {
          const now = Date.now();
          if (now - lastVisibilitySyncAtRef.current > 30_000) {
            lastVisibilitySyncAtRef.current = now;
            setCloudSyncStatus('syncing');
            pullAllModulesFromCloud(user.uid)
              .then(async (remoteModules) => {
                if (Object.keys(remoteModules).length === 0) {
                  setCloudSyncStatus('synced');
                  return;
                }
                if (isPushingRef.current || hasPendingCloudSync(user.uid)) return;
                const localCache = await readRawDatabaseForScope(user.uid);
                const merged = applyModulesToDb(dbRef.current, remoteModules, localCache);
                lastPushedDbRef.current = merged;
                seedCloudModuleHashes(user.uid, merged);
                setDb(merged);
                await saveDatabase(merged, user.uid);
                applyBrandingToDocument(merged.branding);
                setLastCloudSyncAt(new Date().toISOString());
                setCloudSyncStatus('synced');
              })
              .catch(() => {
                setCloudSyncStatus(
                  typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error'
                );
              });
          }
        }
      }
    };
    const handlePageHide = () => {
      flushLocalSave();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      if (pushTimerRef.current) {
        window.clearTimeout(pushTimerRef.current);
      }
      flushLocalSave();
    };
  }, [flushLocalSave, flushCloudPush, user, loaded]);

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
        scheduleLocalSave(next, activeScope);
        if (activeUid) {
          scheduleCloudPush(activeUid);
        }
        return next;
      });
    },
    [activeUid, activeScope, scheduleCloudPush, scheduleLocalSave]
  );

  const replaceDb = useCallback(
    (next: AppDatabase) => {
      if (localSaveTimerRef.current) {
        window.clearTimeout(localSaveTimerRef.current);
        localSaveTimerRef.current = null;
      }
      pendingLocalSaveRef.current = null;
      setDb(next);
      void saveDatabase(next, activeScope);
      applyBrandingToDocument(next.branding);
      if (activeUid) {
        scheduleCloudPush(activeUid);
      }
    },
    [activeUid, activeScope, scheduleCloudPush]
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
      let nextDb = result.database;
      const pendingMaster = latestGlobalMasterRef.current;
      if (pendingMaster && pendingMaster.revision > getLastAppliedGlobalMasterRev()) {
        nextDb = applyGlobalMasterToDb(nextDb, pendingMaster);
        setLastAppliedGlobalMasterRev(pendingMaster.revision);
        void saveDatabase(nextDb, user.uid);
      }
      setDb(nextDb);
      applyBrandingToDocument(nextDb.branding);
      setLastCloudSyncAt(new Date().toISOString());
      setCloudSyncStatus('synced');
    } catch (err) {
      setCloudSyncStatus('error');
      setCloudSyncError(err instanceof Error ? err.message : 'Gagal sinkron dengan Cloud Akun.');
    }
  }, [user, flushCloudPush]);

  const publishMasterConfigToCloud = useCallback(
    async (overrideDb?: AppDatabase): Promise<{ ok: boolean; message: string }> => {
      if (!user || !isAdminAccount(user)) {
        const message = 'Silakan masuk menggunakan akun Admin Google untuk menerbitkan ke semua perangkat.';
        setGlobalPublishStatus('error');
        setGlobalPublishError(message);
        return { ok: false, message };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const message = 'Tidak ada koneksi internet. Sambungkan perangkat untuk menerbitkan konfigurasi pusat.';
        setGlobalPublishStatus('error');
        setGlobalPublishError(message);
        return { ok: false, message };
      }

      setGlobalPublishStatus('publishing');
      setGlobalPublishError(null);
      try {
        const res = await publishGlobalMasterConfig({
          user,
          db: overrideDb || dbRef.current,
          currentRevision: globalMasterInfo?.revision || 0,
        });
        setGlobalMasterInfo({
          revision: res.revision,
          updatedAtIso: res.updatedAtIso,
          updatedBy: user.email || undefined,
        });
        setGlobalPublishStatus('published');
        return {
          ok: true,
          message: `Konfigurasi pusat (Revisi #${res.revision}) berhasil diterbitkan ke semua perangkat secara real-time.`,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gagal menerbitkan konfigurasi pusat ke cloud.';
        setGlobalPublishStatus('error');
        setGlobalPublishError(message);
        return { ok: false, message };
      }
    },
    [user, globalMasterInfo?.revision]
  );

  const publishMasterRosterToCloud = useCallback(
    async (autoApply: boolean): Promise<{ ok: boolean; message: string }> => {
      if (!user || !isAdminAccount(user)) {
        const message = 'Silakan masuk menggunakan akun Admin Google untuk menerbitkan Data Siswa, Kelas & BSI.';
        setGlobalPublishStatus('error');
        setGlobalPublishError(message);
        return { ok: false, message };
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const message = 'Tidak ada koneksi internet. Sambungkan perangkat untuk menerbitkan data master.';
        setGlobalPublishStatus('error');
        setGlobalPublishError(message);
        return { ok: false, message };
      }

      setGlobalPublishStatus('publishing');
      setGlobalPublishError(null);
      try {
        const current = dbRef.current;
        const res = await publishGlobalMasterRoster({
          user,
          classes: current.classes,
          students: current.students,
          bsiInfo: current.bsiInfo,
          autoApply,
          currentRevision: globalRosterInfo?.revision || 0,
        });
        setGlobalRosterInfo({
          revision: res.revision,
          autoApply,
          studentCount: res.studentCount,
          classCount: res.classCount,
          updatedAtIso: res.updatedAtIso,
          updatedBy: user.email || undefined,
        });
        setGlobalPublishStatus('published');
        return {
          ok: true,
          message: `Master Data Siswa (${res.studentCount} siswa, ${res.classCount} kelas) Revisi #${res.revision} berhasil diterbitkan ke cloud.`,
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Gagal menerbitkan Data Siswa, Kelas & BSI ke cloud.';
        setGlobalPublishStatus('error');
        setGlobalPublishError(message);
        return { ok: false, message };
      }
    },
    [user, globalRosterInfo?.revision]
  );

  const applyMasterRosterNow = useCallback(() => {
    const roster = latestGlobalRosterRef.current;
    if (!roster) return false;
    setDb((prev) => {
      const next = applyGlobalMasterRosterToDb(prev, roster);
      void saveDatabase(next, activeScope);
      if (activeUid) {
        scheduleCloudPush(activeUid);
      }
      return next;
    });
    setLastAppliedGlobalRosterRev(roster.revision, activeUid || undefined);
    return true;
  }, [activeUid, activeScope, scheduleCloudPush]);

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
    isCloudAdmin,
    globalMasterInfo,
    globalRosterInfo,
    globalPublishStatus,
    globalPublishError,
    syncNowWithCloud,
    publishMasterConfigToCloud,
    publishMasterRosterToCloud,
    applyMasterRosterNow,
    updateDb,
    replaceDb,
    dismissUpgradeNotice,
    dismissNewAccountNotice,
  };
}
