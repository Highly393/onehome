import { GlassContainer, GlassView } from 'expo-glass-effect';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { hasLiquidGlass } from '@/components/ui';

export interface BarGlassProps {
  width: number;
  height: number;
  dark: boolean;
  /** Where the thumb (or the selected tab) is, from the bar's left edge. */
  x: SharedValue<number>;
  /** How far the glass is pushed down right now, in points. */
  depth: SharedValue<number>;
}

const DROP = 60;

/**
 * The bar's glass on phones. A drop of glass hides inside the pill and is pushed out
 * of its lower edge by the thumb. On iOS 26 the two panes share a container, so the
 * system melts them into one bulging shape; elsewhere they are the same solid tint.
 */
export function BarGlass({ width, height, dark, x, depth }: BarGlassProps) {
  const drop = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() - DROP / 2 }, { translateY: (height - DROP) / 2 + depth.get() }],
  }));
  const pill = { width, height, borderRadius: height / 2 };

  if (hasLiquidGlass) {
    const scheme = dark ? 'dark' : 'light';
    return (
      <GlassContainer spacing={18} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.room]}>
        <GlassView glassEffectStyle="regular" colorScheme={scheme} style={[styles.pane, pill]} />
        <Animated.View style={[styles.pane, styles.drop, drop]}>
          <GlassView glassEffectStyle="regular" colorScheme={scheme} style={styles.drop} />
        </Animated.View>
      </GlassContainer>
    );
  }
  const backgroundColor = dark ? '#26262B' : '#FFFFFF';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.pane, pill, { backgroundColor, boxShadow: '0 8px 24px rgba(20,16,40,0.18)' }]} />
      <Animated.View style={[styles.pane, styles.drop, { backgroundColor }, drop]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Room below the pill, so the container doesn't cut the bulge off.
  room: { bottom: -40 },
  pane: { position: 'absolute', left: 0, top: 0 },
  drop: { width: DROP, height: DROP, borderRadius: DROP / 2 },
});
