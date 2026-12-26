import type { SQLiteDatabase } from 'expo-sqlite';
import type {
  IsoDate,
  MonthKey,
  RevisionHizbRecord,
  RevisionSessionRecord,
  RevisionSessionType,
} from '../../types/common';
import { runInTransaction } from '../transaction';

export interface RevisionSessionWithHizbs {
  session: RevisionSessionRecord;
  hizbs: RevisionHizbRecord[];
}

export async function getAllRevisionSessions(
  db: SQLiteDatabase,
): Promise<RevisionSessionRecord[]> {
  return db.getAllAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions ORDER BY date ASC, session_type ASC',
  );
}

export async function getAllRevisionHizbs(
  db: SQLiteDatabase,
): Promise<RevisionHizbRecord[]> {
  return db.getAllAsync<RevisionHizbRecord>(
    'SELECT * FROM revision_hizbs ORDER BY revision_session_id ASC, sort_order ASC',
  );
}

export async function getAllCompletedDailyRevisionHizbsChronological(
  db: SQLiteDatabase,
): Promise<number[]> {
  const rows = await db.getAllAsync<{ hizb_number: number }>(
    `SELECT rh.hizb_number
     FROM revision_sessions rs
     INNER JOIN revision_hizbs rh ON rh.revision_session_id = rs.id
     WHERE rs.session_type = 'daily' AND rh.completed = 1
     ORDER BY rs.date ASC, rh.sort_order ASC, rh.id ASC`,
  );
  return rows.map((r) => r.hizb_number);
}

export async function getRevisionSessionByDateAndType(
  db: SQLiteDatabase,
  date: IsoDate,
  sessionType: RevisionSessionType,
): Promise<RevisionSessionWithHizbs | null> {
  const session = await db.getFirstAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions WHERE date = ? AND session_type = ?',
    [date, sessionType],
  );
  if (!session) return null;

  const hizbs = await db.getAllAsync<RevisionHizbRecord>(
    'SELECT * FROM revision_hizbs WHERE revision_session_id = ? ORDER BY sort_order ASC, hizb_number ASC',
    [session.id],
  );
  return { session, hizbs };
}

export async function getRevisionSessionsByDate(
  db: SQLiteDatabase,
  date: IsoDate,
): Promise<RevisionSessionWithHizbs[]> {
  const sessions = await db.getAllAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions WHERE date = ? ORDER BY session_type ASC',
    [date],
  );
  const result: RevisionSessionWithHizbs[] = [];
  for (const session of sessions) {
    const hizbs = await db.getAllAsync<RevisionHizbRecord>(
      'SELECT * FROM revision_hizbs WHERE revision_session_id = ? ORDER BY sort_order ASC, hizb_number ASC',
      [session.id],
    );
    result.push({ session, hizbs });
  }
  return result;
}

export async function getRevisionSessionsByMonth(
  db: SQLiteDatabase,
  monthKey: MonthKey,
): Promise<RevisionSessionWithHizbs[]> {
  const sessions = await db.getAllAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions WHERE date LIKE ? ORDER BY date ASC, session_type ASC',
    [`${monthKey}-%`],
  );
  if (sessions.length === 0) return [];

  const ids = sessions.map((s) => s.id);
  const placeholders = ids.map(() => '?').join(',');
  const allHizbs = await db.getAllAsync<RevisionHizbRecord>(
    `SELECT * FROM revision_hizbs WHERE revision_session_id IN (${placeholders}) ORDER BY sort_order ASC, hizb_number ASC`,
    ids,
  );

  const bySession = new Map<number, RevisionHizbRecord[]>();
  for (const h of allHizbs) {
    const arr = bySession.get(h.revision_session_id) ?? [];
    arr.push(h);
    bySession.set(h.revision_session_id, arr);
  }

  return sessions.map((session) => ({
    session,
    hizbs: bySession.get(session.id) ?? [],
  }));
}

export async function getRevisionSessionsInRange(
  db: SQLiteDatabase,
  startDate: IsoDate,
  endDate: IsoDate,
): Promise<RevisionSessionWithHizbs[]> {
  const sessions = await db.getAllAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions WHERE date BETWEEN ? AND ? ORDER BY date ASC, session_type ASC',
    [startDate, endDate],
  );
  if (sessions.length === 0) return [];

  const ids = sessions.map((s) => s.id);
  const placeholders = ids.map(() => '?').join(',');
  const allHizbs = await db.getAllAsync<RevisionHizbRecord>(
    `SELECT * FROM revision_hizbs WHERE revision_session_id IN (${placeholders}) ORDER BY sort_order ASC, hizb_number ASC`,
    ids,
  );
  const bySession = new Map<number, RevisionHizbRecord[]>();
  for (const h of allHizbs) {
    const arr = bySession.get(h.revision_session_id) ?? [];
    arr.push(h);
    bySession.set(h.revision_session_id, arr);
  }

  return sessions.map((session) => ({
    session,
    hizbs: bySession.get(session.id) ?? [],
  }));
}

/**
 * Returns the last assigned hizb_number from the most recent persisted
 * daily session strictly before `beforeDate`.
 */
export async function getLastAssignedDailyHizbBefore(
  db: SQLiteDatabase,
  beforeDate: IsoDate,
): Promise<number | null> {
  const row = await db.getFirstAsync<{ hizb_number: number }>(
    `SELECT rh.hizb_number
     FROM revision_sessions rs
     INNER JOIN revision_hizbs rh ON rh.revision_session_id = rs.id
     WHERE rs.session_type = 'daily' AND rs.date < ?
     ORDER BY rs.date DESC, rh.sort_order DESC, rh.id DESC
     LIMIT 1`,
    [beforeDate],
  );
  return row ? row.hizb_number : null;
}

export async function createRevisionSessionWithHizbs(
  db: SQLiteDatabase,
  date: IsoDate,
  sessionType: RevisionSessionType,
  hizbNumbers: number[],
): Promise<RevisionSessionWithHizbs> {
  const now = new Date().toISOString();
  let createdId = 0;

  await runInTransaction(db, async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM revision_sessions WHERE date = ? AND session_type = ?',
      [date, sessionType],
    );
    if (existing) {
      createdId = existing.id;
      return;
    }

    const res = await db.runAsync(
      `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at)
       VALUES (?, ?, 0, ?, ?)`,
      [date, sessionType, now, now],
    );
    createdId = res.lastInsertRowId;

    for (let i = 0; i < hizbNumbers.length; i++) {
      await db.runAsync(
        `INSERT OR IGNORE INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed)
         VALUES (?, ?, ?, 0)`,
        [createdId, hizbNumbers[i], i],
      );
    }
  });

  const session = await db.getFirstAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions WHERE id = ?',
    [createdId],
  );
  if (!session) {
    throw new Error(`Failed to load revision session ${createdId}`);
  }
  const hizbs = await db.getAllAsync<RevisionHizbRecord>(
    'SELECT * FROM revision_hizbs WHERE revision_session_id = ? ORDER BY sort_order ASC, hizb_number ASC',
    [createdId],
  );
  return { session, hizbs };
}

export async function toggleRevisionHizbCompleted(
  db: SQLiteDatabase,
  revisionHizbId: number,
  completed: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  await runInTransaction(db, async () => {
    const row = await db.getFirstAsync<{ revision_session_id: number }>(
      'SELECT revision_session_id FROM revision_hizbs WHERE id = ?',
      [revisionHizbId],
    );
    if (!row) return;

    await db.runAsync(
      'UPDATE revision_hizbs SET completed = ? WHERE id = ?',
      [completed ? 1 : 0, revisionHizbId],
    );

    const pending = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM revision_hizbs WHERE revision_session_id = ? AND completed = 0',
      [row.revision_session_id],
    );
    const total = await db.getFirstAsync<{ cnt: number }>(
      'SELECT COUNT(*) as cnt FROM revision_hizbs WHERE revision_session_id = ?',
      [row.revision_session_id],
    );
    const allDone = (total?.cnt ?? 0) > 0 && (pending?.cnt ?? 0) === 0;

    await db.runAsync(
      'UPDATE revision_sessions SET completed = ?, updated_at = ? WHERE id = ?',
      [allDone ? 1 : 0, now, row.revision_session_id],
    );
  });
}

export async function setComprehensiveRevisionCompleted(
  db: SQLiteDatabase,
  sessionId: number,
  completed: boolean,
): Promise<void> {
  await db.runAsync(
    'UPDATE revision_sessions SET completed = ?, updated_at = ? WHERE id = ? AND session_type = ?',
    [completed ? 1 : 0, new Date().toISOString(), sessionId, 'comprehensive'],
  );
}

/**
 * Manually updates the assigned Hizbs for a single daily revision date.
 * - Never touches any other date's session (historical or future).
 * - Preserves existing completion status for any Hizb kept in the list.
 * - Newly added Hizbs start with completed = 0.
 * - Writes exact selection order into sort_order so future sequential
 *   rotation continues smoothly from the last Hizb in `hizbNumbers`.
 */
export async function updateRevisionSessionHizbs(
  db: SQLiteDatabase,
  date: IsoDate,
  hizbNumbers: number[],
): Promise<RevisionSessionWithHizbs> {
  const now = new Date().toISOString();
  let sessionId = 0;

  await runInTransaction(db, async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM revision_sessions WHERE date = ? AND session_type = ?',
      [date, 'daily'],
    );

    const priorCompletion = new Map<number, 0 | 1>();

    if (existing) {
      sessionId = existing.id;
      const oldRows = await db.getAllAsync<{ hizb_number: number; completed: 0 | 1 }>(
        'SELECT hizb_number, completed FROM revision_hizbs WHERE revision_session_id = ?',
        [sessionId],
      );
      for (const r of oldRows) {
        priorCompletion.set(r.hizb_number, r.completed);
      }
      await db.runAsync(
        'DELETE FROM revision_hizbs WHERE revision_session_id = ?',
        [sessionId],
      );
    } else {
      const res = await db.runAsync(
        `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at)
         VALUES (?, 'daily', 0, ?, ?)`,
        [date, now, now],
      );
      sessionId = res.lastInsertRowId;
    }

    let completedCount = 0;
    for (let i = 0; i < hizbNumbers.length; i++) {
      const h = hizbNumbers[i];
      const preserved = priorCompletion.get(h) ?? 0;
      if (preserved === 1) completedCount++;
      await db.runAsync(
        `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed)
         VALUES (?, ?, ?, ?)`,
        [sessionId, h, i, preserved],
      );
    }

    const allDone = hizbNumbers.length > 0 && completedCount === hizbNumbers.length;
    await db.runAsync(
      'UPDATE revision_sessions SET completed = ?, updated_at = ? WHERE id = ?',
      [allDone ? 1 : 0, now, sessionId],
    );
  });

  const session = await db.getFirstAsync<RevisionSessionRecord>(
    'SELECT * FROM revision_sessions WHERE id = ?',
    [sessionId],
  );
  if (!session) {
    throw new Error(`Failed to reload updated revision session ${sessionId}`);
  }
  const hizbs = await db.getAllAsync<RevisionHizbRecord>(
    'SELECT * FROM revision_hizbs WHERE revision_session_id = ? ORDER BY sort_order ASC, hizb_number ASC',
    [sessionId],
  );
  return { session, hizbs };
}
