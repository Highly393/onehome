import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, Text, Wash } from '@/components/ui';
import { greetingFor } from '@/features/home/day-context';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';

/** How far up (as a share of the screen) a slow swipe must go to open. */
export const OPEN_AT = 0.22;
/** A quick flick opens from anywhere, as long as it's this fast (points per second, upwards). */
export const FLICK_VELOCITY = 900;

/** Whether a swipe that ended here should open the app. */
export function shouldOpen(translationY: number, velocityY: number, height: number): boolean {
  'worklet';
  if (height <= 0) return false;
  return -translationY >= height * OPEN_AT || (velocityY <= -FLICK_VELOCITY && translationY < -12);
}

const ORB = 168;
const glass = Platform.OS === 'ios' && isLiquidGlassAvailable();

// The slow colour drift around the orb's rim, like light on a soap bubble.
const shimmer = {
  '0%': { transform: [{ rotate: '0deg' }, { scale: 1 }] },
  '50%': { transform: [{ rotate: '180deg' }, { scale: 1.04 }] },
  '100%': { transform: [{ rotate: '360deg' }, { scale: 1 }] },
};
const breathe = {
  '0%': { transform: [{ translateY: 0 }, { scale: 1 }] },
  '50%': { transform: [{ translateY: -6 }, { scale: 1.015 }] },
  '100%': { transform: [{ translateY: 0 }, { scale: 1 }] },
};
const nudge = {
  '0%': { transform: [{ translateY: 0 }], opacity: 0.55 },
  '50%': { transform: [{ translateY: -8 }], opacity: 1 },
  '100%': { transform: [{ translateY: 0 }], opacity: 0.55 },
};

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * The welcome screen in front of OneHome. Swipe it up (or tap "Open") and it
 * lifts away: the glass orb floats up a little faster than the sheet, and the
 * home screen underneath settles into place.
 *
 * `progress` runs 0 (closed) to 1 (fully open) so the screen behind can move
 * with the finger. `onSwiped` is called once a swipe or tap asks to open; it
 * resolves to whether the app may open (false when Face ID was cancelled).
 */
export function SwipeToOpen({
  name,
  progress,
  onSwiped,
  onOpened,
}: {
  name?: string | null;
  progress: SharedValue<number>;
  onSwiped: () => Promise<boolean>;
  onOpened: () => void;
}) {
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const now = useClock();
  const drag = useSharedValue(0);
  const busy = useSharedValue(false);
  const passed = useSharedValue(false);

  const anim = <T extends object>(keyframes: T, ms: number, timing: 'linear' | 'ease-in-out' = 'ease-in-out') =>
    reduced ? null : { animationName: keyframes, animationDuration: ms, animationIterationCount: 'infinite' as const, animationTimingFunction: timing };

  const settle = (open: boolean) => {
    'worklet';
    if (open) {
      const done = (finished?: boolean) => {
        'worklet';
        if (finished) scheduleOnRN(onOpened);
      };
      if (reduced) {
        progress.set(withTiming(1, { duration: 220 }, done));
      } else {
        drag.set(withTiming(-height, { duration: 420, easing: Easing.bezier(0.2, 0.9, 0.25, 1) }));
        progress.set(withTiming(1, { duration: 420, easing: Easing.bezier(0.2, 0.9, 0.25, 1) }, done));
      }
    } else {
      busy.set(false);
      drag.set(withSpring(0, { damping: 18, stiffness: 180 }));
      progress.set(withSpring(0, { damping: 18, stiffness: 180 }));
    }
  };

  const ask = () => {
    onSwiped()
      .then((ok) => {
        if (ok) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
        settle(ok);
      })
      .catch(() => settle(false));
  };

  const open = () => {
    if (busy.get()) return;
    busy.set(true);
    ask();
  };

  const tick = () => {
    Haptics.selectionAsync().catch(() => undefined);
  };

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onUpdate: (e) => {
      if (busy.get()) return;
      // Free upwards; a little resistance if pulled down.
      const y = e.translationY < 0 ? e.translationY : e.translationY * 0.18;
      drag.set(y);
      progress.set(Math.max(0, Math.min(1, -y / height)));
      const over = -y >= height * OPEN_AT;
      if (over !== passed.get()) {
        passed.set(over);
        if (over) scheduleOnRN(tick);
      }
    },
    onDeactivate: (e) => {
      if (busy.get()) return;
      passed.set(false);
      if (shouldOpen(e.translationY, e.velocityY, height)) {
        busy.set(true);
        // Hold the sheet where the finger left it while Face ID (if on) asks.
        scheduleOnRN(ask);
      } else {
        settle(false);
      }
    },
  });

  const sheet = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - progress.get() }
      : {
          transform: [{ translateY: drag.get() }],
          borderBottomLeftRadius: interpolate(progress.get(), [0, 0.15], [0, 44], Extrapolation.CLAMP),
          borderBottomRightRadius: interpolate(progress.get(), [0, 0.15], [0, 44], Extrapolation.CLAMP),
        },
  );
  const orb = useAnimatedStyle(() =>
    reduced
      ? {}
      : {
          transform: [
            { translateY: interpolate(progress.get(), [0, 1], [0, -height * 0.35]) },
            { scale: interpolate(progress.get(), [0, 0.3, 1], [1, 1.12, 1.3], Extrapolation.CLAMP) },
          ],
          opacity: interpolate(progress.get(), [0, 0.55, 0.9], [1, 0.9, 0], Extrapolation.CLAMP),
        },
  );
  const hint = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.12], [1, 0], Extrapolation.CLAMP),
  }));

  const greeting = useMemo(() => {
    const first = name?.trim().split(/\s+/)[0];
    return first ? `${greetingFor(now)}, ${first}` : greetingFor(now);
  }, [name, now]);
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  const date = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

  const dark = scheme === 'dark';
  const wash = dark
    ? `radial-gradient(circle at 20% 15%, ${colors.primarySoft} 0%, transparent 55%), radial-gradient(circle at 85% 80%, rgba(142,140,255,0.16) 0%, transparent 50%)`
    : `radial-gradient(circle at 20% 15%, rgba(255,176,103,0.35) 0%, transparent 55%), radial-gradient(circle at 85% 80%, rgba(255,160,190,0.28) 0%, transparent 55%)`;

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        testID="swipe-to-open"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, overflow: 'hidden', borderCurve: 'continuous' }, sheet]}>
        <Wash gradient={wash} />

        <View style={{ alignItems: 'center', paddingTop: insets.top + 56, gap: 2 }} pointerEvents="none">
          <Text style={{ fontFamily: fonts.dot, fontSize: 76, lineHeight: 86, color: colors.text, fontVariant: ['tabular-nums'] }}>{time}</Text>
          <Text variant="bodyStrong" tone="textSecondary">
            {date}
          </Text>
        </View>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24 }} pointerEvents="none">
          <Animated.View style={orb}>
            <Animated.View style={[{ width: ORB, height: ORB, alignItems: 'center', justifyContent: 'center' }, anim(breathe, 5200)]}>
              {/* Rainbow rim */}
              <Animated.View
                style={[
                  {
                    position: 'absolute',
                    width: ORB + 10,
                    height: ORB + 10,
                    borderRadius: (ORB + 10) / 2,
                    opacity: dark ? 0.7 : 0.85,
                    borderWidth: 5,
                    borderTopColor: '#FF9AA2',
                    borderRightColor: '#FFD36E',
                    borderBottomColor: '#7CC8FF',
                    borderLeftColor: '#B59CFF',
                    boxShadow: '0 0 18px rgba(181,156,255,0.45)',
                  },
                  anim(shimmer, 9000, 'linear'),
                ]}
              />
              {glass ? (
                <GlassView
                  glassEffectStyle="clear"
                  colorScheme={dark ? 'dark' : 'light'}
                  style={{ width: ORB, height: ORB, borderRadius: ORB / 2, alignItems: 'center', justifyContent: 'center' }}>
                  <OrbFace />
                </GlassView>
              ) : (
                <View
                  style={{
                    width: ORB,
                    height: ORB,
                    borderRadius: ORB / 2,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: dark ? 'rgba(30,24,22,0.82)' : 'rgba(255,255,255,0.78)',
                    borderWidth: 1,
                    borderColor: dark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.95)',
                    experimental_backgroundImage: dark
                      ? 'radial-gradient(circle at 30% 25%, rgba(255,255,255,0.16) 0%, transparent 45%)'
                      : 'radial-gradient(circle at 30% 25%, rgba(255,255,255,1) 0%, rgba(255,255,255,0) 50%)',
                    boxShadow: dark ? '0 18px 40px rgba(0,0,0,0.45)' : '0 18px 40px rgba(232,97,60,0.18)',
                  }}>
                  <OrbFace />
                </View>
              )}
            </Animated.View>
          </Animated.View>
          <Text variant="heading" align="center">
            {greeting}
          </Text>
        </View>

        <Animated.View style={[{ alignItems: 'center', paddingBottom: insets.bottom + 28, gap: 6 }, hint]}>
          <Animated.View style={anim(nudge, 1800)} pointerEvents="none">
            <Icon name="chevron-up" size={26} color={colors.textSecondary} />
          </Animated.View>
          <Text
            variant="bodyStrong"
            tone="textSecondary"
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel="Open OneHome"
            accessibilityHint="Swipe up, or double tap, to open"
            testID="swipe-to-open-button"
            style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            Swipe up to open
          </Text>
          <View style={{ width: 134, height: 5, borderRadius: 3, backgroundColor: colors.text, opacity: 0.25, marginTop: 8 }} />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

function OrbFace() {
  return (
    <View
      style={{
        width: 72,
        height: 72,
        borderRadius: 20,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#EE7A48',
        experimental_backgroundImage: 'linear-gradient(160deg, #FFB067 0%, #E8613C 70%)',
        boxShadow: '0 8px 18px rgba(232,97,60,0.35)',
      }}>
      <Icon name="home" size={36} color="#FFFFFF" />
    </View>
  );
}
