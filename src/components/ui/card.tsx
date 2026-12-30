import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-provider';

import { PressableScale } from './pressable-scale';

export function Card({
  children,
  onPress,
  onLongPress,
  style,
  padded = true,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  padded?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors, radius, spacing, scheme } = useTheme();
  const base: ViewStyle = {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: padded ? spacing.lg : 0,
    borderColor: colors.border,
    borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
    boxShadow: scheme === 'light' ? '0 1px 2px rgba(70,40,110,0.05), 0 8px 22px rgba(110,60,120,0.08)' : undefined,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  // The touch target is the element its row lays out, so `flex` belongs there;
  // the card inside then grows to fill it.
  const { flex, ...inner } = StyleSheet.flatten(style) ?? {};
  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      onLongPress={onLongPress}
      containerStyle={flex === undefined ? undefined : { flex }}
      style={[base, inner, flex === undefined ? null : { flexGrow: 1 }]}>
      {children}
    </PressableScale>
  );
}
