export type IsoDate = string; // YYYY-MM-DD in device local timezone
export type MonthKey = string; // YYYY-MM
export type PortionNumber = 1 | 2 | 3;
export type DayStatus = 'none' | 'partial' | 'complete';
export type ThemeMode = 'dark' | 'light';
export type RevisionSessionType = 'daily' | 'comprehensive';

export interface SettingsRecord {
  id: 1;
  baseline_memorized_hizbs: number;
  current_hizb: number;
  current_thumn: number;
  current_portion: PortionNumber;
  weekly_thumn_target: number;
  portions_per_thumn: 3;
  daily_portions_target: number;
  comprehensive_revision_day: number; // 0 = Sunday .. 6 = Saturday
  revision_hizbs_per_day: number;
  wird_hizbs_per_day: number;
  notifications_enabled: 0 | 1;
  first_reminder_time: string; // HH:MM (24-hour local time)
  second_reminder_time: string; // HH:MM (24-hour local time)
  language: string;
  theme: ThemeMode;
  created_at: string;
  updated_at: string;
}

export interface MemorizationRecord {
  id: number;
  date: IsoDate | null;
  hizb_number: number;
  thumn_number: number;
  portion_number: PortionNumber;
  completed: 0 | 1;
  is_initial: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface RevisionSessionRecord {
  id: number;
  date: IsoDate;
  session_type: RevisionSessionType;
  completed: 0 | 1;
  created_at: string;
  updated_at: string;
}

export interface RevisionHizbRecord {
  id: number;
  revision_session_id: number;
  hizb_number: number;
  sort_order: number;
  completed: 0 | 1;
}

export interface WirdSessionRecord {
  id: number;
  date: IsoDate;
  month_key: MonthKey;
  created_at: string;
  updated_at: string;
}

export interface WirdHizbRecord {
  id: number;
  wird_session_id: number;
  hizb_number: number;
  sort_order: number;
  completed: 0 | 1;
}

export interface MemorizationPosition {
  hizb: number;
  thumn: number;
  portion: PortionNumber;
  page: number;
}

export interface BackupPayload {
  app: 'QuranProgressTracker';
  backupVersion: 1;
  schemaVersion: number;
  createdAt: string;
  settings: SettingsRecord;
  memorizationRecords: MemorizationRecord[];
  revisionSessions: RevisionSessionRecord[];
  revisionHizbs: RevisionHizbRecord[];
  wirdSessions: WirdSessionRecord[];
  wirdHizbs: WirdHizbRecord[];
}
