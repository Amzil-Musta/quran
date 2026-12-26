import type { SQLiteDatabase } from 'expo-sqlite';
import {
  DEFAULT_COMPREHENSIVE_REVISION_DAY,
  DEFAULT_DAILY_PORTIONS_TARGET,
  DEFAULT_FIRST_REMINDER_TIME,
  DEFAULT_NOTIFICATIONS_ENABLED,
  DEFAULT_REVISION_HIZBS_PER_DAY,
  DEFAULT_SECOND_REMINDER_TIME,
  DEFAULT_WEEKLY_THUMN_TARGET,
  DEFAULT_WIRD_HIZBS_PER_DAY,
  INITIAL_BASELINE_HIZBS,
  INITIAL_CURRENT_HIZB,
  INITIAL_CURRENT_PORTION,
  INITIAL_CURRENT_THUMN,
  PORTIONS_PER_THUMN,
} from '../../constants/quran';
import { SCHEMA_V1_STATEMENTS } from '../schema/v1';
import { SETTINGS_V2_COLUMNS } from '../schema/v2';
import { runInTransaction } from '../transaction';

interface Migration {
  version: number;
  up: (db: SQLiteDatabase) => Promise<void>;
}

/**
 * Seeds initial user state on first launch only:
 * - baseline_memorized_hizbs = 6 (Hizbs 1–6)
 * - current position = Hizb 7, Thumn 1, Portion 3 (pending, NOT marked completed)
 * - ONLY Portions 1 and 2 of Hizb 7, Thumn 1 inserted as completed initial baseline rows (date = NULL)
 */
export async function seedInitialState(db: SQLiteDatabase): Promise<void> {
  const now = new Date().toISOString();

  await db.runAsync(
    `INSERT OR IGNORE INTO settings (
      id,
      baseline_memorized_hizbs,
      current_hizb,
      current_thumn,
      current_portion,
      weekly_thumn_target,
      portions_per_thumn,
      daily_portions_target,
      comprehensive_revision_day,
      revision_hizbs_per_day,
      wird_hizbs_per_day,
      language,
      theme,
      created_at,
      updated_at
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ar', 'dark', ?, ?)`,
    [
      INITIAL_BASELINE_HIZBS,
      INITIAL_CURRENT_HIZB,
      INITIAL_CURRENT_THUMN,
      INITIAL_CURRENT_PORTION,
      DEFAULT_WEEKLY_THUMN_TARGET,
      PORTIONS_PER_THUMN,
      DEFAULT_DAILY_PORTIONS_TARGET,
      DEFAULT_COMPREHENSIVE_REVISION_DAY,
      DEFAULT_REVISION_HIZBS_PER_DAY,
      DEFAULT_WIRD_HIZBS_PER_DAY,
      now,
      now,
    ],
  );

  // Seed ONLY Hizb 7, Thumn 1, Portions 1 & 2 as pre-app baseline rows (date = NULL, is_initial = 1)
  // Portion 3 MUST remain pending (not inserted as completed).
  for (const portion of [1, 2] as const) {
    await db.runAsync(
      `INSERT OR IGNORE INTO memorization_records (
        date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at
      ) VALUES (NULL, ?, ?, ?, 1, 1, ?, ?)`,
      [INITIAL_CURRENT_HIZB, INITIAL_CURRENT_THUMN, portion, now, now],
    );
  }
}

async function applySettingsV2Columns(db: SQLiteDatabase): Promise<void> {
  const existingCols = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(settings);',
  );
  const colNames = new Set(existingCols.map((c) => c.name));
  for (const col of SETTINGS_V2_COLUMNS) {
    if (!colNames.has(col.name)) {
      await db.execAsync(col.sql);
    }
  }
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    up: async (db) => {
      for (const stmt of SCHEMA_V1_STATEMENTS) {
        await db.execAsync(stmt);
      }
      await seedInitialState(db);
    },
  },
  {
    version: 2,
    up: async (db) => {
      await applySettingsV2Columns(db);
      // Ensure defaults are filled for any pre-existing row
      await db.runAsync(
        `UPDATE settings
         SET notifications_enabled = COALESCE(notifications_enabled, ?),
             first_reminder_time = COALESCE(first_reminder_time, ?),
             second_reminder_time = COALESCE(second_reminder_time, ?)
         WHERE id = 1`,
        [
          DEFAULT_NOTIFICATIONS_ENABLED,
          DEFAULT_FIRST_REMINDER_TIME,
          DEFAULT_SECOND_REMINDER_TIME,
        ],
      );
    },
  },
];

export async function runMigrations(db: SQLiteDatabase): Promise<number> {
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );`,
  );

  const rows = await db.getAllAsync<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC',
  );
  const applied = new Set(rows.map((r) => r.version));

  let latestVersion = 0;
  for (const migration of MIGRATIONS) {
    if (migration.version > latestVersion) {
      latestVersion = migration.version;
    }
    if (applied.has(migration.version)) {
      continue;
    }
    await runInTransaction(db, async () => {
      await migration.up(db);
      await db.runAsync(
        'INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [migration.version, new Date().toISOString()],
      );
    });
  }

  return latestVersion;
}
