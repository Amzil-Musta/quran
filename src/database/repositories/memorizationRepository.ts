import type { SQLiteDatabase } from 'expo-sqlite';
import type { IsoDate, MemorizationRecord, MonthKey, PortionNumber } from '../../types/common';

export async function getAllMemorizationRecords(
  db: SQLiteDatabase,
): Promise<MemorizationRecord[]> {
  return db.getAllAsync<MemorizationRecord>(
    `SELECT * FROM memorization_records
     ORDER BY COALESCE(date, '0000-00-00') DESC, hizb_number ASC, thumn_number ASC, portion_number ASC`,
  );
}

export async function getMemorizationRecordsByMonth(
  db: SQLiteDatabase,
  monthKey: MonthKey,
): Promise<MemorizationRecord[]> {
  return db.getAllAsync<MemorizationRecord>(
    `SELECT * FROM memorization_records
     WHERE is_initial = 0 AND date LIKE ?
     ORDER BY date ASC, hizb_number ASC, thumn_number ASC, portion_number ASC`,
    [`${monthKey}-%`],
  );
}

export async function getMemorizationRecordsByDate(
  db: SQLiteDatabase,
  date: IsoDate,
): Promise<MemorizationRecord[]> {
  return db.getAllAsync<MemorizationRecord>(
    `SELECT * FROM memorization_records
     WHERE is_initial = 0 AND date = ?
     ORDER BY hizb_number ASC, thumn_number ASC, portion_number ASC`,
    [date],
  );
}

export async function getRecordsForThumn(
  db: SQLiteDatabase,
  hizb: number,
  thumn: number,
): Promise<MemorizationRecord[]> {
  return db.getAllAsync<MemorizationRecord>(
    `SELECT * FROM memorization_records
     WHERE hizb_number = ? AND thumn_number = ?
     ORDER BY portion_number ASC`,
    [hizb, thumn],
  );
}

export async function upsertDatedMemorizationRecord(
  db: SQLiteDatabase,
  params: {
    date: IsoDate;
    hizb: number;
    thumn: number;
    portion: PortionNumber;
    completed: boolean;
  },
): Promise<void> {
  const now = new Date().toISOString();
  const completedVal = params.completed ? 1 : 0;

  const existing = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM memorization_records
     WHERE is_initial = 0 AND date = ? AND hizb_number = ? AND thumn_number = ? AND portion_number = ?`,
    [params.date, params.hizb, params.thumn, params.portion],
  );

  if (existing) {
    await db.runAsync(
      `UPDATE memorization_records
       SET completed = ?, updated_at = ?
       WHERE id = ?`,
      [completedVal, now, existing.id],
    );
  } else {
    await db.runAsync(
      `INSERT INTO memorization_records (
        date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      [params.date, params.hizb, params.thumn, params.portion, completedVal, now, now],
    );
  }
}

export async function setMemorizationRecordCompleted(
  db: SQLiteDatabase,
  id: number,
  completed: boolean,
): Promise<void> {
  await db.runAsync(
    `UPDATE memorization_records SET completed = ?, updated_at = ? WHERE id = ? AND is_initial = 0`,
    [completed ? 1 : 0, new Date().toISOString(), id],
  );
}

export async function getRecentDatedSessions(
  db: SQLiteDatabase,
  limit = 30,
): Promise<MemorizationRecord[]> {
  return db.getAllAsync<MemorizationRecord>(
    `SELECT * FROM memorization_records
     WHERE is_initial = 0 AND date IS NOT NULL
     ORDER BY date DESC, updated_at DESC
     LIMIT ?`,
    [limit],
  );
}
