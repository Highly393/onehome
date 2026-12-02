import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

/**
 * Two soft shapes that slowly melt into each other, like something alive.
 * Each corner's curve drifts on its own, so the outline never quite repeats.
 */
const morphA = {
  '0%': { borderTopLeftRadius: '62%', borderTopRightRadius: '38%', borderBottomRightRadius: '56%', borderBottomLeftRadius: '44%', transform: [{ rotate: '0deg' }, { scaleX: 1 }, { scaleY: 1 }] },
  '33%': { borderTopLeftRadius: '40%', borderTopRightRadius: '60%', borderBottomRightRadius: '38%', borderBottomLeftRadius: '62%', transform: [{ rotate: '110deg' }, { scaleX: 1.08 }, { scaleY: 0.94 }] },
  '66%': { borderTopLeftRadius: '55%', borderTopRightRadius: '45%', borderBottomRightRadius: '64%', borderBottomLeftRadius: '36%', transform: [{ rotate: '230deg' }, { scaleX: 0.95 }, { scaleY: 1.06 }] },
  '100%': { borderTopLeftRadius: '62%', borderTopRightRadius: '38%', borderBottomRightRadius: '56%', borderBottomLeftRadius: '44%', transform: [{ rotate: '360deg' }, { scaleX: 1 }, { scaleY: 1 }] },
};

const morphB = {
  '0%': { borderTopLeftRadius: '45%', borderTopRightRadius: '55%', borderBottomRightRadius: '40%', borderBottomLeftRadius: '60%', transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '0deg' }] },
  '50%': { borderTopLeftRadius: '60%', borderTopRightRadius: '40%', borderBottomRightRadius: '58%', borderBottomLeftRadius: '42%', transform: [{ translateX: 8 }, { translateY: -6 }, { rotate: '-160deg' }] },
  '100%': { borderTopLeftRadius: '45%', borderTopRightRadius: '55%', borderBottomRightRadius: '40%', borderBottomLeftRadius: '60%', transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '-360deg' }] },
};

export function Blob({
  size,
  color,
  secondColor,
  speed = 1,
  style,
}: {
  size: number;
  color: string;
  /** A second, offset shape that drifts against the first. */
  secondColor?: string;
  /** 1 is a slow breath (about 14 s a turn); 2 is twice as fast. */
  speed?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const anim = (name: typeof morphA | typeof morphB, ms: number) =>
    reduced ? null : { animationName: name, animationDuration: ms / speed, animationIterationCount: 'infinite' as const, animationTimingFunction: 'ease-in-out' as const };
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[{ width: size, height: size }, style]}>
      {secondColor ? (
        <Animated.View
          style={[
            { position: 'absolute', left: size * 0.14, top: size * 0.1, width: size * 0.86, height: size * 0.86, backgroundColor: secondColor, borderRadius: size * 0.45 },
            anim(morphB, 11000),
          ]}
        />
      ) : null}
      <Animated.View style={[{ width: size, height: size, backgroundColor: color, borderRadius: size * 0.5 }, anim(morphA, 14000)]} />
    </View>
  );
}
