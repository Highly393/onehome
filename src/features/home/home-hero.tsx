import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, type SharedValue } from 'react-native-reanimated';

import { Avatar, AvatarStack, Glass, Icon, LiveDot, PressableScale, Text, Wash, type IconName } from '@/components/ui';
import type { EventWithMembers } from '@/features/calendar/api';
import type { Occurrence } from '@/features/calendar/recurrence';
import { ShootingStar } from '@/features/delight/shooting-star';
import { useCountUp } from '@/features/delight/use-count-up';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { MenuButton } from '@/features/navigation/menu-button';
import { useNeighbourhood } from '@/features/neighbourhood/api';
import { NeighbourhoodView } from '@/features/neighbourhood/neighbourhood-view';
import { useWeather } from '@/features/weather/api';
import { useSkyEffect } from '@/features/weather/use-sky-effect';
import { describeWeather } from '@/features/weather/weather';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { formatTime } from '@/lib/dates';
import { pullDistance } from '@/lib/scroll';
import { useTopInset } from '@/lib/top-inset';
import { weatherGradients } from '@/theme/ambient';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';

import { skyGradients, type SkyPhase } from './day-context';
import { SCENE_RATIO } from './house-map';
import { heroIsDark, leadFor } from './lead';
import { LivingHouse } from './living-house';

/** The same house and street, rendered once for each part of the day. */
const SCENES: Record<SkyPhase, number> = {
  dawn: require('../../../assets/images/hero/dawn.webp'),
  day: require('../../../assets/images/hero/day.webp'),
  dusk: require('../../../assets/images/hero/dusk.webp'),
  night: require('../../../assets/images/hero/night.webp'),
};

/** How far the glass panel hangs below the picture. */
const PANEL_HANG = 40;

/** Home is drawn for a phone held upright; on a wide screen it stays a column this wide. */
export const HOME_MAX_WIDTH = 500;

/** Tall enough to show the whole house, short enough that the page below peeks in. */
export function useHeroHeight(): number {
  const { width, height } = useWindowDimensions();
  return Math.round(Math.max(480, Math.min(Math.min(width, HOME_MAX_WIDTH) * SCENE_RATIO, height * 0.76)));
}

export interface HomeHeroProps {
  offset: SharedValue<number>;
  /** The colour the picture melts into. */
  page: string;
  greeting: string;
  date: string;
  person: { name?: string | null; color?: string | null };
  unread: number;
  next?: Occurrence<EventWithMembers>;
  /** False until the calendar and tasks have loaded, so the number never flashes a wrong answer. */
  ready: boolean;
  openTasks?: number;
  overdue?: number;
  toBuy?: number;
}

/** Home's opening: your house under the real sky, one number to read first, and the details on glass. */
export function HomeHero({ offset, page, greeting, date, person, unread, next, ready, openTasks, overdue, toBuy }: HomeHeroProps) {
  const { spacing, radius, phase } = useTheme();
  const topInset = useTopInset();
  const reduced = useReducedMotion();
  const height = useHeroHeight();
  const household = useCurrentHousehold();
  const effect = useSkyEffect(household.timezone);
  const dark = heroIsDark(phase, effect);
  const ink = dark ? '#FFFFFF' : '#0A1222';
  const streets = useNeighbourhood().data;
  const weatherWash = weatherGradients[effect]?.[phase === 'night' ? 'night' : 'day'];
  const people = household.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name, color: m.profile?.avatar_color }));

  // Pulling down stretches the frame to fill the gap; scrolling up lets the picture lag inside it.
  const frameStyle = useAnimatedStyle(() => {
    const pull = pullDistance(offset.value, 0);
    return { transform: [{ translateY: -pull / 2 }, { scale: 1 + pull / height }] };
  });
  const sceneStyle = useAnimatedStyle(() =>
    reduced ? {} : { transform: [{ translateY: interpolate(offset.value, [0, height], [0, height * 0.2], 'clamp') }] },
  );
  const leadStyle = useAnimatedStyle(() => (reduced ? {} : { opacity: interpolate(offset.value, [0, height * 0.35], [1, 0], 'clamp') }));

  return (
    // The glass hangs over the picture's lower edge, so the front door stays in view.
    <View style={{ height, marginBottom: PANEL_HANG }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, frameStyle]}>
        <Animated.View style={[StyleSheet.absoluteFill, sceneStyle]}>
          {streets ? (
            // The real streets. What moves in the drawn picture is placed for that picture, so it stays with it.
            <NeighbourhoodView saved={streets} phase={phase} />
          ) : (
            <>
              <Image source={SCENES[phase]} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="bottom" transition={reduced ? 0 : 600} accessible={false} />
              <LivingHouse phase={phase} effect={effect} />
            </>
          )}
        </Animated.View>
        {weatherWash ? <Wash gradient={weatherWash.gradient} style={{ opacity: 0.55 }} /> : null}
        {phase === 'night' ? <ShootingStar /> : null}
        <WeatherEffects effect={effect} variant="card" />
        {/* Quietens the picture behind the words, which matters most on short and wide screens. */}
        <Wash gradient={dark ? 'linear-gradient(180deg, rgba(24,10,48,0.6) 0%, rgba(24,10,48,0.45) 30%, rgba(24,10,48,0) 52%)' : 'linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.4) 30%, rgba(255,255,255,0) 52%)'} />
        <Wash gradient={`linear-gradient(180deg, ${page}00 78%, ${page} 100%)`} />
      </Animated.View>

      <View style={{ flex: 1, paddingTop: topInset + spacing.sm, paddingHorizontal: spacing.xxl, justifyContent: 'space-between' }}>
        <View style={{ gap: spacing.xxl }}>
          <View style={styles.row}>
            <MenuButton dark={dark} />
            <View style={{ flex: 1, marginLeft: spacing.xs }}>
              <Text variant="bodyStrong" accessibilityRole="header" numberOfLines={1} style={{ color: ink }}>
                {greeting}
              </Text>
              <Text variant="caption" style={{ color: ink }}>
                {date}
              </Text>
            </View>
            <Bell count={unread} dark={dark} ink={ink} />
            <PressableScale onPress={() => router.push('/profile')} accessibilityLabel="Your profile" scaleTo={0.9} hitSlop={4}>
              <Avatar name={person.name} color={person.color} size={40} />
            </PressableScale>
          </View>
          <Animated.View style={leadStyle}>{ready ? <LeadNumber next={next} openTasks={openTasks ?? 0} ink={ink} /> : null}</Animated.View>
        </View>

        <View style={{ marginBottom: -PANEL_HANG, gap: spacing.xs }}>
          {streets ? (
            // The map's licence asks for its name wherever the map is shown.
            <Text variant="caption" style={{ alignSelf: 'flex-end', color: '#FFFFFF', fontSize: 10, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 }}>
              © OpenStreetMap
            </Text>
          ) : null}
          <Glass dark={dark} style={{ borderRadius: radius.xl, padding: spacing.lg, gap: spacing.lg }}>
            <View style={styles.row}>
              <PressableScale
                onPress={() => router.push('/household/settings')}
                accessibilityLabel={`${household.name} household settings`}
                containerStyle={{ flex: 1 }}
                style={styles.row}>
                <AvatarStack people={people} size={28} max={4} ringColor={dark ? 'rgba(255,255,255,0.3)' : '#FFFFFF'} />
                <Text variant="bodyStrong" numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>
                  {household.name}
                </Text>
              </PressableScale>
              <Weather ink={ink} fallbackIcon={skyGradients[phase].icon} />
            </View>
            <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: ink, opacity: 0.2 }} />
            <View style={{ flexDirection: 'row' }}>
              <Stat value={openTasks} label="My tasks" ink={ink} />
              <Stat value={overdue} label="Overdue" ink={overdue ? (dark ? '#FFB3AC' : '#C4231A') : ink} />
              <Stat value={toBuy} label="To buy" ink={ink} />
            </View>
          </Glass>
        </View>
      </View>
    </View>
  );
}

/** The number to read first. Counts by the second in the last ten minutes before something starts. */
function LeadNumber({ next, openTasks, ink }: { next?: Occurrence<EventWithMembers>; openTasks: number; ink: string }) {
  const { spacing, typography } = useTheme();
  const [now, setNow] = useState(() => new Date());
  const toStart = next ? next.start.getTime() - now.getTime() : Infinity;
  const near = toStart > 0 && toStart <= 10 * 60_000 + 30_000;
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), near ? 1000 : 15_000);
    return () => clearInterval(id);
  }, [near]);

  const lead = leadFor(now, next && { title: next.event.title, start: next.start, end: next.end }, openTasks);
  const current = next && next.end > now ? next : undefined;
  const live = !!current && current.start <= now;
  const place = current?.event.location;
  const open = () => {
    if (current) router.push({ pathname: '/event/[id]', params: { id: current.event.id, at: current.start.toISOString() } });
    else router.push(openTasks ? '/tasks' : '/calendar');
  };

  return (
    <PressableScale onPress={open} accessibilityLabel={lead.spoken} scaleTo={0.98}>
      <View style={[styles.row, { gap: spacing.sm }]}>
        {live ? <LiveDot color={ink} size={8} /> : null}
        <Text numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>
          {lead.label}
        </Text>
      </View>
      <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} variant="lead" style={{ color: ink }}>
        {lead.parts.map((p, i) => (
          <Text key={i} variant="lead" style={{ color: ink }}>
            {i ? <Text style={{ fontSize: typography.title.fontSize, lineHeight: typography.lead.lineHeight }}>{'\u00A0\u00A0'}</Text> : null}
            {p.value}
            {p.unit ? <Text style={{ color: ink, fontFamily: fonts.semibold, fontSize: typography.title.fontSize, lineHeight: typography.lead.lineHeight }}>{p.unit}</Text> : null}
          </Text>
        ))}
      </Text>
      {current ? (
        <Text variant="caption" numberOfLines={1} style={{ color: ink, marginTop: -spacing.sm }}>
          {formatTime(current.start)} – {formatTime(current.end)}
          {place ? `, ${place}` : ''}
        </Text>
      ) : null}
    </PressableScale>
  );
}

function Stat({ value, label, ink }: { value: number | undefined; label: string; ink: string }) {
  // Rolls up like an odometer the first time, and again whenever the count changes.
  const shown = useCountUp(value);
  const { typography } = useTheme();
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${label}: ${value ?? 'loading'}`}>
      <Text variant="caption" style={{ color: ink }}>
        {label}
      </Text>
      <Text style={{ color: ink, fontFamily: fonts.dot, fontSize: typography.title.fontSize, lineHeight: typography.title.lineHeight }}>{shown ?? '–'}</Text>
    </View>
  );
}

/** Current temperature; taps through to the full forecast. */
function Weather({ ink, fallbackIcon }: { ink: string; fallbackIcon: IconName }) {
  const household = useCurrentHousehold();
  const w = useWeather(household.timezone).data?.weather;
  if (!w) return <Icon name={fallbackIcon} size={24} color={ink} />;
  const d = describeWeather(w.code, w.isDay);
  return (
    <PressableScale onPress={() => router.push('/weather')} accessibilityLabel={`Weather: ${w.temp} degrees, ${d.label}`} hitSlop={8} style={[styles.row, { gap: 8 }]}>
      <Icon name={d.icon} size={24} color={ink} />
      <Text variant="bodyStrong" style={{ color: ink, fontVariant: ['tabular-nums'] }}>
        {w.temp}°
      </Text>
    </PressableScale>
  );
}

function Bell({ count, dark, ink }: { count: number; dark: boolean; ink: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={() => router.push('/notifications')}
      accessibilityLabel={count ? `Notifications, ${count} unread` : 'Notifications'}
      testID="open-notifications"
      scaleTo={0.9}
      hitSlop={4}>
      <Glass dark={dark} style={styles.bell}>
        <Icon name="notifications" size={20} color={ink} />
      </Glass>
      {count > 0 ? (
        <View style={[styles.badge, { backgroundColor: colors.danger }]}>
          <Text maxFontSizeMultiplier={1} style={{ color: '#FFFFFF', fontSize: 11, lineHeight: 16, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {Math.min(count, 99)}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bell: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
