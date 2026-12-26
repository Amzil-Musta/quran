export const colors = {
  background: '#101114',
  surface: '#191B20',
  surfaceSecondary: '#22252B',
  surfaceElevated: '#262A32',
  border: '#262930',
  borderSubtle: '#1E2127',

  accent: '#A3C98A',
  accentMuted: 'rgba(163, 201, 138, 0.14)',
  accentBorder: 'rgba(163, 201, 138, 0.35)',

  partial: '#E8A85A',
  partialMuted: 'rgba(232, 168, 90, 0.14)',
  partialBorder: 'rgba(232, 168, 90, 0.35)',

  danger: '#E07A7A',
  dangerMuted: 'rgba(224, 122, 122, 0.14)',
  dangerBorder: 'rgba(224, 122, 122, 0.35)',

  emptyRing: '#32363E',

  textPrimary: '#F5F5F5',
  textSecondary: '#A1A1AA',
  textTertiary: '#6E717A',
  textOnAccent: '#101114',

  comprehensiveBadge: '#B8D4E8',
  comprehensiveMuted: 'rgba(184, 212, 232, 0.14)',
  comprehensiveBorder: 'rgba(184, 212, 232, 0.45)',
} as const;

export const lightColors = {
  ...colors,
  background: '#F4F5F3',
  surface: '#FFFFFF',
  surfaceSecondary: '#ECEEEB',
  surfaceElevated: '#E5E8E3',
  border: '#DFE2DC',
  borderSubtle: '#E8EBE6',

  accent: '#4F7A39',
  accentMuted: 'rgba(79, 122, 57, 0.12)',
  accentBorder: 'rgba(79, 122, 57, 0.30)',

  partial: '#C27A22',
  partialMuted: 'rgba(194, 122, 34, 0.12)',
  partialBorder: 'rgba(194, 122, 34, 0.30)',

  emptyRing: '#D2D6CE',

  textPrimary: '#16181A',
  textSecondary: '#5B6068',
  textTertiary: '#858B94',
  textOnAccent: '#FFFFFF',

  comprehensiveBadge: '#3D6B8E',
  comprehensiveMuted: 'rgba(61, 107, 142, 0.12)',
  comprehensiveBorder: 'rgba(61, 107, 142, 0.35)',
} as const;

export type AppPalette = {
  [K in keyof typeof colors]: string;
};

export const fonts = {
  regular: 'IBMPlexSansArabic_400Regular',
  medium: 'IBMPlexSansArabic_500Medium',
  semiBold: 'IBMPlexSansArabic_600SemiBold',
  bold: 'IBMPlexSansArabic_700Bold',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radii = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;
