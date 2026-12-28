import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { EASE_GLIDE } from '@/theme/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KineticWord, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { buildCredits } from '@/features/delight/credits';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useLists } from '@/features/lists/api';
import { useTasks } from '@/features/tasks/api';
import { haptics } from '@/lib/haptics';
import { fonts } from '@/theme/fonts';

const wipe = {
  '0%': { transform: [{ translateY: 0 }] },
  '62%': { transform: [{ translateY: 0 }] },
  '100%': { transform: [{ translateY: -1200 }] },
};

/** Pixels per second: slow enough to read, quick enough not to drag. */
const SPEED = 42;

/**
 * End credits for the family. Found by long-pressing the version number at the
 * bottom of Settings. They roll once, then hold on "The end". Tap anywhere to leave.
 */
export default function Credits() {
  const household = useCurrentHousehold();
  const userId = useUserId();
  const done = useTasks(household.id, 'done', userId);
  const lists = useLists(household.id);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [contentHeight, setContentHeight] = useState(0);
  const y = useSharedValue(reduced ? 0 : height);

  const blocks = useMemo(
    () =>
      buildCredits({
        household: household.name,
        createdAt: household.created_at,
        members: household.members.map((m) => ({ name: m.profile?.display_name ?? 'Someone', title: m.title, role: m.role })),
        tasksDone: done.data?.length,
        lists: lists.data?.length,
      }),
    [household, done.data, lists.data],
  );

  // Roll from below the screen until "The end" sits in the middle.
  useEffect(() => {
    if (!contentHeight) return;
    const endAt = -(contentHeight - height / 2 - 40);
    if (reduced) {
      y.value = 0;
      return;
    }
    y.value = height;
    const distance = height - endAt;
    // Wait for the colour flood to clear before the roll starts.
    y.value = withDelay(1300, withTiming(endAt, { duration: (distance / SPEED) * 1000, easing: Easing.linear }));
  }, [contentHeight, height, reduced, y]);

  useEffect(() => haptics.light(), []);

  const roll = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Pressable style={styles.stage} onPress={close} accessibilityRole="button" accessibilityLabel="End credits. Tap to close.">
      <Animated.View onLayout={(e) => setContentHeight(e.nativeEvent.layout.height)} style={[styles.roll, { paddingTop: reduced ? insets.top + 60 : 0 }, roll]}>
        <Text style={styles.logo}>ONEHOME</Text>
        {blocks.map((b) => (
          <View key={b.heading} style={styles.block}>
            <Text style={styles.heading}>{b.heading}</Text>
            {b.lines.map((l) => (
              <Text key={l} style={styles.line}>
                {l}
              </Text>
            ))}
          </View>
        ))}
        <View style={[styles.block, { marginTop: 120 }]}>
          <Text style={styles.end}>THE END</Text>
          <Text style={styles.heading}>Or is it? Your story continues tomorrow.</Text>
        </View>
      </Animated.View>
      {/* Opening card: a flood of Hearth orange with the title slammed in, then wiped away upwards. */}
      {reduced ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.flood,
            { animationName: wipe, animationDuration: 1500, animationFillMode: 'forwards', animationTimingFunction: EASE_GLIDE },
          ]}>
          <KineticWord word="ONEHOME" stagger={45} style={styles.floodWord} />
        </Animated.View>
      )}
      {/* Letterbox bars, because of course. */}
      <View pointerEvents="none" style={[styles.bar, { top: 0, height: insets.top + 28 }]} />
      <View pointerEvents="none" style={[styles.bar, { bottom: 0, height: insets.bottom + 28 }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, backgroundColor: '#000000', overflow: 'hidden' },
  roll: { alignItems: 'center', paddingHorizontal: 32, gap: 44, paddingBottom: 80 },
  logo: { fontFamily: fonts.dot, fontSize: 44, lineHeight: 48, letterSpacing: 4, color: '#FFFFFF', marginBottom: 20 },
  block: { alignItems: 'center', gap: 6 },
  heading: { color: 'rgba(255,255,255,0.5)', fontSize: 11, letterSpacing: 2.4, textTransform: 'uppercase', textAlign: 'center', fontWeight: '500' },
  line: { color: '#FFFFFF', fontSize: 19, lineHeight: 26, textAlign: 'center', fontWeight: '500' },
  end: { fontFamily: fonts.dot, fontSize: 34, lineHeight: 38, letterSpacing: 3, color: '#FFFFFF' },
  flood: { backgroundColor: '#E8613C', alignItems: 'center', justifyContent: 'center' },
  floodWord: { fontFamily: fonts.dot, fontSize: 52, lineHeight: 58, letterSpacing: 2, color: '#1C1C1E' },
  bar: { position: 'absolute', left: 0, right: 0, backgroundColor: '#000000' },
});
