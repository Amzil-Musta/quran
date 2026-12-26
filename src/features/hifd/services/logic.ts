import {
  PORTIONS_PER_THUMN,
  THUMNS_PER_HIZB,
  TOTAL_HIZBS,
  TOTAL_PORTIONS,
  TOTAL_THUMNS,
} from '../../../constants/quran';
import type {
  DayStatus,
  IsoDate,
  MemorizationPosition,
  MemorizationRecord,
  PortionNumber,
} from '../../../types/common';
import { getWeekBoundsMondayToSunday } from '../../../utils/date';
import {
  buildPosition,
  calculateMushafPage,
  positionToOrdinal,
} from '../../../utils/mushaf';
import type {
  BaselineChangePreview,
  HifdDaySummary,
  HifdOverallProgress,
  ThumnProgress,
  TodayHifdAssignment,
  TodayHifdTaskItem,
  WeeklyMemorizationProgress,
} from '../types';

/**
 * Approved Hifd calendar status rule:
 * - Green ('complete'): completedCount >= dailyTarget
 * - Orange ('partial'): 1 <= completedCount < dailyTarget
 * - Gray ('none'): completedCount === 0 (undone/incomplete rows alone NEVER produce orange)
 */
export function computeHifdDayStatus(
  completedCount: number,
  dailyTarget: number,
): DayStatus {
  const safeTarget = Math.max(1, Math.min(PORTIONS_PER_THUMN, dailyTarget));
  if (completedCount <= 0) return 'none';
  if (completedCount < safeTarget) return 'partial';
  return 'complete';
}

/**
 * Computes the set of unique completed (hizb, thumn, portion) keys
 * from all memorization records (including initial baseline rows).
 */
export function getCompletedPortionSet(
  records: Pick<MemorizationRecord, 'hizb_number' | 'thumn_number' | 'portion_number' | 'completed'>[],
): Set<string> {
  const set = new Set<string>();
  for (const r of records) {
    if (r.completed === 1) {
      set.add(`${r.hizb_number}:${r.thumn_number}:${r.portion_number}`);
    }
  }
  return set;
}

export function getThumnProgress(
  hizb: number,
  thumn: number,
  baselineMemorizedHizbs: number,
  completedSet: Set<string>,
): ThumnProgress {
  if (hizb <= baselineMemorizedHizbs) {
    return {
      hizb,
      thumn,
      page: calculateMushafPage(hizb, thumn),
      completedPortions: [1, 2, 3],
      isComplete: true,
    };
  }
  const completedPortions: PortionNumber[] = [];
  for (let p = 1 as PortionNumber; p <= PORTIONS_PER_THUMN; p = (p + 1) as PortionNumber) {
    if (completedSet.has(`${hizb}:${thumn}:${p}`)) {
      completedPortions.push(p);
    }
  }
  return {
    hizb,
    thumn,
    page: calculateMushafPage(hizb, thumn),
    completedPortions,
    isComplete: completedPortions.length === PORTIONS_PER_THUMN,
  };
}

/**
 * A Hizb h (1..60) is fully memorized iff:
 *   1) h <= baselineMemorizedHizbs, OR
 *   2) All 8 Thumns of h each have all 3 portions (1, 2, 3) completed.
 */
export function computeFullyMemorizedHizbs(
  baselineMemorizedHizbs: number,
  records: Pick<MemorizationRecord, 'hizb_number' | 'thumn_number' | 'portion_number' | 'completed'>[],
): number[] {
  const clampedBaseline = Math.max(0, Math.min(TOTAL_HIZBS, baselineMemorizedHizbs));
  const completedSet = getCompletedPortionSet(records);
  const result: number[] = [];

  for (let h = 1; h <= TOTAL_HIZBS; h++) {
    if (h <= clampedBaseline) {
      result.push(h);
      continue;
    }
    let allThumnsDone = true;
    for (let t = 1; t <= THUMNS_PER_HIZB; t++) {
      for (let p = 1; p <= PORTIONS_PER_THUMN; p++) {
        if (!completedSet.has(`${h}:${t}:${p}`)) {
          allThumnsDone = false;
          break;
        }
      }
      if (!allThumnsDone) break;
    }
    if (allThumnsDone) {
      result.push(h);
    }
  }
  return result;
}

export function computeOverallHifdProgress(
  baselineMemorizedHizbs: number,
  currentPosition: Pick<MemorizationPosition, 'hizb' | 'thumn'>,
  records: Pick<MemorizationRecord, 'hizb_number' | 'thumn_number' | 'portion_number' | 'completed'>[],
): HifdOverallProgress {
  const clampedBaseline = Math.max(0, Math.min(TOTAL_HIZBS, baselineMemorizedHizbs));
  const completedSet = getCompletedPortionSet(records);
  const fullyMemorizedHizbs = computeFullyMemorizedHizbs(clampedBaseline, records);

  let completedThumns = clampedBaseline * THUMNS_PER_HIZB;
  let completedPortions = completedThumns * PORTIONS_PER_THUMN;

  for (let h = clampedBaseline + 1; h <= TOTAL_HIZBS; h++) {
    for (let t = 1; t <= THUMNS_PER_HIZB; t++) {
      let count = 0;
      for (let p = 1; p <= PORTIONS_PER_THUMN; p++) {
        if (completedSet.has(`${h}:${t}:${p}`)) {
          count++;
        }
      }
      completedPortions += count;
      if (count === PORTIONS_PER_THUMN) {
        completedThumns++;
      }
    }
  }

  const currentThumn = getThumnProgress(
    currentPosition.hizb,
    currentPosition.thumn,
    clampedBaseline,
    completedSet,
  );

  return {
    baselineHizbs: clampedBaseline,
    fullyMemorizedHizbs,
    completedThumns,
    totalThumns: TOTAL_THUMNS,
    completedPortions,
    totalPortions: TOTAL_PORTIONS,
    currentThumnCompletedCount: currentThumn.completedPortions.length,
    percentage: Math.round((completedPortions / TOTAL_PORTIONS) * 1000) / 10,
  };
}

/**
 * Computes day summary for calendar and detail drawer.
 * Initial baseline rows (is_initial = 1, date = NULL) are strictly excluded.
 */
export function computeHifdDaySummary(
  date: IsoDate,
  allDatedRecords: MemorizationRecord[],
  dailyTarget: number,
): HifdDaySummary {
  const dayRecords = allDatedRecords.filter((r) => r.date === date && r.is_initial === 0);
  const completedKeys = new Set<string>();
  for (const r of dayRecords) {
    if (r.completed === 1) {
      completedKeys.add(`${r.hizb_number}:${r.thumn_number}:${r.portion_number}`);
    }
  }
  const completedCount = completedKeys.size;
  return {
    date,
    completedCount,
    dailyTarget,
    status: computeHifdDayStatus(completedCount, dailyTarget),
    records: dayRecords,
  };
}

/**
 * Computes Monday → Sunday weekly memorization progress.
 * Excludes initial baseline rows (is_initial = 1).
 */
export function computeWeeklyMemorizationProgress(
  referenceDate: IsoDate,
  records: Pick<
    MemorizationRecord,
    'date' | 'hizb_number' | 'thumn_number' | 'portion_number' | 'completed' | 'is_initial'
  >[],
  weeklyThumnTarget: number,
  sundayComprehensiveDone: boolean,
): WeeklyMemorizationProgress {
  const { weekStart, weekEnd, dates } = getWeekBoundsMondayToSunday(referenceDate);
  const weekSet = new Set(dates);

  const uniqueWeekPortions = new Set<string>();
  for (const r of records) {
    if (r.is_initial === 1 || r.date === null || r.completed !== 1) continue;
    if (weekSet.has(r.date)) {
      uniqueWeekPortions.add(`${r.hizb_number}:${r.thumn_number}:${r.portion_number}`);
    }
  }

  const completedPortions = uniqueWeekPortions.size;
  const targetPortions = Math.max(1, weeklyThumnTarget) * PORTIONS_PER_THUMN;

  // Count Thumns that reached all 3 portions (with at least 1 portion completed this week)
  const completedSetAll = getCompletedPortionSet(records);
  const touchedThumns = new Set<string>();
  for (const key of uniqueWeekPortions) {
    const [h, t] = key.split(':');
    touchedThumns.add(`${h}:${t}`);
  }
  let completedThumnsInWeek = 0;
  for (const ht of touchedThumns) {
    if (
      completedSetAll.has(`${ht}:1`) &&
      completedSetAll.has(`${ht}:2`) &&
      completedSetAll.has(`${ht}:3`)
    ) {
      completedThumnsInWeek++;
    }
  }

  return {
    weekStart,
    weekEnd,
    completedPortions,
    targetPortions,
    completedThumnsInWeek,
    sundayComprehensiveDone,
  };
}

/**
 * Generates an explicit preview before updating baseline_memorized_hizbs.
 * Guarantees no silent deletion of memorized Hizbs or revision history.
 */
export function buildBaselineChangePreview(
  previousBaseline: number,
  nextBaseline: number,
  currentPosition: MemorizationPosition,
  records: Pick<MemorizationRecord, 'hizb_number' | 'thumn_number' | 'portion_number' | 'completed'>[],
): BaselineChangePreview {
  if (!Number.isInteger(nextBaseline) || nextBaseline < 0 || nextBaseline > TOTAL_HIZBS) {
    throw new Error(`Invalid baseline value: ${nextBaseline}. Expected integer 0..${TOTAL_HIZBS}.`);
  }

  if (nextBaseline === previousBaseline) {
    return {
      previousBaseline,
      nextBaseline,
      direction: 'unchanged',
      addedHizbs: [],
      removedFromBaseline: [],
      stillMemorizedByRecords: [],
      willAdvanceCurrentPosition: false,
      nextPosition: currentPosition,
    };
  }

  if (nextBaseline > previousBaseline) {
    const addedHizbs: number[] = [];
    for (let h = previousBaseline + 1; h <= nextBaseline; h++) {
      addedHizbs.push(h);
    }
    const willAdvance = currentPosition.hizb <= nextBaseline;
    const nextPosition = willAdvance
      ? nextBaseline >= TOTAL_HIZBS
        ? null
        : buildPosition(nextBaseline + 1, 1, 1)
      : currentPosition;

    return {
      previousBaseline,
      nextBaseline,
      direction: 'increase',
      addedHizbs,
      removedFromBaseline: [],
      stillMemorizedByRecords: [],
      willAdvanceCurrentPosition: willAdvance,
      nextPosition,
    };
  }

  // Decrease: compute which Hizbs leave the baseline, and check which remain proven by records
  const removedFromBaseline: number[] = [];
  for (let h = nextBaseline + 1; h <= previousBaseline; h++) {
    removedFromBaseline.push(h);
  }
  const memorizedWithoutThoseBaseline = new Set(
    computeFullyMemorizedHizbs(nextBaseline, records),
  );
  const stillMemorizedByRecords = removedFromBaseline.filter((h) =>
    memorizedWithoutThoseBaseline.has(h),
  );

  return {
    previousBaseline,
    nextBaseline,
    direction: 'decrease',
    addedHizbs: [],
    removedFromBaseline,
    stillMemorizedByRecords,
    willAdvanceCurrentPosition: false,
    nextPosition: currentPosition,
  };
}

/**
 * Resolves today's displayed Hifd assignment independently from `settings.current_*`.
 *
 * Rules:
 * - Once today's completed count reaches `dailyTarget`, stays pinned on today's
 *   completed task(s) and sets `pendingTask = null` (never previews tomorrow's task).
 * - If today's target is not yet met and today has an undone record (from an accidental
 *   completion that was undone), keeps that undone portion as today's pending task
 *   instead of jumping ahead to tomorrow's task.
 * - Otherwise, uses `currentPosition` as today's pending task (unless Khatm is complete).
 */
export function resolveTodayHifdAssignment(params: {
  today: IsoDate;
  currentPosition: MemorizationPosition;
  dailyTarget: number;
  khatmCompleted: boolean;
  allRecords: MemorizationRecord[];
}): TodayHifdAssignment {
  const safeTarget = Math.max(1, Math.min(PORTIONS_PER_THUMN, params.dailyTarget));
  const todayRecords = params.allRecords
    .filter((r) => r.date === params.today && r.is_initial === 0)
    .sort((a, b) => {
      const ordA = positionToOrdinal({
        hizb: a.hizb_number,
        thumn: a.thumn_number,
        portion: a.portion_number,
      });
      const ordB = positionToOrdinal({
        hizb: b.hizb_number,
        thumn: b.thumn_number,
        portion: b.portion_number,
      });
      return ordA - ordB;
    });

  // Deduplicate completed tasks for today
  const completedItems: TodayHifdTaskItem[] = [];
  const seenCompleted = new Set<string>();
  const undoneRecords: MemorizationRecord[] = [];

  for (const r of todayRecords) {
    const key = `${r.hizb_number}:${r.thumn_number}:${r.portion_number}`;
    if (r.completed === 1) {
      if (!seenCompleted.has(key)) {
        seenCompleted.add(key);
        completedItems.push({
          position: buildPosition(r.hizb_number, r.thumn_number, r.portion_number),
          completed: true,
          recordId: r.id,
        });
      }
    } else {
      undoneRecords.push(r);
    }
  }

  const completedCount = completedItems.length;
  const status = computeHifdDayStatus(completedCount, safeTarget);
  const isComplete = completedCount >= safeTarget;

  if (isComplete) {
    const lastCompleted = completedItems[completedItems.length - 1];
    return {
      date: params.today,
      status: 'complete',
      completedCount,
      dailyTarget: safeTarget,
      isComplete: true,
      displayPosition: lastCompleted.position,
      pendingTask: null,
      items: completedItems,
    };
  }

  // Prefer an undone portion recorded today (e.g. user undid today's completion)
  let pendingTask: MemorizationPosition | null = null;
  let pendingRecordId: number | null = null;
  const firstUndone = undoneRecords.find(
    (r) => !seenCompleted.has(`${r.hizb_number}:${r.thumn_number}:${r.portion_number}`),
  );
  if (firstUndone) {
    pendingTask = buildPosition(
      firstUndone.hizb_number,
      firstUndone.thumn_number,
      firstUndone.portion_number,
    );
    pendingRecordId = firstUndone.id;
  } else if (!params.khatmCompleted) {
    pendingTask = params.currentPosition;
  }

  const items: TodayHifdTaskItem[] = [...completedItems];
  if (pendingTask) {
    items.push({
      position: pendingTask,
      completed: false,
      recordId: pendingRecordId,
    });
  }

  const displayPosition = pendingTask ?? completedItems[completedItems.length - 1]?.position ?? params.currentPosition;

  return {
    date: params.today,
    status,
    completedCount,
    dailyTarget: safeTarget,
    isComplete: false,
    displayPosition,
    pendingTask,
    items,
  };
}
