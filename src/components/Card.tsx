import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { radii, spacing } from '../constants/theme';
import { useAppContext } from '../hooks/AppContext';

interface CardProps extends ViewProps {
  variant?: 'default' | 'secondary' | 'accent';
  padded?: boolean;
}

export function Card({
  variant = 'default',
  padded = true,
  style,
  children,
  ...rest
}: CardProps) {
  const { palette } = useAppContext();

  const bg =
    variant === 'secondary'
      ? palette.surfaceSecondary
      : variant === 'accent'
        ? palette.accentMuted
        : palette.surface;

  const borderColor =
    variant === 'accent' ? palette.accentBorder : palette.border;

  return (
    <View
      {...rest}
      style={[
        styles.card,
        {
          backgroundColor: bg,
          borderColor,
          padding: padded ? spacing.lg : 0,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
  },
});
