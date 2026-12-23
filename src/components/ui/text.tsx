import { StyleSheet, Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

import { familyFor } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';
import type { ThemeColors, TypographyVariant } from '@/theme/tokens';

export interface TextProps extends RNTextProps {
  variant?: TypographyVariant;
  tone?: keyof Pick<
    ThemeColors,
    'text' | 'textSecondary' | 'textMuted' | 'primary' | 'danger' | 'warning' | 'onPrimary' | 'onHero' | 'onHeroMuted'
  >;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', tone = 'text', align, style, ...rest }: TextProps) {
  const { colors, typography } = useTheme();
  const flat = (StyleSheet.flatten([typography[variant] as TextStyle, { color: colors[tone], textAlign: align }, style]) ?? {}) as TextStyle;
  // A variant's line height only fits its own size. When a caller changes just the size,
  // scale the line with it, or iOS cuts the tops off the letters.
  const own = StyleSheet.flatten(style) as TextStyle | undefined;
  let lineHeight = flat.lineHeight;
  if (own?.fontSize && own.lineHeight === undefined) {
    const base = typography[variant];
    lineHeight = Math.round((own.fontSize * base.lineHeight) / base.fontSize);
  }
  // An explicit family (e.g. the logo font) wins; otherwise the weight picks the Poppins file.
  const { fontWeight, ...restStyle } = flat;
  const fontFamily = flat.fontFamily ?? familyFor(fontWeight);
  return <RNText {...rest} style={{ ...restStyle, lineHeight, fontFamily }} />;
}
