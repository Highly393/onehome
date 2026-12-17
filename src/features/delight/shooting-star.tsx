import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Wash } from '@/components/ui/wash';

const streak = {
  '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: '-28deg' }] },
  '10%': { opacity: 1 },
  '70%': { opacity: 0.9 },
  '100%': { opacity: 0, transform: [{ translateX: -220 }, { translateY: 120 }, { rotate: '-28deg' }] },
};

/**
 * Now and then, at night, a shooting star crosses the sky card. Not every visit:
 * about one in four, a few seconds after Home opens. Never with reduced motion.
 */
export function ShootingStar({ chance = 0.25 }: { chance?: number }) {
  const reduced = useReducedMotion();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (reduced || Math.random() > chance) return;
    const t = setTimeout(() => setShow(true), 2500 + Math.random() * 6000);
    return () => clearTimeout(t);
  }, [reduced, chance]);
  if (!show) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={[styles.star, { animationName: streak, animationDuration: 1100, animationTimingFunction: 'ease-in', animationFillMode: 'forwards' }]}>
        <Wash gradient="linear-gradient(90deg, rgba(255,255,255,1) 0%, rgba(255,255,255,0) 100%)" />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  star: {
    position: 'absolute',
    top: '8%',
    right: '6%',
    width: 70,
    height: 1.5,
    borderRadius: 1,
    opacity: 0,
    overflow: 'hidden',
  },
});
