import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteStore } from './sqliteStore.js';
import { SupabaseStore } from './supabaseStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createStore(options = {}) {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!options.forceSqlite && supabaseUrl && supabaseServiceKey) {
    console.log('[DB] Using Supabase PostgreSQL store');
    return new SupabaseStore(supabaseUrl, supabaseServiceKey);
  }

  const dbPath = options.dbPath || path.resolve(__dirname, '../../data/mind_arena.sqlite');
  console.log(`[DB] Using SQLite store (${dbPath})`);
  return new SqliteStore(dbPath);
}
