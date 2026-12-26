import type { SQLiteDatabase } from 'expo-sqlite';
import type { IsoDate, MonthKey, WirdHizbRecord, WirdSessionRecord } from '../../types/common';
import { runInTransaction } from '../transaction';

export interface WirdSessionWithHizbs {
  session: WirdSessionRecord;
  hizbs: WirdHizbRecord[];
}

export async function getAllWirdSessions(db: SQLiteDatabase): Promise<WirdSessionRecord[]> {
  return db.getAllAsync<WirdSessionRecord>('SELECT * FROM wird_sessions ORDER BY date ASC');
}

export async function getAllWirdHizbs(db: SQLiteDatabase): Promise<WirdHizbRecord[]> {
  return db.getAllAsync<WirdHizbRecord>(
    'SELECT * FROM wird_hizbs ORDER BY wird_session_id ASC, sort_order ASC',
  );
}

export async function getWirdSessionByDate(
  db: SQLiteDatabase,
  date: IsoDate,
): Promise<WirdSessionWithHizbs | null> {
  const session = await db.getFirstAsync<WirdSessionRecord>(
    'SELECT * FROM wird_sessions WHERE date = ?',
    [date],
  );
  if (!session) return null;

  const hizbs = await db.getAllAsync<WirdHizbRecord>(
    'SELECT * FROM wird_hizbs WHERE wird_session_id = ? ORDER BY sort_order ASC, hizb_number ASC',
    [session.id],
  );
  return { session, hizbs };
}

export async function getWirdSessionsByMonth(
  db: SQLiteDatabase,
  monthKey: MonthKey,
): Promise<WirdSessionWithHizbs[]> {
  const sessions = await db.getAllAsync<WirdSessionRecord>(
    'SELECT * FROM wird_sessions WHERE month_key = ? ORDER BY date ASC',
    [monthKey],
  );
  if (sessions.length === 0) return [];

  const ids = sessions.map((s) => s.id);
  const placeholders = ids.map(() => '?').join(',');
  const allHizbs = await db.getAllAsync<WirdHizbRecord>(
    `SELECT * FROM wird_hizbs WHERE wird_session_id IN (${placeholders}) ORDER BY sort_order ASC, hizb_number ASC`,
    ids,
  );
  const bySession = new Map<number, WirdHizbRecord[]>();
  for (const h of allHizbs) {
    const arr = bySession.get(h.wird_session_id) ?? [];
    arr.push(h);
    bySession.set(h.wird_session_id, arr);
  }
  return sessions.map((session) => ({
    session,
    hizbs: bySession.get(session.id) ?? [],
  }));
}

export async function createWirdSessionWithHizbs(
  db: SQLiteDatabase,
  date: IsoDate,
  monthKey: MonthKey,
  hizbNumbers: number[],
): Promise<WirdSessionWithHizbs> {
  const now = new Date().toISOString();
  let sessionId = 0;

  await runInTransaction(db, async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM wird_sessions WHERE date = ?',
      [date],
    );
    if (existing) {
      sessionId = existing.id;
      return;
    }

    const res = await db.runAsync(
      `INSERT INTO wird_sessions (date, month_key, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
      [date, monthKey, now, now],
    );
    sessionId = res.lastInsertRowId;

    for (let i = 0; i < hizbNumbers.length; i++) {
      await db.runAsync(
        `INSERT OR IGNORE INTO wird_hizbs (wird_session_id, hizb_number, sort_order, completed)
         VALUES (?, ?, ?, 0)`,
        [sessionId, hizbNumbers[i], i],
      );
    }
  });

  const session = await db.getFirstAsync<WirdSessionRecord>(
    'SELECT * FROM wird_sessions WHERE id = ?',
    [sessionId],
  );
  if (!session) {
    throw new Error(`Failed to load wird session ${sessionId}`);
  }
  const hizbs = await db.getAllAsync<WirdHizbRecord>(
    'SELECT * FROM wird_hizbs WHERE wird_session_id = ? ORDER BY sort_order ASC, hizb_number ASC',
    [sessionId],
  );
  return { session, hizbs };
}

export async function toggleWirdHizbCompleted(
  db: SQLiteDatabase,
  wirdHizbId: number,
  completed: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  await runInTransaction(db, async () => {
    const row = await db.getFirstAsync<{ wird_session_id: number }>(
      'SELECT wird_session_id FROM wird_hizbs WHERE id = ?',
      [wirdHizbId],
    );
    if (!row) return;

    await db.runAsync(
      'UPDATE wird_hizbs SET completed = ? WHERE id = ?',
      [completed ? 1 : 0, wirdHizbId],
    );
    await db.runAsync(
      'UPDATE wird_sessions SET updated_at = ? WHERE id = ?',
      [now, row.wird_session_id],
    );
  });
}
