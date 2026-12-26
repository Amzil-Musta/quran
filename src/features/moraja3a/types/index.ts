import type { DayStatus, IsoDate, RevisionSessionType } from '../../../types/common';

export interface RevisionHizbItem {
  id: number;
  hizbNumber: number;
  sortOrder: number;
  completed: boolean;
}

export interface RevisionAssignment {
  sessionId: number | null;
  date: IsoDate;
  sessionType: RevisionSessionType;
  hizbs: RevisionHizbItem[];
  completed: boolean;
  status: DayStatus;
  memorizedPoolCount: number;
  isPersisted: boolean;
}

export interface NextRevisionPreview {
  date: IsoDate;
  sessionType: RevisionSessionType;
  hizbNumbers: number[];
}

export interface RevisionCycleProgress {
  poolSize: number;
  completedCount: number;
  percentage: number;
  nextHizbNumber: number | null;
}
