import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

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
 * The bar's surface on Android. A drop hides inside the pill and is pushed out of its
 * lower edge by the thumb; both are the same solid tint, so they read as one shape.
 */
export function BarGlass({ width, height, dark, x, depth }: BarGlassProps) {
  const drop = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() - DROP / 2 }, { translateY: (height - DROP) / 2 + depth.get() }],
  }));
  const backgroundColor = dark ? '#26262B' : '#FFFFFF';
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.pane, { width, height, borderRadius: height / 2, backgroundColor, boxShadow: '0 8px 24px rgba(20,16,40,0.18)' }]} />
      <Animated.View style={[styles.pane, styles.drop, { backgroundColor }, drop]} />
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { position: 'absolute', left: 0, top: 0 },
  drop: { width: DROP, height: DROP, borderRadius: DROP / 2 },
});
