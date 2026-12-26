import { TOTAL_HIZBS } from '../../../constants/quran';
import type { DayStatus, IsoDate } from '../../../types/common';
import { getIsoDateParts } from '../../../utils/date';

/**
 * Computes assigned Wird Hizbs for a local date.
 * Restarts from Hizb 1 on the 1st of every calendar month.
 * For default hizbsPerDay = 2:
 *   Day 1  → [1, 2]
 *   Day 2  → [3, 4]
 *   Day 30 → [59, 60]
 *   Day 31 → [1, 2]
 */
export function calculateMonthlyWirdHizbs(
  date: IsoDate,
  hizbsPerDay: number = 2,
): number[] {
  const { day } = getIsoDateParts(date);
  const count = Math.max(1, Math.min(TOTAL_HIZBS, hizbsPerDay));
  const startOffset = ((day - 1) * count) % TOTAL_HIZBS;

  const hizbs: number[] = [];
  for (let i = 0; i < count; i++) {
    hizbs.push(((startOffset + i) % TOTAL_HIZBS) + 1);
  }
  return hizbs;
}

export function computeWirdDayStatus(hizbs: { completed: boolean }[]): DayStatus {
  if (hizbs.length === 0) return 'none';
  const doneCount = hizbs.filter((h) => h.completed).length;
  if (doneCount === 0) return 'none';
  if (doneCount < hizbs.length) return 'partial';
  return 'complete';
}
