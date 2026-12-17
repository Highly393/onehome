import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, FadeInDown, useReducedMotion } from 'react-native-reanimated';


/** Time between one item and the next in a cascade. Short, so the page assembles, not trickles. */
export const STAGGER = 55;

/**
 * Brings a block in with a short rise and fade, staggered by `index`, so a screen
 * assembles itself top to bottom like a title sequence. Plays once, on mount.
 */
export function Reveal({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      style={style}
      entering={
        reduced
          ? undefined
          : FadeInDown.withInitialValues({ opacity: 0, transform: [{ translateY: 14 }] })
              .delay(index * STAGGER)
              .duration(620)
              .easing(Easing.bezier(0.23, 1, 0.32, 1).factory()) /* the app's strong ease-out */
      }>
      {children}
    </Animated.View>
  );
}
