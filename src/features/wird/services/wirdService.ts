import { getDatabase } from '../../../database/client';
import { getSettings } from '../../../database/repositories/settingsRepository';
import {
  createWirdSessionWithHizbs,
  getWirdSessionByDate,
  getWirdSessionsByMonth,
  toggleWirdHizbCompleted,
} from '../../../database/repositories/wirdRepository';
import type { IsoDate, MonthKey } from '../../../types/common';
import { getMonthDates, getMonthKey, getTodayIsoDate } from '../../../utils/date';
import type { WirdAssignment } from '../types';
import { calculateMonthlyWirdHizbs, computeWirdDayStatus } from './logic';

/**
 * Returns the Wird assignment for a given local date.
 * - Persisted dates are returned verbatim (historical months never mutate).
 * - When persistIfMissing is true, materializes the session using the monthly formula.
 */
export async function getMonthlyWirdAssignment(
  date: IsoDate = getTodayIsoDate(),
  options: { persistIfMissing?: boolean } = { persistIfMissing: true },
): Promise<WirdAssignment> {
  const db = await getDatabase();
  const monthKey = getMonthKey(date);

  const existing = await getWirdSessionByDate(db, date);
  if (existing) {
    const hizbs = existing.hizbs.map((h) => ({
      id: h.id,
      hizbNumber: h.hizb_number,
      sortOrder: h.sort_order,
      completed: h.completed === 1,
    }));
    return {
      sessionId: existing.session.id,
      date,
      monthKey: existing.session.month_key,
      hizbs,
      completedCount: hizbs.filter((h) => h.completed).length,
      status: computeWirdDayStatus(hizbs),
      isPersisted: true,
    };
  }

  const settings = await getSettings(db);
  const targetHizbs = calculateMonthlyWirdHizbs(date, settings.wird_hizbs_per_day);

  if (!options.persistIfMissing) {
    const previewHizbs = targetHizbs.map((num, idx) => ({
      id: -idx - 1,
      hizbNumber: num,
      sortOrder: idx,
      completed: false,
    }));
    return {
      sessionId: null,
      date,
      monthKey,
      hizbs: previewHizbs,
      completedCount: 0,
      status: 'none',
      isPersisted: false,
    };
  }

  const created = await createWirdSessionWithHizbs(db, date, monthKey, targetHizbs);
  const hizbs = created.hizbs.map((h) => ({
    id: h.id,
    hizbNumber: h.hizb_number,
    sortOrder: h.sort_order,
    completed: h.completed === 1,
  }));
  return {
    sessionId: created.session.id,
    date,
    monthKey: created.session.month_key,
    hizbs,
    completedCount: hizbs.filter((h) => h.completed).length,
    status: computeWirdDayStatus(hizbs),
    isPersisted: true,
  };
}

export async function getWirdMonthAssignments(
  monthKey: MonthKey,
): Promise<Map<IsoDate, WirdAssignment>> {
  const db = await getDatabase();
  const [settings, persisted] = await Promise.all([
    getSettings(db),
    getWirdSessionsByMonth(db, monthKey),
  ]);

  const byDate = new Map(persisted.map((p) => [p.session.date, p]));
  const result = new Map<IsoDate, WirdAssignment>();

  for (const d of getMonthDates(monthKey)) {
    const existing = byDate.get(d);
    if (existing) {
      const hizbs = existing.hizbs.map((h) => ({
        id: h.id,
        hizbNumber: h.hizb_number,
        sortOrder: h.sort_order,
        completed: h.completed === 1,
      }));
      result.set(d, {
        sessionId: existing.session.id,
        date: d,
        monthKey: existing.session.month_key,
        hizbs,
        completedCount: hizbs.filter((h) => h.completed).length,
        status: computeWirdDayStatus(hizbs),
        isPersisted: true,
      });
    } else {
      const previewHizbs = calculateMonthlyWirdHizbs(d, settings.wird_hizbs_per_day).map(
        (num, idx) => ({
          id: -idx - 1,
          hizbNumber: num,
          sortOrder: idx,
          completed: false,
        }),
      );
      result.set(d, {
        sessionId: null,
        date: d,
        monthKey,
        hizbs: previewHizbs,
        completedCount: 0,
        status: 'none',
        isPersisted: false,
      });
    }
  }
  return result;
}

export async function toggleWirdHizb(
  date: IsoDate,
  hizbNumber: number,
  completed: boolean,
): Promise<void> {
  const db = await getDatabase();
  // Ensure the session exists before toggling
  const assignment = await getMonthlyWirdAssignment(date, { persistIfMissing: true });
  const target = assignment.hizbs.find((h) => h.hizbNumber === hizbNumber);
  if (!target) return;
  await toggleWirdHizbCompleted(db, target.id, completed);
}
