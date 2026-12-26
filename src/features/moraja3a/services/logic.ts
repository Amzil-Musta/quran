import type { DayStatus, IsoDate } from '../../../types/common';
import { addDays, getIsoDateParts } from '../../../utils/date';
import type { NextRevisionPreview, RevisionCycleProgress } from '../types';

/**
 * Selects the next sequential Hizbs from the memorized pool based on
 * the last assigned Hizb from the most recent prior daily session.
 *
 * - Never assigns an unmemorized Hizb.
 * - Handles pool size 0 (returns []).
 * - Handles pool size 1 (returns [pool[0]], never duplicates).
 * - Handles odd pool sizes with seamless wrap-around.
 * - Handles missed days without skipping unrevised Hizbs.
 * - Immediately includes newly completed Hizbs in ascending sequence.
 */
export function selectNextRevisionHizbs(
  memorizedPool: number[],
  lastAssignedHizb: number | null,
  hizbsPerDay: number,
): number[] {
  const pool = [...new Set(memorizedPool)].sort((a, b) => a - b);
  if (pool.length === 0) return [];

  const targetCount = Math.min(Math.max(1, hizbsPerDay), pool.length);

  let startIndex = 0;
  if (lastAssignedHizb !== null) {
    const nextIdx = pool.findIndex((h) => h > lastAssignedHizb);
    startIndex = nextIdx === -1 ? 0 : nextIdx;
  }

  const selected: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    selected.push(pool[(startIndex + i) % pool.length]);
  }
  return selected;
}

export function isComprehensiveRevisionDay(
  date: IsoDate,
  comprehensiveRevisionDay: number,
): boolean {
  const { dayOfWeek } = getIsoDateParts(date);
  return dayOfWeek === comprehensiveRevisionDay;
}

export function computeRevisionDayStatus(
  sessionType: 'daily' | 'comprehensive',
  comprehensiveCompleted: boolean,
  hizbs: { completed: boolean }[],
): DayStatus {
  if (sessionType === 'comprehensive') {
    return comprehensiveCompleted ? 'complete' : 'none';
  }
  if (hizbs.length === 0) return 'none';
  const doneCount = hizbs.filter((h) => h.completed).length;
  if (doneCount === 0) return 'none';
  if (doneCount < hizbs.length) return 'partial';
  return 'complete';
}

/**
 * Computes the next revision day preview starting strictly after `fromDate`
 * without mutating any persisted records.
 */
export function previewNextRevisionAssignment(
  fromDate: IsoDate,
  memorizedPool: number[],
  lastAssignedHizb: number | null,
  hizbsPerDay: number,
  comprehensiveRevisionDay: number,
): NextRevisionPreview {
  const nextDate = addDays(fromDate, 1);
  if (isComprehensiveRevisionDay(nextDate, comprehensiveRevisionRevisionFallback(comprehensiveRevisionDay))) {
    return {
      date: nextDate,
      sessionType: 'comprehensive',
      hizbNumbers: [],
    };
  }
  return {
    date: nextDate,
    sessionType: 'daily',
    hizbNumbers: selectNextRevisionHizbs(memorizedPool, lastAssignedHizb, hizbsPerDay),
  };
}

function comprehensiveRevisionRevisionFallback(day: number): number {
  return day >= 0 && day <= 6 ? day : 0;
}

/**
 * Computes current cycle progress chronologically across memorized Hizbs.
 * Scans completed daily Hizbs oldest→newest and starts a fresh cycle
 * as soon as every Hizb in the pool has been revised once, preventing
 * the counter from getting stuck at 100% forever.
 */
export function computeRevisionCycleProgress(
  memorizedPool: number[],
  completedDailyHizbsChronological: number[],
): RevisionCycleProgress {
  const pool = [...new Set(memorizedPool)].sort((a, b) => a - b);
  if (pool.length === 0) {
    return { poolSize: 0, completedCount: 0, percentage: 0, nextHizbNumber: null };
  }
  const poolSet = new Set(pool);
  const currentCycle = new Set<number>();

  for (let i = 0; i < completedDailyHizbsChronological.length; i++) {
    const h = completedDailyHizbsChronological[i];
    if (!poolSet.has(h)) continue;
    currentCycle.add(h);
    // Reset only when there are still more completed items after finishing a cycle
    if (currentCycle.size === pool.length && i < completedDailyHizbsChronological.length - 1) {
      currentCycle.clear();
    }
  }

  const completedCount = currentCycle.size;
  const percentage = Math.round((completedCount / pool.length) * 100);
  const nextHizbNumber = pool.find((h) => !currentCycle.has(h)) ?? pool[0];

  return {
    poolSize: pool.length,
    completedCount,
    percentage,
    nextHizbNumber,
  };
}

export interface ManualRevisionValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates manually selected daily revision Hizbs for a specific date.
 * - Rejects duplicates.
 * - Rejects any Hizb not in the fully memorized pool.
 * - If pool size === 1, allows selecting just that 1 Hizb.
 * - If pool size >= 2, requires selecting 2 distinct Hizbs (or up to maxPerDay if customized).
 */
export function validateManualRevisionHizbs(
  selectedHizbs: number[],
  memorizedPool: number[],
  requiredCount: number = 2,
): ManualRevisionValidationResult {
  const poolSet = new Set(memorizedPool);
  if (poolSet.size === 0) {
    return { valid: false, error: 'لا توجد أحزاب محفوظة بالكامل للاختيار منها.' };
  }

  const expectedCount = Math.min(Math.max(1, requiredCount), poolSet.size);
  if (selectedHizbs.length === 0) {
    return { valid: false, error: 'يرجى اختيار حزب واحد على الأقل.' };
  }

  const seen = new Set<number>();
  for (const h of selectedHizbs) {
    if (!Number.isInteger(h) || h < 1 || h > 60) {
      return { valid: false, error: `رقم الحزب غير صالح: ${h}.` };
    }
    if (seen.has(h)) {
      return { valid: false, error: 'لا يمكن اختيار نفس الحزب مرتين في نفس اليوم.' };
    }
    if (!poolSet.has(h)) {
      return { valid: false, error: `الحزب ${h} غير محفوظ بالكامل بعد.` };
    }
    seen.add(h);
  }

  if (poolSet.size === 1 && selectedHizbs.length !== 1) {
    return { valid: false, error: 'يمكنك اختيار الحزب المحفوظ الوحيد فقط.' };
  }

  if (selectedHizbs.length !== expectedCount) {
    return {
      valid: false,
      error:
        expectedCount === 2
          ? 'يرجى اختيار حزبين مختلفين من الأحزاب المحفوظة بالكامل.'
          : `يرجى اختيار ${expectedCount} أحزاب مختلفة من الأحزاب المحفوظة بالكامل.`,
    };
  }

  return { valid: true };
}
