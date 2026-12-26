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
import { Calendar, Check, Plus, RotateCcw } from 'lucide-react-native';
import { AppText } from '../../../components/AppText';
import { Card } from '../../../components/Card';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { EmptyState } from '../../../components/EmptyState';
import {
  MonthCalendar,
  type CalendarDayVisual,
} from '../../../components/MonthCalendar';
import { ProgressRing } from '../../../components/ProgressRing';
import { StepperRow } from '../../../components/StepperRow';
import { PORTIONS_PER_THUMN, THUMNS_PER_HIZB, TOTAL_HIZBS } from '../../../constants/quran';
import { radii, spacing } from '../../../constants/theme';
import { useAppContext } from '../../../hooks/AppContext';
import { useTodayKey } from '../../../hooks/useTodayKey';
import type { IsoDate, MemorizationRecord, MonthKey, PortionNumber } from '../../../types/common';
import {
  formatArabicShortDate,
  getMonthKey,
  shiftMonthKey,
} from '../../../utils/date';
import { calculateMushafPage, getPortionArabicLabel } from '../../../utils/mushaf';
import {
  completeMemorizationPortion,
  getHifdDashboardData,
  getHifdDayDetail,
  getHifdMonthSummaries,
  savePastMemorizationRecord,
  toggleMemorizationRecord,
  type HifdDashboardData,
} from '../services/hifdService';
import type { HifdDaySummary } from '../types';

type PendingHifdConfirm =
  | { kind: 'todayPortion'; hizb: number; thumn: number; portion: PortionNumber; page: number }
  | { kind: 'historyComplete'; record: MemorizationRecord };

export function HifdScreen() {
  const today = useTodayKey();
  const { palette, refreshKey, notifyDataChanged, showCompletionToast } = useAppContext();

  const [data, setData] = useState<HifdDashboardData | null>(null);
  const [monthKey, setMonthKey] = useState<MonthKey>(() => getMonthKey(today));
  const [monthSummaries, setMonthSummaries] = useState<Map<IsoDate, HifdDaySummary>>(new Map());
  const [selectedDate, setSelectedDate] = useState<IsoDate>(today);
  const [selectedDetail, setSelectedDetail] = useState<HifdDaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Confirmation modal for marking completion
  const [pendingConfirm, setPendingConfirm] = useState<PendingHifdConfirm | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Add/edit record modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [draftHizb, setDraftHizb] = useState(7);
  const [draftThumn, setDraftThumn] = useState(1);
  const [draftPortion, setDraftPortion] = useState<PortionNumber>(3);

  const load = useCallback(async () => {
    try {
      const [dash, summaries, detail] = await Promise.all([
        getHifdDashboardData(today),
        getHifdMonthSummaries(monthKey),
        getHifdDayDetail(selectedDate),
      ]);
      setData(dash);
      setMonthSummaries(summaries);
      setSelectedDetail(detail);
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
    for (const [date, summary] of monthSummaries.entries()) {
      const ratio =
        summary.dailyTarget > 0
          ? Math.min(1, summary.completedCount / summary.dailyTarget)
          : 0;
      map.set(date, {
        status: summary.status,
        ratio,
      });
    }
    return map;
  }, [monthSummaries]);

  const handlePressPortion = async (portion: PortionNumber) => {
    if (!data) return;
    const pos = data.todayAssignment.displayPosition;
    const isCompleted = data.displayThumn.completedPortions.includes(portion);

    if (!isCompleted) {
      setPendingConfirm({
        kind: 'todayPortion',
        hizb: pos.hizb,
        thumn: pos.thumn,
        portion,
        page: pos.page,
      });
      return;
    }

    // Undo an already-completed non-baseline record
    const matching = data.displayThumnRecords.find(
      (r) =>
        r.hizb_number === pos.hizb &&
        r.thumn_number === pos.thumn &&
        r.portion_number === portion &&
        r.is_initial === 0 &&
        r.completed === 1,
    );
    if (matching) {
      await toggleMemorizationRecord(matching.id, false);
      notifyDataChanged();
    }
  };

  const handlePressHistoryRecord = async (record: MemorizationRecord) => {
    if (record.completed === 1) {
      await toggleMemorizationRecord(record.id, false);
      notifyDataChanged();
    } else {
      setPendingConfirm({ kind: 'historyComplete', record });
    }
  };

  const handleConfirmCompletion = async () => {
    if (!pendingConfirm || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (pendingConfirm.kind === 'todayPortion') {
        await completeMemorizationPortion({
          date: today,
          hizb: pendingConfirm.hizb,
          thumn: pendingConfirm.thumn,
          portion: pendingConfirm.portion,
        });
      } else {
        await toggleMemorizationRecord(pendingConfirm.record.id, true);
      }
      setPendingConfirm(null);
      notifyDataChanged();
      showCompletionToast();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const openAddRecordModal = () => {
    if (data) {
      const pos = data.todayAssignment.displayPosition;
      setDraftHizb(pos.hizb);
      setDraftThumn(pos.thumn);
      setDraftPortion(pos.portion);
    }
    setEditModalVisible(true);
  };

  const handleSavePastRecord = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await savePastMemorizationRecord({
        date: selectedDate,
        hizb: draftHizb,
        thumn: draftThumn,
        portion: draftPortion,
        completed: true,
      });
      setEditModalVisible(false);
      notifyDataChanged();
      showCompletionToast();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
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

  const todayHifd = data.todayAssignment;
  const pos = todayHifd.displayPosition;
  const thumnRatio = data.displayThumn.completedPortions.length / PORTIONS_PER_THUMN;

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
          <AppText size={22} weight="bold">
            الحفظ
          </AppText>
          <AppText size={13} tone="secondary">
            {data.overallProgress.completedThumns} من {data.overallProgress.totalThumns} ثمن مكتمل
          </AppText>
        </View>

        {/* Today's Assignment & 3 Portions (pinned to today after completion) */}
        <Card style={styles.section}>
          <View style={styles.posTop}>
            <View style={{ flex: 1 }}>
              <AppText size={12} tone={todayHifd.isComplete ? 'accent' : 'secondary'} weight="medium">
                {todayHifd.isComplete ? 'مهمة اليوم · مكتملة' : 'مهمة الحفظ لليوم'}
              </AppText>
              <AppText size={21} weight="bold" style={{ marginTop: 2 }}>
                الحزب {pos.hizb} · الثمن {pos.thumn}
              </AppText>
              <AppText size={13} tone="secondary">
                الصفحة {pos.page} في المصحف · {getPortionArabicLabel(pos.portion)} ({pos.portion}/3)
              </AppText>
            </View>
            <ProgressRing
              size={64}
              strokeWidth={5}
              progress={thumnRatio}
              color={thumnRatio >= 1 ? palette.accent : palette.partial}
            >
              <AppText size={14} weight="bold" align="center">
                {data.displayThumn.completedPortions.length}/3
              </AppText>
            </ProgressRing>
          </View>

          <View style={styles.portionsRow}>
            {([1, 2, 3] as PortionNumber[]).map((p) => {
              const done = data.displayThumn.completedPortions.includes(p);
              const isActive = !todayHifd.isComplete && !done && pos.portion === p;
              const isBaseline =
                done &&
                data.displayThumnRecords.some(
                  (r) =>
                    r.hizb_number === pos.hizb &&
                    r.thumn_number === pos.thumn &&
                    r.portion_number === p &&
                    r.is_initial === 1 &&
                    r.completed === 1,
                ) &&
                !data.displayThumnRecords.some(
                  (r) =>
                    r.hizb_number === pos.hizb &&
                    r.thumn_number === pos.thumn &&
                    r.portion_number === p &&
                    r.is_initial === 0 &&
                    r.completed === 1,
                );

              return (
                <Pressable
                  key={p}
                  onPress={() => !isBaseline && handlePressPortion(p)}
                  style={[
                    styles.portionBtn,
                    {
                      backgroundColor: done
                        ? palette.accentMuted
                        : isActive
                          ? palette.surfaceElevated
                          : palette.surfaceSecondary,
                      borderColor: done
                        ? palette.accentBorder
                        : isActive
                          ? palette.accent
                          : palette.border,
                    },
                  ]}
                >
                  <View style={styles.portionIconRow}>
                    {done && <Check size={14} color={palette.accent} />}
                    <AppText
                      size={13}
                      weight="semiBold"
                      tone={done ? 'accent' : isActive ? 'primary' : 'secondary'}
                    >
                      {p}/3
                    </AppText>
                  </View>
                  <AppText size={11} tone={done ? 'secondary' : 'tertiary'}>
                    {done ? (isBaseline ? 'مسبقاً' : 'مكتمل') : isActive ? 'مهمة اليوم' : 'متبقي'}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          {/* Today status + Weekly stats (no tomorrow preview!) */}
          <View style={[styles.metaRow, { borderTopColor: palette.borderSubtle }]}>
            <View style={{ flex: 1 }}>
              <AppText size={11} tone="tertiary">
                حالة اليوم
              </AppText>
              <AppText
                size={13}
                weight="medium"
                tone={todayHifd.isComplete ? 'accent' : 'secondary'}
              >
                {todayHifd.isComplete
                  ? 'تم إنجاز حفظ اليوم بحمد الله'
                  : `أنجزت ${todayHifd.completedCount} من ${todayHifd.dailyTarget} اليوم`}
              </AppText>
            </View>
            <View style={styles.weeklyPill}>
              <AppText size={11} tone="tertiary" align="left">
                الأسبوع
              </AppText>
              <AppText size={13} weight="semiBold" tone="accent" align="left">
                {data.weeklyProgress.completedPortions}/{data.weeklyProgress.targetPortions}
              </AppText>
            </View>
          </View>
        </Card>

        {/* Independent Hifd Calendar */}
        <AppText size={15} weight="semiBold" style={styles.subHeading}>
          تقويم الحفظ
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
            legendComplete="الهدف مكتمل"
            legendPartial="جزئي"
            legendNone="لا يوجد"
          />
        </View>

        {/* Selected Date Detail */}
        <Card style={styles.section}>
          <View style={styles.detailHeader}>
            <View>
              <AppText size={14} weight="semiBold">
                {formatArabicShortDate(selectedDate)}
              </AppText>
              <AppText size={12} tone="secondary">
                {selectedDetail?.completedCount ?? 0} مكتمل من {selectedDetail?.dailyTarget ?? 1}
              </AppText>
            </View>
            <Pressable
              onPress={openAddRecordModal}
              style={[
                styles.addBtn,
                { backgroundColor: palette.accentMuted, borderColor: palette.accentBorder },
              ]}
            >
              <Plus size={15} color={palette.accent} />
              <AppText size={12} weight="semiBold" tone="accent">
                إضافة / تعديل
              </AppText>
            </Pressable>
          </View>

          {!selectedDetail || selectedDetail.records.length === 0 ? (
            <EmptyState
              icon={<Calendar size={24} color={palette.textTertiary} />}
              title="لا توجد جلسات حفظ مسجلة في هذا اليوم"
              subtitle="اضغط على «إضافة / تعديل» لتسجيل جزء لهذا التاريخ"
            />
          ) : (
            <View style={styles.recordsList}>
              {selectedDetail.records.map((r) => {
                const page = calculateMushafPage(r.hizb_number, r.thumn_number);
                const done = r.completed === 1;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => handlePressHistoryRecord(r)}
                    style={[
                      styles.recordRow,
                      {
                        backgroundColor: palette.surfaceSecondary,
                        borderColor: done ? palette.accentBorder : palette.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText size={14} weight="medium">
                        الحزب {r.hizb_number} · الثمن {r.thumn_number} · الجزء {r.portion_number}/3
                      </AppText>
                      <AppText size={12} tone="tertiary">
                        الصفحة {page}
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.toggleCircle,
                        {
                          backgroundColor: done ? palette.accent : 'transparent',
                          borderColor: done ? palette.accent : palette.emptyRing,
                        },
                      ]}
                    >
                      {done ? (
                        <Check size={14} color={palette.textOnAccent} />
                      ) : (
                        <RotateCcw size={12} color={palette.textTertiary} />
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        {/* Recent Sessions */}
        {data.recentSessions.length > 0 && (
          <>
            <AppText size={15} weight="semiBold" style={styles.subHeading}>
              آخر جلسات الحفظ
            </AppText>
            <Card>
              <View style={styles.recordsList}>
                {data.recentSessions.slice(0, 6).map((r) => (
                  <View
                    key={r.id}
                    style={[styles.recentItem, { borderBottomColor: palette.borderSubtle }]}
                  >
                    <View style={{ flex: 1 }}>
                      <AppText size={13} weight="medium">
                        حزب {r.hizb_number} · ثمن {r.thumn_number} · جزء {r.portion_number}/3
                      </AppText>
                      <AppText size={11} tone="tertiary">
                        {r.date ? formatArabicShortDate(r.date) : 'أساس'} · ص{' '}
                        {calculateMushafPage(r.hizb_number, r.thumn_number)}
                      </AppText>
                    </View>
                    <AppText
                      size={11}
                      weight="medium"
                      tone={r.completed === 1 ? 'accent' : 'tertiary'}
                    >
                      {r.completed === 1 ? 'مكتمل' : 'غير مكتمل'}
                    </AppText>
                  </View>
                ))}
              </View>
            </Card>
          </>
        )}
      </ScrollView>

      {/* Completion Confirmation Modal */}
      <ConfirmModal
        visible={pendingConfirm !== null}
        title="هل أنت متأكد؟"
        message={
          pendingConfirm?.kind === 'todayPortion'
            ? `هل تريد تسجيل إتمام الحفظ: الحزب ${pendingConfirm.hizb}، الثمن ${pendingConfirm.thumn}، ${getPortionArabicLabel(pendingConfirm.portion)} (${pendingConfirm.portion}/3) — الصفحة ${pendingConfirm.page}؟`
            : pendingConfirm?.kind === 'historyComplete'
              ? `هل تريد تسجيل إتمام الحزب ${pendingConfirm.record.hizb_number}، الثمن ${pendingConfirm.record.thumn_number}، الجزء ${pendingConfirm.record.portion_number}/3؟`
              : ''
        }
        confirmLabel="تأكيد"
        cancelLabel="إلغاء"
        confirmDisabled={submitting}
        onCancel={() => !submitting && setPendingConfirm(null)}
        onConfirm={handleConfirmCompletion}
      />

      {/* Edit/Add Past Record Modal */}
      <ConfirmModal
        visible={editModalVisible}
        title="تسجيل جزء حفظ"
        message={`التاريخ: ${formatArabicShortDate(selectedDate)} · الصفحة ${calculateMushafPage(draftHizb, draftThumn)}`}
        confirmLabel="تأكيد"
        cancelLabel="إلغاء"
        confirmDisabled={submitting}
        onCancel={() => !submitting && setEditModalVisible(false)}
        onConfirm={handleSavePastRecord}
      >
        <StepperRow
          label="الحزب"
          value={draftHizb}
          min={1}
          max={TOTAL_HIZBS}
          onChange={setDraftHizb}
        />
        <StepperRow
          label="الثمن"
          value={draftThumn}
          min={1}
          max={THUMNS_PER_HIZB}
          onChange={setDraftThumn}
        />
        <StepperRow
          label="الجزء"
          value={draftPortion}
          min={1}
          max={PORTIONS_PER_THUMN}
          onChange={(v) => setDraftPortion(v as PortionNumber)}
        />
      </ConfirmModal>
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
  posTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  portionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  portionBtn: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  portionIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    gap: spacing.md,
  },
  weeklyPill: {
    alignItems: 'flex-end',
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  recordsList: {
    gap: spacing.sm,
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.md,
  },
  toggleCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
});
