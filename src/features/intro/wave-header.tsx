import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { Children, isValidElement, useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/back-button';
import { Reveal, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { EASE_OUT_FN, introRevealDelay } from './brand-intro';
import { waveInks } from '@/theme/tokens';

/** Height of the settled band below the safe area. */
const BAND = 300;
const SETTLE_MS = 950;
const SETTLE_DELAY = 120;
/** How high the page-coloured arc at the bottom of the band rises in the middle. */
const CURVE = 36;

/**
 * Layered swells of colour hanging from the top of the band, back to front. Each is a big
 * circle: `d` is its diameter and `x` its left edge, both in screen widths; `h` is how far
 * below the band's top its lowest point reaches. Front swells are shorter and darker,
 * so the band reads night → blue → violet → pink → amber from the top down.
 */
const SWELLS = [
  { d: 2.7, x: -1.55, h: 150, color: waveInks.layers[4], drift: 7800 },
  { d: 2.1, x: 0.1, h: 128, color: waveInks.layers[3], drift: 6900 },
  { d: 2.5, x: -1.3, h: 106, color: waveInks.layers[2], drift: 8300 },
  { d: 1.9, x: 0.15, h: 84, color: waveInks.layers[1], drift: 6100 },
  { d: 2.3, x: -1.0, h: 62, color: waveInks.layers[0], drift: 7400 },
] as const;

/**
 * Auth screen frame: a deep night band of drifting colour swells with the title under them.
 * On arrival the band fills the screen and then settles to the top while the swells drop
 * in and the form rises up underneath, one row after another.
 */
export function WaveScaffold({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const { colors, spacing } = useTheme();
  const { height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const settled = insets.top + BAND;
  const height = useSharedValue(reduced ? settled : H);
  // On a cold start the launch intro is still on top: wait for its waves to pass first.
  const [lead] = useState(() => introRevealDelay(reduced));

  useEffect(() => {
    if (reduced) return;
    height.set(withDelay(lead + SETTLE_DELAY, withTiming(settled, { duration: SETTLE_MS, easing: EASE_OUT_FN })));
  }, [height, settled, reduced, lead]);

  // The band is always dark, so the clock and battery go white while it's on screen.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('auto');
    }, []),
  );

  const band = useAnimatedStyle(() => ({ height: height.get() }));
  const rows = Children.toArray(children).filter(isValidElement);
  const formDelay = reduced ? 0 : lead + SETTLE_DELAY + SETTLE_MS * 0.45;

  return (
    <Screen contentStyle={{ paddingHorizontal: 0, paddingTop: 0, gap: 0 }}>
      <Animated.View style={[styles.band, band]}>
        <WaveSwells top={insets.top} animate={!reduced} lead={lead} />
        <View style={[styles.bandTop, { paddingTop: insets.top + spacing.lg, paddingHorizontal: spacing.xl }]}>
          <BackButton />
        </View>
        <View style={[styles.title, { paddingHorizontal: spacing.xl, bottom: 52 }]}>
          <Reveal index={0} delay={formDelay - 140}>
            <Text variant="display" accessibilityRole="header" style={{ color: '#FFFFFF' }}>
              {title}
            </Text>
          </Reveal>
          {subtitle ? (
            <Reveal index={1} delay={formDelay - 140}>
              <Text style={{ color: 'rgba(255,255,255,0.74)' }}>{subtitle}</Text>
            </Reveal>
          ) : null}
        </View>
      </Animated.View>
      <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.lg, backgroundColor: colors.background }}>
        {rows.map((row, i) => (
          <Reveal key={row.key ?? i} index={i} delay={formDelay}>
            {row}
          </Reveal>
        ))}
      </View>
    </Screen>
  );
}

/** The colour swells on their own, dropping in and then slowly drifting. A page-coloured curve closes the band. */
export function WaveSwells({ top = 0, animate = true, lead = 0 }: { top?: number; animate?: boolean; lead?: number }) {
  const { colors } = useTheme();
  const { width: W } = useWindowDimensions();
  // Radius of a circle whose arc rises CURVE px across the full width.
  const R = (W * W) / 4 / (2 * CURVE) + CURVE / 2;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {SWELLS.map((s, i) => (
        <Swell key={s.color} index={i} color={s.color} d={s.d * W} x={s.x * W} depth={top + s.h} drift={s.drift} amp={W * 0.06} animate={animate} lead={lead} />
      ))}
      {/* The page colour rises into the band as one gentle arc, centred, meeting the sides just above the bottom. */}
      <View style={[styles.swell, { backgroundColor: colors.background, width: 2 * R, height: 2 * R, borderRadius: R, left: W / 2 - R, bottom: CURVE + 4 - 2 * R }]} />
    </View>
  );
}

function Swell(props: { index: number; color: string; d: number; x: number; depth: number; drift: number; amp: number; animate: boolean; lead: number }) {
  const { index, color, d, x, depth, drift, amp, animate, lead } = props;
  const t = useSharedValue(0);
  const enter = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (!animate) return;
    const ease = Easing.inOut(Easing.sin);
    // Back swells land first, front ones last, like layers of paper falling into place.
    enter.set(withDelay(lead + SETTLE_DELAY + index * 80, withTiming(1, { duration: 900, easing: EASE_OUT_FN })));
    t.set(withRepeat(withSequence(withTiming(1, { duration: drift, easing: ease }), withTiming(-1, { duration: drift, easing: ease })), -1, true));
  }, [t, enter, drift, index, animate, lead]);
  const dir = index % 2 ? 1 : -1;
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: t.get() * amp * dir + (1 - enter.get()) * amp * 3 * dir }, { translateY: (1 - enter.get()) * -(depth + 40) + Math.abs(t.get()) * 6 }],
  }));
  return <Animated.View style={[styles.swell, { backgroundColor: color, width: d, height: d, borderRadius: d / 2, left: x, top: depth - d }, style]} />;
}

const styles = StyleSheet.create({
  band: { backgroundColor: waveInks.night, overflow: 'hidden' },
  bandTop: { position: 'absolute', left: 0, right: 0, top: 0, flexDirection: 'row' },
  title: { position: 'absolute', left: 0, right: 0, gap: 6 },
  swell: { position: 'absolute' },
});
