const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const DAILY_REMINDER_TITLE = 'MyQPT — لا تنسَ وردك اليومي';
export const DAILY_REMINDER_FOOTER = 'لا تنسَ وردك اليومي من القرآن الكريم 🌿';
export const DAILY_REMINDER_ID_PREFIX = 'myqpt-daily-weekday-';
export const LEGACY_REMINDER_ID_PREFIX = 'myqpt-reminder-';

/**
 * Seven general supplications indexed by JavaScript weekday (0 = Sunday .. 6 = Saturday).
 * These are general supplications, not claims of specific authenticated prophetic wording.
 */
export const WEEKDAY_DUAS: readonly string[] = [
  // 0: Sunday (الأحد)
  'اللهم أعنّي على حفظ كتابك، وثبّت القرآن في قلبي، ويسّر لي تلاوته ومراجعته.',
  // 1: Monday (الإثنين)
  'اللهم ثبّت القرآن في قلبي وأبعد عني نسيانه، وارزقني حسن المداومة عليه.',
  // 2: Tuesday (الثلاثاء)
  'اللهم يسّر لي حفظ القرآن وتلاوته ومراجعته، وبارك لي في وقتي وهمّتي.',
  // 3: Wednesday (الأربعاء)
  'اللهم اجعل القرآن ربيع قلبي ونور صدري، وأعنّي على تدبّره والمداومة على تلاوته.',
  // 4: Thursday (الخميس)
  'اللهم ارزقني الإخلاص والثبات في حفظ كتابك، واجعل سعيي فيه خالصاً لوجهك الكريم.',
  // 5: Friday (الجمعة)
  'اللهم افتح عليّ فهم كتابك والعمل به، وزيّن قلبي بتلاوته آناء الليل وأطراف النهار.',
  // 6: Saturday (السبت)
  'اللهم اجعل القرآن حجة لي لا عليّ، وأعنّي على إتقان حفظه ومراجعته.',
] as const;

export interface DailyReminderSettings {
  enabled: boolean;
  reminderTime: string; // HH:MM (24-hour local time, default 22:00)
}

export interface PlannedWeeklyReminder {
  /** Deterministic identifier: myqpt-daily-weekday-1 .. myqpt-daily-weekday-7 */
  id: string;
  /** Expo Notifications weekday: 1 = Sunday .. 7 = Saturday */
  expoWeekday: number;
  /** JS Date.getDay() weekday: 0 = Sunday .. 6 = Saturday */
  jsWeekday: number;
  hour: number;
  minute: number;
  title: string;
  body: string;
  dua: string;
}

export function isValidReminderTime(value: string): boolean {
  return TIME_RE.test(value);
}

export function parseReminderTime(value: string): { hour: number; minute: number } {
  const match = TIME_RE.exec(value);
  if (!match) {
    throw new Error(`Invalid reminder time: ${value}. Expected HH:MM (24-hour).`);
  }
  return {
    hour: Number(match[1]),
    minute: Number(match[2]),
  };
}

export function formatReminderTime(hour: number, minute: number): string {
  const h = ((hour % 24) + 24) % 24;
  const m = ((minute % 60) + 60) % 60;
  return `${h < 10 ? `0${h}` : h}:${m < 10 ? `0${m}` : m}`;
}

export function getDuaForJsWeekday(jsWeekday: number): string {
  const idx = ((Math.trunc(jsWeekday) % 7) + 7) % 7;
  return WEEKDAY_DUAS[idx];
}

export function buildDailyReminderBody(jsWeekday: number): string {
  return `${getDuaForJsWeekday(jsWeekday)}\n\n${DAILY_REMINDER_FOOTER}`;
}

export function isMyQPTNotificationId(identifier: string): boolean {
  return (
    identifier.startsWith(DAILY_REMINDER_ID_PREFIX) ||
    identifier.startsWith(LEGACY_REMINDER_ID_PREFIX)
  );
}

/**
 * Plans 7 recurring weekly local notifications — one for each weekday (1=Sunday..7=Saturday)
 * at the exact same local HH:MM time (default 22:00).
 *
 * Result:
 * - Exactly ONE notification fires every calendar day at the configured time.
 * - The dua rotates automatically by weekday even if the app is never opened.
 * - Returns [] when reminders are disabled or time is invalid.
 */
export function planDailyRecurringReminders(
  settings: DailyReminderSettings,
): PlannedWeeklyReminder[] {
  if (!settings.enabled || !isValidReminderTime(settings.reminderTime)) {
    return [];
  }

  const { hour, minute } = parseReminderTime(settings.reminderTime);
  const reminders: PlannedWeeklyReminder[] = [];

  for (let jsWeekday = 0; jsWeekday < 7; jsWeekday++) {
    const expoWeekday = jsWeekday + 1; // Expo: 1 = Sunday .. 7 = Saturday
    const dua = getDuaForJsWeekday(jsWeekday);
    reminders.push({
      id: `${DAILY_REMINDER_ID_PREFIX}${expoWeekday}`,
      expoWeekday,
      jsWeekday,
      hour,
      minute,
      title: DAILY_REMINDER_TITLE,
      body: buildDailyReminderBody(jsWeekday),
      dua,
    });
  }

  return reminders;
}
