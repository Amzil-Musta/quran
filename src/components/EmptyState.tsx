import React from 'react';
import { StyleSheet, View } from 'react-native';
import { spacing } from '../constants/theme';
import { AppText } from './AppText';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
}

export function EmptyState({ icon, title, subtitle }: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      {icon && <View style={styles.icon}>{icon}</View>}
      <AppText size={15} weight="medium" tone="secondary" align="center">
        {title}
      </AppText>
      {subtitle && (
        <AppText size={13} tone="tertiary" align="center" style={styles.subtitle}>
          {subtitle}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  icon: {
    marginBottom: spacing.sm,
  },
  subtitle: {
    marginTop: 4,
  },
});
