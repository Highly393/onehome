import { memo, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT } from '@/theme/motion';
import { useTheme } from '@/theme/theme-provider';

import { dotGrid } from './dot-font';

/**
 * Text drawn as an LED dot matrix (5×7 glyphs). Unlit dots show faintly, like
 * a real display. Screen readers hear `label` (or the text itself).
 */
export const DotMatrix = memo(function DotMatrix({
  text,
  dot = 3,
  gap = 1,
  color,
  dimColor,
  label,
  style,
}: {
  text: string;
  /** Diameter of one dot. */
  dot?: number;
  /** Space between dots. */
  gap?: number;
  color?: string;
  /** Colour of unlit dots; pass "transparent" to hide them. */
  dimColor?: string;
  label?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const on = color ?? colors.text;
  const off = dimColor ?? 'transparent';
  const grid = dotGrid(text);
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={label ?? text} style={[{ gap }, style]}>
      {grid.map((row, r) => (
        <View key={r} style={{ flexDirection: 'row', gap }}>
          {row.map((lit, c) => (
            <View key={c} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: lit ? on : off }} />
          ))}
        </View>
      ))}
    </View>
  );
});

/** Width a DotMatrix will take, so callers can size text to fit. */
export function dotMatrixWidth(text: string, dot: number, gap: number) {
  const cols = dotGrid(text)[0]!.length;
  return cols * dot + Math.max(0, cols - 1) * gap;
}

/** A progress meter made of dots: lit from the left, the rest dim. */
export function DotMeter({ value, color, count = 28, dot = 6 }: { value: number; color?: string; count?: number; dot?: number }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const lit = Math.round(Math.max(0, Math.min(1, value)) * count);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={styles.meter}>
      {Array.from({ length: count }, (_, i) => (
        <Animated.View
          key={i}
          style={{
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: i < lit ? (color ?? colors.primary) : colors.surfaceAlt,
            transitionProperty: reduced ? undefined : 'backgroundColor',
            transitionDuration: 300,
            transitionDelay: reduced ? undefined : i * 14,
            transitionTimingFunction: EASE_OUT,
          }}
        />
      ))}
    </View>
  );
}

/** A dotted rule that fills the space it is given. */
export function DotRule({ color, dot = 2.5, spacing = 5, style }: { color?: string; dot?: number; spacing?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const count = Math.max(0, Math.floor((width + spacing) / (dot + spacing)));
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[{ height: dot, flexDirection: 'row', gap: spacing, overflow: 'hidden' }, style]}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color ?? colors.border }} />
      ))}
    </View>
  );
}

const pulse = {
  '0%': { opacity: 0.25, transform: [{ scale: 0.8 }] },
  '40%': { opacity: 1, transform: [{ scale: 1.15 }] },
  '80%': { opacity: 0.25, transform: [{ scale: 0.8 }] },
  '100%': { opacity: 0.25, transform: [{ scale: 0.8 }] },
};

/** Three dots breathing in a wave. A small "working on it" mark. */
export function DotPulse({ color, dot = 6, count = 3 }: { color?: string; dot?: number; count?: number }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <View accessibilityLabel="Loading" style={{ flexDirection: 'row', gap: dot * 0.8 }}>
      {Array.from({ length: count }, (_, i) => (
        <Animated.View
          key={i}
          style={[
            { width: dot, height: dot, borderRadius: dot / 2, backgroundColor: color ?? colors.textMuted, opacity: reduced ? 0.6 : undefined },
            reduced
              ? null
              : { animationName: pulse, animationDuration: 1300, animationDelay: i * 160, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  meter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
