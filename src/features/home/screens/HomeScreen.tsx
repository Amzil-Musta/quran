import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BookMarked,
  BookOpen,
  Check,
  ChevronLeft,
  RotateCcw,
  Settings,
} from 'lucide-react-native';
import { AppText } from '../../../components/AppText';
import { Card } from '../../../components/Card';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { ProgressRing } from '../../../components/ProgressRing';
import { radii, spacing } from '../../../constants/theme';
import { useAppContext } from '../../../hooks/AppContext';
import { useTodayKey } from '../../../hooks/useTodayKey';
import type { MemorizationPosition } from '../../../types/common';
import { formatArabicDayMonth, formatArabicFullDate } from '../../../utils/date';
import { getPortionArabicLabel } from '../../../utils/mushaf';
import {
  completeMemorizationPortion,
  toggleMemorizationRecord,
} from '../../hifd/services/hifdService';
import {
  toggleComprehensiveRevision,
  toggleRevisionHizb,
} from '../../moraja3a/services/moraja3aService';
import { toggleWirdHizb } from '../../wird/services/wirdService';
import { getDailyProgress, type HomeDashboardData } from '../services/homeService';

type PendingConfirmAction =
  | { kind: 'hifd'; position: MemorizationPosition }
  | { kind: 'revisionHizb'; id: number; hizbNumber: number }
  | { kind: 'revisionComprehensive' }
  | { kind: 'wirdHizb'; hizbNumber: number };

export function HomeScreen() {
  const router = useRouter();
  const today = useTodayKey();
  const { palette, refreshKey, notifyDataChanged, showCompletionToast } = useAppContext();

  const [data, setData] = useState<HomeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingConfirmAction | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await getDailyProgress(today);
      setData(res);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [today]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const handleConfirmCompletion = async () => {
    if (!pendingAction || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (pendingAction.kind === 'hifd') {
        const { hizb, thumn, portion } = pendingAction.position;
        await completeMemorizationPortion({ date: today, hizb, thumn, portion });
      } else if (pendingAction.kind === 'revisionHizb') {
        await toggleRevisionHizb(pendingAction.id, true);
      } else if (pendingAction.kind === 'revisionComprehensive') {
        await toggleComprehensiveRevision(today, true);
      } else if (pendingAction.kind === 'wirdHizb') {
        await toggleWirdHizb(today, pendingAction.hizbNumber, true);
      }
      setPendingAction(null);
      notifyDataChanged();
      showCompletionToast();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleUndoHifd = async (recordId: number | null) => {
    if (!recordId || submittingRef.current) return;
    await toggleMemorizationRecord(recordId, false);
    notifyDataChanged();
  };

  const handlePressRevHizb = async (id: number, hizbNumber: number, completed: boolean) => {
    if (completed) {
      await toggleRevisionHizb(id, false);
      notifyDataChanged();
    } else {
      setPendingAction({ kind: 'revisionHizb', id, hizbNumber });
    }
  };

  const handlePressComprehensive = async (completed: boolean) => {
    if (completed) {
      await toggleComprehensiveRevision(today, false);
      notifyDataChanged();
    } else {
      setPendingAction({ kind: 'revisionComprehensive' });
    }
  };

  const handlePressWirdHizb = async (hizbNumber: number, completed: boolean) => {
    if (completed) {
      await toggleWirdHizb(today, hizbNumber, false);
      notifyDataChanged();
    } else {
      setPendingAction({ kind: 'wirdHizb', hizbNumber });
    }
  };

  const getConfirmMessage = (action: PendingConfirmAction | null): string => {
    if (!action) return '';
    switch (action.kind) {
      case 'hifd':
        return `هل تريد تسجيل إتمام الحفظ: الحزب ${action.position.hizb}، الثمن ${action.position.thumn}، ${getPortionArabicLabel(action.position.portion)} (${action.position.portion}/3) — الصفحة ${action.position.page}؟`;
      case 'revisionHizb':
        return `هل تريد تسجيل إتمام مراجعة الحزب ${action.hizbNumber}؟`;
      case 'revisionComprehensive':
        return 'هل تريد تسجيل إتمام المراجعة الأسبوعية الشاملة؟';
      case 'wirdHizb':
        return `هل تريد تسجيل إتمام قراءة الحزب ${action.hizbNumber} من ورد اليوم؟`;
    }
  };

  if (loading || !data) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
        </View>
      </SafeAreaView>
    );
  }

  const { hifd, revision, wird } = data;
  const todayHifd = hifd.todayAssignment;
  const displayPos = todayHifd.displayPosition;
  const thumnDoneCount = hifd.displayThumn.completedPortions.length;
  const thumnRatio = thumnDoneCount / 3;
  const weeklyRatio =
    hifd.weeklyProgress.targetPortions > 0
      ? Math.min(1, hifd.weeklyProgress.completedPortions / hifd.weeklyProgress.targetPortions)
      : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={palette.accent}
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <AppText size={22} weight="bold">
              MyQPT
            </AppText>
            <AppText size={13} tone="secondary">
              {formatArabicFullDate(today)}
            </AppText>
          </View>
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={10}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
            accessibilityLabel="الإعدادات"
          >
            <Settings size={20} color={palette.textPrimary} />
          </Pressable>
        </View>

        {/* Today's Memorization Position (pinned to today's task after completion) */}
        <Card style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroInfo}>
              <AppText size={12} tone="secondary" weight="medium">
                {todayHifd.isComplete ? 'مهمة حفظ اليوم (مكتملة)' : 'موضع حفظ اليوم'}
              </AppText>
              <AppText size={22} weight="bold" style={{ marginTop: 2 }}>
                الحزب {displayPos.hizb} · الثمن {displayPos.thumn}
              </AppText>
              <AppText size={14} tone="secondary">
                {getPortionArabicLabel(displayPos.portion)} ({displayPos.portion}/3) · الصفحة {displayPos.page}
              </AppText>
            </View>

            <ProgressRing
              size={72}
              strokeWidth={6}
              progress={thumnRatio}
              color={thumnRatio >= 1 ? palette.accent : palette.partial}
            >
              <AppText size={15} weight="bold" align="center">
                {thumnDoneCount}/3
              </AppText>
            </ProgressRing>
          </View>

          <View style={styles.heroFooter}>
            <View style={styles.overallBarWrap}>
              <View
                style={[styles.progressTrack, { backgroundColor: palette.surfaceSecondary }]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: palette.accent,
                      width: `${Math.min(100, hifd.overallProgress.percentage)}%`,
                    },
                  ]}
                />
              </View>
              <AppText size={12} tone="tertiary" style={{ marginTop: 4 }}>
                {hifd.overallProgress.completedThumns} / {hifd.overallProgress.totalThumns} ثمن ({hifd.overallProgress.percentage}%)
              </AppText>
            </View>
          </View>
        </Card>

        {/* Today's Activities */}
        <AppText size={15} weight="semiBold" style={styles.sectionTitle}>
          أعمال اليوم
        </AppText>

        {/* 1. Hifd (Today ONLY) */}
        <Card style={styles.activityCard}>
          <View style={styles.activityHeader}>
            <Pressable style={styles.activityTitleRow} onPress={() => router.push('/(tabs)/hifd')}>
              <View style={[styles.badgeIcon, { backgroundColor: palette.accentMuted }]}>
                <BookMarked size={18} color={palette.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText size={15} weight="semiBold">
                  الحفظ
                </AppText>
                <AppText size={12} tone="secondary">
                  {todayHifd.items.length > 0
                    ? `حزب ${displayPos.hizb} • ثمن ${displayPos.thumn} • جزء ${displayPos.portion}/3 • ص ${displayPos.page}`
                    : hifd.khatmCompleted
                      ? 'اكتمل حفظ المصحف الكريم'
                      : 'لا توجد مهمة اليوم'}
                </AppText>
              </View>
            </Pressable>
            <StatusPill
              status={todayHifd.status}
              label={
                todayHifd.status === 'complete'
                  ? 'مكتمل'
                  : todayHifd.status === 'partial'
                    ? `${todayHifd.completedCount}/${todayHifd.dailyTarget}`
                    : 'قيد الانتظار'
              }
            />
          </View>

          {todayHifd.items.length > 0 && (
            <View style={styles.taskStack}>
              {todayHifd.items.map((item) => {
                const p = item.position;
                if (item.completed) {
                  return (
                    <Pressable
                      key={`done-${p.hizb}-${p.thumn}-${p.portion}`}
                      onPress={() => handleUndoHifd(item.recordId)}
                      style={[
                        styles.quickAction,
                        {
                          backgroundColor: palette.accentMuted,
                          borderColor: palette.accentBorder,
                          borderWidth: 1,
                        },
                      ]}
                    >
                      <Check size={16} color={palette.accent} />
                      <AppText size={13} weight="semiBold" tone="accent">
                        تم إنجاز الجزء {p.portion}/3 من الثمن {p.thumn} (تراجع)
                      </AppText>
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={`pending-${p.hizb}-${p.thumn}-${p.portion}`}
                    onPress={() => setPendingAction({ kind: 'hifd', position: p })}
                    style={[
                      styles.quickAction,
                      {
                        backgroundColor: palette.accent,
                      },
                    ]}
                  >
                    <Check size={16} color={palette.textOnAccent} />
                    <AppText size={13} weight="semiBold" tone="onAccent">
                      إتمام الجزء {p.portion}/3 من الثمن {p.thumn}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        {/* 2. Moraja3a (Today ONLY) */}
        <Card style={styles.activityCard}>
          <View style={styles.activityHeader}>
            <Pressable
              style={styles.activityTitleRow}
              onPress={() => router.push('/(tabs)/moraja3a')}
            >
              <View style={[styles.badgeIcon, { backgroundColor: palette.comprehensiveMuted }]}>
                <RotateCcw size={18} color={palette.comprehensiveBadge} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText size={15} weight="semiBold">
                  المراجعة
                </AppText>
                <AppText size={12} tone="secondary">
                  {revision.sessionType === 'comprehensive'
                    ? 'المراجعة الأسبوعية الشاملة'
                    : revision.hizbs.length > 0
                      ? revision.hizbs.map((h) => `حزب ${h.hizbNumber}`).join(' · ')
                      : 'لا توجد أحزاب محفوظة بالكامل'}
                </AppText>
              </View>
            </Pressable>
            <StatusPill
              status={revision.status}
              label={
                revision.status === 'complete'
                  ? 'مكتمل'
                  : revision.status === 'partial'
                    ? 'جزئي'
                    : 'قيد الانتظار'
              }
            />
          </View>

          {revision.sessionType === 'comprehensive' ? (
            <Pressable
              onPress={() => handlePressComprehensive(revision.completed)}
              style={[
                styles.quickAction,
                {
                  marginTop: spacing.md,
                  backgroundColor: revision.completed
                    ? palette.accentMuted
                    : palette.accent,
                  borderColor: revision.completed ? palette.accentBorder : 'transparent',
                  borderWidth: revision.completed ? 1 : 0,
                },
              ]}
            >
              <Check
                size={16}
                color={revision.completed ? palette.accent : palette.textOnAccent}
              />
              <AppText
                size={13}
                weight="semiBold"
                tone={revision.completed ? 'accent' : 'onAccent'}
              >
                {revision.completed ? 'تمت المراجعة الشاملة (تراجع)' : 'إتمام المراجعة الشاملة'}
              </AppText>
            </Pressable>
          ) : (
            revision.hizbs.length > 0 && (
              <View style={styles.chipRow}>
                {revision.hizbs.map((h) => (
                  <Pressable
                    key={h.id}
                    onPress={() => handlePressRevHizb(h.id, h.hizbNumber, h.completed)}
                    style={[
                      styles.chipBtn,
                      {
                        backgroundColor: h.completed
                          ? palette.accentMuted
                          : palette.surfaceSecondary,
                        borderColor: h.completed ? palette.accentBorder : palette.border,
                      },
                    ]}
                  >
                    <Check
                      size={14}
                      color={h.completed ? palette.accent : palette.textTertiary}
                    />
                    <AppText
                      size={13}
                      weight="medium"
                      tone={h.completed ? 'accent' : 'primary'}
                    >
                      الحزب {h.hizbNumber}
                    </AppText>
                  </Pressable>
                ))}
              </View>
            )
          )}
        </Card>

        {/* 3. Wird (Today ONLY) */}
        <Card style={styles.activityCard}>
          <View style={styles.activityHeader}>
            <Pressable style={styles.activityTitleRow} onPress={() => router.push('/(tabs)/wird')}>
              <View style={[styles.badgeIcon, { backgroundColor: palette.partialMuted }]}>
                <BookOpen size={18} color={palette.partial} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText size={15} weight="semiBold">
                  الورد اليومي
                </AppText>
                <AppText size={12} tone="secondary">
                  {wird.hizbs.map((h) => `حزب ${h.hizbNumber}`).join(' · ')}
                </AppText>
              </View>
            </Pressable>
            <StatusPill
              status={wird.status}
              label={
                wird.status === 'complete'
                  ? 'مكتمل'
                  : wird.status === 'partial'
                    ? `${wird.completedCount}/${wird.hizbs.length}`
                    : 'قيد الانتظار'
              }
            />
          </View>

          <View style={styles.chipRow}>
            {wird.hizbs.map((h) => (
              <Pressable
                key={h.hizbNumber}
                onPress={() => handlePressWirdHizb(h.hizbNumber, h.completed)}
                style={[
                  styles.chipBtn,
                  {
                    backgroundColor: h.completed
                      ? palette.accentMuted
                      : palette.surfaceSecondary,
                    borderColor: h.completed ? palette.accentBorder : palette.border,
                  },
                ]}
              >
                <Check
                  size={14}
                  color={h.completed ? palette.accent : palette.textTertiary}
                />
                <AppText
                  size={13}
                  weight="medium"
                  tone={h.completed ? 'accent' : 'primary'}
                >
                  الحزب {h.hizbNumber}
                </AppText>
              </Pressable>
            ))}
          </View>
        </Card>

        {/* Weekly Overview */}
        <AppText size={15} weight="semiBold" style={styles.sectionTitle}>
          ملخص الأسبوع
        </AppText>

        <Card>
          <View style={styles.weekHeader}>
            <AppText size={12} tone="secondary">
              {formatArabicDayMonth(hifd.weeklyProgress.weekStart)} –{' '}
              {formatArabicDayMonth(hifd.weeklyProgress.weekEnd)}
            </AppText>
            <Pressable
              onPress={() => router.push('/(tabs)/hifd')}
              style={styles.detailLink}
            >
              <AppText size={12} tone="accent" weight="medium">
                التفاصيل
              </AppText>
              <ChevronLeft size={14} color={palette.accent} />
            </Pressable>
          </View>

          <View style={styles.statsGrid}>
            <View style={[styles.statBox, { backgroundColor: palette.surfaceSecondary }]}>
              <ProgressRing size={46} strokeWidth={4} progress={weeklyRatio}>
                <AppText size={11} weight="bold" align="center">
                  {hifd.weeklyProgress.completedPortions}/{hifd.weeklyProgress.targetPortions}
                </AppText>
              </ProgressRing>
              <AppText size={12} tone="secondary" align="center" style={{ marginTop: 6 }}>
                أجزاء الحفظ
              </AppText>
            </View>

            <View style={[styles.statBox, { backgroundColor: palette.surfaceSecondary }]}>
              <ProgressRing
                size={46}
                strokeWidth={4}
                progress={data.weeklyRevisionSessionsCompleted / data.weeklyRevisionDaysTotal}
                color={palette.comprehensiveBadge}
              >
                <AppText size={11} weight="bold" align="center">
                  {data.weeklyRevisionSessionsCompleted}/{data.weeklyRevisionDaysTotal}
                </AppText>
              </ProgressRing>
              <AppText size={12} tone="secondary" align="center" style={{ marginTop: 6 }}>
                جلسات المراجعة
              </AppText>
            </View>

            <View style={[styles.statBox, { backgroundColor: palette.surfaceSecondary }]}>
              <ProgressRing
                size={46}
                strokeWidth={4}
                progress={hifd.weeklyProgress.sundayComprehensiveDone ? 1 : 0}
                color={palette.accent}
              >
                <Check
                  size={18}
                  color={
                    hifd.weeklyProgress.sundayComprehensiveDone
                      ? palette.accent
                      : palette.textTertiary
                  }
                />
              </ProgressRing>
              <AppText size={12} tone="secondary" align="center" style={{ marginTop: 6 }}>
                شاملة الأحد
              </AppText>
            </View>
          </View>
        </Card>
      </ScrollView>

      <ConfirmModal
        visible={pendingAction !== null}
        title="هل أنت متأكد؟"
        message={getConfirmMessage(pendingAction)}
        confirmLabel="تأكيد"
        cancelLabel="إلغاء"
        confirmDisabled={submitting}
        onCancel={() => !submitting && setPendingAction(null)}
        onConfirm={handleConfirmCompletion}
      />
    </SafeAreaView>
  );
}

function StatusPill({
  status,
  label,
}: {
  status: 'none' | 'partial' | 'complete';
  label: string;
}) {
  const { palette } = useAppContext();
  const bg =
    status === 'complete'
      ? palette.accentMuted
      : status === 'partial'
        ? palette.partialMuted
        : palette.surfaceSecondary;
  const tone =
    status === 'complete' ? 'accent' : status === 'partial' ? 'partial' : 'tertiary';

  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <AppText size={11} weight="medium" tone={tone}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: {
    padding: spacing.lg,
    paddingBottom: 112,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  headerText: {
    flex: 1,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    marginBottom: spacing.xl,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  heroInfo: {
    flex: 1,
  },
  heroFooter: {
    marginTop: spacing.lg,
  },
  overallBarWrap: {
    width: '100%',
  },
  progressTrack: {
    height: 6,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  sectionTitle: {
    marginBottom: spacing.md,
  },
  activityCard: {
    marginBottom: spacing.md,
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: spacing.md,
  },
  badgeIcon: {
    width: 38,
    height: 38,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  taskStack: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  quickAction: {
    height: 40,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  chipBtn: {
    flex: 1,
    height: 38,
    borderRadius: radii.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  detailLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  statBox: {
    flex: 1,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
  },
});
