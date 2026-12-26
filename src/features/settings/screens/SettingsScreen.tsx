import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  Download,
  Minus,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react-native';
import { AppText } from '../../../components/AppText';
import { Card } from '../../../components/Card';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { StepperRow } from '../../../components/StepperRow';
import { PORTIONS_PER_THUMN, THUMNS_PER_HIZB, TOTAL_HIZBS } from '../../../constants/quran';
import { radii, spacing } from '../../../constants/theme';
import { getDatabase } from '../../../database/client';
import {
  getSettings,
  updateCurrentPosition,
  updatePreferences,
} from '../../../database/repositories/settingsRepository';
import { useAppContext } from '../../../hooks/AppContext';
import {
  exportDatabaseToJson,
  importDatabaseFromJson,
  pickAndValidateBackup,
  resetAllApplicationData,
} from '../../../services/backupService';
import {
  formatReminderTime,
  parseReminderTime,
} from '../../../services/notificationLogic';
import {
  getNotificationPermissionState,
  requestNotificationPermission,
  syncDailyReminderSchedule,
  type NotificationPermissionState,
} from '../../../services/notificationService';
import type { BackupPayload, PortionNumber, SettingsRecord } from '../../../types/common';
import { calculateMushafPage } from '../../../utils/mushaf';
import {
  applyBaselineChange,
  previewBaselineChange,
} from '../../hifd/services/hifdService';
import type { BaselineChangePreview } from '../../hifd/types';

export function SettingsScreen() {
  const router = useRouter();
  const { palette, theme, setTheme, refreshKey, notifyDataChanged } = useAppContext();

  const [settings, setSettings] = useState<SettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [permState, setPermState] = useState<NotificationPermissionState>('undetermined');

  // Position draft
  const [posHizb, setPosHizb] = useState(7);
  const [posThumn, setPosThumn] = useState(1);
  const [posPortion, setPosPortion] = useState<PortionNumber>(3);

  // Baseline guarded change
  const [baselineDraft, setBaselineDraft] = useState(6);
  const [baselinePreview, setBaselinePreview] = useState<BaselineChangePreview | null>(null);
  const [decreaseAck, setDecreaseAck] = useState(false);

  // Backup import / reset modals
  const [pendingImport, setPendingImport] = useState<BackupPayload | null>(null);
  const [resetVisible, setResetVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const db = await getDatabase();
      const [s, perm] = await Promise.all([
        getSettings(db),
        getNotificationPermissionState(),
      ]);
      setSettings(s);
      setPermState(perm);
      setPosHizb(s.current_hizb);
      setPosThumn(s.current_thumn);
      setPosPortion(s.current_portion);
      setBaselineDraft(s.baseline_memorized_hizbs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const handleSavePosition = async () => {
    try {
      const db = await getDatabase();
      await updateCurrentPosition(db, {
        hizb: posHizb,
        thumn: posThumn,
        portion: posPortion,
      });
      notifyDataChanged();
      Alert.alert('تم الحفظ', 'تم تحديث موضع الحفظ الحالي دون تعديل السجلات السابقة.');
    } catch {
      Alert.alert('خطأ', 'تعذّر حفظ موضع الحفظ الحالي.');
    }
  };

  const handleRequestBaselineChange = async () => {
    if (!settings || baselineDraft === settings.baseline_memorized_hizbs) return;
    try {
      const preview = await previewBaselineChange(baselineDraft);
      setDecreaseAck(false);
      setBaselinePreview(preview);
    } catch {
      Alert.alert('خطأ', 'تعذّر حساب معاينة تغيير الأساس.');
    }
  };

  const handleConfirmBaselineChange = async () => {
    if (!baselinePreview) return;
    try {
      await applyBaselineChange(baselinePreview.nextBaseline, true);
      setBaselinePreview(null);
      setDecreaseAck(false);
      notifyDataChanged();
    } catch {
      Alert.alert('خطأ', 'تعذّر تحديث الأحزاب الأساسية. لم تتغير بياناتك.');
    }
  };

  const handlePrefChange = async (
    patch: Parameters<typeof updatePreferences>[1],
  ) => {
    try {
      const db = await getDatabase();
      await updatePreferences(db, patch);
      notifyDataChanged();
    } catch {
      Alert.alert('خطأ', 'تعذّر حفظ الإعداد.');
    }
  };

  const handleToggleNotifications = async (enabled: boolean) => {
    if (!enabled) {
      await handlePrefChange({ notifications_enabled: 0 });
      await syncDailyReminderSchedule();
      return;
    }
    const perm = await requestNotificationPermission();
    setPermState(perm);
    if (perm !== 'granted') {
      await handlePrefChange({ notifications_enabled: 0 });
      await syncDailyReminderSchedule();
      Alert.alert(
        'إذن الإشعارات مرفوض',
        'لم يتم منح إذن الإشعارات. يمكنك تفعيل الإشعارات لتطبيق MyQPT من إعدادات النظام على جهازك.',
      );
      return;
    }
    await handlePrefChange({ notifications_enabled: 1 });
    await syncDailyReminderSchedule();
  };

  const handleStepReminderTime = async (deltaMinutes: number) => {
    if (!settings) return;
    const { hour, minute } = parseReminderTime(settings.first_reminder_time);
    const total = ((hour * 60 + minute + deltaMinutes) % 1440 + 1440) % 1440;
    const nextTime = formatReminderTime(Math.floor(total / 60), total % 60);
    await handlePrefChange({ first_reminder_time: nextTime });
    await syncDailyReminderSchedule();
  };

  const handleExport = async () => {
    try {
      setBusy(true);
      await exportDatabaseToJson();
    } catch {
      Alert.alert('خطأ', 'تعذّر تصدير النسخة الاحتياطية.');
    } finally {
      setBusy(false);
    }
  };

  const handlePickImport = async () => {
    setBusy(true);
    try {
      const res = await pickAndValidateBackup();
      if (res.canceled) return;
      if (res.error || !res.payload) {
        Alert.alert('ملف غير صالح', res.error ?? 'تعذّر التحقق من النسخة الاحتياطية.');
        return;
      }
      setPendingImport(res.payload);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setBusy(true);
    try {
      await importDatabaseFromJson(pendingImport);
      setPendingImport(null);
      notifyDataChanged();
      await syncDailyReminderSchedule();
      Alert.alert('تم الاستعادة', 'تم استيراد النسخة الاحتياطية بنجاح.');
    } catch {
      Alert.alert('فشل الاستيراد', 'لم يتم تعديل بياناتك الحالية.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async () => {
    setBusy(true);
    try {
      await resetAllApplicationData();
      setResetVisible(false);
      notifyDataChanged();
      await syncDailyReminderSchedule();
      Alert.alert('تمت إعادة التعيين', 'تمت استعادة الحالة الافتراضية للتطبيق.');
    } catch {
      Alert.alert('خطأ', 'تعذّرت إعادة تعيين البيانات.');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !settings) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={10}
            style={[
              styles.backBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <ArrowRight size={20} color={palette.textPrimary} />
          </Pressable>
          <AppText size={20} weight="bold" style={{ flex: 1 }}>
            الإعدادات
          </AppText>
        </View>

        {/* Notifications (single daily recurring reminder) */}
        <AppText size={14} weight="semiBold" tone="secondary" style={styles.groupTitle}>
          التذكير اليومي
        </AppText>
        <Card style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
              <Bell size={18} color={palette.accent} />
              <View style={{ flex: 1 }}>
                <AppText size={14} weight="medium">
                  تفعيل التذكير اليومي
                </AppText>
                <AppText size={11} tone={permState === 'denied' ? 'danger' : 'tertiary'}>
                  {permState === 'granted'
                    ? 'إشعار واحد يومياً مع دعاء متجدد حسب اليوم (بدون إنترنت)'
                    : permState === 'denied'
                      ? 'إذن الإشعارات مرفوض من إعدادات النظام'
                      : 'سيُطلب إذن الإشعارات عند التفعيل'}
                </AppText>
              </View>
            </View>
            <Switch
              value={settings.notifications_enabled === 1 && permState === 'granted'}
              onValueChange={handleToggleNotifications}
              trackColor={{ false: palette.surfaceElevated, true: palette.accent }}
              thumbColor={palette.textPrimary}
            />
          </View>

          <View style={[styles.divider, { backgroundColor: palette.borderSubtle }]} />

          <TimeStepperRow
            label="وقت التذكير اليومي"
            value={settings.first_reminder_time}
            disabled={settings.notifications_enabled !== 1}
            onStep={handleStepReminderTime}
          />
        </Card>

        {/* Current Memorization Position */}
        <AppText size={14} weight="semiBold" tone="secondary" style={styles.groupTitle}>
          موضع الحفظ الحالي
        </AppText>
        <Card style={styles.card}>
          <AppText size={12} tone="tertiary" style={{ marginBottom: spacing.sm }}>
            تعديل المؤشر فقط (الصفحة {calculateMushafPage(posHizb, posThumn)}) دون تغيير السجل التاريخي.
          </AppText>
          <StepperRow label="الحزب" value={posHizb} min={1} max={TOTAL_HIZBS} onChange={setPosHizb} />
          <StepperRow label="الثمن" value={posThumn} min={1} max={THUMNS_PER_HIZB} onChange={setPosThumn} />
          <StepperRow
            label="الجزء"
            value={posPortion}
            min={1}
            max={PORTIONS_PER_THUMN}
            onChange={(v) => setPosPortion(v as PortionNumber)}
          />
          <Pressable
            onPress={handleSavePosition}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <AppText size={14} weight="semiBold" tone="onAccent">
              حفظ الموضع الحالي
            </AppText>
          </Pressable>
        </Card>

        {/* Baseline memorized Hizbs (guarded!) */}
        <AppText size={14} weight="semiBold" tone="secondary" style={styles.groupTitle}>
          الأحزاب المحفوظة مسبقاً (الأساس)
        </AppText>
        <Card style={styles.card}>
          <AppText size={12} tone="tertiary" style={{ marginBottom: spacing.sm }}>
            الأحزاب 1 إلى {settings.baseline_memorized_hizbs} معتمدة كمحفوظة مسبقاً لدورة المراجعة. لن يُحذف أي سجل حفظ أو تاريخ مراجعة عند تعديلها.
          </AppText>
          <StepperRow
            label="حتى الحزب"
            value={baselineDraft}
            min={0}
            max={TOTAL_HIZBS}
            onChange={setBaselineDraft}
          />
          <Pressable
            onPress={handleRequestBaselineChange}
            disabled={baselineDraft === settings.baseline_memorized_hizbs}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: palette.surfaceSecondary,
                borderColor: palette.border,
                opacity: baselineDraft === settings.baseline_memorized_hizbs ? 0.4 : 1,
              },
            ]}
          >
            <AppText size={14} weight="medium">
              مراجعة وتطبيق التغيير
            </AppText>
          </Pressable>
        </Card>

        {/* Schedules */}
        <AppText size={14} weight="semiBold" tone="secondary" style={styles.groupTitle}>
          الجداول والأهداف
        </AppText>
        <Card style={styles.card}>
          <StepperRow
            label="هدف الحفظ الأسبوعي (أثمان)"
            value={settings.weekly_thumn_target}
            min={1}
            max={14}
            onChange={(v) => handlePrefChange({ weekly_thumn_target: v })}
          />
          <StepperRow
            label="هدف الحفظ اليومي (أجزاء)"
            value={settings.daily_portions_target}
            min={1}
            max={PORTIONS_PER_THUMN}
            onChange={(v) => handlePrefChange({ daily_portions_target: v })}
          />
          <StepperRow
            label="أحزاب المراجعة اليومية"
            value={settings.revision_hizbs_per_day}
            min={1}
            max={6}
            onChange={(v) => handlePrefChange({ revision_hizbs_per_day: v })}
          />
          <StepperRow
            label="أحزاب الورد اليومي"
            value={settings.wird_hizbs_per_day}
            min={1}
            max={6}
            onChange={(v) => handlePrefChange({ wird_hizbs_per_day: v })}
          />
        </Card>

        {/* Appearance */}
        <AppText size={14} weight="semiBold" tone="secondary" style={styles.groupTitle}>
          المظهر
        </AppText>
        <Card style={styles.card}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <AppText size={14} weight="medium">
                الوضع الداكن
              </AppText>
              <AppText size={12} tone="tertiary">
                موصى به لراحة العين
              </AppText>
            </View>
            <Switch
              value={theme === 'dark'}
              onValueChange={(val) => setTheme(val ? 'dark' : 'light')}
              trackColor={{ false: palette.surfaceElevated, true: palette.accent }}
              thumbColor={palette.textPrimary}
            />
          </View>
        </Card>

        {/* Backup & Restore */}
        <AppText size={14} weight="semiBold" tone="secondary" style={styles.groupTitle}>
          النسخ الاحتياطي
        </AppText>
        <Card style={styles.card}>
          <Pressable
            onPress={handleExport}
            disabled={busy}
            style={[
              styles.actionRow,
              { backgroundColor: palette.surfaceSecondary, borderColor: palette.border },
            ]}
          >
            <Download size={18} color={palette.accent} />
            <AppText size={14} weight="medium" style={{ flex: 1 }}>
              تصدير نسخة احتياطية (JSON)
            </AppText>
          </Pressable>

          <Pressable
            onPress={handlePickImport}
            disabled={busy}
            style={[
              styles.actionRow,
              {
                backgroundColor: palette.surfaceSecondary,
                borderColor: palette.border,
                marginTop: spacing.sm,
              },
            ]}
          >
            <Upload size={18} color={palette.comprehensiveBadge} />
            <AppText size={14} weight="medium" style={{ flex: 1 }}>
              استيراد نسخة احتياطية
            </AppText>
          </Pressable>
        </Card>

        {/* Danger zone */}
        <Card>
          <Pressable
            onPress={() => setResetVisible(true)}
            style={[
              styles.actionRow,
              {
                backgroundColor: palette.dangerMuted,
                borderColor: palette.dangerBorder,
              },
            ]}
          >
            <Trash2 size={18} color={palette.danger} />
            <AppText size={14} weight="semiBold" tone="danger" style={{ flex: 1 }}>
              إعادة تعيين جميع البيانات
            </AppText>
          </Pressable>
        </Card>

        <View style={styles.footerBrand}>
          <AppText size={12} weight="semiBold" tone="secondary" align="center">
            MyQPT · v1.0.0
          </AppText>
          <AppText size={11} tone="tertiary" align="center">
            My Quran Progress Tracker
          </AppText>
        </View>
      </ScrollView>

      {/* Guarded Baseline Change Confirmation Modal */}
      <ConfirmModal
        visible={baselinePreview !== null}
        title={
          baselinePreview?.direction === 'decrease'
            ? 'تحذير: خفض الأحزاب الأساسية'
            : 'تأكيد زيادة الأحزاب الأساسية'
        }
        destructive={baselinePreview?.direction === 'decrease'}
        confirmDisabled={baselinePreview?.direction === 'decrease' && !decreaseAck}
        confirmLabel="تطبيق التغيير"
        onCancel={() => {
          setBaselinePreview(null);
          setDecreaseAck(false);
        }}
        onConfirm={handleConfirmBaselineChange}
      >
        {baselinePreview?.direction === 'increase' && (
          <View style={styles.previewBox}>
            <AppText size={13} tone="secondary">
              سيتم اعتماد الأحزاب من {baselinePreview.previousBaseline + 1} إلى{' '}
              {baselinePreview.nextBaseline} كمحفوظة بالكامل وإضافتها لدورة المراجعة القادمة.
            </AppText>
            <AppText size={12} tone="tertiary" style={{ marginTop: 6 }}>
              لن تتغير سجلات الحفظ أو تاريخ المراجعة السابق.
            </AppText>
            {baselinePreview.willAdvanceCurrentPosition && baselinePreview.nextPosition && (
              <AppText size={12} tone="accent" style={{ marginTop: 6 }}>
                سيُحدَّث الموضع الحالي تلقائياً إلى الحزب {baselinePreview.nextPosition.hizb} · الثمن 1 · الجزء 1/3.
              </AppText>
            )}
          </View>
        )}

        {baselinePreview?.direction === 'decrease' && (
          <View style={styles.previewBox}>
            <View style={[styles.warningBox, { backgroundColor: palette.dangerMuted, borderColor: palette.dangerBorder }]}>
              <AlertTriangle size={18} color={palette.danger} />
              <AppText size={12} tone="danger" style={{ flex: 1 }}>
                أحزاب خارجة من الأساس: {baselinePreview.removedFromBaseline.join('، ')}.
              </AppText>
            </View>
            <AppText size={13} tone="secondary" style={{ marginTop: spacing.sm }}>
              • لن يُحذف أي سجل من سجلات الحفظ.{'\n'}
              • لن تتغير جلسات المراجعة التاريخية المحفوظة.{'\n'}
              • الأحزاب التي ليست مكتملة بالكامل في سجلات الحفظ لن تظهر في الجلسات القادمة فقط.
            </AppText>
            {baselinePreview.stillMemorizedByRecords.length > 0 && (
              <AppText size={12} tone="accent" style={{ marginTop: 6 }}>
                ستبقى هذه الأحزاب محفوظة لاكتمال جميع أجزائها في السجلات:{' '}
                {baselinePreview.stillMemorizedByRecords.join('، ')}.
              </AppText>
            )}

            <Pressable
              onPress={() => setDecreaseAck((v) => !v)}
              style={[
                styles.ackRow,
                {
                  backgroundColor: palette.surfaceSecondary,
                  borderColor: decreaseAck ? palette.accentBorder : palette.border,
                },
              ]}
            >
              <View
                style={[
                  styles.ackBox,
                  {
                    backgroundColor: decreaseAck ? palette.accent : 'transparent',
                    borderColor: decreaseAck ? palette.accent : palette.emptyRing,
                  },
                ]}
              >
                {decreaseAck && <Check size={13} color={palette.textOnAccent} />}
              </View>
              <AppText size={12} weight="medium" style={{ flex: 1 }}>
                أفهم أن هذا يؤثر فقط على تعيينات المراجعة المستقبلية ولا يحذف السجلات السابقة.
              </AppText>
            </Pressable>
          </View>
        )}
      </ConfirmModal>

      {/* Import Backup Confirmation Modal */}
      <ConfirmModal
        visible={pendingImport !== null}
        title="استيراد نسخة احتياطية"
        message={
          pendingImport
            ? `سيتم استبدال جميع البيانات الحالية بمحتوى النسخة (${pendingImport.memorizationRecords.length} سجل حفظ، ${pendingImport.revisionSessions.length} جلسة مراجعة، ${pendingImport.wirdSessions.length} جلسة ورد). العملية تتم داخل معاملة واحدة آمنة.`
            : undefined
        }
        confirmLabel="استبدال واستيراد"
        onCancel={() => setPendingImport(null)}
        onConfirm={handleConfirmImport}
      />

      {/* Reset Confirmation Modal */}
      <ConfirmModal
        visible={resetVisible}
        title="إعادة تعيين البيانات"
        message="هل أنت متأكد من حذف جميع السجلات والعودة إلى الإعدادات الأولية (الأحزاب 1–6 محفوظة، الحزب 7 الثمن 1 الجزء 3/3 قيد الانتظار)؟"
        confirmLabel="حذف وإعادة التعيين"
        destructive
        onCancel={() => setResetVisible(false)}
        onConfirm={handleConfirmReset}
      />
    </SafeAreaView>
  );
}

function TimeStepperRow({
  label,
  value,
  disabled,
  onStep,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onStep: (deltaMinutes: number) => void;
}) {
  const { palette } = useAppContext();
  return (
    <View style={[styles.timeRow, { opacity: disabled ? 0.45 : 1 }]}>
      <AppText size={14} weight="medium" style={{ flex: 1, paddingEnd: spacing.md }}>
        {label}
      </AppText>
      <View style={styles.timeControls}>
        <Pressable
          disabled={disabled}
          onPress={() => onStep(-15)}
          hitSlop={6}
          style={[styles.stepBtn, { backgroundColor: palette.surfaceSecondary }]}
        >
          <Minus size={15} color={palette.textPrimary} />
        </Pressable>
        <View style={styles.timeValBox}>
          <AppText size={15} weight="semiBold" align="center">
            {value}
          </AppText>
        </View>
        <Pressable
          disabled={disabled}
          onPress={() => onStep(15)}
          hitSlop={6}
          style={[styles.stepBtn, { backgroundColor: palette.surfaceSecondary }]}
        >
          <Plus size={15} color={palette.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: spacing.lg, paddingBottom: 60 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupTitle: {
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
  },
  card: {
    marginBottom: spacing.lg,
  },
  divider: {
    height: 1,
    marginVertical: spacing.sm,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  timeControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeValBox: {
    minWidth: 58,
    alignItems: 'center',
  },
  primaryBtn: {
    marginTop: spacing.md,
    height: 42,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    marginTop: spacing.md,
    height: 42,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    height: 48,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  previewBox: {
    gap: 2,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  ackRow: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  ackBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerBrand: {
    alignItems: 'center',
    marginTop: spacing.xl,
    paddingBottom: spacing.md,
    gap: 2,
  },
});
