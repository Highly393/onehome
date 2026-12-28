import { router, useFocusEffect, useScrollToTop, type Href } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useScrollViewOffset } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { TabBarFade } from '@/components/tab-bar-fade';
import {
  Card,
  Divider,
  DotBurst,
  Reveal,
  DotMeter,
  DotRule,
  Icon,
  PressableScale,
  SectionHeader,
  Skeleton,
  Text,
  type IconName,
} from '@/components/ui';
import { useAuth, useUserId } from '@/features/auth/auth-provider';
import { useEvents } from '@/features/calendar/api';
import { EventItem } from '@/features/calendar/event-item';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { useActivity, useAnnouncements, useDashboardCounts, useReminders } from '@/features/home/api';
import { countdown, dayNote, daysUntil, greetingFor, type SkyPhase } from '@/features/home/day-context';
import { HomeHero, useHeroHeight } from '@/features/home/home-hero';
import { HiddenSock } from '@/features/socks/hidden-sock';
import { heroIsDark } from '@/features/home/lead';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { useTabBarSpace } from '@/features/navigation/tab-bar-space';
import { useNews } from '@/features/news/api';
import { NewsRow } from '@/features/news/news-row';
import { useSkyEffect } from '@/features/weather/use-sky-effect';
import { can } from '@/features/household/permissions';
import { useLists } from '@/features/lists/api';
import { useDigest } from '@/features/digest/use-digest';
import { useMealsToday } from '@/features/meals/api';
import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { useTasks } from '@/features/tasks/api';
import { TaskItem } from '@/features/tasks/task-item';
import { addDays, dayKey, endOfDay, formatDateTime, isSameDay, startOfDay, timeAgo } from '@/lib/dates';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';
import { pageTint, pastel } from '@/theme/tokens';
import { haptics } from '@/lib/haptics';
import { momentFor } from '@/features/delight/moments';
import { SpinningTop } from '@/features/delight/spinning-top';

/** The pastel each part of the day casts on the page. */
const PAGE_LIGHT: Record<SkyPhase, string> = { dawn: pastel.peach, day: pastel.sky, dusk: pastel.pink, night: pastel.lilac };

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
  const { colors, spacing, radius, scheme, phase } = useTheme();
  const insets = useSafeAreaInsets();
  const barSpace = useTabBarSpace();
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

  // The hero runs under the status bar; a compact bar takes over once it has scrolled away.
  const heroHeight = useHeroHeight();
  const effect = useSkyEffect(household.timezone);
  const heroDark = heroIsDark(phase, effect);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollViewOffset(scrollRef);
  useScrollToTop(scrollRef);
  const barAt = heroHeight - insets.top - 44;
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(offset.value, [barAt - 40, barAt], [0, 1], 'clamp') }));
  const [pastHero, setPastHero] = useState(false);
  useAnimatedReaction(
    () => offset.value > barAt - 20,
    (past, before) => {
      if (past !== before) scheduleOnRN(setPastHero, past);
    },
  );
  const lightStatusBar = pastHero ? scheme === 'dark' : heroDark;
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(lightStatusBar ? 'light' : 'dark');
      return () => setStatusBarStyle('auto');
    }, [lightStatusBar]),
  );

  // The page picks up the light of the scene above it.
  const page = scheme === 'dark' ? colors.background : pageTint(PAGE_LIGHT[phase], scheme);

  return (
    <View style={{ flex: 1, backgroundColor: page }}>
      <Animated.ScrollView
        ref={scrollRef}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{ paddingBottom: spacing.huge + barSpace }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={heroDark ? '#FFFFFF' : '#0A1222'} progressViewOffset={insets.top} />}>
        <HomeHero
          offset={offset}
          page={page}
          greeting={`${moment?.greeting ?? greetingFor(now)}${firstName ? `, ${firstName}` : ''}`}
          date={dateLine}
          person={{ name: profile?.display_name, color: profile?.avatar_color }}
          unread={counts.data?.unread_notifications ?? 0}
          next={upNext}
          ready={!events.isPending && !counts.isPending}
          openTasks={counts.data?.my_open_tasks}
          overdue={counts.data?.overdue_tasks}
          toBuy={counts.data?.open_items}
        />
        <View style={{ paddingHorizontal: spacing.xxl, paddingTop: spacing.lg, gap: spacing.lg }}>
        {/* The day's digest in one line; tap for the full brief. */}
        <PressableScale
          onPress={() => router.push('/digest')}
          accessibilityLabel={`${digestReady ? digest.headline : 'Today in brief'}. Open the full brief`}
          scaleTo={0.98}
          style={styles.digestLine}>
          <Text tone="textSecondary" style={{ flex: 1 }}>
            {digestReady ? digest.headline : (note ?? 'Today in brief')}
            {digestReady && note ? ` ${note}` : ''}
          </Text>
          <Icon name="chevron-forward" size={16} color={colors.textMuted} />
        </PressableScale>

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
          <Card onPress={() => router.push({ pathname: '/announcement/[id]', params: { id: latest.id } })} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name={latest.is_important ? 'alert-circle' : 'megaphone'} size={16} color={latest.is_important ? colors.warning : colors.primary} />
              <Text variant="caption" tone="textSecondary">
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
        <View style={{ flexDirection: 'row', gap: spacing.lg }}>
          <Card style={{ flex: 1, gap: 4 }} onPress={() => router.push('/lists')} accessibilityLabel="Shopping lists">
            <Icon name="cart" size={20} color={colors.primary} />
            <Text style={{ fontFamily: fonts.dot, fontSize: 24, lineHeight: 32, color: colors.text }}>{counts.data?.open_items ?? '–'}</Text>
            <Text variant="caption" tone="textSecondary">
              to buy across {lists.data?.length ?? 0} {lists.data?.length === 1 ? 'list' : 'lists'}
            </Text>
          </Card>
          <Card style={{ flex: 1, gap: 4 }} onPress={() => router.push('/reminders')} accessibilityLabel="Reminders">
            <Icon name="alarm" size={20} color="#5856D6" />
            {nextReminders[0] ? (
              <>
                <Text variant="bodyStrong" numberOfLines={2}>
                  {nextReminders[0].title}
                </Text>
                <Text variant="caption" tone="textSecondary">
                  {formatDateTime(new Date(nextReminders[0].remind_at))}
                </Text>
              </>
            ) : (
              <>
                <Text variant="bodyStrong">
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
                  <View key={a.id} style={{ flexDirection: 'row', gap: 16 }}>
                    <View style={{ alignItems: 'center', width: 8, paddingTop: 14 }}>
                      <View style={[styles.dot, { backgroundColor: actor?.profile?.avatar_color ?? colors.textMuted }]} />
                      {last ? null : <View style={{ flex: 1, width: StyleSheet.hairlineWidth * 2, backgroundColor: colors.border, marginTop: 4 }} />}
                    </View>
                    <View style={{ flex: 1, paddingVertical: 8 }}>
                      <Text variant="caption" numberOfLines={2}>
                        <Text variant="caption" style={{ fontWeight: '600' }}>
                          {actor?.profile?.display_name.split(' ')[0] ?? 'Someone'}
                        </Text>{' '}
                        {a.summary}
                      </Text>
                      <Text variant="caption" tone="textMuted">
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
        <View style={{ alignItems: 'center', gap: 8, paddingTop: spacing.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, width: 180 }}>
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
          <HiddenSock id="home" />
        </View>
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
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
      <View style={[styles.upNextIcon, { backgroundColor: '#34C759' }]}>
        <Icon name="restaurant" size={19} color="#FFFFFF" />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="caption" tone="textSecondary">
          {recipe ? label : 'Meal planner'}
        </Text>
        <Text variant="heading" numberOfLines={1}>
          {recipe?.name ?? 'Plan this week’s meals'}
        </Text>
        <Text variant="caption" tone="textSecondary" numberOfLines={1}>
          {recipe ? `${recipe.minutes} min · ~${recipe.kcal} kcal` : 'Fits everyone’s diet'}
        </Text>
      </View>
      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </Card>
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
      <Text variant="caption" tone="textSecondary">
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
  digestLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  upNextIcon: { width: 40, height: 40, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  birthday: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderCurve: 'continuous' },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  action: { alignItems: 'center', gap: 8, flex: 1 },
  actionIcon: { width: 56, height: 56, borderRadius: 20, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bar: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
});
