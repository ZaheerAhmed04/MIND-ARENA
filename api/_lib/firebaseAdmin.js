import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getDatabase } from 'firebase-admin/database';
import { getFirestore } from 'firebase-admin/firestore';

let services;

function configurationError(message) {
  return Object.assign(new Error(message), { status: 503 });
}

function readServiceAccount() {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (json) {
    try {
      return JSON.parse(json);
    } catch (error) {
      throw configurationError(`FIREBASE_SERVICE_ACCOUNT must contain valid JSON: ${error.message}`);
    }
  }

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;
  if (clientEmail && privateKey && process.env.FIREBASE_PROJECT_ID) {
    return {
      project_id: process.env.FIREBASE_PROJECT_ID,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, '\n'),
    };
  }

  throw configurationError(
    'Configure FIREBASE_SERVICE_ACCOUNT or FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY in the server environment.'
  );
}

export function getFirebaseServices() {
  if (services) return services;

  const serviceAccount = readServiceAccount();
  const databaseURL = process.env.FIREBASE_DATABASE_URL;
  if (!databaseURL) throw configurationError('FIREBASE_DATABASE_URL must be configured.');

  const app = getApps().find((candidate) => candidate.name === 'mind-arena-vercel') ||
    initializeApp(
      {
        credential: cert(serviceAccount),
        databaseURL,
        projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id,
      },
      'mind-arena-vercel'
    );

  services = {
    auth: getAuth(app),
    database: getDatabase(app),
    firestore: getFirestore(app),
  };
  return services;
}
