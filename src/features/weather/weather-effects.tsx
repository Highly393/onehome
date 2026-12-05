/**
 * Light weather drawn in OneHome's dot-matrix style: rain falls as short
 * chains of dots, snow as single dots, heat as a warm glow with rising
 * specks, humidity and fog as a breathing haze. Everything is decorative,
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
  const { scheme } = useTheme();
  if (effect === 'none') return null;

  const card = variant === 'card';
  const size = card ? box : { w: window.width, h: window.height };
  const onLayout = card ? (e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }) : undefined;
  // Ambient particles stay faint so text underneath always reads clearly.
  const ink = card ? 'rgba(255,255,255,0.9)' : scheme === 'dark' ? 'rgba(180,205,255,0.55)' : 'rgba(55,95,150,0.4)';
  const still = reduced;
  const showParticles = !!size && !(still && !card);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      style={[StyleSheet.absoluteFill, { overflow: 'hidden', opacity: card ? 1 : 0.75 }]}>
      {effect === 'heat' ? <HeatGlow card={card} still={still} /> : null}
      {effect === 'humid' || effect === 'fog' ? <Haze card={card} still={still} fog={effect === 'fog'} dark={scheme === 'dark'} /> : null}
      {effect === 'storm' && !still ? <Flash /> : null}
      {showParticles && size ? <Particles effect={effect} w={size.w} h={size.h} ink={ink} card={card} still={still} /> : null}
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

function Particles({ effect, w, h, ink, card, still }: { effect: WeatherEffect; w: number; h: number; ink: string; card: boolean; still: boolean }) {
  const kind = effect === 'rain' || effect === 'storm' ? 'drop' : effect === 'snow' ? 'flake' : effect === 'heat' ? 'speck' : null;
  const specs = useMemo<ParticleSpec[]>(() => {
    if (!kind) return [];
    const rand = seeded(kind.length * 97 + (card ? 7 : 3));
    const base = { drop: card ? 22 : 16, flake: card ? 18 : 14, speck: card ? 10 : 6 }[kind];
    const count = effect === 'storm' ? Math.round(base * 1.5) : base;
    return Array.from({ length: count }, () => ({
      x: rand() * w,
      y: rand() * h,
      delay: Math.round(rand() * (kind === 'drop' ? 1400 : 6000)),
      duration: kind === 'drop' ? Math.round((effect === 'storm' ? 650 : 900) + rand() * 500) * (card ? 0.6 : 1) : kind === 'flake' ? Math.round(7000 + rand() * 5000) : Math.round(6000 + rand() * 4000),
      drift: kind === 'drop' ? (effect === 'storm' ? -40 : -16) : kind === 'flake' ? (rand() - 0.5) * 60 : (rand() - 0.5) * 20,
      size: kind === 'drop' ? 2.4 : kind === 'flake' ? 2.5 + rand() * 2.5 : 2 + rand() * 1.5,
    }));
  }, [kind, effect, w, h, card]);
  if (!kind) return null;

  return (
    <>
      {specs.map((s, i) => (
        <Particle key={i} spec={s} kind={kind} h={h} ink={kind === 'speck' ? (card ? 'rgba(255,240,200,0.85)' : 'rgba(255,140,60,0.45)') : ink} still={still} />
      ))}
    </>
  );
}

function Particle({ spec, kind, h, ink, still }: { spec: ParticleSpec; kind: 'drop' | 'flake' | 'speck'; h: number; ink: string; still: boolean }) {
  const rising = kind === 'speck';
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

function HeatGlow({ card, still }: { card: boolean; still: boolean }) {
  const glow = card
    ? 'radial-gradient(90% 70% at 85% 0%, rgba(255,240,170,0.55) 0%, rgba(255,200,120,0) 70%)'
    : 'radial-gradient(140% 45% at 50% 0%, rgba(255,150,60,0.22) 0%, rgba(255,150,60,0) 70%)';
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
      ? `linear-gradient(0deg, rgba(150,170,200,${fog ? 0.16 : 0.1}) 0%, rgba(150,170,200,0) 55%)`
      : `linear-gradient(0deg, rgba(160,180,205,${fog ? 0.3 : 0.2}) 0%, rgba(160,180,205,0) 55%)`;
  const dots = card ? 'rgba(255,255,255,0.22)' : dark ? 'rgba(170,190,220,0.08)' : 'rgba(90,120,160,0.08)';
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        still ? null : { animationName: breathe, animationDuration: fog ? 5000 : 4000, animationDirection: 'alternate', animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
      ]}>
      <Wash gradient={mist} />
      {/* A low band of dots, like condensation on glass. */}
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: card ? '60%' : '35%' }}>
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
