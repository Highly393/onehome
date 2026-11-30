import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from 'react-native';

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
  return (
    <RNText
      {...rest}
      style={[typography[variant] as TextStyle, { color: colors[tone], textAlign: align }, style]}
    />
  );
}
