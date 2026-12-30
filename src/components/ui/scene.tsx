import { Image } from 'expo-image';
import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSAnimationKeyframes } from 'react-native-reanimated';

import { EASE_OUT, EASE_POP } from '@/theme/motion';

/** How a piece arrives: falls from above, springs up in place, or slides out from behind. */
type Enter = 'floor' | 'drop' | 'pop' | 'left' | 'right';
/** What a piece does while the scene waits: mostly nothing, then one small move. */
type Idle = 'hop' | 'ring' | 'rattle' | 'bob' | 'tip';

interface Layer {
  source: number;
  enter: Enter;
  /** When it arrives, in ms. */
  at: number;
  idle?: Idle;
  /** The point it swings or grows from, as x and y percentages of the picture. */
  origin?: [number, number];
  /** Which third of the job it stands for, in scenes that fill up as work gets done. */
  step?: 1 | 2 | 3;
}

/** The first piece lands as soon as anything is done, the last only when everything is. */
export function stepsFor(filled: number): number {
  if (filled >= 1) return 3;
  return filled >= 0.5 ? 2 : filled > 0 ? 1 : 0;
}

/** Every scene, back to front. All its pictures share one camera, so they simply stack. */
const SCENES = {
  basket: [
    { source: require('../../../assets/images/scenes/basket/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/basket/back.webp'), enter: 'pop', at: 120, origin: [50, 65] },
    { source: require('../../../assets/images/scenes/basket/milk.webp'), step: 1, enter: 'drop', at: 420 },
    { source: require('../../../assets/images/scenes/basket/bread.webp'), step: 2, enter: 'drop', at: 560 },
    { source: require('../../../assets/images/scenes/basket/apple.webp'), step: 3, enter: 'drop', at: 700, idle: 'hop' },
    { source: require('../../../assets/images/scenes/basket/front.webp'), enter: 'pop', at: 120, origin: [50, 65] },
  ],
  gift: [
    { source: require('../../../assets/images/scenes/gift/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/gift/box.webp'), enter: 'pop', at: 120, origin: [50, 70] },
    { source: require('../../../assets/images/scenes/gift/lid.webp'), enter: 'drop', at: 380, idle: 'tip', origin: [30, 45] },
    { source: require('../../../assets/images/scenes/gift/star.webp'), enter: 'pop', at: 720, idle: 'bob', origin: [50, 25] },
  ],
  calendar: [
    { source: require('../../../assets/images/scenes/calendar/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/calendar/base.webp'), enter: 'pop', at: 120, origin: [50, 70] },
    { source: require('../../../assets/images/scenes/calendar/page.webp'), enter: 'drop', at: 340 },
    { source: require('../../../assets/images/scenes/calendar/day.webp'), enter: 'pop', at: 760, idle: 'hop', origin: [48, 53] },
    { source: require('../../../assets/images/scenes/calendar/rings.webp'), enter: 'drop', at: 480 },
  ],
  tasks: [
    { source: require('../../../assets/images/scenes/tasks/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/tasks/board.webp'), enter: 'drop', at: 160 },
    { source: require('../../../assets/images/scenes/tasks/tick1.webp'), step: 1, enter: 'pop', at: 620, origin: [48, 30] },
    { source: require('../../../assets/images/scenes/tasks/tick2.webp'), step: 2, enter: 'pop', at: 800, origin: [45, 40] },
    { source: require('../../../assets/images/scenes/tasks/tick3.webp'), step: 3, enter: 'pop', at: 980, idle: 'hop', origin: [43, 51] },
  ],
  photos: [
    { source: require('../../../assets/images/scenes/photos/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/photos/left.webp'), enter: 'left', at: 440 },
    { source: require('../../../assets/images/scenes/photos/right.webp'), enter: 'right', at: 540 },
    { source: require('../../../assets/images/scenes/photos/front.webp'), enter: 'drop', at: 160, idle: 'bob' },
  ],
  bell: [
    { source: require('../../../assets/images/scenes/bell/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/bell/clapper.webp'), enter: 'drop', at: 180, idle: 'ring', origin: [50, 24] },
    { source: require('../../../assets/images/scenes/bell/bell.webp'), enter: 'drop', at: 180, idle: 'ring', origin: [50, 24] },
  ],
  clock: [
    { source: require('../../../assets/images/scenes/clock/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/clock/body.webp'), enter: 'drop', at: 160 },
    { source: require('../../../assets/images/scenes/clock/hand.webp'), enter: 'pop', at: 600, origin: [47, 48] },
    { source: require('../../../assets/images/scenes/clock/bells.webp'), enter: 'drop', at: 420, idle: 'rattle' },
  ],
  books: [
    { source: require('../../../assets/images/scenes/books/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/books/one.webp'), enter: 'drop', at: 140 },
    { source: require('../../../assets/images/scenes/books/two.webp'), enter: 'drop', at: 300 },
    { source: require('../../../assets/images/scenes/books/three.webp'), enter: 'drop', at: 460 },
    { source: require('../../../assets/images/scenes/books/plant.webp'), enter: 'pop', at: 760, idle: 'ring', origin: [50, 45] },
  ],
  pot: [
    { source: require('../../../assets/images/scenes/pot/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/pot/pot.webp'), enter: 'pop', at: 120, origin: [50, 65] },
    { source: require('../../../assets/images/scenes/pot/lid.webp'), enter: 'drop', at: 400, idle: 'tip', origin: [32, 45] },
  ],
  chat: [
    { source: require('../../../assets/images/scenes/chat/tile.webp'), enter: 'floor', at: 0 },
    { source: require('../../../assets/images/scenes/chat/one.webp'), enter: 'pop', at: 240, idle: 'bob', origin: [42, 43] },
    { source: require('../../../assets/images/scenes/chat/two.webp'), enter: 'pop', at: 620, origin: [52, 69] },
  ],
} satisfies Record<string, Layer[]>;

export type SceneName = keyof typeof SCENES;

function entrance(enter: Enter, size: number): CSSAnimationKeyframes {
  switch (enter) {
    case 'floor':
      return { from: { opacity: 0, transform: [{ translateY: size * 0.08 }, { scale: 0.72 }] }, to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } };
    case 'pop':
      return { from: { opacity: 0, transform: [{ scale: 0.3 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } };
    case 'left':
    case 'right': {
      const way = enter === 'left' ? 1 : -1;
      return {
        from: { opacity: 0, transform: [{ translateX: size * 0.14 * way }, { rotate: `${8 * way}deg` }] },
        to: { opacity: 1, transform: [{ translateX: 0 }, { rotate: '0deg' }] },
      };
    }
    // Falls, lands, gives a little, settles.
    case 'drop':
      return {
        '0%': { opacity: 0, transform: [{ translateY: -size * 0.34 }], animationTimingFunction: 'ease-in' as const },
        '45%': { opacity: 1, transform: [{ translateY: size * 0.012 }], animationTimingFunction: 'ease-out' as const },
        '68%': { opacity: 1, transform: [{ translateY: -size * 0.035 }], animationTimingFunction: 'ease-in' as const },
        '100%': { opacity: 1, transform: [{ translateY: 0 }] },
      };
  }
}

/** Rests for most of the loop, so a waiting screen stays calm. */
function idling(idle: Idle, size: number): CSSAnimationKeyframes {
  const turn = (deg: number) => ({ transform: [{ rotate: `${deg}deg` }] });
  const up = (by: number) => ({ transform: [{ translateY: -size * by }] });
  switch (idle) {
    case 'hop':
      return { '0%': up(0), '72%': up(0), '79%': up(0.07), '86%': up(0), '91%': up(0.02), '96%': up(0), '100%': up(0) };
    case 'ring':
      return { '0%': turn(0), '64%': turn(0), '69%': turn(9), '75%': turn(-8), '81%': turn(6), '87%': turn(-4), '93%': turn(2), '100%': turn(0) };
    case 'rattle':
      return { '0%': turn(0), '80%': turn(0), '83%': turn(2.5), '86%': turn(-2.5), '89%': turn(2.5), '92%': turn(-2.5), '95%': turn(1.5), '100%': turn(0) };
    case 'tip':
      return { '0%': turn(0), '70%': turn(0), '77%': turn(-7), '84%': turn(0), '89%': turn(-3), '95%': turn(0), '100%': turn(0) };
    case 'bob':
      return { '0%': up(0), '50%': up(0.025), '100%': up(0) };
  }
}

function Piece({ layer, wait, size, still, idle }: { layer: Layer; wait: number; size: number; still: boolean; idle: boolean }) {
  const { enter, origin } = layer;
  // Kept from the first draw: a new delay would start the piece over.
  const [at] = useState(wait);
  const moves = useMemo(() => ({ in: entrance(enter, size), idle: layer.idle && idling(layer.idle, size) }), [enter, layer.idle, size]);
  const picture = <Image source={layer.source} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} />;
  if (still) return picture;
  const transformOrigin = origin ? (`${origin[0]}% ${origin[1]}%` as const) : undefined;
  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        {
          transformOrigin,
          animationName: moves.in,
          animationDuration: enter === 'drop' ? 620 : 460,
          animationDelay: at,
          animationFillMode: 'backwards',
          animationTimingFunction: enter === 'pop' ? EASE_POP : EASE_OUT,
        },
      ]}>
      {idle && moves.idle ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { transformOrigin, animationName: moves.idle, animationDuration: 5200, animationDelay: 1500, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
          ]}>
          {picture}
        </Animated.View>
      ) : (
        picture
      )}
    </Animated.View>
  );
}

/**
 * A small 3D scene on its own lit tile that builds itself piece by piece: groceries
 * drop into the basket, ticks land on the clipboard. Tap it to see it again.
 * The box never changes size, so nothing around it moves. Reduce Motion shows it finished.
 */
export const Scene = memo(function Scene({
  name,
  size = 160,
  delay = 0,
  idle = true,
  replay = false,
  filled,
  style,
}: {
  name: SceneName;
  size?: number;
  /** Extra wait before the first piece, in ms. */
  delay?: number;
  /** False keeps it still once built, for small scenes that sit on a busy page. */
  idle?: boolean;
  /** Lets a tap build it again. Leave off inside something that is already a button. */
  replay?: boolean;
  /** How much of the job is done, 0 to 1. The basket and the clipboard fill to match. */
  filled?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const [run, setRun] = useState(0);
  // Pieces that turn up later, because something was just finished, land straight away.
  const [built, setBuilt] = useState(false);
  const steps = filled === undefined ? 3 : stepsFor(filled);
  const pieces = (
    <View key={run} onLayout={() => setBuilt(true)} style={{ width: size, height: size }}>
      {(SCENES[name] as Layer[]).map((layer, i) =>
        (layer.step ?? 0) <= steps ? (
          <Piece key={i} layer={layer} wait={run ? layer.at : built && layer.step ? 80 : layer.at + delay} size={size} still={reduced} idle={idle} />
        ) : null,
      )}
    </View>
  );
  return (
    <View
      testID={`scene-${name}`}
      pointerEvents={replay ? 'auto' : 'none'}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width: size, height: size }, style]}>
      {replay && !reduced ? (
        <Pressable accessible={false} focusable={false} onPress={() => setRun((n) => n + 1)}>
          {pieces}
        </Pressable>
      ) : (
        pieces
      )}
    </View>
  );
});
