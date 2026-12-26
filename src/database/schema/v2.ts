import {
  DEFAULT_FIRST_REMINDER_TIME,
  DEFAULT_NOTIFICATIONS_ENABLED,
  DEFAULT_SECOND_REMINDER_TIME,
} from '../../constants/quran';

/**
 * Migration v2 column specifications (non-destructive, additive only).
 * Preserves 100% of existing settings and tracking data.
 */
export const SETTINGS_V2_COLUMNS = [
  {
    name: 'notifications_enabled',
    sql: `ALTER TABLE settings ADD COLUMN notifications_enabled INTEGER NOT NULL DEFAULT ${DEFAULT_NOTIFICATIONS_ENABLED} CHECK (notifications_enabled IN (0, 1));`,
  },
  {
    name: 'first_reminder_time',
    sql: `ALTER TABLE settings ADD COLUMN first_reminder_time TEXT NOT NULL DEFAULT '${DEFAULT_FIRST_REMINDER_TIME}';`,
  },
  {
    name: 'second_reminder_time',
    sql: `ALTER TABLE settings ADD COLUMN second_reminder_time TEXT NOT NULL DEFAULT '${DEFAULT_SECOND_REMINDER_TIME}';`,
  },
] as const;
