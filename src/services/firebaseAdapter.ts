/**
 * Firebase Integration Layer (ACTIVE — Project: lea-production)
 *
 * The live Cloud Firestore client is initialized in `src/lib/firebase.ts`
 * and real-time collection syncing runs via `src/services/firestoreSync.ts`.
 */
export { firebaseConfig, firebaseEnabled, getFirebaseApp, getFirestoreDb } from '@/lib/firebase';
export { getSyncState, subscribeSyncStatus, type FirestoreSyncState, type SyncStatus } from './firestoreSync';

export const FIREBASE_COLLECTIONS = {
  roles: 'roles',
  permissions: 'permissions',
  zones: 'zones',
  users: 'users',
  productionLines: 'production_lines',
  shifts: 'shifts',
  dailyTargets: 'daily_targets',
  hourlyTargets: 'hourly_targets',
  shortageReasons: 'shortage_reasons',
  hourlyProduction: 'hourly_production',
  productionApprovals: 'production_approvals',
  productionRevisions: 'production_revisions',
  auditLogs: 'audit_logs',
  notifications: 'notifications',
} as const;

export const isFirebaseConfigured = (): boolean => true;
