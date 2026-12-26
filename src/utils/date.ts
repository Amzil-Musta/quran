import type { IsoDate, MonthKey } from '../types/common';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_RE = /^\d{4}-\d{2}$/;

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const;

/** Short labels ordered Monday (index 0) → Sunday (index 6) */
export const WEEKDAY_HEADERS_MON_TO_SUN = [
  'إث',
  'ثل',
  'أر',
  'خم',
  'جم',
  'سب',
  'أح',
] as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

/**
 * Formats a Date into local YYYY-MM-DD without UTC conversion.
 */
export function toLocalIsoDate(date: Date = new Date()): IsoDate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayIsoDate(): IsoDate {
  return toLocalIsoDate(new Date());
}

export function isValidIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string' || !ISO_DATE_RE.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return false;
  }
  const check = new Date(y, m - 1, d, 12, 0, 0);
  return (
    check.getFullYear() === y &&
    check.getMonth() === m - 1 &&
    check.getDate() === d
  );
}

export function isValidMonthKey(value: unknown): value is MonthKey {
  if (typeof value !== 'string' || !MONTH_KEY_RE.test(value)) {
    return false;
  }
  const [, m] = value.split('-').map(Number);
  return m >= 1 && m <= 12;
}

/**
 * Parses YYYY-MM-DD anchored at local noon to avoid DST edge shifts.
 */
export function parseLocalIsoDate(isoDate: IsoDate): Date {
  if (!isValidIsoDate(isoDate)) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function getIsoDateParts(isoDate: IsoDate): {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dayOfWeek: number; // 0=Sun..6=Sat
} {
  const dt = parseLocalIsoDate(isoDate);
  return {
    year: dt.getFullYear(),
    month: dt.getMonth() + 1,
    day: dt.getDate(),
    dayOfWeek: dt.getDay(),
  };
}

export function addDays(isoDate: IsoDate, days: number): IsoDate {
  const dt = parseLocalIsoDate(isoDate);
  dt.setDate(dt.getDate() + days);
  return toLocalIsoDate(dt);
}

export function getMonthKey(isoDate: IsoDate): MonthKey {
  return isoDate.slice(0, 7);
}

export function getDaysInMonth(monthKey: MonthKey): number {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Invalid month key: ${monthKey}`);
  }
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0, 12, 0, 0).getDate();
}

export function getMonthDates(monthKey: MonthKey): IsoDate[] {
  const count = getDaysInMonth(monthKey);
  const dates: IsoDate[] = [];
  for (let d = 1; d <= count; d++) {
    dates.push(`${monthKey}-${pad2(d)}`);
  }
  return dates;
}

export function shiftMonthKey(monthKey: MonthKey, deltaMonths: number): MonthKey {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Invalid month key: ${monthKey}`);
  }
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, m - 1 + deltaMonths, 1, 12, 0, 0);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}`;
}

/**
 * Returns 0 for Monday .. 6 for Sunday.
 */
export function getMondayBasedWeekday(isoDate: IsoDate): number {
  const { dayOfWeek } = getIsoDateParts(isoDate);
  return (dayOfWeek + 6) % 7;
}

/**
 * Returns the Monday..Sunday week bounds containing isoDate.
 */
export function getWeekBoundsMondayToSunday(isoDate: IsoDate): {
  weekStart: IsoDate;
  weekEnd: IsoDate;
  dates: IsoDate[];
} {
  const offsetFromMonday = getMondayBasedWeekday(isoDate);
  const weekStart = addDays(isoDate, -offsetFromMonday);
  const dates: IsoDate[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(addDays(weekStart, i));
  }
  return {
    weekStart,
    weekEnd: dates[6],
    dates,
  };
}

/**
 * Returns calendar grid weeks (rows of 7 items, null for padding cells)
 * aligned Monday (0) → Sunday (6).
 */
export function buildMonthGridMonToSun(monthKey: MonthKey): (IsoDate | null)[][] {
  const dates = getMonthDates(monthKey);
  const leadingNulls = getMondayBasedWeekday(dates[0]);
  const cells: (IsoDate | null)[] = Array(leadingNulls).fill(null);
  cells.push(...dates);
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  const rows: (IsoDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(cells.slice(i, i + 7));
  }
  return rows;
}

export function formatArabicMonthTitle(monthKey: MonthKey): string {
  if (!isValidMonthKey(monthKey)) {
    throw new Error(`Invalid month key: ${monthKey}`);
  }
  const [y, m] = monthKey.split('-').map(Number);
  return `${ARABIC_MONTHS[m - 1]} ${y}`;
}

export function formatArabicShortDate(isoDate: IsoDate): string {
  const { year, month, day } = getIsoDateParts(isoDate);
  return `${day} ${ARABIC_MONTHS[month - 1]} ${year}`;
}

export function formatArabicFullDate(isoDate: IsoDate): string {
  const { year, month, day, dayOfWeek } = getIsoDateParts(isoDate);
  return `${ARABIC_WEEKDAYS[dayOfWeek]}، ${day} ${ARABIC_MONTHS[month - 1]} ${year}`;
}

export function formatArabicDayMonth(isoDate: IsoDate): string {
  const { month, day } = getIsoDateParts(isoDate);
  return `${day} ${ARABIC_MONTHS[month - 1]}`;
}
