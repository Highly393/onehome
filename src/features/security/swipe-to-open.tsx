import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Text, Wash } from '@/components/ui';
import { greetingFor, skyGradients, type SkyPhase } from '@/features/home/day-context';
import { DOOR, SCENE_RATIO, stageFor } from '@/features/home/house-map';
import { heroIsDark } from '@/features/home/lead';
import { HOUSE_SCENES, MovingHouse } from '@/features/home/living-house';
import { useNeighbourhood } from '@/features/neighbourhood/api';
import { NeighbourhoodView } from '@/features/neighbourhood/neighbourhood-view';
import { fonts } from '@/theme/fonts';
import { EASE_OUT } from '@/theme/motion';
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

/** How far open the door stands while Face ID (if on) is asked. */
const AJAR = 0.3;

/** The front door's colour in each picture, and the light behind it. */
const DOOR_PAINT: Record<SkyPhase, string> = { dawn: '#1F4A40', day: '#2C5870', dusk: '#31563F', night: '#2F5944' };
const LAMPLIGHT = '#FFE2A6';

// The camera settles back as the screen appears.
const arrive = { from: { transform: [{ scale: 1.14 }] }, to: { transform: [{ scale: 1 }] } };
const rise = { from: { opacity: 0, transform: [{ translateY: 18 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
// A spark of light climbing its track, showing which way to swipe.
const climb = {
  '0%': { opacity: 0, transform: [{ translateY: 30 }] },
  '20%': { opacity: 1 },
  '65%': { opacity: 1, transform: [{ translateY: 0 }] },
  '80%': { opacity: 0, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: 30 }] },
};
// The porch light, breathing.
const glow = { '0%': { opacity: 0.45 }, '50%': { opacity: 1 }, '100%': { opacity: 0.45 } };

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * The welcome screen in front of OneHome: your house under the real sky. Swipe up and
 * the front door swings open, you move towards it, the light inside fills the screen
 * and Home is there. With your own streets saved, it moves in towards your home on them.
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
  const { phase } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const now = useClock();
  const streets = useNeighbourhood();
  const busy = useSharedValue(false);
  const passed = useSharedValue(false);
  const start = useSharedValue(0);

  const settle = (open: boolean) => {
    'worklet';
    if (open) {
      const done = (finished?: boolean) => {
        'worklet';
        if (finished) scheduleOnRN(onOpened);
      };
      progress.set(withTiming(1, reduced ? { duration: 220 } : { duration: 760, easing: Easing.bezier(0.45, 0, 0.2, 1) }, done));
    } else {
      busy.set(false);
      progress.set(withTiming(0, { duration: 380, easing: Easing.bezier(0.23, 1, 0.32, 1) }));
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

  // The latch: felt once the swipe has gone far enough to open.
  const latch = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
  };

  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    onActivate: () => {
      start.set(progress.get());
    },
    onUpdate: (e) => {
      if (busy.get()) return;
      progress.set(Math.max(0, Math.min(1, start.get() - e.translationY / height)));
      const over = -e.translationY >= height * OPEN_AT;
      if (over !== passed.get()) {
        passed.set(over);
        if (over) scheduleOnRN(latch);
      }
    },
    onDeactivate: (e) => {
      if (busy.get()) return;
      passed.set(false);
      if (shouldOpen(e.translationY, e.velocityY, height)) {
        busy.set(true);
        // Leave the door ajar while Face ID (if on) asks, then walk in.
        if (!reduced && progress.get() < AJAR) progress.set(withTiming(AJAR, { duration: 180 }));
        scheduleOnRN(ask);
      } else {
        settle(false);
      }
    },
  });

  // Where the picture lands on this screen, and the point the camera heads for.
  const stage = stageFor(width, height);
  const ownStreets = !!streets.data;
  const door = {
    left: stage.left + DOOR.x * stage.w,
    top: stage.top + DOOR.y * stage.w * SCENE_RATIO,
    w: DOOR.w * stage.w,
    h: DOOR.h * stage.w * SCENE_RATIO,
  };
  const aim = ownStreets ? { x: width / 2, y: height * 0.62 } : { x: door.left + door.w / 2, y: door.top + door.h / 2 };

  const layer = useAnimatedStyle(() => ({
    opacity: reduced ? 1 - progress.get() : interpolate(progress.get(), [0.74, 1], [1, 0], Extrapolation.CLAMP),
  }));
  const camera = useAnimatedStyle(() => {
    if (reduced) return {};
    const p = progress.get();
    const toMiddle = interpolate(p, [0, AJAR, 1], [0, 0.3, 1], Extrapolation.CLAMP);
    return {
      transform: [
        { translateX: (width / 2 - aim.x) * toMiddle },
        { translateY: (height / 2 - aim.y) * toMiddle },
        { scale: interpolate(p, [0, AJAR, 1], [1, 1.6, 5], Extrapolation.CLAMP) },
      ],
    };
  });
  const doorway = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0, 0.04], [0, 1], Extrapolation.CLAMP) }));
  const leaf = useAnimatedStyle(() => ({
    transform: [{ scaleX: interpolate(progress.get(), [0.02, AJAR], [1, 0.14], Extrapolation.CLAMP) }],
  }));
  const spill = useAnimatedStyle(() => ({ opacity: interpolate(progress.get(), [0.04, AJAR], [0, 1], Extrapolation.CLAMP) }));
  // The light from inside takes over the whole screen as you step through.
  const flood = useAnimatedStyle(() => ({
    opacity: reduced ? 0 : interpolate(progress.get(), [AJAR, 0.76], [0, 1], Extrapolation.CLAMP),
  }));
  // The words lift away faster than the house comes closer.
  const sky = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.28], [1, 0], Extrapolation.CLAMP),
    transform: reduced ? [] : [{ translateY: -progress.get() * height * 0.4 }],
  }));
  const hint = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.12], [1, 0], Extrapolation.CLAMP),
  }));

  const greeting = useMemo(() => {
    const first = name?.trim().split(/\s+/)[0];
    return first ? `${greetingFor(now)}, ${first}` : greetingFor(now);
  }, [name, now]);
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M$/i, '');
  const date = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });

  const darkSky = heroIsDark(phase, 'none');
  const ink = darkSky ? '#FFFFFF' : '#0A1222';
  const enter = (delay: number) =>
    reduced
      ? null
      : { animationName: rise, animationDuration: 700, animationDelay: delay, animationFillMode: 'backwards' as const, animationTimingFunction: EASE_OUT };
  const loop = <T extends object>(keyframes: T, ms: number) =>
    reduced ? null : { animationName: keyframes, animationDuration: ms, animationIterationCount: 'infinite' as const, animationTimingFunction: 'ease-in-out' as const };

  return (
    <GestureDetector gesture={pan}>
      <Animated.View testID="swipe-to-open" style={[StyleSheet.absoluteFill, { backgroundColor: skyGradients[phase].base, overflow: 'hidden' }, layer]}>
        <StatusBar style={darkSky ? 'light' : 'dark'} />

        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transformOrigin: [aim.x, aim.y, 0] }, camera]}>
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transformOrigin: [aim.x, aim.y, 0] },
              reduced ? null : { animationName: arrive, animationDuration: 1800, animationTimingFunction: EASE_OUT },
            ]}>
            {streets.data ? (
              <NeighbourhoodView saved={streets.data} phase={phase} />
            ) : streets.isLoading ? null : (
              <>
                <Image source={HOUSE_SCENES[phase]} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="bottom" allowDownscaling={false} accessible={false} />
                <MovingHouse phase={phase} effect="none" />
                {/* Light falling out of the doorway onto the path. */}
                <Animated.View style={[{ position: 'absolute', left: door.left - door.w * 1.5, top: door.top, width: door.w * 4, height: door.h * 2.4 }, spill]}>
                  <Wash gradient="radial-gradient(ellipse closest-side at center, rgba(255,214,130,0.75) 0%, rgba(255,200,110,0.3) 45%, rgba(255,190,100,0) 100%)" />
                </Animated.View>
                {phase === 'day' ? null : (
                  <Animated.View style={[{ position: 'absolute', left: door.left - door.w, top: door.top - door.h * 0.7, width: door.w * 3, height: door.h * 1.6 }, loop(glow, 3600)]}>
                    <Wash gradient="radial-gradient(ellipse closest-side at center, rgba(255,196,110,0.5) 0%, rgba(255,180,90,0) 100%)" />
                  </Animated.View>
                )}
                <Animated.View
                  testID="front-door"
                  style={[{ position: 'absolute', left: door.left, top: door.top, width: door.w, height: door.h, overflow: 'hidden', transform: [{ skewY: `${DOOR.lean}deg` }] }, doorway]}>
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: LAMPLIGHT }]} />
                  <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: DOOR_PAINT[phase], transformOrigin: 'right' }, leaf]} />
                </Animated.View>
              </>
            )}
          </Animated.View>
        </Animated.View>

        <Wash
          gradient={
            darkSky
              ? 'linear-gradient(180deg, rgba(20,8,44,0.55) 0%, rgba(20,8,44,0.25) 30%, rgba(20,8,44,0) 45%, rgba(5,8,18,0) 70%, rgba(5,8,18,0.7) 100%)'
              : 'linear-gradient(180deg, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0.25) 30%, rgba(255,255,255,0) 45%, rgba(5,12,20,0) 70%, rgba(5,12,20,0.6) 100%)'
          }
        />

        <Animated.View style={[{ alignItems: 'center', paddingTop: insets.top + 36, paddingHorizontal: 24 }, sky]} pointerEvents="none">
          <Animated.View style={[{ alignItems: 'center' }, enter(150)]}>
            <Text variant="bodyStrong" style={{ color: ink }}>
              {date}
            </Text>
            <Text
              maxFontSizeMultiplier={1.1}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontFamily: fonts.dot, fontSize: 104, lineHeight: 116, color: ink, fontVariant: ['tabular-nums'] }}>
              {time}
            </Text>
          </Animated.View>
          <Animated.View style={enter(320)}>
            <Text variant="title" align="center" style={{ color: ink }}>
              {greeting}
            </Text>
          </Animated.View>
        </Animated.View>

        <View style={{ flex: 1 }} />

        <Animated.View style={[{ alignItems: 'center', paddingBottom: insets.bottom + 18 }, hint]}>
          <Animated.View style={[{ alignItems: 'center', gap: 10 }, enter(600)]}>
            <View pointerEvents="none" style={{ width: 8, height: 38, alignItems: 'center' }}>
              <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.28)' }} />
              <Animated.View
                style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF', boxShadow: '0 0 12px 3px rgba(255,226,166,0.9)' }, loop(climb, 2400)]}
              />
            </View>
            <Text
              variant="bodyStrong"
              onPress={open}
              accessibilityRole="button"
              accessibilityLabel="Open OneHome"
              accessibilityHint="Swipe up, or double tap, to open"
              testID="swipe-to-open-button"
              style={{ color: '#FFFFFF', paddingHorizontal: 24, paddingVertical: 10, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 8 }}>
              Swipe up to open
            </Text>
          </Animated.View>
        </Animated.View>

        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#FFF1D6' }, flood]}>
          <Wash gradient="radial-gradient(circle at center, #FFFDF6 0%, #FFEFCB 45%, #FFD79A 100%)" />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}
