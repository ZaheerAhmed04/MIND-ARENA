import { getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getDatabase } from 'firebase/database';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const requiredConfig = {
  apiKey: 'VITE_FIREBASE_API_KEY',
  authDomain: 'VITE_FIREBASE_AUTH_DOMAIN',
  databaseURL: 'VITE_FIREBASE_DATABASE_URL',
  projectId: 'VITE_FIREBASE_PROJECT_ID',
  storageBucket: 'VITE_FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  appId: 'VITE_FIREBASE_APP_ID',
};

export const missingFirebaseConfig = Object.entries(requiredConfig)
  .filter(([key]) => !firebaseConfig[key]?.trim())
  .map(([, variable]) => variable);
export const isFirebaseConfigured = missingFirebaseConfig.length === 0;
const configurationLocation = import.meta.env.PROD
  ? 'Vercel Project Settings → Environment Variables'
  : 'client/.env.local';
export const firebaseConfigError = isFirebaseConfigured
  ? ''
  : `Firebase configuration is missing: ${missingFirebaseConfig.join(', ')}. Add these values to ${configurationLocation}, then restart or redeploy.`;

const app = isFirebaseConfigured
  ? getApps().find((existingApp) => existingApp.name === 'mind-arena') ||
    initializeApp(firebaseConfig, 'mind-arena')
  : null;
export const auth = app ? getAuth(app) : null;
export const database = app ? getDatabase(app) : null;
export const googleProvider = new GoogleAuthProvider();
