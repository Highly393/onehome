import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { fonts } from '@/theme/fonts';
import { EASE_GLIDE } from '@/theme/motion';
import { softInk } from '@/theme/tokens';

import { HeroObject } from './hero-objects';
import { arrival, cover, PARALLAX, SLIDES, wordSize, type Piece, type Slide } from './slides';

const WIPE_MS = 970;
const RUN_T = 1.34; // keep counting past the wipe until the new slide has landed
const AUTOPLAY_MS = 3200;
const PAUSE_MS = 6000;

// Fixed, staggered bob timings so no two pieces move in step.
const BOB = [3.4, 4.6, 3.9, 4.2, 4.9, 3.2];
const DELAY = [-0.4, -2.1, -3.3, -1.2, -2.7, -0.9];

/** Full-colour welcome: four flat pastel slides with a panel wipe between them. */
export function WelcomeSlider({ footer }: { footer: ReactNode }) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [cur, setCur] = useState(0);
  const [inc, setInc] = useState<number | null>(null);
  const [footerH, setFooterH] = useState(250);
  const [tabs, setTabs] = useState<{ x: number; w: number }[]>([]);
  const t = useSharedValue(0);
  const dir = useSharedValue(1);
  const busy = useRef(false);
  // Autoplay ticks; a touch pauses autoplay for a couple of ticks (about 6 s).
  const tick = useRef(0);
  const resumeAt = useRef(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('auto');
    }, []),
  );

  const finish = useCallback(
    (target: number) => {
      setCur(target);
      setInc(null);
      t.set(0);
      busy.current = false;
    },
    [t],
  );

  const go = useCallback(
    (target: number, d: 1 | -1) => {
      if (busy.current || target === cur) return;
      if (reduced) {
        setCur(target);
        return;
      }
      busy.current = true;
      dir.set(d);
      t.set(0);
      setInc(target);
      t.set(withTiming(RUN_T, { duration: WIPE_MS * RUN_T, easing: Easing.linear }, (done) => {
        if (done) runOnJS(finish)(target);
      }));
    },
    [cur, reduced, dir, t, finish],
  );

  const user = (fn: () => void) => {
    resumeAt.current = tick.current + Math.ceil(PAUSE_MS / AUTOPLAY_MS);
    haptics.select();
    fn();
  };
  const next = () => go((cur + 1) % SLIDES.length, 1);
  const prev = () => go((cur + SLIDES.length - 1) % SLIDES.length, -1);

  // Autoplay, paused for a while after any touch.
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    const id = setInterval(() => {
      tick.current += 1;
      if (AppState.currentState === 'active' && tick.current > resumeAt.current) nextRef.current();
    }, AUTOPLAY_MS);
    return () => clearInterval(id);
  }, []);

  const topH = insets.top + 92;
  const scene = { top: topH, height: Math.max(220, H - topH - footerH), width: W };
  const active = inc ?? cur;

  const clip = useAnimatedStyle(() => {
    if (inc === null) return { left: 0, width: W };
    const c = cover(Math.min(t.value, 1));
    return dir.value > 0 ? { left: 0, width: W * (1 - c) } : { left: W * c, width: W * (1 - c) };
  });
  const drift = useAnimatedStyle(() => {
    if (inc === null) return { left: 0, transform: [{ translateX: 0 }] };
    const c = cover(Math.min(t.value, 1));
    return { left: dir.value > 0 ? 0 : -W * c, transform: [{ translateX: -dir.value * c * 0.14 * W }] };
  });

  const underline = tabs[active];

  return (
    <View
      style={styles.flex}
      onTouchStart={(e) => {
        touchStart.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      }}
      onTouchEnd={(e) => {
        const s = touchStart.current;
        touchStart.current = null;
        if (!s) return;
        const dx = e.nativeEvent.pageX - s.x;
        const dy = e.nativeEvent.pageY - s.y;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) user(dx < 0 ? next : prev);
      }}>
      {inc !== null ? (
        <View style={StyleSheet.absoluteFill}>
          <SlideView slide={SLIDES[inc]!} scene={scene} t={t} dir={dir} incoming reduced={reduced} />
        </View>
      ) : null}
      <Animated.View style={[styles.clip, { height: H }, clip]}>
        <Animated.View style={[{ position: 'absolute', top: 0, width: W, height: H }, drift]}>
          <SlideView slide={SLIDES[cur]!} scene={scene} t={t} dir={dir} incoming={false} reduced={reduced} />
        </Animated.View>
      </Animated.View>

      {/* Top: logo and slide tabs */}
      <View style={[styles.top, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
        <Text style={[styles.logo, softInk]} accessibilityRole="header">
          OneHome
        </Text>
        <View style={styles.tabs}>
          {SLIDES.map((s, i) => (
            <Pressable
              key={s.word}
              accessibilityRole="tab"
              accessibilityState={{ selected: i === active }}
              onPress={() => user(() => go(i, i > cur ? 1 : -1))}
              onLayout={(e: LayoutChangeEvent) => {
                const { x, width } = e.nativeEvent.layout;
                setTabs((prevTabs) => {
                  const copy = [...prevTabs];
                  copy[i] = { x, w: width };
                  return copy;
                });
              }}
              hitSlop={8}>
              <Text style={[styles.tab, softInk, { opacity: i === active ? 1 : 0.78 }]}>{s.word}</Text>
            </Pressable>
          ))}
          {underline ? (
            <Animated.View
              style={[
                styles.underline,
                {
                  left: underline.x,
                  width: underline.w,
                  transitionProperty: ['left', 'width'],
                  transitionDuration: reduced ? 0 : 600,
                  transitionTimingFunction: EASE_GLIDE,
                },
              ]}
            />
          ) : null}
        </View>
      </View>

      {/* Arrows beside the tagline */}
      <View style={[styles.arrows, { top: scene.top + scene.height - 50 }]} pointerEvents="box-none">
        <ArrowButton icon="arrow-back" label="Previous" onPress={() => user(prev)} />
        <ArrowButton icon="arrow-forward" label="Next" onPress={() => user(next)} />
      </View>

      {/* Bottom: sign-in actions */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]} onLayout={(e) => setFooterH(e.nativeEvent.layout.height)}>
        {footer}
      </View>
    </View>
  );
}

function ArrowButton({ icon, label, onPress }: { icon: 'arrow-back' | 'arrow-forward'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10} style={styles.arrow}>
      <Icon name={icon} size={22} color="#FFFFFF" />
    </Pressable>
  );
}

function SlideView({
  slide,
  scene,
  t,
  dir,
  incoming,
  reduced,
}: {
  slide: Slide;
  scene: { top: number; height: number; width: number };
  t: SharedValue<number>;
  dir: SharedValue<number>;
  incoming: boolean;
  reduced: boolean;
}) {
  const W = scene.width;
  const wordStyle = useLayer(t, dir, incoming, PARALLAX.word, W);
  const heroStyle = useLayer(t, dir, incoming, PARALLAX.hero, W);
  const pieceStyle = useLayer(t, dir, incoming, PARALLAX.pieces, W);
  const cornerStyle = useLayer(t, dir, incoming, PARALLAX.corner, W);

  const size = wordSize(slide.word, W);
  const stage = scene.height - 56; // room for the tagline
  const scale = Math.min(1.1, Math.max(0.62, stage / 280));
  const pieces = slide.pieces.filter((p) => !p.corner);
  const corners = slide.pieces.filter((p) => p.corner);

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: slide.color }]}>
      <Animated.View style={[StyleSheet.absoluteFill, cornerStyle]} pointerEvents="none">
        {corners.map((p, i) => (
          <PieceView key={i} piece={p} scene={scene} stage={stage} index={i + 4} reduced={reduced} />
        ))}
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, wordStyle]} pointerEvents="none">
        <Text
          numberOfLines={1}
          style={[
            styles.word,
            softInk,
            { fontSize: size, lineHeight: size * 1.05, top: scene.top + stage * 0.3 - size * 0.62, letterSpacing: slide.word.length > 4 ? -size * 0.035 : 0 },
          ]}>
          {slide.word}
        </Text>
        <Text style={[styles.tagline, softInk, { top: scene.top + scene.height - 56 }]} numberOfLines={2}>
          {slide.tagline}
        </Text>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, heroStyle, { alignItems: 'center', justifyContent: 'center', top: scene.top, height: stage, bottom: undefined }]} pointerEvents="none">
        <View style={[styles.floor, { width: 200 * scale, top: stage / 2 + 98 * scale }]} />
        <HeroObject kind={slide.hero} color={slide.color} scale={scale} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, pieceStyle]} pointerEvents="none">
        {pieces.map((p, i) => (
          <PieceView key={i} piece={p} scene={scene} stage={stage} index={i} reduced={reduced} />
        ))}
      </Animated.View>
    </View>
  );
}

/** An arriving layer starts towards the incoming side and settles; near layers travel further. */
function useLayer(t: SharedValue<number>, dir: SharedValue<number>, incoming: boolean, factor: number, W: number) {
  return useAnimatedStyle(() => ({ transform: [{ translateX: incoming ? dir.value * (1 - arrival(t.value)) * factor * W : 0 }] }));
}

function PieceView({ piece, scene, stage, index, reduced }: { piece: Piece; scene: { top: number; width: number }; stage: number; index: number; reduced: boolean }) {
  const s = piece.size;
  const bob = {
    from: { transform: [{ translateY: -7 }, { rotate: `${piece.rotate - 3}deg` }] },
    to: { transform: [{ translateY: 7 }, { rotate: `${piece.rotate + 3}deg` }] },
  };
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: piece.x * scene.width,
          top: scene.top + piece.y * stage,
          width: s,
          height: s,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: `${piece.rotate}deg` }],
        },
        reduced
          ? null
          : {
              animationName: bob,
              animationDuration: BOB[index % BOB.length]! * 1000,
              animationDelay: DELAY[index % DELAY.length]! * 1000,
              animationIterationCount: 'infinite',
              animationDirection: 'alternate',
              animationTimingFunction: 'ease-in-out',
            },
      ]}>
      {piece.corner ? (
        <Icon name={piece.icon} size={s} color="rgba(255,255,255,0.32)" />
      ) : (
        <View style={[styles.chip, { width: s, height: s, borderRadius: s / 2 }]}>
          <Icon name={piece.icon} size={s * 0.5} color={piece.tint} />
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, overflow: 'hidden' },
  clip: { position: 'absolute', top: 0, overflow: 'hidden' },
  top: { position: 'absolute', left: 0, right: 0, alignItems: 'center', gap: 12 },
  logo: { fontFamily: fonts.logo, fontSize: 32, lineHeight: 38, color: '#FFFFFF', letterSpacing: -0.5 },
  tabs: { flexDirection: 'row', gap: 26, paddingBottom: 6 },
  tab: { color: '#FFFFFF', fontWeight: '500', fontSize: 15 },
  underline: { position: 'absolute', bottom: 0, height: 2, borderRadius: 2, backgroundColor: '#FFFFFF' },
  word: { position: 'absolute', left: 0, right: 0, textAlign: 'center', color: '#FFFFFF', fontWeight: '700', includeFontPadding: false },
  tagline: { position: 'absolute', left: 64, right: 64, textAlign: 'center', color: '#FFFFFF', fontWeight: '500', fontSize: 14.5, lineHeight: 20 },
  floor: { position: 'absolute', height: 18, borderRadius: 999, backgroundColor: 'rgba(60,40,80,0.16)' },
  chip: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 18px rgba(60,40,80,0.18)' },
  arrows: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 22, gap: 10 },
});
