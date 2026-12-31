import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { DatabaseState } from '@/types/domain';
import {
  firebaseConfig,
  firebaseEnabled,
  getFirestoreDb,
  initFirebaseAnalytics,
  stripUndefined,
} from '@/lib/firebase';

export type SyncStatus = 'disabled' | 'connecting' | 'seeding' | 'live' | 'error';

export interface FirestoreSyncState {
  status: SyncStatus;
  projectId: string;
  errorMessage: string | null;
  lastSyncedAt: string | null;
}

export interface BatchWriteOp {
  collectionName: string;
  id: string;
  data: Record<string, any>;
  delete?: boolean;
}

const COLLECTION_TO_KEY = {
  roles: 'roles',
  permissions: 'permissions',
  zones: 'zones',
  users: 'users',
  production_lines: 'productionLines',
  shifts: 'shifts',
  daily_targets: 'dailyTargets',
  hourly_targets: 'hourlyTargets',
  shortage_reasons: 'shortageReasons',
  hourly_production: 'hourlyProduction',
  production_approvals: 'productionApprovals',
  production_revisions: 'productionRevisions',
  audit_logs: 'auditLogs',
  notifications: 'notifications',
} as const;

type FirestoreCollectionName = keyof typeof COLLECTION_TO_KEY;

const MAX_BATCH_OPS = 400; // Firestore hard limit is 500 writes per batch

let syncState: FirestoreSyncState = {
  status: firebaseEnabled ? 'connecting' : 'disabled',
  projectId: firebaseConfig.projectId,
  errorMessage: null,
  lastSyncedAt: null,
};

let activeUnsubs: Unsubscribe[] = [];
let started = false;
let firestoreReady = false;
const statusListeners = new Set<(state: FirestoreSyncState) => void>();

export function isFirestoreReady(): boolean {
  return firestoreReady;
}

function emitStatus(patch: Partial<FirestoreSyncState>) {
  syncState = { ...syncState, ...patch };
  statusListeners.forEach((fn) => fn(syncState));
}

export function getSyncState(): FirestoreSyncState {
  return syncState;
}

export function subscribeSyncStatus(fn: (state: FirestoreSyncState) => void): () => void {
  statusListeners.add(fn);
  fn(syncState);
  return () => {
    statusListeners.delete(fn);
  };
}

/** Commit an array of upserts to Firestore in safe <=400-write batches */
export async function commitBatchOps(ops: BatchWriteOp[], force = false): Promise<void> {
  if (!firebaseEnabled || ops.length === 0) return;
  if (!firestoreReady && !force) return; // Prevent partial writes before initial seed completes
  const fdb = getFirestoreDb();

  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const slice = ops.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(fdb);
    for (const op of slice) {
      const ref = doc(fdb, op.collectionName, op.id);
      if (op.delete) {
        batch.delete(ref);
      } else {
        batch.set(ref, stripUndefined(op.data), { merge: true });
      }
    }
    await batch.commit();
  }
  emitStatus({ status: 'live', errorMessage: null, lastSyncedAt: new Date().toISOString() });
}

export async function upsertSingleDoc(
  collectionName: string,
  id: string,
  data: Record<string, any>,
): Promise<void> {
  if (!firebaseEnabled) return;
  const fdb = getFirestoreDb();
  await setDoc(doc(fdb, collectionName, id), stripUndefined(data), { merge: true });
  emitStatus({ status: 'live', errorMessage: null, lastSyncedAt: new Date().toISOString() });
}

export async function seedDatabaseToFirestore(state: DatabaseState): Promise<void> {
  if (!firebaseEnabled) return;
  emitStatus({ status: 'seeding', errorMessage: null });

  const ops: BatchWriteOp[] = [];
  (Object.keys(COLLECTION_TO_KEY) as FirestoreCollectionName[]).forEach((colName) => {
    const stateKey = COLLECTION_TO_KEY[colName];
    const list = state[stateKey] as Array<{ id: string }>;
    for (const item of list) {
      ops.push({ collectionName: colName, id: item.id, data: item });
    }
  });

  ops.push({
    collectionName: 'meta',
    id: 'config',
    data: {
      version: state.version,
      submissionCounter: state.submissionCounter,
      updatedAt: new Date().toISOString(),
    },
  });

  await commitBatchOps(ops, true);
  firestoreReady = true;
}

export async function clearAndSeedFirestore(state: DatabaseState): Promise<void> {
  if (!firebaseEnabled) return;
  emitStatus({ status: 'seeding', errorMessage: null });
  const fdb = getFirestoreDb();

  // Delete all existing docs in operational collections (skipping immutable audit/approval/revision logs per rules)
  const deletableCollections: FirestoreCollectionName[] = [
    'zones',
    'production_lines',
    'users',
    'daily_targets',
    'hourly_targets',
    'hourly_production',
    'notifications',
  ];

  for (const colName of deletableCollections) {
    const snap = await getDocs(collection(fdb, colName));
    if (snap.empty) continue;
    for (let i = 0; i < snap.docs.length; i += MAX_BATCH_OPS) {
      const batch = writeBatch(fdb);
      snap.docs.slice(i, i + MAX_BATCH_OPS).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  await seedDatabaseToFirestore(state);
}

/**
 * Starts live Cloud Firestore synchronization:
 * 1. Probes `users` collection — if empty, auto-initializes clean baseline (ADM-001 + master config).
 * 2. Attaches real-time `onSnapshot` listeners to every collection + `meta/config`.
 */
export async function startFirestoreSync(options: {
  getInitialSeed: () => DatabaseState;
  onCollectionUpdate: <K extends keyof DatabaseState>(
    key: K,
    items: DatabaseState[K],
    meta?: { isRemoteLiveChange: boolean; changedCount: number; changedSample?: any },
  ) => void;
  onMetaUpdate: (meta: { submissionCounter?: number; version?: number }) => void;
  forceRetry?: boolean;
}): Promise<void> {
  if (!firebaseEnabled) return;
  if (started && !options.forceRetry) return;
  if (options.forceRetry) {
    stopFirestoreSync();
  }
  started = true;
  emitStatus({ status: 'connecting', errorMessage: null });

  void initFirebaseAnalytics();

  try {
    const fdb = getFirestoreDb();
    // Probe meta/config with a 10s guard so slow mobile networks don't hang in 'connecting' forever
    const metaSnap = await Promise.race([
      getDoc(doc(fdb, 'meta', 'config')),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Connection timed out waiting for Cloud Firestore.')), 10000),
      ),
    ]);
    if (!metaSnap.exists()) {
      await seedDatabaseToFirestore(options.getInitialSeed());
    } else {
      firestoreReady = true;
    }

    // Attach real-time listeners for all collections
    activeUnsubs.forEach((unsub) => unsub());
    activeUnsubs = [];

    const initialLoaded = new Set<FirestoreCollectionName>();

    const handleSnapshotErr = (err: any) => {
      const code = err?.code ? `[${err.code}] ` : '';
      emitStatus({
        status: 'error',
        errorMessage: `${code}${err?.message || 'Unable to sync with Cloud Firestore.'}`,
      });
    };

    const masterCollections = new Set<FirestoreCollectionName>([
      'roles',
      'permissions',
      'shortage_reasons',
      'shifts',
      'users',
    ]);

    (Object.keys(COLLECTION_TO_KEY) as FirestoreCollectionName[]).forEach((colName) => {
      const stateKey = COLLECTION_TO_KEY[colName];
      const unsub = onSnapshot(
        collection(fdb, colName),
        (snapshot) => {
          const items = snapshot.docs.map((d) => d.data());
          const hasAlreadyLoaded = initialLoaded.has(colName);
          initialLoaded.add(colName);

          const remoteChanges = hasAlreadyLoaded && !snapshot.metadata.hasPendingWrites
            ? snapshot.docChanges().filter((c) => c.type === 'added' || c.type === 'modified')
            : [];

          // Safety guard: never replace users with a partial snapshot missing all ADMIN accounts
          if (colName === 'users') {
            const hasAdmin = items.some((u: any) => u?.roleCode === 'ADMIN' && u?.isActive !== false);
            if (!hasAdmin) return;
          }

          // Allow operational collections to sync empty arrays cleanly; protect master tables
          if (items.length > 0 || !masterCollections.has(colName)) {
            options.onCollectionUpdate(stateKey, items as any, {
              isRemoteLiveChange: remoteChanges.length > 0,
              changedCount: remoteChanges.length,
              changedSample: remoteChanges[0]?.doc.data(),
            });
          }
          emitStatus({
            status: 'live',
            errorMessage: null,
            lastSyncedAt: new Date().toISOString(),
          });
        },
        handleSnapshotErr,
      );
      activeUnsubs.push(unsub);
    });

    const metaUnsub = onSnapshot(
      doc(fdb, 'meta', 'config'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          options.onMetaUpdate({
            submissionCounter:
              typeof data.submissionCounter === 'number' ? data.submissionCounter : undefined,
            version: typeof data.version === 'number' ? data.version : undefined,
          });
        }
      },
      handleSnapshotErr,
    );
    activeUnsubs.push(metaUnsub);
  } catch (err: any) {
    started = false;
    firestoreReady = false;
    const code = err?.code ? `[${err.code}] ` : '';
    emitStatus({
      status: 'error',
      errorMessage: `${code}${err?.message || 'Cloud Firestore connection failed. Check Firestore rules & database creation.'}`,
    });
  }
}

export function stopFirestoreSync(): void {
  activeUnsubs.forEach((u) => u());
  activeUnsubs = [];
  started = false;
  firestoreReady = false;
}
