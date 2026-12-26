import type { SQLiteDatabase } from 'expo-sqlite';
import type { MemorizationPosition, SettingsRecord, ThemeMode } from '../../types/common';
import { runInTransaction } from '../transaction';

export async function getSettings(db: SQLiteDatabase): Promise<SettingsRecord> {
  const row = await db.getFirstAsync<SettingsRecord>(
    'SELECT * FROM settings WHERE id = 1',
  );
  if (!row) {
    throw new Error('Settings row (id = 1) is missing.');
  }
  return row;
}

export async function updateCurrentPosition(
  db: SQLiteDatabase,
  position: Pick<MemorizationPosition, 'hizb' | 'thumn' | 'portion'>,
): Promise<void> {
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE settings
     SET current_hizb = ?, current_thumn = ?, current_portion = ?, updated_at = ?
     WHERE id = 1`,
    [position.hizb, position.thumn, position.portion, now],
  );
}

export async function updateBaseline(
  db: SQLiteDatabase,
  nextBaseline: number,
  nextPosition?: Pick<MemorizationPosition, 'hizb' | 'thumn' | 'portion'> | null,
): Promise<void> {
  const now = new Date().toISOString();
  await runInTransaction(db, async () => {
    if (nextPosition) {
      await db.runAsync(
        `UPDATE settings
         SET baseline_memorized_hizbs = ?,
             current_hizb = ?,
             current_thumn = ?,
             current_portion = ?,
             updated_at = ?
         WHERE id = 1`,
        [
          nextBaseline,
          nextPosition.hizb,
          nextPosition.thumn,
          nextPosition.portion,
          now,
        ],
      );
    } else {
      await db.runAsync(
        `UPDATE settings
         SET baseline_memorized_hizbs = ?, updated_at = ?
         WHERE id = 1`,
        [nextBaseline, now],
      );
    }
  });
}

export interface ScheduleSettingsUpdate {
  weekly_thumn_target?: number;
  daily_portions_target?: number;
  comprehensive_revision_day?: number;
  revision_hizbs_per_day?: number;
  wird_hizbs_per_day?: number;
  theme?: ThemeMode;
}

export async function updatePreferences(
  db: SQLiteDatabase,
  updates: ScheduleSettingsUpdate,
): Promise<void> {
  const fields: string[] = [];
  const params: (string | number)[] = [];

  if (updates.weekly_thumn_target !== undefined) {
    fields.push('weekly_thumn_target = ?');
    params.push(updates.weekly_thumn_target);
  }
  if (updates.daily_portions_target !== undefined) {
    fields.push('daily_portions_target = ?');
    params.push(updates.daily_portions_target);
  }
  if (updates.comprehensive_revision_day !== undefined) {
    fields.push('comprehensive_revision_day = ?');
    params.push(updates.comprehensive_revision_day);
  }
  if (updates.revision_hizbs_per_day !== undefined) {
    fields.push('revision_hizbs_per_day = ?');
    params.push(updates.revision_hizbs_per_day);
  }
  if (updates.wird_hizbs_per_day !== undefined) {
    fields.push('wird_hizbs_per_day = ?');
    params.push(updates.wird_hizbs_per_day);
  }
  if (updates.theme !== undefined) {
    fields.push('theme = ?');
    params.push(updates.theme);
  }

  if (fields.length === 0) return;

  fields.push('updated_at = ?');
  params.push(new Date().toISOString());

  await db.runAsync(
    `UPDATE settings SET ${fields.join(', ')} WHERE id = 1`,
    params,
  );
}
