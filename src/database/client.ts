import * as SQLite from 'expo-sqlite';
import { runMigrations } from './migrations';

const DB_NAME = 'quran_tracker.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let currentSchemaVersion = 1;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync('PRAGMA foreign_keys = ON;');
      await db.execAsync('PRAGMA journal_mode = WAL;');
      currentSchemaVersion = await runMigrations(db);
      return db;
    })();
  }
  return dbPromise;
}

export function getSchemaVersion(): number {
  return currentSchemaVersion;
}
