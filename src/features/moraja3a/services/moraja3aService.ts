import { getDatabase } from '../../../database/client';
import { getAllMemorizationRecords } from '../../../database/repositories/memorizationRepository';
import {
  createRevisionSessionWithHizbs,
  getAllCompletedDailyRevisionHizbsChronological,
  getLastAssignedDailyHizbBefore,
  getRevisionSessionByDateAndType,
  getRevisionSessionsByMonth,
  setComprehensiveRevisionCompleted,
  toggleRevisionHizbCompleted,
  updateRevisionSessionHizbs,
} from '../../../database/repositories/revisionRepository';
import { getSettings } from '../../../database/repositories/settingsRepository';
import type { IsoDate, MonthKey } from '../../../types/common';
import { getMonthDates, getTodayIsoDate } from '../../../utils/date';
import { computeFullyMemorizedHizbs } from '../../hifd/services/logic';
import type {
  NextRevisionPreview,
  RevisionAssignment,
  RevisionCycleProgress,
} from '../types';
import {
  computeRevisionCycleProgress,
  computeRevisionDayStatus,
  isComprehensiveRevisionDay,
  previewNextRevisionAssignment,
  selectNextRevisionHizbs,
  validateManualRevisionHizbs,
} from './logic';

function mapSessionToAssignment(
  date: IsoDate,
  sessionType: 'daily' | 'comprehensive',
  sessionId: number | null,
  completed: boolean,
  hizbs: { id: number; hizb_number: number; sort_order: number; completed: 0 | 1 }[],
  memorizedPoolCount: number,
  isPersisted: boolean,
): RevisionAssignment {
  const mappedHizbs = hizbs.map((h) => ({
    id: h.id,
    hizbNumber: h.hizb_number,
    sortOrder: h.sort_order,
    completed: h.completed === 1,
  }));
  return {
    sessionId,
    date,
    sessionType,
    hizbs: mappedHizbs,
    completed,
    status: computeRevisionDayStatus(sessionType, completed, mappedHizbs),
    memorizedPoolCount,
    isPersisted,
  };
}

/**
 * Returns today's (or any date's) revision assignment.
 * - If a session already exists in SQLite for that date, returns persisted Hizbs verbatim
 *   (historical assignments are NEVER recalculated).
 * - If Sunday (comprehensive day), returns/creates a comprehensive session.
 * - For a new daily date, computes the next sequential Hizbs from the memorized pool
 *   strictly after the last persisted daily session before `date`, and persists them.
 */
export async function getDailyRevisionAssignment(
  date: IsoDate = getTodayIsoDate(),
  options: { persistIfMissing?: boolean } = { persistIfMissing: true },
): Promise<RevisionAssignment> {
  const db = await getDatabase();
  const [settings, memRecords] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  const pool = computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, memRecords);
  const isComprehensive = isComprehensiveRevisionDay(
    date,
    settings.comprehensive_revision_day,
  );
  const targetType = isComprehensive ? 'comprehensive' : 'daily';

  // 1. Always prefer existing persisted session verbatim
  const existing = await getRevisionSessionByDateAndType(db, date, targetType);
  if (existing) {
    return mapSessionToAssignment(
      date,
      existing.session.session_type,
      existing.session.id,
      existing.session.completed === 1,
      existing.hizbs,
      pool.length,
      true,
    );
  }

  // Also check if another session type was already persisted on that historical date
  const otherType = isComprehensive ? 'daily' : 'comprehensive';
  const existingOther = await getRevisionSessionByDateAndType(db, date, otherType);
  if (existingOther) {
    return mapSessionToAssignment(
      date,
      existingOther.session.session_type,
      existingOther.session.id,
      existingOther.session.completed === 1,
      existingOther.hizbs,
      pool.length,
      true,
    );
  }

  // 2. Comprehensive day (no daily Hizbs)
  if (isComprehensive) {
    if (!options.persistIfMissing) {
      return mapSessionToAssignment(date, 'comprehensive', null, false, [], pool.length, false);
    }
    const created = await createRevisionSessionWithHizbs(db, date, 'comprehensive', []);
    return mapSessionToAssignment(
      date,
      'comprehensive',
      created.session.id,
      created.session.completed === 1,
      [],
      pool.length,
      true,
    );
  }

  // 3. New daily assignment derived from the last persisted daily session before `date`
  const lastHizb = await getLastAssignedDailyHizbBefore(db, date);
  const nextHizbs = selectNextRevisionHizbs(pool, lastHizb, settings.revision_hizbs_per_day);

  if (nextHizbs.length === 0 || !options.persistIfMissing) {
    return mapSessionToAssignment(
      date,
      'daily',
      null,
      false,
      nextHizbs.map((num, idx) => ({
        id: -idx - 1,
        hizb_number: num,
        sort_order: idx,
        completed: 0 as const,
      })),
      pool.length,
      false,
    );
  }

  const created = await createRevisionSessionWithHizbs(db, date, 'daily', nextHizbs);
  return mapSessionToAssignment(
    date,
    'daily',
    created.session.id,
    created.session.completed === 1,
    created.hizbs,
    pool.length,
    true,
  );
}

/**
 * Pure preview of the next day's revision assignment without writing to SQLite.
 */
export async function getNextRevisionAssignment(
  fromDate: IsoDate = getTodayIsoDate(),
): Promise<NextRevisionPreview> {
  const db = await getDatabase();
  const [settings, memRecords] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  const pool = computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, memRecords);

  // Use today's last persisted hizb if available, else the latest prior to tomorrow
  const todayDaily = await getRevisionSessionByDateAndType(db, fromDate, 'daily');
  const lastHizb =
    todayDaily && todayDaily.hizbs.length > 0
      ? todayDaily.hizbs[todayDaily.hizbs.length - 1].hizb_number
      : await getLastAssignedDailyHizbBefore(db, fromDate);

  return previewNextRevisionAssignment(
    fromDate,
    pool,
    lastHizb,
    settings.revision_hizbs_per_day,
    settings.comprehensive_revision_day,
  );
}

export async function getRevisionCycleProgress(): Promise<RevisionCycleProgress> {
  const db = await getDatabase();
  const [settings, memRecords, completedChrono] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
    getAllCompletedDailyRevisionHizbsChronological(db),
  ]);
  const pool = computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, memRecords);
  return computeRevisionCycleProgress(pool, completedChrono);
}

export async function getRevisionMonthAssignments(
  monthKey: MonthKey,
): Promise<Map<IsoDate, RevisionAssignment>> {
  const db = await getDatabase();
  const [settings, memRecords, persisted] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
    getRevisionSessionsByMonth(db, monthKey),
  ]);
  const pool = computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, memRecords);

  const byDate = new Map<IsoDate, typeof persisted[number]>();
  for (const item of persisted) {
    const existing = byDate.get(item.session.date);
    if (!existing) {
      byDate.set(item.session.date, item);
      continue;
    }
    const isCompDay = isComprehensiveRevisionDay(
      item.session.date,
      settings.comprehensive_revision_day,
    );
    const preferredType = isCompDay ? 'comprehensive' : 'daily';
    if (item.session.session_type === preferredType) {
      byDate.set(item.session.date, item);
    }
  }

  const result = new Map<IsoDate, RevisionAssignment>();
  for (const d of getMonthDates(monthKey)) {
    const entry = byDate.get(d);
    if (entry) {
      result.set(
        d,
        mapSessionToAssignment(
          d,
          entry.session.session_type,
          entry.session.id,
          entry.session.completed === 1,
          entry.hizbs,
          pool.length,
          true,
        ),
      );
    } else {
      const isComp = isComprehensiveRevisionDay(d, settings.comprehensive_revision_day);
      result.set(
        d,
        mapSessionToAssignment(
          d,
          isComp ? 'comprehensive' : 'daily',
          null,
          false,
          [],
          pool.length,
          false,
        ),
      );
    }
  }
  return result;
}

export async function toggleRevisionHizb(
  revisionHizbId: number,
  completed: boolean,
): Promise<void> {
  const db = await getDatabase();
  await toggleRevisionHizbCompleted(db, revisionHizbId, completed);
}

export async function toggleComprehensiveRevision(
  date: IsoDate,
  completed: boolean,
): Promise<void> {
  const db = await getDatabase();
  let existing = await getRevisionSessionByDateAndType(db, date, 'comprehensive');
  if (!existing) {
    existing = await createRevisionSessionWithHizbs(db, date, 'comprehensive', []);
  }
  await setComprehensiveRevisionCompleted(db, existing.session.id, completed);
}

/**
 * Returns the ascending list of fully memorized Hizbs eligible for revision editing.
 */
export async function getEligibleRevisionPool(): Promise<{
  pool: number[];
  hizbsPerDay: number;
}> {
  const db = await getDatabase();
  const [settings, memRecords] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  return {
    pool: computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, memRecords),
    hizbsPerDay: settings.revision_hizbs_per_day,
  };
}

/**
 * Manually sets the daily revision Hizbs for a single specific date.
 * - Rejects duplicates and unmemorized Hizbs.
 * - Preserves completion status for any Hizb that was already in the assignment.
 * - Never modifies previous or future dates' persisted sessions.
 */
export async function updateManualRevisionAssignment(
  date: IsoDate,
  hizbNumbers: number[],
): Promise<RevisionAssignment> {
  const db = await getDatabase();
  const [settings, memRecords] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  const pool = computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, memRecords);
  const validation = validateManualRevisionHizbs(
    hizbNumbers,
    pool,
    settings.revision_hizbs_per_day,
  );
  if (!validation.valid) {
    throw new Error(validation.error ?? 'تعيين المراجعة غير صالح.');
  }

  const updated = await updateRevisionSessionHizbs(db, date, hizbNumbers);
  return mapSessionToAssignment(
    date,
    updated.session.session_type,
    updated.session.id,
    updated.session.completed === 1,
    updated.hizbs,
    pool.length,
    true,
  );
}
