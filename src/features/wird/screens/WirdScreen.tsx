import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check } from 'lucide-react-native';
import { AppText } from '../../../components/AppText';
import { Card } from '../../../components/Card';
import { ConfirmModal } from '../../../components/ConfirmModal';
import {
  MonthCalendar,
  type CalendarDayVisual,
} from '../../../components/MonthCalendar';
import { ProgressRing } from '../../../components/ProgressRing';
import { radii, spacing } from '../../../constants/theme';
import { useAppContext } from '../../../hooks/AppContext';
import { useTodayKey } from '../../../hooks/useTodayKey';
import type { IsoDate, MonthKey } from '../../../types/common';
import {
  formatArabicMonthTitle,
  formatArabicShortDate,
  getMonthKey,
  shiftMonthKey,
} from '../../../utils/date';
import {
  getMonthlyWirdAssignment,
  getWirdMonthAssignments,
  toggleWirdHizb,
} from '../services/wirdService';
import type { WirdAssignment } from '../types';

interface PendingWirdConfirm {
  date: IsoDate;
  hizbNumber: number;
}

export function WirdScreen() {
  const today = useTodayKey();
  const { palette, refreshKey, notifyDataChanged, showCompletionToast } = useAppContext();

  const [todayWird, setTodayWird] = useState<WirdAssignment | null>(null);
  const [monthKey, setMonthKey] = useState<MonthKey>(() => getMonthKey(today));
  const [monthMap, setMonthMap] = useState<Map<IsoDate, WirdAssignment>>(new Map());
  const [selectedDate, setSelectedDate] = useState<IsoDate>(today);
  const [selectedWird, setSelectedWird] = useState<WirdAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<PendingWirdConfirm | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      // Ensure today's session is persisted once before parallel read-only queries
      const td = await getMonthlyWirdAssignment(today, { persistIfMissing: true });
      const [mMap, sel] = await Promise.all([
        getWirdMonthAssignments(monthKey),
        selectedDate === today
          ? Promise.resolve(td)
          : getMonthlyWirdAssignment(selectedDate, { persistIfMissing: false }),
      ]);
      setTodayWird(td);
      setMonthMap(mMap);
      setSelectedWird(sel);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [today, monthKey, selectedDate]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const dayVisuals = useMemo(() => {
    const map = new Map<IsoDate, CalendarDayVisual>();
    for (const [date, item] of monthMap.entries()) {
      const ratio = item.hizbs.length > 0 ? item.completedCount / item.hizbs.length : 0;
      map.set(date, { status: item.status, ratio });
    }
    return map;
  }, [monthMap]);

  const handlePressHizb = async (date: IsoDate, hizbNumber: number, current: boolean) => {
    if (current) {
      await toggleWirdHizb(date, hizbNumber, false);
      notifyDataChanged();
    } else {
      setPendingConfirm({ date, hizbNumber });
    }
  };

  const handleConfirmCompletion = async () => {
    if (!pendingConfirm || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await toggleWirdHizb(pendingConfirm.date, pendingConfirm.hizbNumber, true);
      setPendingConfirm(null);
      notifyDataChanged();
      showCompletionToast();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading || !todayWird) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
        </View>
      </SafeAreaView>
    );
  }

  const todayRatio =
    todayWird.hizbs.length > 0 ? todayWird.completedCount / todayWird.hizbs.length : 0;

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
        <View style={styles.header}>
          <AppText size={22} weight="bold">
            الورد اليومي
          </AppText>
          <AppText size={13} tone="secondary">
            خطة مستقلة تتجدد من الحزب 1 بداية كل شهر · {formatArabicMonthTitle(getMonthKey(today))}
          </AppText>
        </View>

        {/* Today's Wird ONLY */}
        <Card style={styles.section}>
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <AppText size={12} tone={todayWird.status === 'complete' ? 'accent' : 'secondary'}>
                {todayWird.status === 'complete' ? 'ورد اليوم · مكتمل' : 'ورد اليوم'}
              </AppText>
              <AppText size={18} weight="bold" style={{ marginTop: 2 }}>
                {todayWird.hizbs.map((h) => `الحزب ${h.hizbNumber}`).join(' و ')}
              </AppText>
              <AppText size={12} tone={todayWird.status === 'complete' ? 'accent' : 'tertiary'}>
                {todayWird.status === 'complete'
                  ? 'تم إنجاز ورد اليوم بحمد الله'
                  : todayWird.status === 'partial'
                    ? 'إنجاز جزئي — يمكنك إكمال الحزب المتبقي'
                    : 'لم تُسجَّل قراءة اليوم بعد'}
              </AppText>
            </View>
            <ProgressRing
              size={58}
              strokeWidth={5}
              progress={todayRatio}
              color={
                todayWird.status === 'complete'
                  ? palette.accent
                  : todayWird.status === 'partial'
                    ? palette.partial
                    : palette.emptyRing
              }
            >
              <AppText size={13} weight="bold" align="center">
                {todayWird.completedCount}/{todayWird.hizbs.length}
              </AppText>
            </ProgressRing>
          </View>

          <View style={styles.hizbList}>
            {todayWird.hizbs.map((h) => (
              <Pressable
                key={h.hizbNumber}
                onPress={() => handlePressHizb(today, h.hizbNumber, h.completed)}
                style={[
                  styles.hizbRow,
                  {
                    backgroundColor: h.completed
                      ? palette.accentMuted
                      : palette.surfaceSecondary,
                    borderColor: h.completed ? palette.accentBorder : palette.border,
                  },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <AppText size={15} weight="semiBold" tone={h.completed ? 'accent' : 'primary'}>
                    الحزب {h.hizbNumber}
                  </AppText>
                  <AppText size={12} tone="tertiary">
                    {h.completed ? 'تمت القراءة (اضغط للتراجع)' : 'اضغط لتحديد كمقروء'}
                  </AppText>
                </View>
                <View
                  style={[
                    styles.checkCircle,
                    {
                      backgroundColor: h.completed ? palette.accent : 'transparent',
                      borderColor: h.completed ? palette.accent : palette.emptyRing,
                    },
                  ]}
                >
                  {h.completed && <Check size={15} color={palette.textOnAccent} />}
                </View>
              </Pressable>
            ))}
          </View>
        </Card>

        {/* Independent Monthly Wird Calendar */}
        <AppText size={15} weight="semiBold" style={styles.subHeading}>
          تقويم الورد الشهري
        </AppText>
        <View style={styles.section}>
          <MonthCalendar
            monthKey={monthKey}
            selectedDate={selectedDate}
            today={today}
            dayVisuals={dayVisuals}
            onSelectDate={setSelectedDate}
            onPrevMonth={() => setMonthKey((m) => shiftMonthKey(m, -1))}
            onNextMonth={() => setMonthKey((m) => shiftMonthKey(m, 1))}
            legendComplete="مكتمل"
            legendPartial="حزب واحد"
            legendNone="لا يوجد"
          />
        </View>

        {/* Selected Date Detail */}
        {selectedWird && (
          <Card>
            <View style={styles.detailHeader}>
              <AppText size={14} weight="semiBold">
                {formatArabicShortDate(selectedDate)}
              </AppText>
              <AppText
                size={12}
                weight="medium"
                tone={
                  selectedWird.status === 'complete'
                    ? 'accent'
                    : selectedWird.status === 'partial'
                      ? 'partial'
                      : 'tertiary'
                }
              >
                {selectedWird.completedCount}/{selectedWird.hizbs.length}
              </AppText>
            </View>

            <View style={styles.hizbList}>
              {selectedWird.hizbs.map((h) => (
                <Pressable
                  key={h.hizbNumber}
                  onPress={() => handlePressHizb(selectedDate, h.hizbNumber, h.completed)}
                  style={[
                    styles.hizbRow,
                    {
                      backgroundColor: h.completed
                        ? palette.accentMuted
                        : palette.surfaceSecondary,
                      borderColor: h.completed ? palette.accentBorder : palette.border,
                    },
                  ]}
                >
                  <AppText size={14} weight="medium" style={{ flex: 1 }}>
                    الحزب {h.hizbNumber}
                  </AppText>
                  <View
                    style={[
                      styles.checkCircle,
                      {
                        backgroundColor: h.completed ? palette.accent : 'transparent',
                        borderColor: h.completed ? palette.accent : palette.emptyRing,
                      },
                    ]}
                  >
                    {h.completed && <Check size={14} color={palette.textOnAccent} />}
                  </View>
                </Pressable>
              ))}
            </View>
          </Card>
        )}
      </ScrollView>

      <ConfirmModal
        visible={pendingConfirm !== null}
        title="هل أنت متأكد؟"
        message={
          pendingConfirm
            ? `هل تريد تسجيل إتمام قراءة الحزب ${pendingConfirm.hizbNumber} ليوم ${formatArabicShortDate(pendingConfirm.date)}؟`
            : ''
        }
        confirmLabel="تأكيد"
        cancelLabel="إلغاء"
        confirmDisabled={submitting}
        onCancel={() => !submitting && setPendingConfirm(null)}
        onConfirm={handleConfirmCompletion}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { padding: spacing.lg, paddingBottom: 112 },
  header: { marginBottom: spacing.lg },
  section: { marginBottom: spacing.lg },
  subHeading: { marginBottom: spacing.sm + 2 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  hizbList: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  hizbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.md,
  },
  checkCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
