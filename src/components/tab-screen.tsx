import { Stack, useFocusEffect, useScrollToTop } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, type ReactNode } from 'react';
import { RefreshControl, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedRef, useAnimatedStyle, useReducedMotion, useScrollViewOffset } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabBarFade } from '@/components/tab-bar-fade';
import { Blob, DotField, Icon, KineticWord, PressableScale, Reveal, Scene, Text, type IconName, type SceneName } from '@/components/ui';
import { MenuButton } from '@/features/navigation/menu-button';
import { useTabBarSpace } from '@/features/navigation/tab-bar-space';
import { HiddenSock } from '@/features/socks/hidden-sock';
import type { SockId } from '@/features/socks/store';
import { haptics } from '@/lib/haptics';
import { useTopInset } from '@/lib/top-inset';
import { useTheme } from '@/theme/theme-provider';
import { fonts } from '@/theme/fonts';
import { pageTint, softInk } from '@/theme/tokens';

/** Stack for a tab. The tab root draws its own colour hero, so the native header is hidden there. */
export function TabStack({ title }: { title: string }) {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.primary,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ title, headerShown: false }} />
    </Stack>
  );
}

export interface TabHero {
  /** The huge white word, e.g. "Tasks". */
  word: string;
  /** Flat pastel flood behind it. */
  color: string;
  /** A short line above the word. */
  sub?: string;
  /** A big faded icon that drifts in the corner. */
  icon: IconName;
  /** A 3D scene for the corner, in place of the faded icon. */
  scene?: SceneName;
  /** Round white buttons on the right (use HeroButton). */
  actions?: ReactNode;
  /** A small control on the left of the top row. */
  left?: ReactNode;
  /** A number shown as an LED readout beside the word, e.g. open tasks. */
  stat?: { value: number | string; label: string };
}

const drift = {
  from: { transform: [{ translateY: -6 }, { rotate: '10deg' }] },
  to: { transform: [{ translateY: 6 }, { rotate: '16deg' }] },
};

/** Scroll container for tab roots: a flat colour hero with a huge word, then a rounded sheet of content. */
export function TabScreen({
  children,
  onRefresh,
  refreshing = false,
  hero,
  tabBar = true,
  sock,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  hero: TabHero;
  /** False for a screen opened on top of the tabs, which has no tab bar to fade under. */
  tabBar?: boolean;
  /** A sock from the sock hunt, left at the end of the page. */
  sock?: SockId;
}) {
  const { spacing, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const topInset = useTopInset();
  const barSpace = useTabBarSpace();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const size = Math.min(78, (width * 0.9) / (hero.word.length * 0.66));
  const page = pageTint(hero.color, scheme);

  // Depth on scroll: the big icon drifts slower than the page, the word lifts and fades.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollViewOffset(scrollRef);
  useScrollToTop(scrollRef);
  const iconParallax = useAnimatedStyle(() =>
    reduced ? {} : { transform: [{ translateY: interpolate(offset.value, [-200, 0, 300], [-70, 0, 110], 'clamp') }] },
  );
  const wordParallax = useAnimatedStyle(() =>
    reduced
      ? {}
      : {
          opacity: interpolate(offset.value, [0, 160], [1, 0.25], 'clamp'),
          transform: [{ translateY: interpolate(offset.value, [-200, 0, 200], [-30, 0, 50], 'clamp') }],
        },
  );

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('auto');
    }, []),
  );

  return (
    <View style={{ flex: 1, backgroundColor: page }}>
      <Animated.ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        style={{ flex: 1, backgroundColor: page }}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: spacing.huge + (tabBar ? barSpace : insets.bottom) }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              tintColor="#FFFFFF"
              progressViewOffset={topInset}
              onRefresh={() => {
                haptics.light();
                onRefresh();
              }}
            />
          ) : undefined
        }>
        {/* Colour above the hero, so pulling down never shows a gap. */}
        <View style={[styles.bounce, { backgroundColor: hero.color }]} />
        <View style={{ backgroundColor: hero.color, paddingTop: topInset + 8, paddingHorizontal: spacing.xl, paddingBottom: 40, overflow: 'hidden' }}>
          <DotField color="rgba(255,255,255,0.22)" pitch={13} dot={2.2} />
          <Blob size={190} color="rgba(255,255,255,0.16)" secondColor="rgba(255,255,255,0.1)" style={styles.cornerBlob} />
          {hero.scene ? (
            <Animated.View pointerEvents="none" style={[styles.cornerScene, iconParallax]}>
              <Scene name={hero.scene} size={168} delay={260} idle={false} />
            </Animated.View>
          ) : (
            <Animated.View pointerEvents="none" style={[styles.cornerIcon, iconParallax]}>
              <Animated.View
                style={
                  reduced
                    ? null
                    : {
                        animationName: drift,
                        animationDuration: 4200,
                        animationIterationCount: 'infinite',
                        animationDirection: 'alternate',
                        animationTimingFunction: 'ease-in-out',
                      }
                }>
                <Icon name={hero.icon} size={150} color="rgba(255,255,255,0.28)" />
              </Animated.View>
            </Animated.View>
          )}
          <View style={styles.topRow}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {hero.left ?? (tabBar ? <MenuButton /> : null)}
              {hero.sub ? (
                <Text variant="overline" style={[{ color: '#FFFFFF' }, softInk]} numberOfLines={1}>
                  {hero.sub}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>{hero.actions}</View>
          </View>
          <Animated.View style={wordParallax}>
            <Reveal index={0}>
              <KineticWord
                word={hero.word}
                delay={80}
                style={[{ color: '#FFFFFF', fontFamily: fonts.dot, fontSize: size, lineHeight: size * 1.1, marginTop: 14, marginLeft: -2 }, softInk]}
              />
            </Reveal>
            {hero.stat !== undefined ? (
              <Reveal index={1} style={styles.statRow}>
                <Text style={[{ color: '#FFFFFF', fontFamily: fonts.dot, fontSize: 34, lineHeight: 38 }, softInk]}>{hero.stat.value}</Text>
                <Text variant="overline" style={[{ color: '#FFFFFF', opacity: 0.9 }, softInk]}>
                  {hero.stat.label}
                </Text>
              </Reveal>
            ) : null}
          </Animated.View>
        </View>
        <Reveal index={2}>
          <View style={[styles.sheet, { backgroundColor: page, paddingHorizontal: spacing.xl, paddingTop: spacing.xl, gap: spacing.lg }]}>
            {children}
            {sock ? <HiddenSock id={sock} /> : null}
          </View>
        </Reveal>
      </Animated.ScrollView>
      {tabBar ? <TabBarFade color={page} /> : null}
    </View>
  );
}

/** A round white button that sits on a colour hero. */
export function HeroButton({ icon, label, onPress, testID, color }: { icon: IconName; label: string; onPress: () => void; testID?: string; color: string }) {
  return (
    <PressableScale testID={testID} accessibilityLabel={label} onPress={onPress} hitSlop={8} scaleTo={0.9} haptic style={styles.heroButton}>
      <Icon name={icon} size={24} color={color} />
    </PressableScale>
  );
}

/** A pill-shaped white text button for a colour hero (e.g. "Today"). */
export function HeroPill({ label, onPress, color }: { label: string; onPress: () => void; color: string }) {
  return (
    <PressableScale accessibilityLabel={label} onPress={onPress} hitSlop={8} scaleTo={0.94} haptic style={styles.heroPill}>
      <Text style={{ color, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </PressableScale>
  );
}

/** A round toolbar button for the navigation bar (gets the glass treatment on iOS 26). */
export function HeaderButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      scaleTo={0.9}
      haptic
      style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={26} color={colors.primary} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  bounce: { position: 'absolute', top: -1000, left: 0, right: 0, height: 1000 },
  cornerScene: { position: 'absolute', right: -6, bottom: 18 },
  cornerIcon: { position: 'absolute', right: -24, bottom: -6 },
  cornerBlob: { position: 'absolute', right: -40, bottom: -30 },
  statRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  topRow: { flexDirection: 'row', alignItems: 'center', minHeight: 42 },
  sheet: { marginTop: -26, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderCurve: 'continuous' },
  heroButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 4px 12px rgba(60,40,80,0.16)',
  },
  heroPill: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
});
