import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

/** Real Liquid Glass: iOS 26 and later. */
export const hasLiquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

/**
 * A pane that floats over a picture. Real Liquid Glass on iPhones that have it,
 * blurred on the web, and a more solid tint elsewhere so text always reads.
 * Don't put it inside a view that fades: iOS stops drawing glass under a changing opacity.
 */
export function Glass({ dark, style, children }: { dark: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  if (hasLiquidGlass) {
    return (
      <GlassView glassEffectStyle="regular" colorScheme={dark ? 'dark' : 'light'} style={[styles.pane, style]}>
        {children}
      </GlassView>
    );
  }
  const web = Platform.OS === 'web';
  const backgroundColor = dark ? `rgba(18,20,44,${web ? 0.66 : 0.78})` : `rgba(255,255,255,${web ? 0.62 : 0.86})`;
  return (
    <View
      style={[
        styles.pane,
        { backgroundColor, borderWidth: 1, borderColor: dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.7)' },
        web ? ({ backdropFilter: 'blur(20px) saturate(1.5)' } as ViewStyle) : null,
        style,
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { borderCurve: 'continuous', overflow: 'hidden' },
});
