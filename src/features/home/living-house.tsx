import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Wash } from '@/components/ui';
import type { WeatherEffect } from '@/theme/ambient';
import { EASE_OUT } from '@/theme/motion';

import type { SkyPhase } from './day-context';
import { CAR, CHIMNEY, FIREFLIES, LAMPS, ROAD, SCENE_RATIO, stageFor, WINDOWS } from './house-map';

/** The same house and street, rendered once for each part of the day. */
export const HOUSE_SCENES: Record<SkyPhase, number> = {
  dawn: require('../../../assets/images/hero/dawn.webp'),
  day: require('../../../assets/images/hero/day.webp'),
  dusk: require('../../../assets/images/hero/dusk.webp'),
  night: require('../../../assets/images/hero/night.webp'),
};

const CARS: Record<SkyPhase, number> = {
  dawn: require('../../../assets/images/hero/car-dawn.webp'),
  day: require('../../../assets/images/hero/car-day.webp'),
  dusk: require('../../../assets/images/hero/car-dusk.webp'),
  night: require('../../../assets/images/hero/car-night.webp'),
};
const CLOUDS = [require('../../../assets/images/hero/cloud-one.webp'), require('../../../assets/images/hero/cloud-two.webp')] as const;

type Play = 'running' | 'paused';

/**
 * What moves in the Home picture: a car coming up the road, street lamps lighting one
 * after another, smoke from the chimney, someone passing a window, clouds by day and
 * fireflies at night. Everything is placed from the 3D model the picture was made with
 * (see house-map) and only moves and fades. This one stops while Home is out of sight.
 */
export const LivingHouse = memo(function LivingHouse({ phase, effect }: { phase: SkyPhase; effect: WeatherEffect }) {
  const focused = useIsFocused();
  return <MovingHouse phase={phase} effect={effect} play={focused ? 'running' : 'paused'} />;
});

/** The same, for places outside the navigator (the welcome screen), where nothing has "focus". */
export const MovingHouse = memo(function MovingHouse({ phase, effect, play = 'running' }: { phase: SkyPhase; effect: WeatherEffect; play?: Play }) {
  const reduced = useReducedMotion();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  if (reduced) return null;
  const stage = box && stageFor(box.w, box.h);
  const lit = phase === 'dusk' || phase === 'night';
  const wet = effect === 'rain' || effect === 'storm' || effect === 'snow';
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={StyleSheet.absoluteFill}>
      {stage ? (
        <View key={phase} style={{ position: 'absolute', left: stage.left, top: stage.top, width: stage.w, height: stage.h }}>
          {lit ? null : <Clouds w={stage.w} play={play} soft={phase === 'dawn'} />}
          {lit ? <Lamps w={stage.w} play={play} /> : null}
          <Car w={stage.w} phase={phase} play={play} />
          {phase === 'day' ? null : <Smoke w={stage.w} play={play} />}
          {lit ? <Passers w={stage.w} play={play} /> : null}
          {phase === 'night' && !wet ? <Fireflies w={stage.w} play={play} /> : null}
        </View>
      ) : null}
    </View>
  );
});

const px = (w: number, [x, y]: readonly [number, number, number?]) => ({ x: x * w, y: y * w * SCENE_RATIO });

/** Drives in from the far end of the street and on past the gate, then leaves the road empty for a while. */
function Car({ w, phase, play }: { w: number; phase: SkyPhase; play: Play }) {
  const size = CAR.size * w;
  const drive = useMemo(() => {
    const share = 38; // per cent of the loop spent driving
    const frames: Record<string, object> = {};
    ROAD.forEach(([x, y, scale], i) => {
      const at = px(w, [x, y]);
      frames[`${Math.round((i / (ROAD.length - 1)) * share * 100) / 100}%`] = {
        opacity: i === 0 ? 0 : 1,
        transform: [{ translateX: at.x - size / 2 }, { translateY: at.y - size / 2 }, { scale }],
      };
    });
    const end = px(w, ROAD[ROAD.length - 1]!);
    const parked = [{ translateX: end.x - size / 2 }, { translateY: end.y - size / 2 }, { scale: ROAD[ROAD.length - 1]![2] }];
    frames[`${share + 0.5}%`] = { opacity: 0, transform: parked };
    frames['100%'] = { opacity: 0, transform: parked };
    return frames;
  }, [w, size]);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        width: size,
        height: size,
        opacity: 0,
        animationName: drive,
        animationDuration: 24_000,
        animationDelay: 1400,
        animationIterationCount: 'infinite',
        animationTimingFunction: 'linear',
        animationPlayState: play,
      }}>
      {phase === 'day' ? null : (
        // Headlights on the road ahead.
        <View style={{ position: 'absolute', left: -size * 0.35, top: size * 0.05, width: size * 1.5, height: size * 1.5 }}>
          <Wash gradient="radial-gradient(circle closest-side at center, rgba(255,226,150,0.5) 0%, rgba(255,214,120,0.16) 45%, rgba(255,214,120,0) 100%)" />
        </View>
      )}
      <Image source={CARS[phase]} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} />
    </Animated.View>
  );
}

const ignite = {
  '0%': { opacity: 0, transform: [{ scale: 0.2 }] },
  '30%': { opacity: 1, transform: [{ scale: 1.25 }] },
  '45%': { opacity: 0.35, transform: [{ scale: 0.9 }] },
  '100%': { opacity: 0.85, transform: [{ scale: 1 }] },
};

/** The street lights itself, lamp by lamp, from the hills down to your door. */
function Lamps({ w, play }: { w: number; play: Play }) {
  return LAMPS.map(([x, y, scale], i) => {
    const size = w * 0.15 * scale;
    const at = px(w, [x, y]);
    return (
      <Animated.View
        key={i}
        style={{
          position: 'absolute',
          left: at.x - size / 2,
          top: at.y - size / 2,
          width: size,
          height: size,
          opacity: 0.85,
          animationName: ignite,
          animationDuration: 700,
          animationDelay: 500 + i * 130,
          animationFillMode: 'backwards',
          animationTimingFunction: EASE_OUT,
          animationPlayState: play,
        }}>
        <Wash gradient="radial-gradient(circle closest-side at center, rgba(255,226,160,0.85) 0%, rgba(255,206,120,0.28) 40%, rgba(255,190,100,0) 100%)" />
      </Animated.View>
    );
  });
}

function Smoke({ w, play }: { w: number; play: Play }) {
  const size = w * 0.085;
  const at = px(w, CHIMNEY);
  const puff = useMemo(
    () => ({
      '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.35 }] },
      '12%': { opacity: 0.8 },
      '100%': { opacity: 0, transform: [{ translateX: w * 0.09 }, { translateY: -w * 0.24 }, { scale: 1.9 }] },
    }),
    [w],
  );
  return [0, 1, 2, 3, 4, 5].map((i) => (
    <Animated.View
      key={i}
      style={{
        position: 'absolute',
        left: at.x - size / 2,
        top: at.y - size / 2,
        width: size,
        height: size,
        opacity: 0,
        animationName: puff,
        animationDuration: 6600,
        animationDelay: i * 1100,
        animationIterationCount: 'infinite',
        animationTimingFunction: 'ease-out',
        animationPlayState: play,
      }}>
      <Wash gradient="radial-gradient(circle closest-side at center, rgba(255,240,232,0.75) 0%, rgba(255,232,224,0.4) 50%, rgba(255,232,224,0) 100%)" />
    </Animated.View>
  ));
}

/** Someone is home: a shape crosses a lit window, stops for a moment, and goes back. */
function Passers({ w, play }: { w: number; play: Play }) {
  return WINDOWS.map((win, i) => <Passer key={i} w={w} win={win} index={i} play={play} />);
}

function Passer({ w, win, index, play }: { w: number; win: (typeof WINDOWS)[number]; index: number; play: Play }) {
  const at = px(w, [win.x, win.y]);
  const width = win.w * w;
  const height = win.h * w * SCENE_RATIO;
  const body = height * win.tall;
  const walk = useMemo(() => {
    const x = (to: number) => ({ transform: [{ translateX: to }] });
    const out = -body;
    const middle = width * 0.5 - body * 0.36;
    return { '0%': x(out), '18%': x(middle), '46%': x(middle), '62%': x(width + body * 0.2), '100%': x(width + body * 0.2) };
  }, [width, body]);
  return (
    <View style={{ position: 'absolute', left: at.x, top: at.y, width, height, overflow: 'hidden', transform: [{ skewY: '-5deg' }] }}>
      <Animated.View
        style={{
          position: 'absolute',
          bottom: -body * 0.12,
          width: body * 0.72,
          height: body,
          alignItems: 'center',
          opacity: 0.6,
          transform: [{ translateX: -body }],
          animationName: walk,
          animationDuration: 11_000 + index * 3700,
          animationDelay: 2200 + index * 3100,
          animationIterationCount: 'infinite',
          animationTimingFunction: 'ease-in-out',
          animationPlayState: play,
        }}>
        <View style={{ width: body * 0.36, height: body * 0.36, borderRadius: body * 0.18, backgroundColor: SHADE }} />
        <View style={{ width: body * 0.66, height: body * 0.7, marginTop: body * 0.03, borderTopLeftRadius: body * 0.3, borderTopRightRadius: body * 0.3, backgroundColor: SHADE }} />
      </Animated.View>
    </View>
  );
}
const SHADE = '#7A3B1D';

function Clouds({ w, play, soft }: { w: number; play: Play; soft: boolean }) {
  return CLOUDS.map((source, i) => <Cloud key={i} source={source} w={w} index={i} play={play} soft={soft} />);
}

function Cloud({ source, w, index, play, soft }: { source: number; w: number; index: number; play: Play; soft: boolean }) {
  const width = w * (index ? 0.36 : 0.5);
  const cross = useMemo(() => ({ from: { transform: [{ translateX: -width }] }, to: { transform: [{ translateX: w * 1.05 }] } }), [w, width]);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: w * SCENE_RATIO * (index ? 0.27 : 0.29),
        width,
        height: width / 2,
        opacity: soft ? 0.5 : 0.92,
        animationName: cross,
        animationDuration: index ? 74_000 : 52_000,
        // Already part of the way over, so the sky is never empty at first.
        animationDelay: index ? -44_000 : -14_000,
        animationIterationCount: 'infinite',
        animationTimingFunction: 'linear',
        animationPlayState: play,
      }}>
      <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} />
    </Animated.View>
  );
}

function Fireflies({ w, play }: { w: number; play: Play }) {
  const size = w * 0.04;
  const drift = useMemo(
    () => ({
      '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }] },
      '25%': { opacity: 1, transform: [{ translateX: w * 0.02 }, { translateY: -w * 0.03 }] },
      '50%': { opacity: 0.15, transform: [{ translateX: w * 0.045 }, { translateY: -w * 0.02 }] },
      '75%': { opacity: 1, transform: [{ translateX: w * 0.03 }, { translateY: -w * 0.055 }] },
      '100%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: -w * 0.07 }] },
    }),
    [w],
  );
  return FIREFLIES.map((spot, i) => {
    const at = px(w, spot);
    return (
      <Animated.View
        key={i}
        style={{
          position: 'absolute',
          left: at.x,
          top: at.y,
          width: size,
          height: size,
          opacity: 0,
          animationName: drift,
          animationDuration: 5200 + i * 640,
          animationDelay: 900 + i * 730,
          animationIterationCount: 'infinite',
          animationTimingFunction: 'ease-in-out',
          animationPlayState: play,
        }}>
        <Wash gradient="radial-gradient(circle closest-side at center, #FFF6B8 0%, rgba(214,255,120,0.55) 26%, rgba(190,240,90,0) 90%)" />
      </Animated.View>
    );
  });
}
