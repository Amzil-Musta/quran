import type { DayStatus, IsoDate, MonthKey } from '../../../types/common';

export interface WirdHizbItem {
  id: number;
  hizbNumber: number;
  sortOrder: number;
  completed: boolean;
}

export interface WirdAssignment {
  sessionId: number | null;
  date: IsoDate;
  monthKey: MonthKey;
  hizbs: WirdHizbItem[];
  completedCount: number;
  status: DayStatus;
  isPersisted: boolean;
}
