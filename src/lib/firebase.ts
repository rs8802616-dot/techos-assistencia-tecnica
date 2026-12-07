import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, browserLocalPersistence, getAuth, setPersistence } from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';

export const FIREBASE_PROJECT_ID =
  String(import.meta.env?.VITE_FIREBASE_PROJECT_ID || appletConfig.projectId || '').trim() ||
  'gen-lang-client-0672680374';

export const FIREBASE_DATABASE_ID =
  String(
    import.meta.env?.VITE_FIREBASE_DATABASE_ID || appletConfig.firestoreDatabaseId || ''
  ).trim() || 'ai-studio-9e85a6f9-5799-4312-8468-162bb462d926';

const firebaseConfig = {
  apiKey: String(import.meta.env?.VITE_FIREBASE_API_KEY || appletConfig.apiKey || '').trim(),
  authDomain:
    String(import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain || '').trim() ||
    `${FIREBASE_PROJECT_ID}.firebaseapp.com`,
  projectId: FIREBASE_PROJECT_ID,
  storageBucket:
    String(
      import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || appletConfig.storageBucket || ''
    ).trim() || `${FIREBASE_PROJECT_ID}.firebasestorage.app`,
  messagingSenderId: String(
    import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || appletConfig.messagingSenderId || ''
  ).trim(),
  appId: String(import.meta.env?.VITE_FIREBASE_APP_ID || appletConfig.appId || '').trim(),
  measurementId: String(
    import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID || appletConfig.measurementId || ''
  ).trim(),
};

export const firebaseConfigurado = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.projectId &&
    firebaseConfig.appId &&
    FIREBASE_DATABASE_ID
);

let appInst: FirebaseApp | null = null;
let authInst: Auth | null = null;
let dbInst: Firestore | null = null;

if (typeof window !== 'undefined' && firebaseConfigurado) {
  try {
    appInst = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    authInst = getAuth(appInst);
    void setPersistence(authInst, browserLocalPersistence).catch(() => {});

    try {
      dbInst = initializeFirestore(
        appInst,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        FIREBASE_DATABASE_ID
      );
    } catch {
      try {
        dbInst = initializeFirestore(
          appInst,
          { localCache: memoryLocalCache() },
          FIREBASE_DATABASE_ID
        );
      } catch {
        dbInst = getFirestore(appInst, FIREBASE_DATABASE_ID);
      }
    }
  } catch {
    appInst = null;
    authInst = null;
    dbInst = null;
  }
}

export const app = appInst;
export const auth = authInst;
export const db = dbInst;
