import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Text as RNText, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { waveInks } from '@/theme/tokens';

const MARK = require('../../../assets/images/mark-white.png');
const MARK_W = 72;
const MARK_H = 59;
const WORD_W = 158;

/** Timeline, in ms. Short enough to feel like a flourish, not a wait. */
const T = {
  pieces: 120, // the two halves of the mark fly in and lock together
  piecesFor: 620,
  word: 720, // the wordmark slides out from behind the mark
  wordFor: 460,
  sweep: 1300, // the colour waves wipe across and carry the intro away
  sweepFor: 1050,
};

const SWEEP_EASE = Easing.bezier(0.65, 0, 0.35, 1);
/** The app's strong ease-out (theme/motion's EASE_OUT) as a withTiming curve. */
export const EASE_OUT_FN = Easing.bezier(0.23, 1, 0.32, 1);
const BANDS = waveInks.layers.length;
/** Band height and the gap between band starts, as fractions of the screen diagonal. */
const BAND_H = 0.55;
const BAND_GAP = 0.32;

// Only the first launch of this JS session plays it (not every sign-out or remount).
// Decided once, the first time anyone asks, so the screen underneath can time itself to it.
let decision: { play: boolean; revealAt: number } | null = null;
function introPlan(reduced: boolean) {
  decision ??= { play: !reduced && process.env.NODE_ENV !== 'test', revealAt: Date.now() + T.sweep + T.sweepFor * 0.5 };
  return decision;
}

/**
 * How long until the intro's waves uncover the app, in ms (0 once it's gone or when it
 * doesn't play). Screens that animate on arrival add this to their delay so the
 * animation happens where people can see it.
 */
export function introRevealDelay(reduced: boolean) {
  const plan = introPlan(reduced);
  return plan.play ? Math.max(0, plan.revealAt - Date.now()) : 0;
}

/**
 * A short launch sequence: the night splash, the OneHome mark assembling from two halves,
 * the wordmark sliding out, then layered colour waves sweeping diagonally across and
 * revealing the app underneath. Reduce Motion skips it.
 */
export function BrandIntro() {
  const reduced = useReducedMotion();
  const [show, setShow] = useState(() => introPlan(reduced).play && introRevealDelay(reduced) > 0);

  useEffect(() => {
    if (!show) return;
    const id = setTimeout(() => setShow(false), introRevealDelay(false) + T.sweepFor * 0.5 + 60);
    return () => clearTimeout(id);
  }, [show]);

  if (!show) return null;
  return <IntroStage />;
}

function IntroStage() {
  const { width: W, height: H } = useWindowDimensions();
  const diag = Math.hypot(W, H);
  const pieces = useSharedValue(0);
  const word = useSharedValue(0);
  // The wave stack's travel, in diagonals: from just below the screen to just above it.
  const startY = 0.5 + BAND_H / 2;
  const endY = -(0.5 + (BANDS - 1) * BAND_GAP + BAND_H / 2);
  const y = useSharedValue(startY);

  useEffect(() => {
    pieces.set(withDelay(T.pieces, withTiming(1, { duration: T.piecesFor, easing: EASE_OUT_FN })));
    word.set(withDelay(T.word, withTiming(1, { duration: T.wordFor, easing: EASE_OUT_FN })));
    y.set(withDelay(T.sweep, withTiming(endY, { duration: T.sweepFor, easing: SWEEP_EASE })));
  }, [pieces, word, y, endY]);

  // While the waves fully cover the screen, the night flood underneath switches off,
  // so the trailing edge of the waves uncovers the app rather than the splash.
  // Fully covered while the stack's top band is above the screen's top and its last band below its bottom.
  const coveredAt = (-(0.5 - BAND_H / 2) + (0.5 - (BANDS - 1) * BAND_GAP - BAND_H / 2)) / 2;
  const flood = useAnimatedStyle(() => ({ opacity: y.get() > coveredAt ? 1 : 0 }));

  const left = useAnimatedStyle(() => {
    const p = pieces.get();
    return {
      opacity: interpolate(p, [0, 0.25], [0, 1], 'clamp'),
      transform: [{ translateX: (1 - p) * -90 }, { translateY: (1 - p) * 70 }, { rotate: `${(1 - p) * -55}deg` }],
    };
  });
  const right = useAnimatedStyle(() => {
    const p = pieces.get();
    return {
      opacity: interpolate(p, [0, 0.25], [0, 1], 'clamp'),
      transform: [{ translateX: (1 - p) * 90 }, { translateY: (1 - p) * -70 }, { rotate: `${(1 - p) * 55}deg` }],
    };
  });
  const lockPulse = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pieces.get(), [0.82, 0.92, 1], [1, 1.08, 1], 'clamp') }],
  }));
  const wordBox = useAnimatedStyle(() => ({ width: word.get() * WORD_W, marginLeft: word.get() * 14 }));
  const wordText = useAnimatedStyle(() => ({ opacity: word.get(), transform: [{ translateX: (1 - word.get()) * -28 }] }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="auto" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, styles.flood, flood]}>
        <View style={styles.row}>
          <Animated.View style={[{ width: MARK_W, height: MARK_H }, lockPulse]}>
            {/* Left and right halves of the same mark, clipped, so they lock together. */}
            <Animated.View style={[styles.half, { width: MARK_W / 2, height: MARK_H }, left]}>
              <Image source={MARK} style={{ width: MARK_W, height: MARK_H }} contentFit="contain" />
            </Animated.View>
            <Animated.View style={[styles.half, { left: MARK_W / 2, width: MARK_W / 2, height: MARK_H }, right]}>
              <Image source={MARK} style={{ width: MARK_W, height: MARK_H, marginLeft: -MARK_W / 2 }} contentFit="contain" />
            </Animated.View>
          </Animated.View>
          <Animated.View style={[styles.wordBox, wordBox]}>
            <Animated.View style={wordText}>
              <Text style={styles.word} numberOfLines={1}>
                One<RNText style={styles.wordTint}>Home</RNText>
              </Text>
            </Animated.View>
          </Animated.View>
        </View>
      </Animated.View>

      {/* A tilted stack of rounded colour bands that sweeps from bottom-right to top-left. */}
      <View pointerEvents="none" style={[styles.tilt, { width: diag * 1.4, height: diag * 1.4, left: (W - diag * 1.4) / 2, top: (H - diag * 1.4) / 2 }]}>
        {waveInks.layers.map((color, i) => (
          <SweepBand key={color} index={i} color={color} y={y} diag={diag} size={diag * 1.4} />
        ))}
      </View>
    </View>
  );
}

function SweepBand({ index, color, y, diag, size }: { index: number; color: string; y: SharedValue<number>; diag: number; size: number }) {
  const h = BAND_H * diag;
  // Alternate the rounded leading ends left and right so the edge reads as a wave, not a line.
  const nudge = (index % 2 === 0 ? -1 : 1) * 0.06 * size;
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (y.get() + index * BAND_GAP) * diag }] }));
  return (
    <Animated.View
      style={[
        styles.band,
        { backgroundColor: color, height: h, borderRadius: h / 2, width: size * 1.3, left: -size * 0.15 + nudge, top: size / 2 - h / 2 },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  flood: { backgroundColor: waveInks.night, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center' },
  half: { position: 'absolute', top: 0, left: 0, overflow: 'hidden' },
  wordBox: { overflow: 'hidden', height: 44, justifyContent: 'center' },
  word: { color: '#FFFFFF', fontSize: 30, lineHeight: 40, fontWeight: '600', letterSpacing: -0.3, width: WORD_W },
  wordTint: { color: '#9DBBFF' },
  tilt: { position: 'absolute', transform: [{ rotate: '-28deg' }] },
  band: { position: 'absolute' },
});
