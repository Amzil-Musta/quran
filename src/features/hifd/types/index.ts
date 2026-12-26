import type {
  DayStatus,
  IsoDate,
  MemorizationPosition,
  MemorizationRecord,
  PortionNumber,
} from '../../../types/common';

export interface HifdDaySummary {
  date: IsoDate;
  completedCount: number;
  dailyTarget: number;
  status: DayStatus;
  records: MemorizationRecord[];
}

export interface ThumnProgress {
  hizb: number;
  thumn: number;
  page: number;
  completedPortions: PortionNumber[];
  isComplete: boolean;
}

export interface HifdOverallProgress {
  baselineHizbs: number;
  fullyMemorizedHizbs: number[];
  completedThumns: number;
  totalThumns: number; // 480
  completedPortions: number;
  totalPortions: number; // 1440
  currentThumnCompletedCount: number; // 0..3
  percentage: number; // 0..100
}

export interface WeeklyMemorizationProgress {
  weekStart: IsoDate; // Monday
  weekEnd: IsoDate; // Sunday
  completedPortions: number;
  targetPortions: number; // weeklyThumnTarget * 3
  completedThumnsInWeek: number;
  sundayComprehensiveDone: boolean;
}

export interface BaselineChangePreview {
  previousBaseline: number;
  nextBaseline: number;
  direction: 'increase' | 'decrease' | 'unchanged';
  addedHizbs: number[];
  removedFromBaseline: number[];
  stillMemorizedByRecords: number[];
  willAdvanceCurrentPosition: boolean;
  nextPosition: MemorizationPosition | null;
}

export interface TodayHifdTaskItem {
  position: MemorizationPosition;
  completed: boolean;
  recordId: number | null;
}

/**
 * Separates the task assigned to today's local date from the internal
 * `settings.current_*` pointer so completing today's task keeps the UI
 * pinned on today's completed assignment instead of showing tomorrow's task.
 */
export interface TodayHifdAssignment {
  date: IsoDate;
  status: DayStatus;
  completedCount: number;
  dailyTarget: number;
  isComplete: boolean;
  /** The primary position displayed for today (pinned to today's completed task when done). */
  displayPosition: MemorizationPosition;
  /** Pending task still remaining for today, or null once today's target is met or Khatm done. */
  pendingTask: MemorizationPosition | null;
  /** Individual tasks displayed for today (completed items first, plus pending if target not met). */
  items: TodayHifdTaskItem[];
}
