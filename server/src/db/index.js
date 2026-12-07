import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';
import { FirebaseStore } from './firebaseStore.js';
import { SqliteStore } from './sqliteStore.js';
import { SupabaseStore } from './supabaseStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createStore(options = {}) {
  const firebaseDatabaseUrl = process.env.FIREBASE_DATABASE_URL;
  if (!options.forceSqlite && firebaseDatabaseUrl) {
    const appName = 'mind-arena';
    const firebaseApp =
      getApps().find((app) => app.name === appName) ||
      initializeApp(
        {
          credential: applicationDefault(),
          databaseURL: firebaseDatabaseUrl,
        },
        appName
      );
    console.log('[DB] Using Firebase Realtime Database store');
    return new FirebaseStore(getDatabase(firebaseApp));
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!options.forceSqlite && supabaseUrl && supabaseServiceKey) {
    console.log('[DB] Using Supabase PostgreSQL store');
    return new SupabaseStore(supabaseUrl, supabaseServiceKey);
  }

  if (!options.forceSqlite && process.env.NODE_ENV === 'production') {
    throw new Error(
      'Production requires FIREBASE_DATABASE_URL or configured Supabase credentials; SQLite is for local development.'
    );
  }

  const dbPath = options.dbPath || path.resolve(__dirname, '../../data/mind_arena.sqlite');
  console.log(`[DB] Using SQLite store (${dbPath})`);
  return new SqliteStore(dbPath);
}
