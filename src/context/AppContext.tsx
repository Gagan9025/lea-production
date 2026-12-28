import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { DatabaseState, ToastMessage, User } from '@/types/domain';
import {
  getAccessibleLines,
  getCurrentSessionUser,
  getDbSnapshot,
  getTodayISO,
  initRealtimeBackend,
  signIn as dsSignIn,
  signOut as dsSignOut,
  subscribeRealtime,
} from '@/services/dataService';
import {
  getSyncState,
  subscribeSyncStatus,
  type FirestoreSyncState,
} from '@/services/firestoreSync';
import type { LoaderMode } from '@/components/BrandSplashLoader';

export interface GlobalLoaderState {
  visible: boolean;
  mode: LoaderMode;
  message?: string;
  progressOverride?: number | null;
  durationMs?: number;
  nonce: number;
}

interface AppContextValue {
  db: DatabaseState;
  currentUser: User | null;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  selectedShiftId: string;
  setSelectedShiftId: (shiftId: string) => void;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  login: (identifier: string, password: string) => User;
  logout: () => void;
  refresh: () => void;
  unreadNotificationCount: number;
  pendingApprovalCount: number;
  syncState: FirestoreSyncState;
  retrySync: () => void;
  loaderState: GlobalLoaderState;
  triggerLoader: (mode: LoaderMode, message?: string, durationMs?: number) => void;
  setUploadProgress: (progress: number | null, message?: string) => void;
  dismissLoader: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<DatabaseState>(() => getDbSnapshot());
  const [currentUser, setCurrentUser] = useState<User | null>(() => getCurrentSessionUser());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [selectedShiftId, setSelectedShiftId] = useState<string>(() => {
    const snap = getDbSnapshot();
    return snap.shifts.find((s) => s.isDefault)?.id || snap.shifts[0]?.id || 'shift-day';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [syncState, setSyncState] = useState<FirestoreSyncState>(() => getSyncState());
  const [loaderState, setLoaderState] = useState<GlobalLoaderState>({
    visible: true,
    mode: 'startup',
    message: 'PREPARING YOUR PRODUCTION EXPERIENCE',
    progressOverride: null,
    nonce: 1,
  });

  const triggerLoader = useCallback(
    (mode: LoaderMode, message?: string, durationMs?: number) => {
      setLoaderState((prev) => ({
        visible: true,
        mode,
        message,
        progressOverride: null,
        durationMs,
        nonce: prev.nonce + 1,
      }));
    },
    [],
  );

  const setUploadProgress = useCallback((progress: number | null, message?: string) => {
    if (progress === null) {
      setLoaderState((prev) => ({ ...prev, visible: false, progressOverride: null }));
      return;
    }
    setLoaderState((prev) => ({
      visible: true,
      mode: 'upload',
      message: message || 'UPLOADING & SYNCING MEDIA',
      progressOverride: progress,
      nonce: prev.nonce,
    }));
  }, []);

  const dismissLoader = useCallback(() => {
    setLoaderState((prev) =>
      prev.mode === 'network' && typeof navigator !== 'undefined' && !navigator.onLine
        ? prev
        : { ...prev, visible: false, progressOverride: null },
    );
  }, []);

  const refresh = useCallback(() => {
    setDb(getDbSnapshot());
    setCurrentUser(getCurrentSessionUser());
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const retrySync = useCallback(() => {
    triggerLoader('sync', 'RECONNECTING TO FIREBASE CLOUD DATABASE', 950);
    initRealtimeBackend(true);
  }, [triggerLoader]);

  // Monitor browser network connectivity for automatic obsidian-gold offline loader
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOffline = () => {
      triggerLoader('network', 'NETWORK CONNECTION LOST — RECONNECTING');
    };
    const handleOnline = () => {
      triggerLoader('sync', 'CONNECTION RESTORED — SYNCING LIVE DATA', 800);
      initRealtimeBackend(true);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [triggerLoader]);

  useEffect(() => {
    initRealtimeBackend();
    const unsubSync = subscribeSyncStatus((state) => setSyncState(state));
    const unsubRealtime = subscribeRealtime((event) => {
      refresh();
      const user = getCurrentSessionUser();
      if (!user) return;

      if (event?.type === 'firebase.sync' && event.payload?.isRemoteLiveChange) {
        const key = event.payload.key;
        const sample = event.payload.changedSample;
        if (key === 'hourlyProduction' && sample) {
          if (user.roleCode === 'ADMIN' || user.assignedLineIds.includes(sample.lineId)) {
            pushToast({
              type: 'info',
              title: 'Live Production Synced',
              description: `${sample.submissionId || 'Hourly entry'} (${sample.actualQty}/${sample.targetQty}) updated on all devices.`,
            });
          }
        }
      } else if (event?.type === 'production.submitted' || event?.type === 'production.resubmitted') {
        if (user.roleCode === 'ADMIN' || user.roleCode === 'INCHARGE') {
          pushToast({
            type: 'info',
            title: event.type === 'production.resubmitted' ? 'Drop Resubmitted' : 'Drop Approval Needed',
            description: 'Approval queue and Zone subtotals updated across all devices.',
          });
        }
      }
    });
    return () => {
      unsubSync();
      unsubRealtime();
    };
  }, [refresh, pushToast]);

  const login = useCallback(
    (identifier: string, password: string) => {
      const user = dsSignIn(identifier, password);
      triggerLoader('login', `SIGNING IN AS ${user.userCode}`, 620);
      setCurrentUser(user);
      setDb(getDbSnapshot());
      return user;
    },
    [triggerLoader],
  );

  const logout = useCallback(() => {
    triggerLoader('page', 'RETURNING TO PORTAL SIGN-IN', 400);
    dsSignOut(currentUser?.id);
    setCurrentUser(null);
    setDb(getDbSnapshot());
  }, [currentUser?.id, triggerLoader]);

  const unreadNotificationCount = useMemo(() => {
    if (!currentUser) return 0;
    return db.notifications.filter((n) => n.userId === currentUser.id && !n.isRead).length;
  }, [db.notifications, currentUser]);

  const pendingApprovalCount = useMemo(() => {
    if (!currentUser) return 0;
    const allowedLineIds = new Set(getAccessibleLines(currentUser, db).map((l) => l.id));
    return db.hourlyProduction.filter((hp) => {
      if (hp.status !== 'PENDING_APPROVAL' && hp.status !== 'RESUBMITTED') return false;
      return allowedLineIds.has(hp.lineId);
    }).length;
  }, [db, currentUser]);

  const value = useMemo<AppContextValue>(
    () => ({
      db,
      currentUser,
      selectedDate,
      setSelectedDate,
      selectedShiftId,
      setSelectedShiftId,
      toasts,
      pushToast,
      dismissToast,
      login,
      logout,
      refresh,
      unreadNotificationCount,
      pendingApprovalCount,
      syncState,
      retrySync,
      loaderState,
      triggerLoader,
      setUploadProgress,
      dismissLoader,
    }),
    [
      db,
      currentUser,
      selectedDate,
      selectedShiftId,
      toasts,
      pushToast,
      dismissToast,
      login,
      logout,
      refresh,
      unreadNotificationCount,
      pendingApprovalCount,
      syncState,
      retrySync,
      loaderState,
      triggerLoader,
      setUploadProgress,
      dismissLoader,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
