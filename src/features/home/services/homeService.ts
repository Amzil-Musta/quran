import { getDatabase } from '../../../database/client';
import { getRevisionSessionsInRange } from '../../../database/repositories/revisionRepository';
import type { IsoDate } from '../../../types/common';
import { getTodayIsoDate, getWeekBoundsMondayToSunday } from '../../../utils/date';
import {
  getHifdDashboardData,
  type HifdDashboardData,
} from '../../hifd/services/hifdService';
import { getDailyRevisionAssignment } from '../../moraja3a/services/moraja3aService';
import type { RevisionAssignment } from '../../moraja3a/types';
import { getMonthlyWirdAssignment } from '../../wird/services/wirdService';
import type { WirdAssignment } from '../../wird/types';

export interface HomeDashboardData {
  today: IsoDate;
  hifd: HifdDashboardData;
  revision: RevisionAssignment;
  wird: WirdAssignment;
  weeklyRevisionSessionsCompleted: number;
  weeklyRevisionDaysTotal: number;
}

export async function getDailyProgress(
  date: IsoDate = getTodayIsoDate(),
): Promise<HomeDashboardData> {
  const db = await getDatabase();
  const { weekStart, weekEnd } = getWeekBoundsMondayToSunday(date);

  // Persist/load today's Revision & Wird sequentially first so SQLite transactions
  // never overlap, then read Hifd and weekly revision aggregates.
  const revision = await getDailyRevisionAssignment(date, { persistIfMissing: true });
  const wird = await getMonthlyWirdAssignment(date, { persistIfMissing: true });
  const [hifd, weekRevisions] = await Promise.all([
    getHifdDashboardData(date),
    getRevisionSessionsInRange(db, weekStart, weekEnd),
  ]);

  const weeklyRevisionSessionsCompleted = weekRevisions.filter(
    (s) => s.session.session_type === 'daily' && s.session.completed === 1,
  ).length;

  return {
    today: date,
    hifd,
    revision,
    wird,
    weeklyRevisionSessionsCompleted,
    weeklyRevisionDaysTotal: 6,
  };
}
