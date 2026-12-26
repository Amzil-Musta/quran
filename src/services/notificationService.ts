import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { getDatabase } from '../database/client';
import { getSettings } from '../database/repositories/settingsRepository';
import {
  isMyQPTNotificationId,
  planDailyRecurringReminders,
} from './notificationLogic';

const ANDROID_CHANNEL_ID = 'myqpt-daily-reminders';

let handlerConfigured = false;
let syncQueue: Promise<void> = Promise.resolve();

export type NotificationPermissionState = 'granted' | 'denied' | 'undetermined';

export function configureNotificationHandler(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Graceful no-op on unsupported environments
  }
}

export async function ensureAndroidNotificationChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
      name: 'تذكير MyQPT اليومي',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      enableVibrate: true,
      vibrationPattern: [0, 200, 150, 200],
    });
  } catch {
    // Non-fatal
  }
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  try {
    const perms = await Notifications.getPermissionsAsync();
    if (perms.granted) return 'granted';
    return perms.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'denied';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  try {
    await ensureAndroidNotificationChannel();
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return 'granted';
    const asked = await Notifications.requestPermissionsAsync();
    if (asked.granted) return 'granted';
    return asked.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'denied';
  }
}

/**
 * Cancels all scheduled MyQPT notifications (both current weekly-rotating
 * reminders and any legacy task-based reminders from earlier versions).
 */
export async function cancelAllMyQPTReminders(): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (isMyQPTNotificationId(item.identifier)) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } catch {
    // Graceful no-op
  }
}

/**
 * Schedules the simple recurring daily reminder (one notification per weekday at
 * the configured local HH:MM time, default 22:00) with zero task/SQLite tracking queries.
 *
 * - Always clears previous MyQPT schedules first to prevent duplicates.
 * - Survives app restarts and works offline even when the app is never opened that day.
 * - Never throws or crashes when permission is denied.
 */
export function syncDailyReminderSchedule(): Promise<void> {
  const task = async () => {
    try {
      await ensureAndroidNotificationChannel();
      await cancelAllMyQPTReminders();

      const db = await getDatabase();
      const settings = await getSettings(db);
      if (settings.notifications_enabled !== 1) {
        return;
      }

      const perm = await getNotificationPermissionState();
      if (perm !== 'granted') {
        return;
      }

      const planned = planDailyRecurringReminders({
        enabled: true,
        reminderTime: settings.first_reminder_time,
      });

      for (const note of planned) {
        await Notifications.scheduleNotificationAsync({
          identifier: note.id,
          content: {
            title: note.title,
            body: note.body,
            sound: 'default',
            data: { screen: '/(tabs)' },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: note.expoWeekday,
            hour: note.hour,
            minute: note.minute,
            ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
          },
        });
      }
    } catch {
      // Never crash app due to notification scheduling issues
    }
  };

  const next = syncQueue.then(task, task);
  syncQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}
