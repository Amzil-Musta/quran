import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  APP_IDENTIFIER,
  CURRENT_BACKUP_VERSION,
} from '../constants/quran';
import { getDatabase, getSchemaVersion } from '../database/client';
import { runInTransaction } from '../database/transaction';
import { seedInitialState } from '../database/migrations';
import { getAllMemorizationRecords } from '../database/repositories/memorizationRepository';
import {
  getAllRevisionHizbs,
  getAllRevisionSessions,
} from '../database/repositories/revisionRepository';
import { getSettings } from '../database/repositories/settingsRepository';
import {
  getAllWirdHizbs,
  getAllWirdSessions,
} from '../database/repositories/wirdRepository';
import type { BackupPayload } from '../types/common';
import { getTodayIsoDate } from '../utils/date';
import { validateBackupJson } from './backupValidation';

export async function buildBackupPayload(): Promise<BackupPayload> {
  const db = await getDatabase();
  const [
    settings,
    memorizationRecords,
    revisionSessions,
    revisionHizbs,
    wirdSessions,
    wirdHizbs,
  ] = await Promise.all([
    getSettings(db),
    getAllMemorizationRecords(db),
    getAllRevisionSessions(db),
    getAllRevisionHizbs(db),
    getAllWirdSessions(db),
    getAllWirdHizbs(db),
  ]);

  return {
    app: APP_IDENTIFIER,
    backupVersion: CURRENT_BACKUP_VERSION,
    schemaVersion: getSchemaVersion(),
    createdAt: new Date().toISOString(),
    settings,
    memorizationRecords,
    revisionSessions,
    revisionHizbs,
    wirdSessions,
    wirdHizbs,
  };
}

export async function exportDatabaseToJson(): Promise<{ uri: string; shared: boolean }> {
  const payload = await buildBackupPayload();
  const json = JSON.stringify(payload, null, 2);
  const filename = `myqpt-backup-${getTodayIsoDate()}.json`;
  const file = new File(Paths.cache, filename);
  file.create({ intermediates: true, overwrite: true });
  await file.write(json);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'تصدير نسخة احتياطية',
      UTI: 'public.json',
    });
  }
  return { uri: file.uri, shared: canShare };
}

export interface PickedBackupResult {
  canceled: boolean;
  error?: string;
  payload?: BackupPayload;
}

export async function pickAndValidateBackup(): Promise<PickedBackupResult> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets?.[0]) {
    return { canceled: true };
  }

  const asset = result.assets[0];
  try {
    const file = new File(asset.uri);
    const raw = await file.text();
    const validation = validateBackupJson(raw);
    if (!validation.valid || !validation.payload) {
      return { canceled: false, error: validation.error ?? 'ملف غير صالح.' };
    }
    return { canceled: false, payload: validation.payload };
  } catch {
    return { canceled: false, error: 'تعذّر قراءة ملف النسخة الاحتياطية.' };
  }
}

/**
 * Replaces the entire local database atomically inside one SQLite transaction.
 * If any error occurs, SQLite rolls back completely so no partial import can happen.
 */
export async function importDatabaseFromJson(rawJsonOrPayload: string | BackupPayload): Promise<void> {
  const payload =
    typeof rawJsonOrPayload === 'string'
      ? (() => {
          const check = validateBackupJson(rawJsonOrPayload);
          if (!check.valid || !check.payload) {
            throw new Error(check.error ?? 'النسخة الاحتياطية غير صالحة.');
          }
          return check.payload;
        })()
      : rawJsonOrPayload;

  const db = await getDatabase();
  const s = payload.settings;

  await runInTransaction(db, async () => {
    await db.execAsync('DELETE FROM wird_hizbs;');
    await db.execAsync('DELETE FROM wird_sessions;');
    await db.execAsync('DELETE FROM revision_hizbs;');
    await db.execAsync('DELETE FROM revision_sessions;');
    await db.execAsync('DELETE FROM memorization_records;');
    await db.execAsync('DELETE FROM settings;');

    await db.runAsync(
      `INSERT INTO settings (
        id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
        weekly_thumn_target, portions_per_thumn, daily_portions_target,
        comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
        notifications_enabled, first_reminder_time, second_reminder_time,
        language, theme, created_at, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.baseline_memorized_hizbs,
        s.current_hizb,
        s.current_thumn,
        s.current_portion,
        s.weekly_thumn_target,
        s.portions_per_thumn,
        s.daily_portions_target,
        s.comprehensive_revision_day,
        s.revision_hizbs_per_day,
        s.wird_hizbs_per_day,
        s.notifications_enabled ?? 1,
        s.first_reminder_time ?? '22:00',
        s.second_reminder_time ?? '23:00',
        s.language,
        s.theme,
        s.created_at,
        s.updated_at,
      ],
    );

    for (const r of payload.memorizationRecords) {
      await db.runAsync(
        `INSERT INTO memorization_records (
          id, date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          r.id,
          r.date,
          r.hizb_number,
          r.thumn_number,
          r.portion_number,
          r.completed,
          r.is_initial,
          r.created_at,
          r.updated_at,
        ],
      );
    }

    for (const r of payload.revisionSessions) {
      await db.runAsync(
        `INSERT INTO revision_sessions (
          id, date, session_type, completed, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [r.id, r.date, r.session_type, r.completed, r.created_at, r.updated_at],
      );
    }

    for (const r of payload.revisionHizbs) {
      await db.runAsync(
        `INSERT INTO revision_hizbs (
          id, revision_session_id, hizb_number, sort_order, completed
        ) VALUES (?, ?, ?, ?, ?)`,
        [r.id, r.revision_session_id, r.hizb_number, r.sort_order, r.completed],
      );
    }

    for (const r of payload.wirdSessions) {
      await db.runAsync(
        `INSERT INTO wird_sessions (
          id, date, month_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?)`,
        [r.id, r.date, r.month_key, r.created_at, r.updated_at],
      );
    }

    for (const r of payload.wirdHizbs) {
      await db.runAsync(
        `INSERT INTO wird_hizbs (
          id, wird_session_id, hizb_number, sort_order, completed
        ) VALUES (?, ?, ?, ?, ?)`,
        [r.id, r.wird_session_id, r.hizb_number, r.sort_order, r.completed],
      );
    }
  });
}

/**
 * Resets all user tracking data inside one transaction and restores the initial seed state.
 */
export async function resetAllApplicationData(): Promise<void> {
  const db = await getDatabase();
  await runInTransaction(db, async () => {
    await db.execAsync('DELETE FROM wird_hizbs;');
    await db.execAsync('DELETE FROM wird_sessions;');
    await db.execAsync('DELETE FROM revision_hizbs;');
    await db.execAsync('DELETE FROM revision_sessions;');
    await db.execAsync('DELETE FROM memorization_records;');
    await db.execAsync('DELETE FROM settings;');
    await seedInitialState(db);
  });
}
