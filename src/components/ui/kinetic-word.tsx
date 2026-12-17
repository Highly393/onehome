import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT } from '@/theme/motion';

import { Text } from './text';

/** Each letter punches up from below, leaning into the move, then settles with a little overshoot. */
const punch = {
  '0%': { opacity: 0, transform: [{ translateY: 26 }, { skewX: '-14deg' }, { scaleY: 1.35 }] },
  '55%': { opacity: 1, transform: [{ translateY: -4 }, { skewX: '4deg' }, { scaleY: 0.94 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }, { skewX: '0deg' }, { scaleY: 1 }] },
};

/**
 * A headline that arrives letter by letter, like the title card of a motion reel.
 * Screen readers hear the whole word once. Reduce Motion shows it still.
 */
export function KineticWord({ word, style, delay = 0, stagger = 38 }: { word: string; style?: StyleProp<TextStyle>; delay?: number; stagger?: number }) {
  const reduced = useReducedMotion();
  if (reduced) {
    return (
      <Text accessibilityRole="header" numberOfLines={1} style={style}>
        {word}
      </Text>
    );
  }
  const { marginTop, marginLeft, ...letterStyle } = StyleSheet.flatten(style) ?? {};
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={word} style={[styles.row, { marginTop, marginLeft }]}>
      {[...word].map((ch, i) => (
        <Animated.View
          key={`${ch}${i}`}
          style={{
            animationName: punch,
            animationDuration: 560,
            animationDelay: delay + i * stagger,
            animationFillMode: 'backwards',
            animationTimingFunction: EASE_OUT,
          }}>
          <Text style={letterStyle}>{ch === ' ' ? '\u00A0' : ch}</Text>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'nowrap' } });
