import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT } from '@/theme/motion';

const burst = {
  '0%': { opacity: 0, transform: [{ scale: 0.2 }] },
  '30%': { opacity: 1 },
  '100%': { opacity: 0, transform: [{ scale: 1 }] },
};

/**
 * A halftone ring of dots that blooms out from a point and fades: a small
 * celebration in the app's dot-matrix language. Plays once, on mount.
 */
export function DotBurst({ color, size = 64 }: { color: string; size?: number }) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  const rings = [
    { r: size * 0.5, n: 16, dot: 3.2 },
    { r: size * 0.34, n: 11, dot: 2.4 },
  ];
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.wrap, { width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2 }]}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { animationName: burst, animationDuration: 900, animationFillMode: 'forwards', animationTimingFunction: EASE_OUT },
        ]}>
        {rings.flatMap(({ r, n, dot }, ri) =>
          Array.from({ length: n }, (_, i) => {
            const a = (i / n) * Math.PI * 2 + ri * 0.3;
            return (
              <View
                key={`${ri}-${i}`}
                style={{
                  position: 'absolute',
                  left: size / 2 + Math.cos(a) * r - dot / 2,
                  top: size / 2 + Math.sin(a) * r - dot / 2,
                  width: dot,
                  height: dot,
                  borderRadius: dot / 2,
                  backgroundColor: color,
                }}
              />
            );
          }),
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { position: 'absolute', left: '50%', top: '50%' } });
