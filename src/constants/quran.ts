import type { PortionNumber } from '../types/common';

export const TOTAL_HIZBS = 60;
export const THUMNS_PER_HIZB = 8;
export const PORTIONS_PER_THUMN = 3;
export const TOTAL_THUMNS = TOTAL_HIZBS * THUMNS_PER_HIZB; // 480
export const TOTAL_PORTIONS = TOTAL_THUMNS * PORTIONS_PER_THUMN; // 1440
export const MUSHAF_START_PAGE = 3;
export const MUSHAF_END_PAGE = 482;

export const INITIAL_BASELINE_HIZBS = 6;
export const INITIAL_CURRENT_HIZB = 7;
export const INITIAL_CURRENT_THUMN = 1;
export const INITIAL_CURRENT_PORTION: PortionNumber = 3;

export const DEFAULT_WEEKLY_THUMN_TARGET = 2;
export const DEFAULT_DAILY_PORTIONS_TARGET = 1;
export const DEFAULT_COMPREHENSIVE_REVISION_DAY = 0; // Sunday (JS Date.getDay())
export const DEFAULT_REVISION_HIZBS_PER_DAY = 2;
export const DEFAULT_WIRD_HIZBS_PER_DAY = 2;

export const DEFAULT_NOTIFICATIONS_ENABLED = 1 as const;
export const DEFAULT_FIRST_REMINDER_TIME = '22:00';
export const DEFAULT_SECOND_REMINDER_TIME = '23:00';

export const APP_IDENTIFIER = 'QuranProgressTracker' as const;
export const CURRENT_BACKUP_VERSION = 1 as const;
export const CURRENT_SCHEMA_VERSION = 2 as const;
