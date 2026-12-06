/**
 * Light weather drawn in OneHome's dot-matrix style: rain falls as short
 * chains of dots, snow as single dots, heat as a warm glow with rising
 * specks, humidity and fog as a breathing haze, and a clear sky as a warm
 * sun glow by day or twinkling stars at night. Everything is decorative,
 * ignores touches, and runs as CSS-style animations on the UI thread.
 * With Reduce Motion on, nothing moves: the ambient layer keeps only its
 * soft tint, and the Home card shows a still scene.
 */
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { DotField, Wash } from '@/components/ui';
import { seeded, type WeatherEffect } from '@/theme/ambient';
import { useTheme } from '@/theme/theme-provider';

export interface WeatherEffectsProps {
  effect: WeatherEffect;
  /** "ambient" floats faintly over every screen; "card" is bolder, inside the Home sky card. */
  variant?: 'ambient' | 'card';
}

export const WeatherEffects = memo(function WeatherEffects({ effect, variant = 'ambient' }: WeatherEffectsProps) {
  const window = useWindowDimensions();
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const reduced = useReducedMotion();
  const { scheme, phase } = useTheme();
  if (effect === 'none') return null;

  const card = variant === 'card';
  const night = phase === 'night';
  // The Home card draws its own stars on a clear night.
  if (card && effect === 'clear' && night) return null;
  const size = card ? box : { w: window.width, h: window.height };
  const onLayout = card ? (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }) : undefined;
  // Full-screen particles are clearly visible but thin, so text underneath still reads.
  const ink = card ? 'rgba(255,255,255,0.9)' : scheme === 'dark' ? 'rgba(190,210,255,0.7)' : 'rgba(50,90,150,0.5)';
  const still = reduced;
  const kind = particleKind(effect, night);
  // With Reduce Motion, falling weather is hidden outside the card; stars just stop twinkling.
  const showParticles = !!size && !!kind && !(still && !card && kind !== 'star');

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {effect === 'heat' ? <HeatGlow card={card} still={still} /> : null}
      {effect === 'clear' && !night ? <SunGlow card={card} still={still} phase={phase} /> : null}
      {effect === 'humid' || effect === 'fog' ? <Haze card={card} still={still} fog={effect === 'fog'} dark={scheme === 'dark'} /> : null}
      {effect === 'storm' && !still ? <Flash /> : null}
      {showParticles && size && kind ? <Particles effect={effect} kind={kind} w={size.w} h={size.h} ink={ink} card={card} still={still} dark={scheme === 'dark'} /> : null}
    </View>
  );
});

interface ParticleSpec {
  x: number;
  delay: number;
  duration: number;
  drift: number;
  size: number;
  y: number;
}

type Kind = 'drop' | 'flake' | 'speck' | 'mote' | 'star';

function particleKind(effect: WeatherEffect, night: boolean): Kind | null {
  if (effect === 'rain' || effect === 'storm') return 'drop';
  if (effect === 'snow') return 'flake';
  if (effect === 'heat') return 'speck';
  if (effect === 'clear') return night ? 'star' : 'mote';
  return null;
}

function Particles({ effect, kind, w, h, ink, card, still, dark }: { effect: WeatherEffect; kind: Kind; w: number; h: number; ink: string; card: boolean; still: boolean; dark: boolean }) {
  const specs = useMemo<ParticleSpec[]>(() => {
    const rand = seeded(kind.length * 97 + (card ? 7 : 3));
    if (kind === 'star') {
      return Array.from({ length: card ? 14 : 36 }, () => ({
        x: rand() * w,
        y: rand() * h,
        delay: Math.round(rand() * 4000),
        duration: Math.round(2500 + rand() * 3500),
        drift: 0,
        size: 1.6 + rand() * 1.8,
      }));
    }
    const base = { drop: card ? 22 : 34, flake: card ? 18 : 30, speck: card ? 10 : 12, mote: card ? 8 : 12 }[kind];
    const count = effect === 'storm' ? Math.round(base * 1.5) : base;
    return Array.from({ length: count }, () => ({
      x: rand() * w,
      y: rand() * h,
      delay: Math.round(rand() * (kind === 'drop' ? 1400 : 6000)),
      duration: kind === 'drop' ? Math.round((effect === 'storm' ? 650 : 900) + rand() * 500) * (card ? 0.6 : 1) : kind === 'flake' ? Math.round(7000 + rand() * 5000) : Math.round(6000 + rand() * 4000),
      drift: kind === 'drop' ? (effect === 'storm' ? -40 : -16) : kind === 'flake' ? (rand() - 0.5) * 60 : (rand() - 0.5) * 20,
      size: kind === 'drop' ? 2.4 : kind === 'flake' ? (card ? 2.5 : 3) + rand() * 2.5 : 2 + rand() * 1.5,
    }));
  }, [kind, effect, w, h, card]);

  const colorFor = (k: Kind) => {
    if (k === 'speck') return card ? 'rgba(255,240,200,0.85)' : 'rgba(255,140,60,0.55)';
    if (k === 'mote') return card ? 'rgba(255,248,215,0.85)' : dark ? 'rgba(255,220,150,0.55)' : 'rgba(240,160,60,0.5)';
    if (k === 'star') return card ? 'rgba(255,255,255,0.8)' : dark ? 'rgba(235,238,255,0.8)' : 'rgba(80,90,160,0.45)';
    return ink;
  };

  return (
    <>
      {specs.map((s, i) => (
        <Particle key={i} spec={s} kind={kind} h={h} ink={colorFor(kind)} still={still} />
      ))}
    </>
  );
}

function Particle({ spec, kind, h, ink, still }: { spec: ParticleSpec; kind: Kind; h: number; ink: string; still: boolean }) {
  if (kind === 'star') return <Star spec={spec} ink={ink} still={still} />;
  const rising = kind === 'speck' || kind === 'mote';
  const from = rising ? h + 10 : -24;
  const to = rising ? h * 0.35 : h + 24;
  const body =
    kind === 'drop' ? (
      // A falling chain of three dots, brightest at the bottom.
      <View style={{ gap: 2.5, alignItems: 'center' }}>
        {[0.3, 0.6, 1].map((o) => (
          <View key={o} style={{ width: spec.size, height: spec.size, borderRadius: spec.size / 2, backgroundColor: ink, opacity: o }} />
        ))}
      </View>
    ) : (
      <View style={{ width: spec.size, height: spec.size, borderRadius: spec.size / 2, backgroundColor: ink }} />
    );

  if (still) {
    return <View style={{ position: 'absolute', left: spec.x, top: spec.y }}>{body}</View>;
  }
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: spec.x,
        top: 0,
        opacity: 0,
        animationName: {
          '0%': { transform: [{ translateY: from }, { translateX: 0 }], opacity: rising ? 0 : 1 },
          '15%': { opacity: 1 },
          '85%': { opacity: 1 },
          '100%': { transform: [{ translateY: to }, { translateX: spec.drift }], opacity: rising ? 0 : 1 },
        },
        animationDuration: spec.duration,
        animationDelay: spec.delay,
        animationIterationCount: 'infinite',
        animationTimingFunction: 'linear',
      }}>
      {body}
    </Animated.View>
  );
}

const breathe = { from: { opacity: 0.55 }, to: { opacity: 1 } };
const twinkle = { '0%': { opacity: 0.25 }, '50%': { opacity: 1 }, '100%': { opacity: 0.25 } };

function Star({ spec, ink, still }: { spec: ParticleSpec; ink: string; still: boolean }) {
  const dot = { position: 'absolute' as const, left: spec.x, top: spec.y, width: spec.size, height: spec.size, borderRadius: spec.size / 2, backgroundColor: ink };
  if (still) return <View style={[dot, { opacity: 0.7 }]} />;
  return (
    <Animated.View
      style={[
        dot,
        { opacity: 0.25, animationName: twinkle, animationDuration: spec.duration, animationDelay: spec.delay, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
      ]}
    />
  );
}

/** Clear daytime sky: warm sunlight from the top corner, pinker at sunrise and sunset. */
function SunGlow({ card, still, phase }: { card: boolean; still: boolean; phase: string }) {
  const warm = phase === 'dawn' ? '255,170,110' : phase === 'dusk' ? '255,120,140' : '255,210,120';
  const glow = card
    ? `radial-gradient(80% 70% at 88% 0%, rgba(255,250,215,0.55) 0%, rgba(${warm},0) 70%)`
    : `radial-gradient(90% 40% at 90% 0%, rgba(${warm},0.32) 0%, rgba(${warm},0) 75%)`;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        still ? null : { animationName: breathe, animationDuration: 4500, animationDirection: 'alternate', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
      ]}>
      <Wash gradient={glow} />
    </Animated.View>
  );
}

function HeatGlow({ card, still }: { card: boolean; still: boolean }) {
  const glow = card
    ? 'radial-gradient(90% 70% at 85% 0%, rgba(255,240,170,0.55) 0%, rgba(255,200,120,0) 70%)'
    : 'radial-gradient(140% 50% at 50% 0%, rgba(255,150,60,0.3) 0%, rgba(255,150,60,0) 70%)';
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        still ? null : { animationName: breathe, animationDuration: 3200, animationDirection: 'alternate', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
      ]}>
      <Wash gradient={glow} />
    </Animated.View>
  );
}

function Haze({ card, still, fog, dark }: { card: boolean; still: boolean; fog: boolean; dark: boolean }) {
  const mist = card
    ? 'linear-gradient(0deg, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0) 70%)'
    : dark
      ? `linear-gradient(0deg, rgba(150,170,200,${fog ? 0.24 : 0.15}) 0%, rgba(150,170,200,0) 55%)`
      : `linear-gradient(0deg, rgba(160,180,205,${fog ? 0.38 : 0.26}) 0%, rgba(160,180,205,0) 55%)`;
  const dots = card ? 'rgba(255,255,255,0.22)' : dark ? 'rgba(170,190,220,0.12)' : 'rgba(90,120,160,0.12)';
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        still ? null : { animationName: breathe, animationDuration: fog ? 5000 : 4000, animationDirection: 'alternate', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
      ]}>
      <Wash gradient={mist} />
      {/* A low band of dots, like condensation on glass. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: card ? '60%' : '40%' }}>
        <DotField color={dots} pitch={card ? 9 : 10} dot={card ? 2.2 : 2} />
      </View>
    </Animated.View>
  );
}

function Flash() {
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: '#FFFFFF',
          opacity: 0,
          animationName: { '0%': { opacity: 0 }, '90%': { opacity: 0 }, '92%': { opacity: 0.16 }, '94%': { opacity: 0 }, '96%': { opacity: 0.08 }, '100%': { opacity: 0 } },
          animationDuration: 9000,
          animationIterationCount: 'infinite',
          animationTimingFunction: 'linear',
        },
      ]}
    />
  );
}
