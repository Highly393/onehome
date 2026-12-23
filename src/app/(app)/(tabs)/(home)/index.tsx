import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, interpolate, useAnimatedRef, useAnimatedStyle, useReducedMotion, useScrollViewOffset } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabBarFade } from '@/components/tab-bar-fade';
import {
  Avatar,
  AvatarStack,
  Card,
  Divider,
  DotBurst,
  Reveal,
  DotField,
  DotMeter,
  DotRule,
  Icon,
  LiveDot,
  PressableScale,
  SectionHeader,
  Skeleton,
  Text,
  Wash,
  type IconName,
} from '@/components/ui';
import { useAuth, useUserId } from '@/features/auth/auth-provider';
import { categoryMeta, useEvents, type EventWithMembers } from '@/features/calendar/api';
import { EventItem } from '@/features/calendar/event-item';
import { expandOccurrences, type Occurrence as OccurrenceOf } from '@/features/calendar/recurrence';
import { useActivity, useAnnouncements, useDashboardCounts, useReminders } from '@/features/home/api';
import { countdown, dayNote, daysUntil, greetingFor, skyGradients } from '@/features/home/day-context';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { useNews } from '@/features/news/api';
import { NewsRow } from '@/features/news/news-row';
import { useWeather } from '@/features/weather/api';
import { describeWeather } from '@/features/weather/weather';
import { useSkyEffect } from '@/features/weather/use-sky-effect';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { weatherGradients } from '@/theme/ambient';
import { can } from '@/features/household/permissions';
import { useLists } from '@/features/lists/api';
import { useDigest } from '@/features/digest/use-digest';
import { useMealsToday } from '@/features/meals/api';
import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { useTasks } from '@/features/tasks/api';
import { TaskItem } from '@/features/tasks/task-item';
import { addDays, dayKey, endOfDay, formatDateTime, formatTime, isSameDay, startOfDay, timeAgo } from '@/lib/dates';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';
import { pageTint, pastel } from '@/theme/tokens';
import { haptics } from '@/lib/haptics';
import { pullDistance } from '@/lib/scroll';
import { finalCountdown, momentFor } from '@/features/delight/moments';
import { ShootingStar } from '@/features/delight/shooting-star';
import { SpinningTop } from '@/features/delight/spinning-top';
import { useCountUp } from '@/features/delight/use-count-up';

const IOS = process.env.EXPO_OS === 'ios';

/** Re-render on a gentle clock so countdowns and the sky stay true while Home is open. */
function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

export default function Home() {
  const { colors, spacing, radius, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { profile } = useAuth();
  const userId = useUserId();
  const household = useCurrentHousehold();
  const { refetch } = useHousehold();
  const now = useNow();
  const [anchor] = useState(() => new Date());
  const from = useMemo(() => startOfDay(anchor), [anchor]);
  const to = useMemo(() => endOfDay(addDays(anchor, 30)), [anchor]);

  const counts = useDashboardCounts(household.id);
  const events = useEvents(household.id, from, to);
  const tasks = useTasks(household.id, 'open', userId);
  const doneTasks = useTasks(household.id, 'done', userId);
  const lists = useLists(household.id);
  const announcements = useAnnouncements(household.id, userId, 3);
  const reminders = useReminders(household.id);
  const activity = useActivity(household.id, 6);
  const meals = useMealsToday(household.id, dayKey(now));
  const { digest, ready: digestReady } = useDigest();

  const occurrences = useMemo(() => (events.data ? expandOccurrences(events.data, from, to) : []), [events.data, from, to]);
  const today = occurrences.filter((o) => isSameDay(o.start, now) || (o.start < now && o.end > now));
  const weekEnd = endOfDay(addDays(now, 7));
  const upcoming = occurrences.filter((o) => o.start > endOfDay(now) && o.start <= weekEnd).slice(0, 3);
  const upNext = occurrences.find((o) => !o.event.all_day && o.end > now && countdown(o.start, o.end, now));
  const birthday = occurrences.find((o) => o.event.category === 'birthday' && o.end > now);

  // Mine first, then overdue, then by due date.
  const focusTasks = useMemo(() => {
    const list = tasks.data ?? [];
    const score = (t: (typeof list)[number]) => (t.assignee_id === userId ? 0 : 2) + (t.due_at && new Date(t.due_at) < now ? -1 : 0);
    return [...list].sort((a, b) => score(a) - score(b)).slice(0, 4);
  }, [tasks.data, userId, now]);
  const doneToday = (doneTasks.data ?? []).filter((t) => t.completed_at && isSameDay(new Date(t.completed_at), now)).length;
  const openCount = tasks.data?.length ?? 0;

  const nextReminders = (reminders.data ?? []).filter((r) => !r.is_done && new Date(r.remind_at) > now).slice(0, 2);
  const latest = announcements.data?.[0];
  const refreshing = counts.isRefetching || events.isRefetching || tasks.isRefetching;

  const refresh = () => {
    haptics.light();
    refetch();
    counts.refetch();
    events.refetch();
    tasks.refetch();
    doneTasks.refetch();
    lists.refetch();
    announcements.refetch();
    reminders.refetch();
    activity.refetch();
    meals.refetch();
  };

  const firstName = profile?.display_name.split(' ')[0] ?? '';
  const dateLine = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  // A rare moment (11:11, a palindrome time, the household's anniversary) outranks the weekly note.
  const moment = momentFor(now, { householdCreatedAt: household.created_at });
  const note = moment?.line ?? dayNote(now);
  const [topOpen, setTopOpen] = useState(false);
  const ledDate =
    `${now.toLocaleDateString('en-GB', { weekday: 'short' })} ${now.getDate()} ${now.toLocaleDateString('en-GB', { month: 'short' })}`.toUpperCase();

  // A compact bar fades in once the big greeting has scrolled away.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollViewOffset(scrollRef);
  // iOS insets the content for the status bar, so at rest the offset is minus that inset.
  const restInset = IOS ? insets.top : 0;
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(offset.value, [56, 96], [0, 1], 'clamp') }));
  const greetStyle = useAnimatedStyle(() => (reduced ? {} : { opacity: interpolate(offset.value, [0, 70], [1, 0], 'clamp') }));

  const skyStyle = useAnimatedStyle(() =>
    reduced
      ? {}
      : {
          // It grows from its top edge and never moves, so it can't cover the greeting above.
          transformOrigin: 'top',
          transform: [{ scale: interpolate(pullDistance(offset.value, restInset), [0, 160], [1, 1.05], 'clamp') }],
        },
  );

  const page = pageTint(pastel.peach, scheme);

  return (
    <View style={{ flex: 1, backgroundColor: page }}>
      <Animated.ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        // On iOS the system insets the content for the status bar and the floating tab bar.
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingTop: (IOS ? 0 : insets.top) + spacing.sm,
          paddingHorizontal: spacing.xl,
          paddingBottom: spacing.huge + (IOS ? 0 : insets.bottom),
          gap: spacing.lg,
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.textMuted} />}>
        {/* Greeting */}
        <Reveal index={0}>
          <Animated.View style={[{ gap: 2 }, greetStyle]}>
            <View style={styles.topRow}>
              <View style={{ flex: 1 }}>
                <Text accessibilityLabel={dateLine} style={{ color: colors.primary, fontFamily: fonts.dot, fontSize: 19, lineHeight: 22, letterSpacing: 0.5 }}>
                  {ledDate}
                </Text>
              </View>
              <BellButton count={counts.data?.unread_notifications ?? 0} />
              <PressableScale onPress={() => router.push('/profile')} accessibilityLabel="Your profile" scaleTo={0.9} hitSlop={6}>
                <Avatar name={profile?.display_name} color={profile?.avatar_color} size={34} />
              </PressableScale>
            </View>
            <Text variant="display" accessibilityRole="header">
              {moment?.greeting ?? greetingFor(now)}
              {firstName ? `,\n${firstName}` : ''}
            </Text>
            {/* The day's digest in one line; tap for the full brief. */}
            <PressableScale
              onPress={() => router.push('/digest')}
              accessibilityLabel={`${digestReady ? digest.headline : 'Today in brief'}. Open the full brief`}
              scaleTo={0.98}
              style={styles.digestLine}>
              <Text tone="textSecondary" style={{ flexShrink: 1 }}>
                {digestReady ? digest.headline : (note ?? 'Today in brief')}
                {digestReady && note ? ` ${note}` : ''}
              </Text>
              <Icon name="chevron-forward" size={14} color={colors.textMuted} />
            </PressableScale>
          </Animated.View>
        </Reveal>

        {/* The sky card stretches when Home is pulled down. */}
        <Reveal index={1}>
          <Animated.View style={skyStyle}>
            <SkyCard openTasks={counts.data?.my_open_tasks} overdue={counts.data?.overdue_tasks} toBuy={counts.data?.open_items} />
          </Animated.View>
        </Reveal>

        {/* Up next, with a live countdown that ticks by the second in its last ten minutes */}
        {upNext ? <UpNext occurrence={upNext} reduced={reduced} /> : null}

        {/* Birthday reminder */}
        {birthday ? (
          <PressableScale
            onPress={() => router.push({ pathname: '/event/[id]', params: { id: birthday.event.id, at: birthday.start.toISOString() } })}
            accessibilityLabel={`${birthday.event.title}, ${daysUntil(birthday.start, now)}`}
            style={[styles.birthday, { backgroundColor: scheme === 'dark' ? 'rgba(255,45,85,0.16)' : 'rgba(255,45,85,0.09)', borderRadius: radius.md }]}>
            <Icon name="gift" size={18} color="#FF2D55" />
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {birthday.event.title}
            </Text>
            <Text variant="caption" style={{ color: '#FF2D55', fontWeight: '600' }}>
              {daysUntil(birthday.start, now)}
            </Text>
          </PressableScale>
        ) : null}

        <Reveal index={2}>
          <MealCard rows={meals.data} hour={now.getHours()} loading={meals.isPending} />
        </Reveal>

        {/* Quick actions pop in one after another */}
        <View style={styles.actions}>
          {(
            [
              can.createEvent(household.role) ? { icon: 'calendar', label: 'Event', href: '/event/edit' } : null,
              can.createTask(household.role) ? { icon: 'checkmark-circle', label: 'Task', href: '/task/edit' } : null,
              { icon: 'restaurant', label: 'Meals', href: '/meals' },
              { icon: 'chatbubbles', label: 'Chat', href: '/chat' },
              can.createTask(household.role) ? null : { icon: 'alarm', label: 'Reminder', href: '/reminder/edit' },
            ] as ({ icon: IconName; label: string; href: Href } | null)[]
          )
            .filter((a) => a !== null)
            .map((a, i) => (
              <Reveal key={a.label} index={3 + i} style={{ flex: 1 }}>
                <QuickAction icon={a.icon} label={a.label} href={a.href} />
              </Reveal>
            ))}
        </View>

        {/* Unread announcement */}
        {latest && !latest.isRead ? (
          <Card onPress={() => router.push({ pathname: '/announcement/[id]', params: { id: latest.id } })} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={latest.is_important ? 'alert-circle' : 'megaphone'} size={16} color={latest.is_important ? colors.warning : colors.primary} />
              <Text variant="overline" tone={latest.is_important ? 'warning' : 'primary'}>
                {latest.is_important ? 'Important' : 'New announcement'}
              </Text>
            </View>
            <Text variant="heading">{latest.title}</Text>
            <Text tone="textSecondary" numberOfLines={2}>
              {latest.body}
            </Text>
          </Card>
        ) : null}

        {/* Today */}
        <SectionHeader title="Today" action="Calendar" onAction={() => router.push('/calendar')} />
        {events.isPending ? (
          <Skeleton height={64} radius={16} />
        ) : today.length ? (
          <View style={{ gap: spacing.sm }}>
            {today.map((o) => (
              <EventItem key={o.key} occurrence={o} />
            ))}
          </View>
        ) : (
          <QuietLine icon="leaf-outline" text="Nothing on the calendar today. Enjoy the calm." />
        )}

        {upcoming.length ? (
          <>
            <SectionHeader title="This week" />
            <View style={{ gap: spacing.sm }}>
              {upcoming.map((o) => (
                <EventItem key={o.key} occurrence={o} showDate />
              ))}
            </View>
          </>
        ) : null}

        {/* Tasks with today's progress */}
        <SectionHeader title="Tasks" action="See all" onAction={() => router.push('/tasks')} />
        {tasks.isPending ? null : <Progress done={doneToday} open={openCount} />}
        {tasks.isPending ? (
          <Skeleton height={64} radius={16} />
        ) : focusTasks.length ? (
          <View style={{ gap: spacing.sm }}>
            {focusTasks.map((t) => (
              <TaskItem key={t.id} task={t} />
            ))}
          </View>
        ) : null}

        {/* Lists + reminders */}
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Card style={{ flex: 1, gap: 4 }} onPress={() => router.push('/lists')} accessibilityLabel="Shopping lists">
            <Icon name="cart" size={20} color={colors.primary} />
            <Text style={{ fontFamily: fonts.dot, fontSize: 44, lineHeight: 48, color: colors.text, marginTop: 4 }}>{counts.data?.open_items ?? '–'}</Text>
            <Text variant="caption" tone="textSecondary">
              to buy across {lists.data?.length ?? 0} {lists.data?.length === 1 ? 'list' : 'lists'}
            </Text>
          </Card>
          <Card style={{ flex: 1, gap: 4 }} onPress={() => router.push('/reminders')} accessibilityLabel="Reminders">
            <Icon name="alarm" size={20} color="#5856D6" />
            {nextReminders[0] ? (
              <>
                <Text variant="bodyStrong" numberOfLines={2} style={{ marginTop: 6 }}>
                  {nextReminders[0].title}
                </Text>
                <Text variant="caption" tone="textSecondary">
                  {formatDateTime(new Date(nextReminders[0].remind_at))}
                </Text>
              </>
            ) : (
              <>
                <Text variant="bodyStrong" style={{ marginTop: 6 }}>
                  No reminders
                </Text>
                <Text variant="caption" tone="textSecondary">
                  Tap to add one
                </Text>
              </>
            )}
          </Card>
        </View>

        {can.readNews(household.role) ? <Headlines /> : null}

        {/* Activity as a small timeline */}
        {activity.data?.length ? (
          <>
            <SectionHeader title="Around the house" />
            <Card style={{ gap: 0, paddingVertical: spacing.sm }}>
              {activity.data.map((a, i) => {
                const actor = a.actor_id ? household.membersById.get(a.actor_id) : undefined;
                const last = i === activity.data.length - 1;
                return (
                  <View key={a.id} style={{ flexDirection: 'row', gap: 12 }}>
                    <View style={{ alignItems: 'center', width: 10, paddingTop: 13 }}>
                      <View style={[styles.dot, { backgroundColor: actor?.profile?.avatar_color ?? colors.textMuted }]} />
                      {last ? null : <View style={{ flex: 1, width: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border, marginTop: 4 }} />}
                    </View>
                    <View style={{ flex: 1, paddingVertical: 8, gap: 1 }}>
                      <Text variant="caption" numberOfLines={2} style={{ fontSize: 14 }}>
                        <Text variant="caption" style={{ fontWeight: '600', fontSize: 14 }}>
                          {actor?.profile?.display_name.split(' ')[0] ?? 'Someone'}
                        </Text>{' '}
                        {a.summary}
                      </Text>
                      <Text variant="caption" tone="textMuted" style={{ fontSize: 12 }}>
                        {timeAgo(new Date(a.created_at))}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}

        {/* End of feed */}
        <View style={{ alignItems: 'center', gap: 10, paddingTop: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: 180 }}>
            <DotRule style={{ flex: 1 }} />
            {/* Hold the little house. */}
            <PressableScale onLongPress={() => setTopOpen(true)} accessibilityRole="image" accessibilityLabel="OneHome" scaleTo={0.8} hitSlop={12}>
              <Icon name="home" size={16} color={colors.textMuted} />
            </PressableScale>
            <DotRule style={{ flex: 1 }} />
          </View>
          <Text variant="caption" tone="textMuted">
            That’s everything for now.
          </Text>
        </View>
      </Animated.ScrollView>
      <TabBarFade color={page} />
      <SpinningTop visible={topOpen} onClose={() => setTopOpen(false)} />

      {/* Compact bar */}
      <Animated.View
        pointerEvents="none"
        style={[styles.bar, { paddingTop: insets.top, height: insets.top + 44, backgroundColor: page, borderBottomColor: colors.border }, barStyle]}>
        <Text variant="heading">{household.name}</Text>
      </Animated.View>
    </View>
  );
}

type Occurrence = OccurrenceOf<EventWithMembers>;

/** Up next. In the last ten minutes it switches to a dot-matrix clock that ticks every second. */
function UpNext({ occurrence: upNext, reduced }: { occurrence: Occurrence; reduced: boolean }) {
  const { colors, spacing } = useTheme();
  const [now, setNow] = useState(() => new Date());
  const ticking = finalCountdown(upNext.start, now);
  // A slow clock normally; once inside the last ten minutes, every second.
  const near = upNext.start.getTime() - now.getTime() <= 10 * 60_000 + 30_000;
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), near ? 1000 : 15_000);
    return () => clearInterval(id);
  }, [near]);
  const left = countdown(upNext.start, upNext.end, now);
  if (!left) return null;
  const live = left === 'now';
  return (
    <Animated.View entering={reduced ? undefined : FadeIn.duration(260)}>
      <Card
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: upNext.event.id, at: upNext.start.toISOString() } })}
        accessibilityLabel={`Up next: ${upNext.event.title}, ${left}`}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={[styles.upNextIcon, { backgroundColor: categoryMeta[upNext.event.category].color }]}>
          <Icon name={categoryMeta[upNext.event.category].icon} size={20} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {live ? <LiveDot color={colors.primary} size={7} /> : null}
            <Text variant="overline" tone="primary">
              {live ? 'Happening now' : ticking ? 'Up next · starts in' : `Up next · ${left}`}
            </Text>
          </View>
          <Text variant="heading" numberOfLines={1}>
            {upNext.event.title}
          </Text>
          <Text variant="caption" tone="textSecondary" numberOfLines={1}>
            {formatTime(upNext.start)} – {formatTime(upNext.end)}
            {upNext.event.location ? ` · ${upNext.event.location}` : ''}
          </Text>
        </View>
        {ticking ? (
          <Text
            accessibilityElementsHidden
            importantForAccessibility="no"
            style={{ fontFamily: fonts.dot, fontSize: 26, lineHeight: 30, color: colors.primary, fontVariant: ['tabular-nums'] }}>
            {ticking}
          </Text>
        ) : (
          <Icon name="chevron-forward" size={16} color={colors.textMuted} />
        )}
      </Card>
    </Animated.View>
  );
}

/** What's cooking next, or a gentle nudge to plan the week. */
function MealCard({ rows, hour, loading }: { rows?: { slot: string; recipe_id: string }[]; hour: number; loading: boolean }) {
  const { colors, spacing } = useTheme();
  if (loading) return null;
  const next = hour < 10 ? 'breakfast' : hour < 15 ? 'lunch' : 'dinner';
  const row = rows?.find((r) => r.slot === next) ?? rows?.find((r) => r.slot === 'dinner');
  const recipe = row ? RECIPES_BY_ID.get(row.recipe_id) : undefined;
  const label = row?.slot === 'breakfast' ? 'Breakfast' : row?.slot === 'lunch' ? 'Lunch' : hour >= 15 ? 'Tonight' : 'Dinner';
  return (
    <Card
      onPress={() => (recipe ? router.push({ pathname: '/meals/recipe/[id]', params: { id: recipe.id } }) : router.push('/meals'))}
      accessibilityLabel={recipe ? `${label}: ${recipe.name}` : 'Plan this week’s meals'}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={[styles.upNextIcon, { backgroundColor: '#34C759' }]}>
        <Icon name="restaurant" size={19} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="overline" style={{ color: '#34C759' }}>
          {recipe ? label : 'Meal planner'}
        </Text>
        <Text variant="heading" numberOfLines={1}>
          {recipe?.name ?? 'Plan this week’s meals'}
        </Text>
        <Text variant="caption" tone="textSecondary" numberOfLines={1}>
          {recipe ? `${recipe.minutes} min · ~${recipe.kcal} kcal` : 'Fitted to everyone’s diet in one tap'}
        </Text>
      </View>
      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </Card>
  );
}

/** The signature card: its colours follow the sky outside, or the sky picked in Appearance. */
function SkyCard({ openTasks, overdue, toBuy }: { openTasks?: number; overdue?: number; toBuy?: number }) {
  const { spacing, radius, phase } = useTheme();
  const household = useCurrentHousehold();
  const effect = useSkyEffect(household.timezone);
  // Rain, snow, heat and fog repaint the sky; otherwise it follows the clock.
  const sky = { ...skyGradients[phase], ...weatherGradients[effect]?.[phase === 'night' ? 'night' : 'day'] };
  const people = household.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name, color: m.profile?.avatar_color }));

  return (
    <View
      style={{
        borderRadius: radius.xl,
        borderCurve: 'continuous',
        overflow: 'hidden',
        backgroundColor: sky.base,
        padding: spacing.xl,
        gap: spacing.xl,
        boxShadow: '0 10px 30px rgba(0,0,0,0.12)',
      }}>
      <Wash gradient={sky.gradient} />
      <DotField color="rgba(255,255,255,0.16)" pitch={11} dot={2} />
      {phase === 'night' && (effect === 'none' || effect === 'clear' || effect === 'heat' || effect === 'humid') ? (
        <>
          <Stars />
          <ShootingStar />
        </>
      ) : null}
      <WeatherEffects effect={effect} variant="card" />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <PressableScale
          onPress={() => router.push('/household/settings')}
          accessibilityLabel={`${household.name} household settings`}
          style={styles.householdPill}>
          <Icon name="home" size={13} color="#FFFFFF" />
          <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: '600', maxWidth: 190 }} numberOfLines={1}>
            {household.name}
          </Text>
          <Icon name="chevron-forward" size={12} color="rgba(255,255,255,0.8)" />
        </PressableScale>
        <WeatherPill fallbackIcon={sky.icon} night={phase === 'night'} />
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View style={{ gap: 8 }}>
          <AvatarStack people={people} size={30} ringColor={sky.base} />
          <Text variant="caption" style={{ color: 'rgba(255,255,255,0.85)' }}>
            {household.members.length} {household.members.length === 1 ? 'person' : 'people'} at home
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <SkyStat value={openTasks} label="My tasks" />
          <SkyStat value={overdue} label="Overdue" />
          <SkyStat value={toBuy} label="To buy" />
        </View>
      </View>
    </View>
  );
}

/** Three fresh headlines from the sources you picked. */
function Headlines() {
  const news = useNews(3);
  if (!news.items.length) return null;
  return (
    <>
      <SectionHeader title="Headlines" action="More news" onAction={() => router.push('/news')} />
      <Card style={{ paddingVertical: 4 }}>
        {news.items.map((item, i) => (
          <View key={item.id}>
            {i > 0 ? <Divider /> : null}
            <NewsRow item={item} compact />
          </View>
        ))}
      </Card>
    </>
  );
}

/** Current temperature in the sky card; taps through to the full forecast. */
function WeatherPill({ fallbackIcon, night }: { fallbackIcon: IconName; night: boolean }) {
  const household = useCurrentHousehold();
  const q = useWeather(household.timezone);
  const w = q.data?.weather;
  const tint = night ? '#F5E7B5' : '#FFFFFF';
  if (!w) return <Icon name={fallbackIcon} size={26} color={tint} />;
  const d = describeWeather(w.code, w.isDay);
  return (
    <PressableScale onPress={() => router.push('/weather')} accessibilityLabel={`Weather: ${w.temp} degrees, ${d.label}`} style={styles.householdPill}>
      <Icon name={d.icon} size={16} color={tint} />
      <Text variant="bodyStrong" style={{ color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>
        {w.temp}°
      </Text>
    </PressableScale>
  );
}

const STAR_POSITIONS = [
  [12, 18, 2],
  [28, 64, 1.5],
  [46, 30, 1],
  [62, 12, 2],
  [74, 52, 1.5],
  [86, 24, 1],
  [38, 82, 1],
  [92, 70, 1.5],
] as const;

function Stars() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {STAR_POSITIONS.map(([left, top, size], i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: `${left}%`,
            top: `${top}%`,
            width: size * 2,
            height: size * 2,
            borderRadius: size,
            backgroundColor: 'rgba(255,255,255,0.6)',
          }}
        />
      ))}
    </View>
  );
}

function SkyStat({ value, label }: { value: number | undefined; label: string }) {
  // Rolls up like an odometer the first time, and again whenever the count changes.
  const shown = useCountUp(value);
  return (
    <View style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={`${label}: ${value ?? 'loading'}`}>
      <Text style={{ color: '#FFFFFF', fontFamily: fonts.dot, fontSize: 32, lineHeight: 34, fontVariant: ['tabular-nums'] }}>{shown ?? '–'}</Text>
      <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 11, fontWeight: '500' }}>{label}</Text>
    </View>
  );
}

function BellButton({ count }: { count: number }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={() => router.push('/notifications')}
      accessibilityLabel={count ? `Notifications, ${count} unread` : 'Notifications'}
      testID="open-notifications"
      scaleTo={0.9}
      hitSlop={6}
      style={[styles.bell, { backgroundColor: colors.surface }]}>
      <Icon name="notifications" size={18} color={colors.text} />
      {count > 0 ? (
        <View style={[styles.badge, { backgroundColor: colors.danger, borderColor: colors.background }]}>
          <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{Math.min(count, 99)}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

function Progress({ done, open }: { done: number; open: number }) {
  const { colors, spacing } = useTheme();
  const total = done + open;
  const pct = total ? done / total : 0;
  const allClear = open === 0;
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View>
          {/* Clearing the day's last task earns a halftone bloom. */}
          {allClear && done ? <DotBurst color="#FF9500" size={56} /> : null}
          <Icon name={allClear ? 'sparkles' : 'checkmark-circle'} size={16} color={allClear ? '#FF9500' : colors.primary} />
        </View>
        <Text variant="caption" tone="textSecondary" style={{ flex: 1 }}>
          {allClear
            ? done
              ? `All clear. ${done} done today.`
              : 'All clear. Nothing waiting on anyone.'
            : done
              ? `${done} done today · ${open} to go`
              : `${open} open ${open === 1 ? 'task' : 'tasks'}`}
        </Text>
      </View>
      {total ? <DotMeter value={pct} color={allClear ? '#34C759' : colors.primary} /> : null}
    </View>
  );
}

function QuickAction({ icon, label, href }: { icon: IconName; label: string; href: Href }) {
  const { colors, scheme } = useTheme();
  return (
    <PressableScale accessibilityLabel={label} onPress={() => router.push(href)} haptic scaleTo={0.92} style={styles.action}>
      <View
        style={[
          styles.actionIcon,
          {
            backgroundColor: colors.surface,
            boxShadow: scheme === 'light' ? '0 1px 2px rgba(0,0,0,0.05), 0 4px 12px rgba(0,0,0,0.05)' : undefined,
            borderColor: colors.border,
            borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
          },
        ]}>
        <Icon name={icon} size={22} color={colors.primary} />
      </View>
      <Text variant="caption" tone="textSecondary" style={{ fontSize: 12 }}>
        {label}
      </Text>
    </PressableScale>
  );
}

function QuietLine({ icon, text }: { icon: IconName; text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Icon name={icon} size={16} color={colors.textMuted} />
      <Text tone="textSecondary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  digestLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  bell: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -4,
    right: -6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
  },
  householdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  upNextIcon: { width: 42, height: 42, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  birthday: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderCurve: 'continuous' },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  action: { alignItems: 'center', gap: 6, flex: 1 },
  actionIcon: { width: 58, height: 58, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
});
