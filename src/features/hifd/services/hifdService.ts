import { getDatabase } from '../../../database/client';
import { runInTransaction } from '../../../database/transaction';
import {
  getAllMemorizationRecords,
  getMemorizationRecordsByDate,
  getMemorizationRecordsByMonth,
  getRecentDatedSessions,
  getRecordsForThumn,
  setMemorizationRecordCompleted,
  upsertDatedMemorizationRecord,
} from '../../../database/repositories/memorizationRepository';
import { getRevisionSessionByDateAndType } from '../../../database/repositories/revisionRepository';
import {
  getSettings,
  updateBaseline,
  updateCurrentPosition,
} from '../../../database/repositories/settingsRepository';
import type {
  IsoDate,
  MemorizationPosition,
  MemorizationRecord,
  MonthKey,
  PortionNumber,
  SettingsRecord,
} from '../../../types/common';
import { getMonthDates, getTodayIsoDate, getWeekBoundsMondayToSunday } from '../../../utils/date';
import {
  buildPosition,
  getNextMemorizationTask,
  positionToOrdinal,
} from '../../../utils/mushaf';
import type {
  BaselineChangePreview,
  HifdDaySummary,
  HifdOverallProgress,
  ThumnProgress,
  TodayHifdAssignment,
  WeeklyMemorizationProgress,
} from '../types';
import {
  buildBaselineChangePreview,
  computeFullyMemorizedHizbs,
  computeHifdDaySummary,
  computeOverallHifdProgress,
  computeWeeklyMemorizationProgress,
  getCompletedPortionSet,
  getThumnProgress,
  resolveTodayHifdAssignment,
} from './logic';

export interface HifdDashboardData {
  today: IsoDate;
  settings: SettingsRecord;
  /** Internal next pending position stored in settings (may be tomorrow's after completing today). */
  currentPosition: MemorizationPosition;
  /** Displayed assignment pinned to today's date (never advances to tomorrow after completion). */
  todayAssignment: TodayHifdAssignment;
  /** Thumn progress for `todayAssignment.displayPosition`. */
  displayThumn: ThumnProgress;
  /** Persisted records for `todayAssignment.displayPosition`'s Thumn. */
  displayThumnRecords: MemorizationRecord[];
  todaySummary: HifdDaySummary;
  weeklyProgress: WeeklyMemorizationProgress;
  overallProgress: HifdOverallProgress;
  recentSessions: MemorizationRecord[];
  khatmCompleted: boolean;
}

export async function getCurrentMemorizationPosition(): Promise<MemorizationPosition> {
  const db = await getDatabase();
  const s = await getSettings(db);
  return buildPosition(s.current_hizb, s.current_thumn, s.current_portion);
}

export async function getFullyMemorizedHizbs(): Promise<number[]> {
  const db = await getDatabase();
  const [settings, records] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  return computeFullyMemorizedHizbs(settings.baseline_memorized_hizbs, records);
}

export async function calculateWeeklyMemorizationProgress(
  date: IsoDate = getTodayIsoDate(),
): Promise<WeeklyMemorizationProgress> {
  const db = await getDatabase();
  const [settings, records] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  const { weekEnd } = getWeekBoundsMondayToSunday(date);
  const sundaySession = await getRevisionSessionByDateAndType(db, weekEnd, 'comprehensive');
  const sundayDone = sundaySession?.session.completed === 1;

  return computeWeeklyMemorizationProgress(
    date,
    records,
    settings.weekly_thumn_target,
    sundayDone,
  );
}

export async function getHifdDashboardData(
  today: IsoDate = getTodayIsoDate(),
): Promise<HifdDashboardData> {
  const db = await getDatabase();
  const [settings, allRecords, recentSessions] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
    getRecentDatedSessions(db, 15),
  ]);

  const currentPosition = buildPosition(
    settings.current_hizb,
    settings.current_thumn,
    settings.current_portion,
  );
  const completedSet = getCompletedPortionSet(allRecords);
  const isCurrentDone =
    currentPosition.hizb <= settings.baseline_memorized_hizbs ||
    completedSet.has(
      `${currentPosition.hizb}:${currentPosition.thumn}:${currentPosition.portion}`,
    );
  const khatmCompleted =
    currentPosition.hizb === 60 &&
    currentPosition.thumn === 8 &&
    currentPosition.portion === 3 &&
    isCurrentDone;

  const todayAssignment = resolveTodayHifdAssignment({
    today,
    currentPosition,
    dailyTarget: settings.daily_portions_target,
    khatmCompleted,
    allRecords,
  });

  const displayPos = todayAssignment.displayPosition;
  const displayThumnRecords = await getRecordsForThumn(
    db,
    displayPos.hizb,
    displayPos.thumn,
  );
  const displayThumn = getThumnProgress(
    displayPos.hizb,
    displayPos.thumn,
    settings.baseline_memorized_hizbs,
    completedSet,
  );

  const todaySummary = computeHifdDaySummary(
    today,
    allRecords,
    settings.daily_portions_target,
  );

  const { weekEnd } = getWeekBoundsMondayToSunday(today);
  const sundaySession = await getRevisionSessionByDateAndType(db, weekEnd, 'comprehensive');
  const weeklyProgress = computeWeeklyMemorizationProgress(
    today,
    allRecords,
    settings.weekly_thumn_target,
    sundaySession?.session.completed === 1,
  );

  const overallProgress = computeOverallHifdProgress(
    settings.baseline_memorized_hizbs,
    displayPos,
    allRecords,
  );

  return {
    today,
    settings,
    currentPosition,
    todayAssignment,
    displayThumn,
    displayThumnRecords,
    todaySummary,
    weeklyProgress,
    overallProgress,
    recentSessions,
    khatmCompleted,
  };
}

export async function getHifdMonthSummaries(
  monthKey: MonthKey,
): Promise<Map<IsoDate, HifdDaySummary>> {
  const db = await getDatabase();
  const [settings, monthRecords] = await Promise.all([
    getSettings(db),
    getMemorizationRecordsByMonth(db, monthKey),
  ]);
  const map = new Map<IsoDate, HifdDaySummary>();
  for (const d of getMonthDates(monthKey)) {
    map.set(d, computeHifdDaySummary(d, monthRecords, settings.daily_portions_target));
  }
  return map;
}

export async function getHifdDayDetail(date: IsoDate): Promise<HifdDaySummary> {
  const db = await getDatabase();
  const [settings, records] = await Promise.all([
    getSettings(db),
    getMemorizationRecordsByDate(db, date),
  ]);
  return computeHifdDaySummary(date, records, settings.daily_portions_target);
}

/**
 * Marks a single memorization portion completed on a given local date.
 * Advances settings.current_* ONLY if this matches the active position
 * (never moves current_* backward when editing historical dates).
 */
export async function completeMemorizationPortion(params: {
  date: IsoDate;
  hizb: number;
  thumn: number;
  portion: PortionNumber;
}): Promise<void> {
  const db = await getDatabase();
  await runInTransaction(db, async () => {
    const settings = await getSettings(db);
    await upsertDatedMemorizationRecord(db, {
      ...params,
      completed: true,
    });

    const activePos = buildPosition(
      settings.current_hizb,
      settings.current_thumn,
      settings.current_portion,
    );
    const targetPos = buildPosition(params.hizb, params.thumn, params.portion);

    if (positionToOrdinal(targetPos) === positionToOrdinal(activePos)) {
      const allRecords = await getAllMemorizationRecords(db);
      const completedSet = getCompletedPortionSet(allRecords);
      let next = getNextMemorizationTask(activePos);
      while (
        next &&
        (next.hizb <= settings.baseline_memorized_hizbs ||
          completedSet.has(`${next.hizb}:${next.thumn}:${next.portion}`))
      ) {
        next = getNextMemorizationTask(next);
      }
      if (next) {
        await updateCurrentPosition(db, next);
      }
    }
  });
}

/**
 * Toggles an existing dated memorization record between completed and undone.
 * Never fabricates completion for sibling portions.
 */
export async function toggleMemorizationRecord(
  recordId: number,
  completed: boolean,
): Promise<void> {
  const db = await getDatabase();
  await setMemorizationRecordCompleted(db, recordId, completed);
}

/**
 * Saves or updates a portion directly on a chosen calendar date (for editing history).
 * Does NOT alter settings.current_*.
 */
export async function savePastMemorizationRecord(params: {
  date: IsoDate;
  hizb: number;
  thumn: number;
  portion: PortionNumber;
  completed: boolean;
}): Promise<void> {
  const db = await getDatabase();
  await upsertDatedMemorizationRecord(db, params);
}

/**
 * Generates a preview for changing baseline_memorized_hizbs.
 */
export async function previewBaselineChange(
  nextBaseline: number,
): Promise<BaselineChangePreview> {
  const db = await getDatabase();
  const [settings, allRecords] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
  ]);
  const currentPosition = buildPosition(
    settings.current_hizb,
    settings.current_thumn,
    settings.current_portion,
  );
  return buildBaselineChangePreview(
    settings.baseline_memorized_hizbs,
    nextBaseline,
    currentPosition,
    allRecords,
  );
}

/**
 * Applies a confirmed baseline change atomically inside a transaction.
 * Never deletes memorization_records or mutates revision history.
 */
export async function applyBaselineChange(
  nextBaseline: number,
  advanceCurrentPositionIfNeeded: boolean,
): Promise<void> {
  const preview = await previewBaselineChange(nextBaseline);
  if (preview.direction === 'unchanged') return;

  const db = await getDatabase();
  const nextPos =
    preview.direction === 'increase' &&
    advanceCurrentPositionIfNeeded &&
    preview.willAdvanceCurrentPosition &&
    preview.nextPosition
      ? preview.nextPosition
      : null;

  await updateBaseline(db, nextBaseline, nextPos);
}
