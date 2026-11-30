import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AvatarStack, Card, Icon, Screen, SectionHeader, Skeleton, Text, type IconName } from '@/components/ui';
import { useAuth, useUserId } from '@/features/auth/auth-provider';
import { useEvents } from '@/features/calendar/api';
import { EventItem } from '@/features/calendar/event-item';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { useActivity, useAnnouncements, useDashboardCounts, useReminders } from '@/features/home/api';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useLists } from '@/features/lists/api';
import { useTasks } from '@/features/tasks/api';
import { TaskItem } from '@/features/tasks/task-item';
import { addDays, endOfDay, formatDateTime, greeting, isSameDay, startOfDay, timeAgo } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

export default function Dashboard() {
  const { colors, spacing, radius } = useTheme();
  const { profile } = useAuth();
  const userId = useUserId();
  const household = useCurrentHousehold();
  const { households, refetch } = useHousehold();
  const [now] = useState(() => new Date());
  const from = useMemo(() => startOfDay(now), [now]);
  const to = useMemo(() => endOfDay(addDays(now, 7)), [now]);

  const counts = useDashboardCounts(household.id);
  const events = useEvents(household.id, from, to);
  const tasks = useTasks(household.id, 'open', userId);
  const lists = useLists(household.id);
  const announcements = useAnnouncements(household.id, userId, 3);
  const reminders = useReminders(household.id);
  const activity = useActivity(household.id, 6);

  const occurrences = useMemo(() => (events.data ? expandOccurrences(events.data, from, to) : []), [events.data, from, to]);
  const today = occurrences.filter((o) => isSameDay(o.start, now) || (o.start < now && o.end > now));
  const upcoming = occurrences.filter((o) => o.start > endOfDay(now)).slice(0, 3);

  // Prioritise: mine first, then overdue, then by due date.
  const focusTasks = useMemo(() => {
    const list = tasks.data ?? [];
    const score = (t: (typeof list)[number]) =>
      (t.assignee_id === userId ? 0 : 2) + (t.due_at && new Date(t.due_at) < now ? -1 : 0);
    return [...list].sort((a, b) => score(a) - score(b)).slice(0, 4);
  }, [tasks.data, userId, now]);

  const nextReminders = (reminders.data ?? []).filter((r) => !r.is_done && new Date(r.remind_at) > now).slice(0, 2);
  const latest = announcements.data?.[0];
  const refreshing = counts.isRefetching || events.isRefetching || tasks.isRefetching;

  const refresh = () => {
    refetch();
    counts.refetch();
    events.refetch();
    tasks.refetch();
    lists.refetch();
    announcements.refetch();
    reminders.refetch();
    activity.refetch();
  };

  const people = household.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name, color: m.profile?.avatar_color }));
  const firstName = profile?.display_name.split(' ')[0] ?? '';

  return (
    <Screen edgeTop onRefresh={refresh} refreshing={refreshing}>
      {/* Hero */}
      <Animated.View entering={FadeInDown.duration(400)}>
        <View style={[styles.hero, { backgroundColor: colors.hero, borderRadius: radius.xl, padding: spacing.xl }]}>
          <View style={styles.heroTop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Household ${household.name}. ${households.length > 1 ? 'Switch household' : 'Household settings'}`}
              onPress={() => router.push('/household/settings')}
              style={styles.householdPill}>
              <Icon name="home" size={14} color={colors.primary} />
              <Text variant="caption" tone="onHero" numberOfLines={1} style={{ maxWidth: 180 }}>
                {household.name}
              </Text>
              <Icon name="chevron-down" size={14} color={colors.onHeroMuted} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => router.push('/notifications')} hitSlop={8} testID="open-notifications">
              <Icon name="notifications-outline" size={22} color={colors.onHero} />
              {counts.data && counts.data.unread_notifications > 0 ? (
                <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.hero }]}>
                  <Text style={{ color: colors.onPrimary, fontSize: 10, fontWeight: '800' }}>
                    {Math.min(counts.data.unread_notifications, 99)}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </View>
          <View style={{ gap: 4 }}>
            <Text tone="onHeroMuted">{greeting(now)},</Text>
            <Text variant="display" tone="onHero">
              {firstName}
            </Text>
          </View>
          <View style={styles.heroBottom}>
            <AvatarStack people={people} size={30} ringColor={colors.hero} />
            <View style={{ flexDirection: 'row', gap: spacing.lg }}>
              <Stat value={counts.data?.my_open_tasks} label="My tasks" />
              <Stat value={counts.data?.overdue_tasks} label="Overdue" warn />
              <Stat value={counts.data?.open_items} label="To buy" />
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Quick actions */}
      <View style={styles.actions}>
        {can.createEvent(household.role) ? <QuickAction icon="calendar" label="Event" href="/event/edit" /> : null}
        {can.createTask(household.role) ? <QuickAction icon="checkmark-circle" label="Task" href="/task/edit" /> : null}
        <QuickAction icon="cart" label="Lists" href="/lists" />
        {can.postAnnouncement(household.role) ? <QuickAction icon="megaphone" label="Announce" href="/announcement/edit" /> : null}
        {!can.postAnnouncement(household.role) ? <QuickAction icon="alarm" label="Reminder" href="/reminder/edit" /> : null}
      </View>

      {/* Important announcement */}
      {latest && !latest.isRead ? (
        <Card onPress={() => router.push({ pathname: '/announcement/[id]', params: { id: latest.id } })} style={{ gap: 6, borderLeftWidth: 4, borderLeftColor: latest.is_important ? colors.warning : colors.primary }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name={latest.is_important ? 'alert-circle' : 'megaphone-outline'} size={16} color={latest.is_important ? colors.warning : colors.primary} />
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
        <Skeleton height={64} radius={12} />
      ) : today.length ? (
        <View style={{ gap: spacing.sm }}>
          {today.map((o) => (
            <EventItem key={o.key} occurrence={o} />
          ))}
        </View>
      ) : (
        <Text tone="textMuted">Nothing scheduled today. Enjoy the calm.</Text>
      )}

      {upcoming.length ? (
        <>
          <SectionHeader title="Coming up" />
          <View style={{ gap: spacing.sm }}>
            {upcoming.map((o) => (
              <EventItem key={o.key} occurrence={o} showDate />
            ))}
          </View>
        </>
      ) : null}

      {/* Tasks */}
      <SectionHeader title="Tasks" action="See all" onAction={() => router.push('/tasks')} />
      {tasks.isPending ? (
        <Skeleton height={64} radius={12} />
      ) : focusTasks.length ? (
        <View style={{ gap: spacing.sm }}>
          {focusTasks.map((t) => (
            <TaskItem key={t.id} task={t} />
          ))}
        </View>
      ) : (
        <Text tone="textMuted">All caught up. No open tasks.</Text>
      )}

      {/* Lists + reminders summary */}
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Card style={{ flex: 1, gap: 6 }} onPress={() => router.push('/lists')} accessibilityLabel="Shopping lists">
          <Icon name="cart-outline" size={20} color={colors.primary} />
          <Text variant="title">{counts.data?.open_items ?? '–'}</Text>
          <Text variant="caption" tone="textSecondary">
            items across {lists.data?.length ?? 0} {lists.data?.length === 1 ? 'list' : 'lists'}
          </Text>
        </Card>
        <Card style={{ flex: 1, gap: 6 }} onPress={() => router.push('/reminders')} accessibilityLabel="Reminders">
          <Icon name="alarm-outline" size={20} color={colors.primary} />
          {nextReminders[0] ? (
            <>
              <Text variant="bodyStrong" numberOfLines={1}>
                {nextReminders[0].title}
              </Text>
              <Text variant="caption" tone="textSecondary">
                {formatDateTime(new Date(nextReminders[0].remind_at))}
              </Text>
            </>
          ) : (
            <>
              <Text variant="bodyStrong">No reminders</Text>
              <Text variant="caption" tone="textSecondary">
                Tap to add one
              </Text>
            </>
          )}
        </Card>
      </View>

      {/* Activity */}
      {activity.data?.length ? (
        <>
          <SectionHeader title="Recent activity" />
          <Card style={{ gap: spacing.md }}>
            {activity.data.map((a) => {
              const actor = a.actor_id ? household.membersById.get(a.actor_id) : undefined;
              return (
                <View key={a.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View style={[styles.dot, { backgroundColor: actor?.profile?.avatar_color ?? colors.textMuted }]} />
                  <Text variant="caption" style={{ flex: 1 }} numberOfLines={2}>
                    <Text variant="caption" style={{ fontWeight: '700' }}>
                      {actor?.profile?.display_name ?? 'Someone'}
                    </Text>{' '}
                    {a.summary}
                  </Text>
                  <Text variant="caption" tone="textMuted">
                    {timeAgo(new Date(a.created_at))}
                  </Text>
                </View>
              );
            })}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ value, label, warn }: { value: number | undefined; label: string; warn?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text variant="heading" style={{ color: warn && value ? colors.warning : colors.onHero }}>
        {value ?? '–'}
      </Text>
      <Text variant="caption" tone="onHeroMuted" style={{ fontSize: 11 }}>
        {label}
      </Text>
    </View>
  );
}

function QuickAction({ icon, label, href }: { icon: IconName; label: string; href: Href }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`New ${label.toLowerCase()}`}
      onPress={() => router.push(href)}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.actionIcon, { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border }]}>
        <Icon name={icon} size={22} color={colors.primary} />
      </View>
      <Text variant="caption" tone="textSecondary">
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 18 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  householdPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    borderWidth: 2,
  },
  actions: { flexDirection: 'row', justifyContent: 'space-between' },
  action: { alignItems: 'center', gap: 6, flex: 1 },
  actionIcon: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
