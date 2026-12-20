import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT } from '@/theme/motion';

/** Time between one item and the next in a cascade. Short, so the page assembles, not trickles. */
export const STAGGER = 55;

const rise = {
  from: { opacity: 0, transform: [{ translateY: 14 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }] },
};

/**
 * Brings a block in with a short rise and fade, staggered by `index`, so a screen
 * assembles itself top to bottom like a title sequence. Plays once, on mount.
 *
 * This is a plain CSS-style keyframe animation of the block's own opacity and
 * transform, not a layout animation: layout animations on the web can leave a
 * block stranded at a scroll-dependent offset (seen in iPhone Safari), while a
 * keyframe never moves it out of the page's flow.
 */
export function Reveal({
  index = 0,
  delay = 0,
  children,
  style,
}: {
  index?: number;
  /** Extra wait before the cascade starts, in ms. */
  delay?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      style={[
        style,
        reduced
          ? null
          : { animationName: rise, animationDuration: 620, animationDelay: Math.max(0, delay) + index * STAGGER, animationFillMode: 'backwards', animationTimingFunction: EASE_OUT },
      ]}>
      {children}
    </Animated.View>
  );
}
