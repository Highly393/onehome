import { View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

const pulse = {
  from: { transform: [{ scale: 1 }], opacity: 0.55 },
  to: { transform: [{ scale: 2.4 }], opacity: 0 },
};

/** A small "live" dot with a soft halo, for things happening right now. */
export function LiveDot({ color, size = 8 }: { color: string; size?: number }) {
  const reduced = useReducedMotion();
  return (
    <View style={{ width: size, height: size }} accessibilityLabel="Happening now">
      {reduced ? null : (
        <Animated.View
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            animationName: pulse,
            animationDuration: 1600,
            animationIterationCount: 'infinite',
            animationTimingFunction: 'ease-out',
          }}
        />
      )}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}
