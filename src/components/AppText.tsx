import React from 'react';
import { StyleSheet, Text, type TextProps } from 'react-native';
import { fonts } from '../constants/theme';
import { useAppContext } from '../hooks/AppContext';

export type TextWeight = 'regular' | 'medium' | 'semiBold' | 'bold';
export type TextTone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'partial' | 'danger' | 'onAccent';

interface AppTextProps extends TextProps {
  weight?: TextWeight;
  size?: number;
  tone?: TextTone;
  align?: 'right' | 'center' | 'left';
}

export function AppText({
  weight = 'regular',
  size = 15,
  tone = 'primary',
  align = 'right',
  style,
  children,
  ...rest
}: AppTextProps) {
  const { palette } = useAppContext();

  const colorMap: Record<TextTone, string> = {
    primary: palette.textPrimary,
    secondary: palette.textSecondary,
    tertiary: palette.textTertiary,
    accent: palette.accent,
    partial: palette.partial,
    danger: palette.danger,
    onAccent: palette.textOnAccent,
  };

  return (
    <Text
      {...rest}
      style={[
        styles.base,
        {
          fontFamily: fonts[weight],
          fontSize: size,
          lineHeight: Math.round(size * 1.48),
          color: colorMap[tone],
          textAlign: align,
          writingDirection: 'rtl',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  base: {
    includeFontPadding: false,
  },
});
