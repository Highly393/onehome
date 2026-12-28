import { router, usePathname, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Avatar, Glass, Icon, PressableScale, Text, type IconName } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useEvents } from '@/features/calendar/api';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { useDashboardCounts } from '@/features/home/api';
import { greetingFor } from '@/features/home/day-context';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { PeekingCat } from '@/features/socks/peeking-cat';
import { addDays, endOfDay, formatTime, relativeDay, startOfDay } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { EASE_OUT } from '@/theme/motion';
import { useTheme } from '@/theme/theme-provider';

import { OpenMenuContext } from './menu-context';

const MARGIN = 12;
/** Let go past this much of the panel, or flick, and it closes. */
const CLOSE_AT = 0.3;
const SLIDE = { damping: 24, stiffness: 230, mass: 0.8 } as const;

/** Wraps the signed-in app and draws the side menu over it. */
export function SideMenuProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);
  return (
    <OpenMenuContext.Provider value={show}>
      {children}
      {open ? <SideMenu onClosed={hide} /> : null}
    </OpenMenuContext.Provider>
  );
}

interface Item {
  icon: IconName;
  label: string;
  href: Href;
  active?: boolean;
  count?: number;
  /** A red count, for things waiting to be read. */
  urgent?: boolean;
}

/** Scanning needs the camera, so the web menu leaves it out. */
const NATIVE = Platform.OS !== 'web';

/** A pane of frosted glass that slides in over the page. Tap outside, drag it left or press Back to close. */
function SideMenu({ onClosed }: { onClosed: () => void }) {
  const { colors, spacing, radius, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const pathname = usePathname();
  const { profile } = useAuth();
  const household = useCurrentHousehold();
  const counts = useDashboardCounts(household.id).data;
  const screen = useWindowDimensions();
  const dark = scheme === 'dark';

  const panel = Math.min(screen.width * 0.78, 330);
  const away = -(panel + MARGIN * 2);
  const x = useSharedValue(reduced ? 0 : away);
  /** True while a drag ends, so letting go over a row doesn't also open it. */
  const slid = useSharedValue(false);

  useEffect(() => {
    if (!reduced) x.set(withSpring(0, SLIDE));
  }, [reduced, x]);

  const close = useCallback(
    (then?: () => void) => {
      if (then && slid.get()) return;
      const done = () => {
        onClosed();
        then?.();
      };
      if (reduced) return done();
      x.set(
        withTiming(away, { duration: 200 }, () => {
          'worklet';
          scheduleOnRN(done);
        }),
      );
    },
    [away, onClosed, reduced, slid, x],
  );

  useEffect(() => {
    if (Platform.OS === 'web') {
      const before = document.activeElement as HTMLElement | null;
      document.getElementById('side-menu-close')?.focus({ preventScroll: true });
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') close();
      };
      window.addEventListener('keydown', onKey);
      return () => {
        window.removeEventListener('keydown', onKey);
        before?.focus({ preventScroll: true });
      };
    }
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => back.remove();
  }, [close]);

  const settle = () => setTimeout(() => slid.set(false), 60);
  const pan = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-14, 14],
    onActivate: () => {
      slid.set(true);
    },
    onUpdate: (e) => {
      // Past open it only gives a little, like stretching the glass.
      x.set(e.translationX < 0 ? e.translationX : e.translationX * 0.12);
    },
    onDeactivate: (e) => {
      scheduleOnRN(settle);
      if (!e.canceled && (e.translationX < -panel * CLOSE_AT || e.velocityX < -700)) scheduleOnRN(close);
      else x.set(withSpring(0, SLIDE));
    },
  });

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [away, 0], [0, 1], 'clamp') }));

  const sections: { title?: string; items: Item[] }[] = [
    { items: [{ icon: 'home', label: 'Home', href: '/', active: pathname === '/' }] },
    {
      title: 'Family',
      items: [
        { icon: 'cart-outline', label: 'Shopping lists', href: '/lists', count: counts?.open_items },
        { icon: 'restaurant-outline', label: 'Meal planner', href: '/meals' },
        { icon: 'tv-outline', label: 'Family Hub', href: '/hub' },
        { icon: 'location-outline', label: 'Family map', href: '/family-map' },
        ...(can.shareMemories(household.role) ? [{ icon: 'images-outline', label: 'Memories', href: '/memories' } satisfies Item] : []),
        { icon: 'star-outline', label: 'Rewards', href: '/rewards' },
        { icon: 'book-outline', label: 'Family library', href: '/library' },
      ],
    },
    {
      title: 'Today',
      items: [
        { icon: 'newspaper-outline', label: 'Today in brief', href: '/digest' },
        { icon: 'partly-sunny-outline', label: 'Weather', href: '/weather' },
        ...(can.readNews(household.role) ? [{ icon: 'globe-outline', label: 'News', href: '/news' } satisfies Item] : []),
        { icon: 'megaphone-outline', label: 'Announcements', href: '/announcements', count: counts?.unread_announcements, urgent: true },
        { icon: 'alarm-outline', label: 'Reminders', href: '/reminders' },
        { icon: 'notifications-outline', label: 'Notifications', href: '/notifications', count: counts?.unread_notifications, urgent: true },
      ],
    },
    {
      title: 'More tools',
      items: [
        ...(NATIVE ? [{ icon: 'scan-outline', label: 'Snap a document', href: '/scan' } satisfies Item] : []),
        { icon: 'sparkles-outline', label: 'OneHome AI', href: '/assistant' },
        { icon: 'settings-outline', label: 'Settings', href: '/settings' },
      ],
    },
  ];
  const go = (item: Item) => {
    haptics.select();
    close(item.active ? undefined : () => (item.href === '/' ? router.navigate('/') : router.push(item.href)));
  };

  const hairline = dark ? 'rgba(255,255,255,0.12)' : 'rgba(40,24,70,0.08)';
  const lifted = dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.85)';

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal role="dialog" aria-modal aria-label="Menu" testID="side-menu">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? 'rgba(0,0,0,0.5)' : 'rgba(20,12,40,0.28)' }, dim]}>
        <Pressable accessibilityLabel="Close menu" accessibilityRole="button" tabIndex={-1} onPress={() => close()} style={StyleSheet.absoluteFill} testID="side-menu-scrim" />
      </Animated.View>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={[styles.panel, { width: panel, top: Math.max(insets.top, MARGIN), bottom: Math.max(insets.bottom, MARGIN) }, slide]}>
          <Glass dark={dark} style={{ flex: 1, borderRadius: radius.xl }}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, padding: spacing.md, paddingTop: spacing.lg }}>
              <Row index={0}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingLeft: spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="heading">{greetingFor(new Date())},</Text>
                    <Text variant="display" numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">
                      {profile?.display_name.split(' ')[0]}
                    </Text>
                  </View>
                  <PressableScale onPress={() => close()} accessibilityLabel="Close menu" scaleTo={0.9} hitSlop={8} testID="side-menu-close">
                    <View nativeID="side-menu-close" tabIndex={-1} style={[styles.close, { backgroundColor: hairline }]}>
                      <Icon name="close" size={18} color={colors.text} />
                    </View>
                  </PressableScale>
                </View>
              </Row>
              <Row index={1}>
                <PressableScale
                  onPress={() => close(() => router.push('/profile'))}
                  accessibilityLabel="Your profile"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: spacing.sm, marginVertical: spacing.sm }}>
                  <Avatar name={profile?.display_name} color={profile?.avatar_color} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" numberOfLines={1} style={{ fontWeight: '600' }}>
                      {household.name}
                    </Text>
                    <Text variant="caption" numberOfLines={1}>
                      {household.members.length} {household.members.length === 1 ? 'person' : 'people'}
                    </Text>
                  </View>
                </PressableScale>
              </Row>

              {sections.map((section, n) => (
                <Row key={section.title ?? 'top'} index={2 + n * 2}>
                  {section.title ? (
                    <Text variant="overline" accessibilityRole="header" style={{ marginTop: spacing.md, marginBottom: spacing.xs, paddingHorizontal: spacing.md }}>
                      {section.title}
                    </Text>
                  ) : null}
                  {section.items.map((item) => (
                    <Pressable
                      key={item.label}
                      accessibilityRole="button"
                      accessibilityLabel={item.count ? `${item.label}, ${item.count}` : item.label}
                      accessibilityState={{ selected: !!item.active }}
                      onPress={() => go(item)}
                      style={({ pressed }) => [styles.item, { backgroundColor: item.active ? lifted : pressed ? hairline : 'transparent' }]}>
                      <Icon name={item.icon} size={20} color={item.active ? colors.primary : colors.text} />
                      <Text numberOfLines={1} style={{ flex: 1, fontWeight: item.active ? '600' : '500' }}>
                        {item.label}
                      </Text>
                      {item.count ? (
                        <View style={[styles.count, { backgroundColor: item.urgent ? '#D92D20' : hairline }]}>
                          <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 12, lineHeight: 16, fontWeight: '600', color: item.urgent ? '#FFFFFF' : colors.text }}>
                            {item.count > 99 ? '99+' : item.count}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  ))}
                </Row>
              ))}

              <View style={{ flex: 1, minHeight: spacing.md }} />
              <NextUp background={lifted} onOpen={(href) => close(() => router.push(href))} />
              <PeekingCat />
            </ScrollView>
          </Glass>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** The family's next event, on a brighter pane at the foot of the menu. */
function NextUp({ background, onOpen }: { background: string; onOpen: (href: Href) => void }) {
  const { colors, radius, spacing } = useTheme();
  const household = useCurrentHousehold();
  // The same range Home asks for, so this is normally already loaded.
  const [now] = useState(() => new Date());
  const from = useMemo(() => startOfDay(now), [now]);
  const to = useMemo(() => endOfDay(addDays(now, 30)), [now]);
  const events = useEvents(household.id, from, to).data;
  const next = useMemo(() => (events ? expandOccurrences(events, from, to).find((o) => o.end > now) : undefined), [events, from, to, now]);
  if (!next) return null;
  const when = `${relativeDay(next.start)}${next.event.all_day ? '' : `, ${formatTime(next.start)}`}`;
  return (
    <Row index={11}>
      <PressableScale
        onPress={() => onOpen({ pathname: '/event/[id]', params: { id: next.event.id, at: next.start.toISOString() } })}
        accessibilityLabel={`Next up: ${next.event.title}, ${when}`}
        style={{ backgroundColor: background, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.lg, gap: 2 }}>
        <Text variant="overline">Next up</Text>
        <Text variant="heading" numberOfLines={1}>
          {next.event.title}
        </Text>
        <Text variant="caption" numberOfLines={1} style={{ color: colors.text }}>
          {when}
          {next.event.location ? ` · ${next.event.location}` : ''}
        </Text>
      </PressableScale>
    </Row>
  );
}

const arrive = { from: { opacity: 0, transform: [{ translateX: -18 }] }, to: { opacity: 1, transform: [{ translateX: 0 }] } };

/** Rows follow the glass in, one after another. */
function Row({ index, children }: { index: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      style={
        reduced
          ? null
          : { animationName: arrive, animationDuration: 320, animationDelay: 60 + index * 28, animationFillMode: 'both', animationTimingFunction: EASE_OUT }
      }>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', left: MARGIN, borderRadius: 28, borderCurve: 'continuous', boxShadow: '0 18px 50px rgba(20,12,40,0.28)' },
  close: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 42, paddingHorizontal: 12, borderRadius: 14, borderCurve: 'continuous' },
  count: { minWidth: 24, height: 20, borderRadius: 10, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center' },
});
