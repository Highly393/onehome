import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { Wash } from '@/components/ui/wash';
import { haptics } from '@/lib/haptics';
import { fonts } from '@/theme/fonts';

/** A slow precession that never quite settles: the top leans, recovers, leans again. */
const wobble = {
  '0%': { transform: [{ rotate: '0deg' }] },
  '18%': { transform: [{ rotate: '-3deg' }] },
  '36%': { transform: [{ rotate: '4deg' }] },
  '54%': { transform: [{ rotate: '-6deg' }] },
  '72%': { transform: [{ rotate: '7deg' }] },
  '86%': { transform: [{ rotate: '-8deg' }] },
  '100%': { transform: [{ rotate: '0deg' }] },
};
/** Bands sliding across the body read as spin. */
const spin = { from: { transform: [{ translateX: 0 }] }, to: { transform: [{ translateX: -24 }] } };
/** The contact shadow breathes with the lean. */
const shadow = {
  '0%': { transform: [{ scaleX: 1 }], opacity: 0.45 },
  '50%': { transform: [{ scaleX: 1.25 }], opacity: 0.3 },
  '100%': { transform: [{ scaleX: 1 }], opacity: 0.45 },
};

const STEEL = '#9A9AA1';

/**
 * The spinning top. Hidden behind a long press on the little house at the end of
 * Home. It spins, it wobbles, and the scene cuts away before anyone sees it fall.
 */
export function SpinningTop({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {visible ? <Scene onClose={onClose} /> : null}
    </Modal>
  );
}

function Scene({ onClose }: { onClose: () => void }) {
  const reduced = useReducedMotion();
  const [cut, setCut] = useState(false);

  useEffect(() => {
    haptics.medium();
    // A few soft ticks while it spins, then the cut to black.
    const ticks = [700, 1500, 2400, 3500].map((ms) => setTimeout(() => haptics.select(), ms));
    const t = setTimeout(() => setCut(true), reduced ? 1200 : 5200);
    return () => {
      ticks.forEach(clearTimeout);
      clearTimeout(t);
    };
  }, [reduced]);

  return (
    <Pressable style={styles.stage} onPress={onClose} accessibilityRole="button" accessibilityLabel="A spinning top. Tap to close.">
      <Wash gradient="radial-gradient(circle at 50% 55%, #2A2A30 0%, #0B0B0E 60%, #000000 100%)" />

      <View style={styles.center}>
        <Animated.View
          style={[
            styles.top,
            reduced
              ? { transform: [{ rotate: '-4deg' }] }
              : { animationName: wobble, animationDuration: 2600, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
          ]}>
          <View style={styles.stem}>
            <Wash gradient="linear-gradient(90deg, #6B6B72 0%, #E6E6EA 45%, #8A8A92 100%)" />
          </View>
          <View style={styles.body}>
            <Animated.View
              style={[
                styles.bands,
                reduced ? null : { animationName: spin, animationDuration: 140, animationIterationCount: 'infinite', animationTimingFunction: 'linear' },
              ]}>
              {Array.from({ length: 10 }, (_, i) => (
                <View key={i} style={styles.band} />
              ))}
            </Animated.View>
            <Wash gradient="linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.05) 45%, rgba(0,0,0,0.35) 100%)" />
          </View>
          <View style={styles.cone} />
        </Animated.View>
        <Animated.View
          style={[
            styles.shadow,
            reduced ? null : { animationName: shadow, animationDuration: 1300, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' },
          ]}
        />
      </View>

      {cut ? (
        <Animated.View entering={FadeIn.duration(reduced ? 0 : 900)} exiting={FadeOut} style={[StyleSheet.absoluteFill, styles.cut]}>
          <Text style={styles.word}>STILL SPINNING</Text>
          <Text style={styles.caption}>Dream or not, you’re home.</Text>
        </Animated.View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center' },
  top: { alignItems: 'center', transformOrigin: '50% 100%' },
  stem: { width: 10, height: 30, borderTopLeftRadius: 5, borderTopRightRadius: 5, overflow: 'hidden', backgroundColor: STEEL, marginBottom: -2 },
  body: { width: 112, height: 40, borderRadius: 20, overflow: 'hidden', backgroundColor: STEEL },
  bands: { flexDirection: 'row', gap: 14, height: '100%', width: 260 },
  band: { width: 10, height: '100%', backgroundColor: 'rgba(255,255,255,0.22)' },
  cone: {
    width: 0,
    height: 0,
    marginTop: -6,
    borderLeftWidth: 34,
    borderRightWidth: 34,
    borderTopWidth: 50,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#7C7C84',
  },
  shadow: { width: 46, height: 8, borderRadius: 4, marginTop: 2, backgroundColor: 'rgba(255,255,255,0.14)', boxShadow: '0 0 16px rgba(255,255,255,0.10)' },
  cut: { backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center', gap: 10 },
  word: { fontFamily: fonts.dot, fontSize: 30, lineHeight: 34, letterSpacing: 2, color: '#FFFFFF' },
  caption: { color: 'rgba(255,255,255,0.6)', fontSize: 13 },
});
