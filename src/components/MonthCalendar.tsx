import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { radii, spacing } from '../constants/theme';
import { useAppContext } from '../hooks/AppContext';
import type { DayStatus, IsoDate, MonthKey } from '../types/common';
import {
  buildMonthGridMonToSun,
  formatArabicMonthTitle,
  WEEKDAY_HEADERS_MON_TO_SUN,
} from '../utils/date';
import { AppText } from './AppText';
import { Card } from './Card';
import { ProgressRing } from './ProgressRing';

export interface CalendarDayVisual {
  status: DayStatus;
  /** 0..1 fill ratio for the ring */
  ratio: number;
  /** Optional subtle badge dot (e.g., Sunday comprehensive revision completed) */
  specialBadge?: boolean;
  /** Optional subtle marker for Sunday comprehensive revision day */
  isSpecialDay?: boolean;
}

interface MonthCalendarProps {
  monthKey: MonthKey;
  selectedDate: IsoDate | null;
  today: IsoDate;
  dayVisuals: Map<IsoDate, CalendarDayVisual>;
  onSelectDate: (date: IsoDate) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  legendComplete?: string;
  legendPartial?: string;
  legendNone?: string;
  legendSpecial?: string;
}

/**
 * Minimal circular progress-ring monthly calendar inspired by the design spec.
 * Week runs Monday → Sunday (RTL right-to-left columns).
 */
export function MonthCalendar({
  monthKey,
  selectedDate,
  today,
  dayVisuals,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  legendComplete = 'مكتمل',
  legendPartial = 'جزئي',
  legendNone = 'لا يوجد',
  legendSpecial,
}: MonthCalendarProps) {
  const { palette } = useAppContext();
  const rows = useMemo(() => buildMonthGridMonToSun(monthKey), [monthKey]);

  return (
    <Card>
      <View style={styles.header}>
        <Pressable
          onPress={onPrevMonth}
          hitSlop={10}
          style={[styles.navBtn, { backgroundColor: palette.surfaceSecondary }]}
          accessibilityLabel="الشهر السابق"
        >
          <ChevronRight size={18} color={palette.textPrimary} />
        </Pressable>

        <AppText weight="semiBold" size={16} align="center">
          {formatArabicMonthTitle(monthKey)}
        </AppText>

        <Pressable
          onPress={onNextMonth}
          hitSlop={10}
          style={[styles.navBtn, { backgroundColor: palette.surfaceSecondary }]}
          accessibilityLabel="الشهر التالي"
        >
          <ChevronLeft size={18} color={palette.textPrimary} />
        </Pressable>
      </View>

      {/* Weekday headers: Monday → Sunday (first child is on the right in RTL) */}
      <View style={styles.weekRow}>
        {WEEKDAY_HEADERS_MON_TO_SUN.map((label, idx) => (
          <View key={label} style={styles.dayCell}>
            <AppText
              size={11}
              weight={idx === 6 ? 'semiBold' : 'medium'}
              tone={idx === 6 ? 'accent' : 'tertiary'}
              align="center"
            >
              {label}
            </AppText>
          </View>
        ))}
      </View>

      {/* Day rows */}
      <View style={styles.grid}>
        {rows.map((week, rowIdx) => (
          <View key={`row-${rowIdx}`} style={styles.weekRow}>
            {week.map((date, colIdx) => {
              if (!date) {
                return <View key={`empty-${rowIdx}-${colIdx}`} style={styles.dayCell} />;
              }

              const dayNum = Number(date.slice(8, 10));
              const visual = dayVisuals.get(date);
              const status: DayStatus = visual?.status ?? 'none';
              const ratio =
                visual?.ratio ??
                (status === 'complete' ? 1 : status === 'partial' ? 0.5 : 0);

              const isSelected = selectedDate === date;
              const isToday = today === date;

              const ringColor =
                status === 'complete'
                  ? palette.accent
                  : status === 'partial'
                    ? palette.partial
                    : palette.emptyRing;

              const innerBg = isSelected
                ? palette.surfaceElevated
                : isToday
                  ? palette.surfaceSecondary
                  : 'transparent';

              return (
                <Pressable
                  key={date}
                  onPress={() => onSelectDate(date)}
                  style={styles.dayCell}
                >
                  <View
                    style={[
                      styles.ringWrapper,
                      isSelected && {
                        borderColor: palette.accentBorder,
                        borderWidth: 1,
                        backgroundColor: innerBg,
                      },
                    ]}
                  >
                    <ProgressRing
                      size={36}
                      strokeWidth={status === 'none' ? 2 : 3}
                      progress={status === 'none' ? 0 : Math.max(0.12, ratio)}
                      color={ringColor}
                      trackColor={
                        visual?.isSpecialDay && status === 'none'
                          ? palette.comprehensiveBorder
                          : palette.emptyRing
                      }
                    >
                      <AppText
                        size={12}
                        weight={isToday || isSelected ? 'bold' : 'medium'}
                        tone={
                          status === 'complete'
                            ? 'primary'
                            : status === 'partial'
                              ? 'partial'
                              : isToday
                                ? 'accent'
                                : 'secondary'
                        }
                        align="center"
                      >
                        {dayNum}
                      </AppText>
                    </ProgressRing>

                    {visual?.specialBadge && (
                      <View
                        style={[
                          styles.specialDot,
                          {
                            backgroundColor: palette.comprehensiveBadge,
                            borderColor: palette.surface,
                          },
                        ]}
                      />
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      {/* Compact legend */}
      <View style={[styles.legend, { borderTopColor: palette.borderSubtle }]}>
        <LegendItem color={palette.accent} label={legendComplete} />
        <LegendItem color={palette.partial} label={legendPartial} />
        <LegendItem color={palette.emptyRing} label={legendNone} />
        {legendSpecial && (
          <LegendItem color={palette.comprehensiveBadge} label={legendSpecial} />
        )}
      </View>
    </Card>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <AppText size={11} tone="secondary">
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
  },
  navBtn: {
    width: 34,
    height: 34,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  grid: {
    gap: 2,
  },
  dayCell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  ringWrapper: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  specialDot: {
    position: 'absolute',
    bottom: 1,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
