import {
  APP_IDENTIFIER,
  CURRENT_BACKUP_VERSION,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_FIRST_REMINDER_TIME,
  DEFAULT_NOTIFICATIONS_ENABLED,
  DEFAULT_SECOND_REMINDER_TIME,
  PORTIONS_PER_THUMN,
  THUMNS_PER_HIZB,
  TOTAL_HIZBS,
} from '../constants/quran';
import type { BackupPayload } from '../types/common';
import { isValidIsoDate, isValidMonthKey } from '../utils/date';

const TIME_HH_MM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isBinaryFlag(value: unknown): value is 0 | 1 {
  return value === 0 || value === 1;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  payload?: BackupPayload;
}

/**
 * Strictly validates an untrusted JSON string before any DB write occurs.
 */
export function validateBackupJson(rawJson: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, error: 'ملف النسخة الاحتياطية غير صالح (JSON غير سليم).' };
  }

  if (!isRecord(parsed)) {
    return { valid: false, error: 'بنية النسخة الاحتياطية غير صالحة.' };
  }
  if (parsed.app !== APP_IDENTIFIER) {
    return { valid: false, error: 'هذا الملف لا ينتمي إلى تطبيق MyQPT.' };
  }
  if (parsed.backupVersion !== CURRENT_BACKUP_VERSION) {
    return { valid: false, error: 'إصدار النسخة الاحتياطية غير مدعوم.' };
  }
  if (!isIntInRange(parsed.schemaVersion, 1, CURRENT_SCHEMA_VERSION)) {
    return { valid: false, error: 'رقم مخطط قاعدة البيانات غير مدعوم أو أحدث من التطبيق.' };
  }
  if (!isNonEmptyString(parsed.createdAt)) {
    return { valid: false, error: 'تاريخ إنشاء النسخة الاحتياطية مفقود.' };
  }

  // Validate settings
  const s = parsed.settings;
  if (!isRecord(s)) {
    return { valid: false, error: 'بيانات الإعدادات مفقودة أو غير صالحة.' };
  }
  if (
    s.id !== 1 ||
    !isIntInRange(s.baseline_memorized_hizbs, 0, TOTAL_HIZBS) ||
    !isIntInRange(s.current_hizb, 1, TOTAL_HIZBS) ||
    !isIntInRange(s.current_thumn, 1, THUMNS_PER_HIZB) ||
    !isIntInRange(s.current_portion, 1, PORTIONS_PER_THUMN) ||
    !isIntInRange(s.weekly_thumn_target, 1, 14) ||
    s.portions_per_thumn !== PORTIONS_PER_THUMN ||
    !isIntInRange(s.daily_portions_target, 1, PORTIONS_PER_THUMN) ||
    !isIntInRange(s.comprehensive_revision_day, 0, 6) ||
    !isIntInRange(s.revision_hizbs_per_day, 1, 6) ||
    !isIntInRange(s.wird_hizbs_per_day, 1, 6) ||
    (s.theme !== 'dark' && s.theme !== 'light') ||
    !isNonEmptyString(s.created_at) ||
    !isNonEmptyString(s.updated_at)
  ) {
    return { valid: false, error: 'قيم الإعدادات داخل النسخة الاحتياطية غير صالحة.' };
  }

  // Validate notification preferences (optional for backward compatibility with schemaVersion 1 backups)
  const notifEnabled =
    s.notifications_enabled === undefined
      ? DEFAULT_NOTIFICATIONS_ENABLED
      : s.notifications_enabled;
  const firstReminder =
    s.first_reminder_time === undefined
      ? DEFAULT_FIRST_REMINDER_TIME
      : s.first_reminder_time;
  const secondReminder =
    s.second_reminder_time === undefined
      ? DEFAULT_SECOND_REMINDER_TIME
      : s.second_reminder_time;

  if (
    !isBinaryFlag(notifEnabled) ||
    typeof firstReminder !== 'string' ||
    !TIME_HH_MM_RE.test(firstReminder) ||
    typeof secondReminder !== 'string' ||
    !TIME_HH_MM_RE.test(secondReminder)
  ) {
    return { valid: false, error: 'إعدادات التذكيرات داخل النسخة الاحتياطية غير صالحة.' };
  }

  // Normalize missing v2 notification fields on imported v1 backups
  s.notifications_enabled = notifEnabled;
  s.first_reminder_time = firstReminder;
  s.second_reminder_time = secondReminder;

  // Validate arrays exist
  const {
    memorizationRecords,
    revisionSessions,
    revisionHizbs,
    wirdSessions,
    wirdHizbs,
  } = parsed;
  if (
    !Array.isArray(memorizationRecords) ||
    !Array.isArray(revisionSessions) ||
    !Array.isArray(revisionHizbs) ||
    !Array.isArray(wirdSessions) ||
    !Array.isArray(wirdHizbs)
  ) {
    return { valid: false, error: 'جداول البيانات داخل النسخة الاحتياطية غير مكتملة.' };
  }

  // Validate memorizationRecords
  const memIds = new Set<number>();
  const memDateKeys = new Set<string>();
  const memInitialKeys = new Set<string>();
  for (const row of memorizationRecords) {
    if (!isRecord(row)) {
      return { valid: false, error: 'سجل حفظ غير صالح.' };
    }
    if (
      !isIntInRange(row.id, 1, Number.MAX_SAFE_INTEGER) ||
      !isIntInRange(row.hizb_number, 1, TOTAL_HIZBS) ||
      !isIntInRange(row.thumn_number, 1, THUMNS_PER_HIZB) ||
      !isIntInRange(row.portion_number, 1, PORTIONS_PER_THUMN) ||
      !isBinaryFlag(row.completed) ||
      !isBinaryFlag(row.is_initial) ||
      !isNonEmptyString(row.created_at) ||
      !isNonEmptyString(row.updated_at)
    ) {
      return { valid: false, error: 'قيم سجل الحفظ خارج النطاق المسموح (الأجزاء 1–3).' };
    }
    if (memIds.has(row.id)) {
      return { valid: false, error: 'توجد معرفات مكررة في سجلات الحفظ.' };
    }
    memIds.add(row.id);
    if (row.is_initial === 1) {
      if (row.date !== null) {
        return { valid: false, error: 'السجل الابتدائي للحفظ يجب أن يكون بدون تاريخ.' };
      }
      const key = `${row.hizb_number}:${row.thumn_number}:${row.portion_number}`;
      if (memInitialKeys.has(key)) {
        return { valid: false, error: 'توجد سجلات ابتدائية مكررة للحفظ.' };
      }
      memInitialKeys.add(key);
    } else {
      if (!isValidIsoDate(row.date)) {
        return { valid: false, error: 'تاريخ سجل الحفظ غير صالح.' };
      }
      const key = `${row.date}:${row.hizb_number}:${row.thumn_number}:${row.portion_number}`;
      if (memDateKeys.has(key)) {
        return { valid: false, error: 'توجد سجلات حفظ مكررة في نفس التاريخ.' };
      }
      memDateKeys.add(key);
    }
  }

  // Validate revisionSessions & referential integrity
  const revSessionIds = new Set<number>();
  const revDateTypeKeys = new Set<string>();
  for (const row of revisionSessions) {
    if (!isRecord(row)) {
      return { valid: false, error: 'سجل جلسة مراجعة غير صالح.' };
    }
    if (
      !isIntInRange(row.id, 1, Number.MAX_SAFE_INTEGER) ||
      !isValidIsoDate(row.date) ||
      (row.session_type !== 'daily' && row.session_type !== 'comprehensive') ||
      !isBinaryFlag(row.completed) ||
      !isNonEmptyString(row.created_at) ||
      !isNonEmptyString(row.updated_at)
    ) {
      return { valid: false, error: 'قيم جلسة المراجعة غير صالحة.' };
    }
    if (revSessionIds.has(row.id)) {
      return { valid: false, error: 'توجد معرفات مكررة في جلسات المراجعة.' };
    }
    const dtKey = `${row.date}:${row.session_type}`;
    if (revDateTypeKeys.has(dtKey)) {
      return { valid: false, error: 'توجد جلسات مراجعة مكررة في نفس التاريخ والنوع.' };
    }
    revSessionIds.add(row.id);
    revDateTypeKeys.add(dtKey);
  }
  const revHizbIds = new Set<number>();
  const revSessionHizbKeys = new Set<string>();
  for (const row of revisionHizbs) {
    if (!isRecord(row)) {
      return { valid: false, error: 'سجل حزب مراجعة غير صالح.' };
    }
    if (
      !isIntInRange(row.id, 1, Number.MAX_SAFE_INTEGER) ||
      !isIntInRange(row.revision_session_id, 1, Number.MAX_SAFE_INTEGER) ||
      !revSessionIds.has(row.revision_session_id) ||
      !isIntInRange(row.hizb_number, 1, TOTAL_HIZBS) ||
      !isIntInRange(row.sort_order, 0, TOTAL_HIZBS) ||
      !isBinaryFlag(row.completed)
    ) {
      return { valid: false, error: 'مرجع أو قيم أحزاب المراجعة غير صالحة.' };
    }
    if (revHizbIds.has(row.id)) {
      return { valid: false, error: 'توجد معرفات مكررة في أحزاب المراجعة.' };
    }
    const shKey = `${row.revision_session_id}:${row.hizb_number}`;
    if (revSessionHizbKeys.has(shKey)) {
      return { valid: false, error: 'يوجد حزب مكرر داخل نفس جلسة المراجعة.' };
    }
    revHizbIds.add(row.id);
    revSessionHizbKeys.add(shKey);
  }

  // Validate wirdSessions & referential integrity
  const wirdSessionIds = new Set<number>();
  const wirdDates = new Set<string>();
  for (const row of wirdSessions) {
    if (!isRecord(row)) {
      return { valid: false, error: 'سجل جلسة ورد غير صالح.' };
    }
    if (
      !isIntInRange(row.id, 1, Number.MAX_SAFE_INTEGER) ||
      !isValidIsoDate(row.date) ||
      !isValidMonthKey(row.month_key) ||
      !isNonEmptyString(row.created_at) ||
      !isNonEmptyString(row.updated_at)
    ) {
      return { valid: false, error: 'قيم جلسة الورد غير صالحة.' };
    }
    if (wirdSessionIds.has(row.id)) {
      return { valid: false, error: 'توجد معرفات مكررة في جلسات الورد.' };
    }
    if (wirdDates.has(row.date)) {
      return { valid: false, error: 'توجد جلسات ورد مكررة في نفس التاريخ.' };
    }
    wirdSessionIds.add(row.id);
    wirdDates.add(row.date);
  }
  const wirdHizbIds = new Set<number>();
  const wirdSessionHizbKeys = new Set<string>();
  for (const row of wirdHizbs) {
    if (!isRecord(row)) {
      return { valid: false, error: 'سجل حزب ورد غير صالح.' };
    }
    if (
      !isIntInRange(row.id, 1, Number.MAX_SAFE_INTEGER) ||
      !isIntInRange(row.wird_session_id, 1, Number.MAX_SAFE_INTEGER) ||
      !wirdSessionIds.has(row.wird_session_id) ||
      !isIntInRange(row.hizb_number, 1, TOTAL_HIZBS) ||
      !isIntInRange(row.sort_order, 0, TOTAL_HIZBS) ||
      !isBinaryFlag(row.completed)
    ) {
      return { valid: false, error: 'مرجع أو قيم أحزاب الورد غير صالحة.' };
    }
    if (wirdHizbIds.has(row.id)) {
      return { valid: false, error: 'توجد معرفات مكررة في أحزاب الورد.' };
    }
    const whKey = `${row.wird_session_id}:${row.hizb_number}`;
    if (wirdSessionHizbKeys.has(whKey)) {
      return { valid: false, error: 'يوجد حزب مكرر داخل نفس جلسة الورد.' };
    }
    wirdHizbIds.add(row.id);
    wirdSessionHizbKeys.add(whKey);
  }

  return {
    valid: true,
    payload: parsed as unknown as BackupPayload,
  };
}
