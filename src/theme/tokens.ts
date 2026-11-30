/** OneHome design tokens. Every colour, size and radius in the app comes from here. */

export const palette = {
  navy950: '#060B16',
  navy900: '#0A1222',
  navy800: '#111C31',
  navy700: '#1A2740',
  navy600: '#263552',
  emerald600: '#059669',
  emerald500: '#10B981',
  emerald400: '#34D399',
  emerald100: '#D1FAE5',
  emerald50: '#ECFDF5',
  white: '#FFFFFF',
  grey50: '#F7F8FA',
  grey100: '#EEF0F4',
  grey200: '#E1E5EB',
  grey300: '#C9CFD8',
  grey400: '#98A1B0',
  grey500: '#6B7485',
  grey600: '#4A5263',
  amber500: '#F59E0B',
  amber100: '#FEF3C7',
  red500: '#EF4444',
  red100: '#FEE2E2',
  sky500: '#0EA5E9',
  violet500: '#8B5CF6',
  rose500: '#F43F5E',
} as const;

export type ColorScheme = 'light' | 'dark';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  accent: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  overlay: string;
  hero: string;
  onHero: string;
  onHeroMuted: string;
}

export const colors: Record<ColorScheme, ThemeColors> = {
  light: {
    background: palette.grey50,
    surface: palette.white,
    surfaceAlt: palette.grey100,
    border: palette.grey200,
    text: palette.navy900,
    textSecondary: palette.grey600,
    textMuted: palette.grey400,
    primary: palette.emerald500,
    primaryPressed: palette.emerald600,
    primarySoft: palette.emerald50,
    onPrimary: palette.white,
    accent: palette.navy900,
    danger: palette.red500,
    dangerSoft: palette.red100,
    warning: palette.amber500,
    warningSoft: palette.amber100,
    overlay: 'rgba(10,18,34,0.45)',
    hero: palette.navy900,
    onHero: palette.white,
    onHeroMuted: 'rgba(255,255,255,0.68)',
  },
  dark: {
    background: palette.navy950,
    surface: palette.navy900,
    surfaceAlt: palette.navy800,
    border: palette.navy700,
    text: '#F3F5F9',
    textSecondary: '#B4BCCB',
    textMuted: '#6F7A8F',
    primary: palette.emerald500,
    primaryPressed: palette.emerald400,
    primarySoft: 'rgba(16,185,129,0.14)',
    onPrimary: palette.navy950,
    accent: palette.white,
    danger: '#F87171',
    dangerSoft: 'rgba(239,68,68,0.16)',
    warning: '#FBBF24',
    warningSoft: 'rgba(245,158,11,0.16)',
    overlay: 'rgba(0,0,0,0.6)',
    hero: palette.navy800,
    onHero: palette.white,
    onHeroMuted: 'rgba(255,255,255,0.62)',
  },
};

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 22, pill: 999 } as const;

export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700', letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
} as const;

export type TypographyVariant = keyof typeof typography;

/** Colours used to tag avatars and event categories. */
export const accentSwatches = [
  palette.emerald500,
  palette.sky500,
  palette.violet500,
  palette.amber500,
  palette.rose500,
  '#14B8A6',
  '#6366F1',
  '#EC4899',
] as const;
