import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { radii, spacing } from '../constants/theme';
import { useAppContext } from '../hooks/AppContext';
import { AppText } from './AppText';

interface StepperRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (next: number) => void;
}

export function StepperRow({
  label,
  value,
  min,
  max,
  suffix,
  onChange,
}: StepperRowProps) {
  const { palette } = useAppContext();
  const canDec = value > min;
  const canInc = value < max;

  return (
    <View style={styles.row}>
      <AppText size={14} weight="medium" style={styles.label}>
        {label}
      </AppText>
      <View style={styles.controls}>
        <Pressable
          onPress={() => canDec && onChange(value - 1)}
          disabled={!canDec}
          hitSlop={6}
          style={[
            styles.btn,
            {
              backgroundColor: palette.surfaceSecondary,
              opacity: canDec ? 1 : 0.35,
            },
          ]}
        >
          <Minus size={16} color={palette.textPrimary} />
        </Pressable>

        <View style={styles.valueBox}>
          <AppText size={15} weight="semiBold" align="center">
            {value}
            {suffix ? ` ${suffix}` : ''}
          </AppText>
        </View>

        <Pressable
          onPress={() => canInc && onChange(value + 1)}
          disabled={!canInc}
          hitSlop={6}
          style={[
            styles.btn,
            {
              backgroundColor: palette.surfaceSecondary,
              opacity: canInc ? 1 : 0.35,
            },
          ]}
        >
          <Plus size={16} color={palette.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  label: {
    flex: 1,
    paddingEnd: spacing.md,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  btn: {
    width: 34,
    height: 34,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  valueBox: {
    minWidth: 52,
    alignItems: 'center',
  },
});
