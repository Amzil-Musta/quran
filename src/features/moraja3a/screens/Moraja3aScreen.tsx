import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, Pencil, RotateCcw, Sparkles } from 'lucide-react-native';
import { AppText } from '../../../components/AppText';
import { Card } from '../../../components/Card';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { EmptyState } from '../../../components/EmptyState';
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
  formatArabicShortDate,
  getMonthKey,
  shiftMonthKey,
} from '../../../utils/date';
import { validateManualRevisionHizbs } from '../services/logic';
import {
  getDailyRevisionAssignment,
  getEligibleRevisionPool,
  getRevisionCycleProgress,
  getRevisionMonthAssignments,
  toggleComprehensiveRevision,
  toggleRevisionHizb,
  updateManualRevisionAssignment,
} from '../services/moraja3aService';
import type { RevisionAssignment, RevisionCycleProgress } from '../types';

type PendingRevisionConfirm =
  | { kind: 'hizb'; id: number; hizbNumber: number }
  | { kind: 'comprehensive'; date: IsoDate };

interface EditModalState {
  date: IsoDate;
  pool: number[];
  requiredCount: number;
  selected: number[];
}

export function Moraja3aScreen() {
  const today = useTodayKey();
  const { palette, refreshKey, notifyDataChanged, showCompletionToast } = useAppContext();

  const [todayAssignment, setTodayAssignment] = useState<RevisionAssignment | null>(null);
  const [cycle, setCycle] = useState<RevisionCycleProgress | null>(null);
  const [monthKey, setMonthKey] = useState<MonthKey>(() => getMonthKey(today));
  const [monthMap, setMonthMap] = useState<Map<IsoDate, RevisionAssignment>>(new Map());
  const [selectedDate, setSelectedDate] = useState<IsoDate>(today);
  const [selectedAssignment, setSelectedAssignment] = useState<RevisionAssignment | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<PendingRevisionConfirm | null>(null);
  const [editModal, setEditModal] = useState<EditModalState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const td = await getDailyRevisionAssignment(today, { persistIfMissing: true });
      const [cyc, mMap, sel] = await Promise.all([
        getRevisionCycleProgress(),
        getRevisionMonthAssignments(monthKey),
        selectedDate === today
          ? Promise.resolve(td)
          : getDailyRevisionAssignment(selectedDate, { persistIfMissing: false }),
      ]);
      setTodayAssignment(td);
      setCycle(cyc);
      setMonthMap(mMap);
      setSelectedAssignment(sel);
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
      const ratio =
        item.sessionType === 'comprehensive'
          ? item.completed
            ? 1
            : 0
          : item.hizbs.length > 0
            ? item.hizbs.filter((h) => h.completed).length / item.hizbs.length
            : 0;
      map.set(date, {
        status: item.status,
        ratio,
        isSpecialDay: item.sessionType === 'comprehensive',
        specialBadge: item.sessionType === 'comprehensive' && item.completed,
      });
    }
    return map;
  }, [monthMap]);

  const handlePressHizb = async (id: number, hizbNumber: number, current: boolean) => {
    if (current) {
      await toggleRevisionHizb(id, false);
      notifyDataChanged();
    } else {
      setPendingConfirm({ kind: 'hizb', id, hizbNumber });
    }
  };

  const handlePressComprehensive = async (date: IsoDate, current: boolean) => {
    if (current) {
      await toggleComprehensiveRevision(date, false);
      notifyDataChanged();
    } else {
      setPendingConfirm({ kind: 'comprehensive', date });
    }
  };

  const handleConfirmCompletion = async () => {
    if (!pendingConfirm || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (pendingConfirm.kind === 'hizb') {
        await toggleRevisionHizb(pendingConfirm.id, true);
      } else {
        await toggleComprehensiveRevision(pendingConfirm.date, true);
      }
      setPendingConfirm(null);
      notifyDataChanged();
      showCompletionToast();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const openEditAssignment = async (target: RevisionAssignment) => {
    try {
      const { pool, hizbsPerDay } = await getEligibleRevisionPool();
      if (pool.length === 0) {
        Alert.alert('تنبيه', 'لا توجد أحزاب محفوظة بالكامل لتعديل المراجعة.');
        return;
      }
      const requiredCount = Math.min(hizbsPerDay, pool.length);
      const initialSelected = target.hizbs
        .map((h) => h.hizbNumber)
        .filter((h) => pool.includes(h))
        .slice(0, requiredCount);
      setEditModal({
        date: target.date,
        pool,
        requiredCount,
        selected: initialSelected,
      });
    } catch {
      Alert.alert('خطأ', 'تعذّر تحميل قائمة الأحزاب المحفوظة.');
    }
  };

  const toggleEditHizb = (hizbNumber: number) => {
    setEditModal((prev) => {
      if (!prev) return null;
      const exists = prev.selected.includes(hizbNumber);
      if (exists) {
        return {
          ...prev,
          selected: prev.selected.filter((h) => h !== hizbNumber),
        };
      }
      if (prev.selected.length >= prev.requiredCount) {
        return prev;
      }
      return {
        ...prev,
        selected: [...prev.selected, hizbNumber],
      };
    });
  };

  const editValidation = useMemo(() => {
    if (!editModal) return { valid: false, error: undefined };
    return validateManualRevisionHizbs(
      editModal.selected,
      editModal.pool,
      editModal.requiredCount,
    );
  }, [editModal]);

  const handleSaveManualEdit = async () => {
    if (!editModal || !editValidation.valid || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await updateManualRevisionAssignment(editModal.date, editModal.selected);
      setEditModal(null);
      notifyDataChanged();
      showCompletionToast('تم حفظ تعديل المراجعة');
    } catch (err) {
      Alert.alert(
        'تعذّر الحفظ',
        err instanceof Error ? err.message : 'حدث خطأ أثناء حفظ تعديل المراجعة.',
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading || !todayAssignment || !cycle) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.background }]}>
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
        </View>
      </SafeAreaView>
    );
  }

  const todayDoneCount = todayAssignment.hizbs.filter((h) => h.completed).length;
  const todayTotalCount = todayAssignment.hizbs.length;
  const todayRatio =
    todayAssignment.sessionType === 'comprehensive'
      ? todayAssignment.completed
        ? 1
        : 0
      : todayTotalCount > 0
        ? todayDoneCount / todayTotalCount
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
        <View style={styles.header}>
          <AppText size={22} weight="bold">
            المراجعة
          </AppText>
          <AppText size={13} tone="secondary">
            الأحزاب المحفوظة بالكامل: {todayAssignment.memorizedPoolCount}
          </AppText>
        </View>

        {/* Today's Revision ONLY (with manual Edit button) */}
        <Card style={styles.section}>
          <View style={styles.topRow}>
            <View style={{ flex: 1 }}>
              <AppText size={12} tone={todayAssignment.status === 'complete' ? 'accent' : 'secondary'}>
                {todayAssignment.sessionType === 'comprehensive'
                  ? 'مراجعة الأحد الشاملة'
                  : todayAssignment.status === 'complete'
                    ? 'مراجعة اليوم · مكتملة'
                    : 'مراجعة اليوم'}
              </AppText>
              <AppText size={18} weight="bold" style={{ marginTop: 2 }}>
                {todayAssignment.sessionType === 'comprehensive'
                  ? 'المراجعة الأسبوعية الشاملة'
                  : todayAssignment.hizbs.length > 0
                    ? todayAssignment.hizbs.map((h) => `الحزب ${h.hizbNumber}`).join(' و ')
                    : 'لا توجد أحزاب متاحة'}
              </AppText>
            </View>

            {todayAssignment.sessionType === 'daily' &&
              todayAssignment.memorizedPoolCount > 0 && (
                <Pressable
                  onPress={() => openEditAssignment(todayAssignment)}
                  hitSlop={8}
                  style={[
                    styles.editBtn,
                    {
                      backgroundColor: palette.surfaceSecondary,
                      borderColor: palette.border,
                    },
                  ]}
                  accessibilityLabel="تعديل أحزاب المراجعة"
                >
                  <Pencil size={14} color={palette.textPrimary} />
                  <AppText size={12} weight="medium">
                    تعديل
                  </AppText>
                </Pressable>
              )}

            <ProgressRing
              size={58}
              strokeWidth={5}
              progress={todayRatio}
              color={
                todayAssignment.status === 'complete'
                  ? palette.accent
                  : todayAssignment.status === 'partial'
                    ? palette.partial
                    : palette.emptyRing
              }
            >
              {todayAssignment.sessionType === 'comprehensive' ? (
                <Sparkles
                  size={18}
                  color={todayAssignment.completed ? palette.accent : palette.comprehensiveBadge}
                />
              ) : (
                <AppText size={13} weight="bold" align="center">
                  {todayDoneCount}/{todayTotalCount}
                </AppText>
              )}
            </ProgressRing>
          </View>

          {todayAssignment.sessionType === 'comprehensive' ? (
            <Pressable
              onPress={() => handlePressComprehensive(today, todayAssignment.completed)}
              style={[
                styles.compBtn,
                {
                  backgroundColor: todayAssignment.completed
                    ? palette.accentMuted
                    : palette.accent,
                  borderColor: todayAssignment.completed ? palette.accentBorder : 'transparent',
                  borderWidth: todayAssignment.completed ? 1 : 0,
                },
              ]}
            >
              <Check
                size={18}
                color={todayAssignment.completed ? palette.accent : palette.textOnAccent}
              />
              <AppText
                size={14}
                weight="semiBold"
                tone={todayAssignment.completed ? 'accent' : 'onAccent'}
              >
                {todayAssignment.completed
                  ? 'تم إتمام المراجعة الشاملة (اضغط للتراجع)'
                  : 'إتمام المراجعة الشاملة'}
              </AppText>
            </Pressable>
          ) : todayAssignment.hizbs.length === 0 ? (
            <EmptyState
              icon={<RotateCcw size={24} color={palette.textTertiary} />}
              title="لا توجد أحزاب محفوظة بالكامل بعد"
              subtitle="ستبدأ المراجعة تلقائياً فور حفظ أول حزب كامل"
            />
          ) : (
            <View style={styles.hizbList}>
              {todayAssignment.hizbs.map((h) => (
                <Pressable
                  key={h.id}
                  onPress={() => handlePressHizb(h.id, h.hizbNumber, h.completed)}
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
                      {h.completed ? 'تمت المراجعة (اضغط للتراجع)' : 'اضغط لتحديد كمُراجَع'}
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
          )}

          {/* Today status & cycle progress (NO tomorrow assignment preview) */}
          <View style={[styles.metaRow, { borderTopColor: palette.borderSubtle }]}>
            <View style={{ flex: 1 }}>
              <AppText size={11} tone="tertiary">
                حالة اليوم
              </AppText>
              <AppText
                size={13}
                weight="medium"
                tone={todayAssignment.status === 'complete' ? 'accent' : 'secondary'}
              >
                {todayAssignment.status === 'complete'
                  ? 'تم إنجاز مراجعة اليوم بحمد الله'
                  : todayAssignment.status === 'partial'
                    ? 'مراجعة اليوم مكتملة جزئياً'
                    : 'في انتظار إتمام مراجعة اليوم'}
              </AppText>
            </View>
            <View style={styles.cycleBox}>
              <AppText size={11} tone="tertiary" align="left">
                تقدم الدورة
              </AppText>
              <AppText size={13} weight="semiBold" tone="accent" align="left">
                {cycle.completedCount}/{cycle.poolSize} ({cycle.percentage}%)
              </AppText>
            </View>
          </View>
        </Card>

        {/* Independent Calendar */}
        <AppText size={15} weight="semiBold" style={styles.subHeading}>
          تقويم المراجعة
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
            legendPartial="جزئي"
            legendNone="لا يوجد"
            legendSpecial="شاملة الأحد"
          />
        </View>

        {/* Selected Date Detail */}
        {selectedAssignment && (
          <Card>
            <View style={styles.detailHeader}>
              <AppText size={14} weight="semiBold">
                {formatArabicShortDate(selectedDate)}
              </AppText>
              {selectedAssignment.sessionType === 'daily' &&
                selectedAssignment.memorizedPoolCount > 0 && (
                  <Pressable
                    onPress={() => openEditAssignment(selectedAssignment)}
                    hitSlop={8}
                    style={[
                      styles.editBtn,
                      {
                        backgroundColor: palette.surfaceSecondary,
                        borderColor: palette.border,
                      },
                    ]}
                  >
                    <Pencil size={13} color={palette.textPrimary} />
                    <AppText size={12} weight="medium">
                      تعديل
                    </AppText>
                  </Pressable>
                )}
            </View>

            {selectedAssignment.sessionType === 'comprehensive' ? (
              <Pressable
                onPress={() =>
                  handlePressComprehensive(selectedDate, selectedAssignment.completed)
                }
                style={[
                  styles.compBtn,
                  {
                    backgroundColor: selectedAssignment.completed
                      ? palette.accentMuted
                      : palette.surfaceSecondary,
                    borderColor: selectedAssignment.completed
                      ? palette.accentBorder
                      : palette.border,
                    borderWidth: 1,
                    marginTop: spacing.xs,
                  },
                ]}
              >
                <Check
                  size={16}
                  color={selectedAssignment.completed ? palette.accent : palette.textTertiary}
                />
                <AppText
                  size={13}
                  weight="medium"
                  tone={selectedAssignment.completed ? 'accent' : 'primary'}
                >
                  {selectedAssignment.completed
                    ? 'تم إتمام المراجعة الشاملة (تراجع)'
                    : 'إتمام المراجعة الشاملة لهذا اليوم'}
                </AppText>
              </Pressable>
            ) : !selectedAssignment.isPersisted ? (
              <EmptyState
                title="لم تُسجَّل جلسة مراجعة في هذا اليوم"
                subtitle={
                  selectedAssignment.hizbs.length > 0
                    ? `التعيين المقترح: ${selectedAssignment.hizbs.map((h) => `حزب ${h.hizbNumber}`).join(' و ')}`
                    : undefined
                }
              />
            ) : (
              <View style={styles.hizbList}>
                {selectedAssignment.hizbs.map((h) => (
                  <Pressable
                    key={h.id}
                    onPress={() => handlePressHizb(h.id, h.hizbNumber, h.completed)}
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
            )}
          </Card>
        )}
      </ScrollView>

      {/* Completion Confirmation Modal */}
      <ConfirmModal
        visible={pendingConfirm !== null}
        title="هل أنت متأكد؟"
        message={
          pendingConfirm?.kind === 'hizb'
            ? `هل تريد تسجيل إتمام مراجعة الحزب ${pendingConfirm.hizbNumber}؟`
            : pendingConfirm?.kind === 'comprehensive'
              ? 'هل تريد تسجيل إتمام المراجعة الأسبوعية الشاملة؟'
              : ''
        }
        confirmLabel="تأكيد"
        cancelLabel="إلغاء"
        confirmDisabled={submitting}
        onCancel={() => !submitting && setPendingConfirm(null)}
        onConfirm={handleConfirmCompletion}
      />

      {/* Manual Edit Assignment Modal */}
      <ConfirmModal
        visible={editModal !== null}
        title="تعديل أحزاب المراجعة"
        message={
          editModal
            ? `التاريخ: ${formatArabicShortDate(editModal.date)} · اختر ${
                editModal.requiredCount === 1
                  ? 'الحزب المحفوظ'
                  : editModal.requiredCount === 2
                    ? 'حزبين مختلفين'
                    : `${editModal.requiredCount} أحزاب مختلفة`
              } من الأحزاب المحفوظة بالكامل`
            : ''
        }
        confirmLabel="حفظ التعديل"
        cancelLabel="إلغاء"
        confirmDisabled={!editValidation.valid || submitting}
        onCancel={() => !submitting && setEditModal(null)}
        onConfirm={handleSaveManualEdit}
      >
        {editModal && (
          <View>
            <ScrollView
              style={styles.poolScroll}
              contentContainerStyle={styles.poolGrid}
              showsVerticalScrollIndicator={false}
            >
              {editModal.pool.map((h) => {
                const orderIdx = editModal.selected.indexOf(h);
                const isSelected = orderIdx !== -1;
                return (
                  <Pressable
                    key={h}
                    onPress={() => toggleEditHizb(h)}
                    style={[
                      styles.poolChip,
                      {
                        backgroundColor: isSelected
                          ? palette.accentMuted
                          : palette.surfaceSecondary,
                        borderColor: isSelected ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    {isSelected && (
                      <View style={[styles.orderBadge, { backgroundColor: palette.accent }]}>
                        <AppText size={10} weight="bold" tone="onAccent" align="center">
                          {orderIdx + 1}
                        </AppText>
                      </View>
                    )}
                    <AppText
                      size={13}
                      weight={isSelected ? 'semiBold' : 'medium'}
                      tone={isSelected ? 'accent' : 'primary'}
                    >
                      حزب {h}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>

            <AppText
              size={12}
              tone={editValidation.valid ? 'accent' : 'partial'}
              style={{ marginTop: spacing.sm }}
            >
              {editValidation.valid
                ? `الاختيار الحالي: ${editModal.selected.map((h) => `الحزب ${h}`).join(' ثم ')}`
                : editValidation.error}
            </AppText>
            <AppText size={11} tone="tertiary" style={{ marginTop: 4 }}>
              سيتم الحفاظ على حالة الإتمام السابقة لأي حزب يبقى ضمن التعيين، ولن تتغير التواريخ الأخرى.
            </AppText>
          </View>
        )}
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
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
  compBtn: {
    marginTop: spacing.lg,
    height: 44,
    borderRadius: radii.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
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
  cycleBox: {
    alignItems: 'flex-end',
  },
  poolScroll: {
    maxHeight: 210,
  },
  poolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  poolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  orderBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
