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

/**
 * Colours follow Apple's system palette (grouped backgrounds, label greys) with one
 * warm signature accent, "Hearth", so OneHome feels native without looking generic.
 */
export const colors: Record<ColorScheme, ThemeColors> = {
  light: {
    background: '#F2F2F7',
    surface: '#FFFFFF',
    surfaceAlt: '#E9E9EE',
    border: 'rgba(60,60,67,0.13)',
    text: '#1C1C1E',
    textSecondary: '#6C6C72',
    textMuted: '#A1A1A8',
    primary: '#E8613C',
    primaryPressed: '#CF5230',
    primarySoft: 'rgba(232,97,60,0.11)',
    onPrimary: '#FFFFFF',
    accent: '#1C1C1E',
    danger: '#FF3B30',
    dangerSoft: 'rgba(255,59,48,0.11)',
    warning: '#FF9500',
    warningSoft: 'rgba(255,149,0,0.13)',
    overlay: 'rgba(0,0,0,0.4)',
    hero: '#1C1C1E',
    onHero: '#FFFFFF',
    onHeroMuted: 'rgba(255,255,255,0.72)',
  },
  dark: {
    background: '#000000',
    surface: '#1C1C1E',
    surfaceAlt: '#2C2C2E',
    border: 'rgba(84,84,88,0.55)',
    text: '#FFFFFF',
    textSecondary: '#9D9DA5',
    textMuted: '#67676D',
    primary: '#FF7A52',
    primaryPressed: '#FF9370',
    primarySoft: 'rgba(255,122,82,0.16)',
    onPrimary: '#FFFFFF',
    accent: '#FFFFFF',
    danger: '#FF453A',
    dangerSoft: 'rgba(255,69,58,0.16)',
    warning: '#FF9F0A',
    warningSoft: 'rgba(255,159,10,0.16)',
    overlay: 'rgba(0,0,0,0.6)',
    hero: '#1C1C1E',
    onHero: '#FFFFFF',
    onHeroMuted: 'rgba(255,255,255,0.7)',
  },
};

export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const;
export const radius = { sm: 9, md: 13, lg: 20, xl: 28, pill: 999 } as const;

/**
 * Poppins type scale. Reading sizes are 24, 16 and 13, with one oversized number (72)
 * for the thing a screen says first. Weight, not another size, separates a heading from
 * body. Line heights sit on a 4-point grid.
 */
export const typography = {
  /** The one number a screen leads with (Doto). */
  lead: { fontSize: 72, lineHeight: 72, fontWeight: '700', letterSpacing: -2, fontFamily: 'Doto_900Black' },
  /** Dot-matrix headline (Doto). */
  display: { fontSize: 36, lineHeight: 40, fontWeight: '700', letterSpacing: 0, fontFamily: 'Doto_900Black' },
  title: { fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: -0.2 },
  heading: { fontSize: 16, lineHeight: 24, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0 },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600', letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  overline: { fontSize: 11, lineHeight: 16, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
} as const;

/** Flat pastel floods with white type. One per area of the app. */
export const pastel = {
  lilac: '#C2B0DC',
  mint: '#A9D18E',
  butter: '#F1D27E',
  pink: '#F2AFC0',
  sky: '#A9CBEB',
  peach: '#F5BE98',
} as const;

/** Deeper partners of the pastels, for icons and text on white buttons. */
export const pastelInk = {
  lilac: '#7A5BAE',
  mint: '#4D8A30',
  butter: '#A8801A',
  pink: '#BF4D6C',
} as const;

/** Keeps white type readable on the lighter pastels. */
export const softInk = { textShadowColor: 'rgba(90,70,40,0.18)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 } as const;

/** Apple-style curves and springs, shared so every motion in the app feels related. */
export const motion = {
  press: 120,
  quick: 180,
  easeOut: [0.23, 1, 0.32, 1] as const,
} as const;

/**
 * Each area of the app sits on its own soft colour instead of plain grey.
 * Light mode: a pale wash of the area's pastel. Dark mode: a deep tinted ink.
 */
export function pageTint(pastelColor: string, scheme: ColorScheme): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(pastelColor.slice(i, i + 2), 16));
  const mix = (c: number, to: number, t: number) => Math.round(c + (to - c) * t);
  const [mr, mg, mb] = scheme === 'light' ? [r!, g!, b!].map((c) => mix(c, 255, 0.72)) : [r!, g!, b!].map((c) => mix(c, 8, 0.86));
  return `#${[mr, mg, mb].map((c) => c!.toString(16).padStart(2, '0')).join('')}`;
}

export type TypographyVariant = keyof typeof typography;

/** Colours used to tag avatars and event categories. */
export const accentSwatches = [
  '#E8613C',
  '#0A84FF',
  '#AF52DE',
  '#FF9F0A',
  '#FF375F',
  '#30B0C7',
  '#5E5CE6',
  '#34C759',
] as const;

/** iOS Settings-style tile colours for list row icons. */
export const tileColors = {
  orange: '#FF9500',
  red: '#FF3B30',
  pink: '#FF2D55',
  purple: '#AF52DE',
  indigo: '#5856D6',
  blue: '#007AFF',
  teal: '#30B0C7',
  green: '#34C759',
  grey: '#8E8E93',
  hearth: '#E8613C',
} as const;

/**
 * The layered "brand wave" colours, back to front: deep night, then the same
 * blue → violet → pink → amber run as the website's loader line.
 */
export const waveInks = {
  night: '#0A1222',
  layers: ['#24307A', '#3B5BDB', '#7C6CF2', '#FF7AA8', '#FFB86B'],
} as const;
