import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getAnalytics, isSupported, type Analytics } from 'firebase/analytics';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAmsyJBFtdzwF6H4QdhXRYMOT17VVQ6Xck',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'lea-production.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'lea-production',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'lea-production.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '975503419368',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:975503419368:web:30e06af6421ce5f03c265d',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-VVHBVDWQ6C',
};

export const firebaseEnabled: boolean =
  typeof window !== 'undefined' &&
  import.meta.env.VITE_DATA_PROVIDER !== 'local' &&
  Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);

let appInstance: FirebaseApp | null = null;
let firestoreInstance: Firestore | null = null;
let analyticsInstance: Analytics | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirestoreDb(): Firestore {
  if (!firestoreInstance) {
    firestoreInstance = getFirestore(getFirebaseApp());
  }
  return firestoreInstance;
}

export async function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (!firebaseEnabled || analyticsInstance) return analyticsInstance;
  try {
    const supported = await isSupported();
    if (supported) {
      analyticsInstance = getAnalytics(getFirebaseApp());
    }
  } catch {
    // Ignore analytics failures (e.g. ad blockers / local sandbox)
  }
  return analyticsInstance;
}

/**
 * Firestore rejects objects containing `undefined` values.
 * Recursively strips `undefined` properties while keeping `null`, arrays, and primitives intact.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}
