import { useMemo } from 'react';

import { useUserId } from '@/features/auth/auth-provider';
import { useEvents } from '@/features/calendar/api';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { daysUntil } from '@/features/home/day-context';
import { useDashboardCounts } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useMealsToday } from '@/features/meals/api';
import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { useTasks } from '@/features/tasks/api';
import { addDays, dayKey, endOfDay, formatTime, startOfDay } from '@/lib/dates';

import { buildDigest, type DigestEvent, type DigestTask } from './digest';

/** Everything the digest needs, sharing cache keys with the Home screen. */
export function useDigest() {
  const household = useCurrentHousehold();
  const userId = useUserId();
  // A new "now" once the day changes, for an app left open past midnight.
  const today = dayKey(new Date());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [today]);
  const from = useMemo(() => startOfDay(now), [now]);
  const to = useMemo(() => endOfDay(addDays(now, 30)), [now]);

  const events = useEvents(household.id, from, to);
  const tasks = useTasks(household.id, 'open', userId);
  const meals = useMealsToday(household.id, dayKey(now));
  const counts = useDashboardCounts(household.id);

  const name = (id: string | null) => (id ? (household.membersById.get(id)?.profile?.display_name.split(' ')[0] ?? null) : null);

  const occurrences = useMemo(() => (events.data ? expandOccurrences(events.data, from, to) : []), [events.data, from, to]);
  const digestEvents: DigestEvent[] = occurrences.map((o) => ({
    title: o.event.title,
    start: o.start,
    end: o.end,
    allDay: o.event.all_day,
    category: o.event.category,
    people: o.event.event_members.map((m) => name(m.user_id)).filter((n): n is string => !!n),
  }));
  const openTasks: DigestTask[] = (tasks.data ?? []).map((t) => ({ title: t.title, dueAt: t.due_at ? new Date(t.due_at) : null, assignee: name(t.assignee_id) }));
  const birthday = occurrences.find((o) => o.event.category === 'birthday' && o.end > now);

  const digest = buildDigest({
    now,
    events: digestEvents,
    openTasks,
    meals: (meals.data ?? []).flatMap((m) => {
      const r = RECIPES_BY_ID.get(m.recipe_id);
      return r ? [{ slot: m.slot as 'breakfast' | 'lunch' | 'dinner', name: r.name }] : [];
    }),
    toBuy: counts.data?.open_items ?? 0,
    unreadAnnouncements: counts.data?.unread_announcements ?? 0,
    nextBirthday: birthday ? { title: birthday.event.title, when: daysUntil(birthday.start, now) } : null,
    formatTime,
  });

  return {
    digest,
    now,
    events: digestEvents,
    openTasks,
    ready: !events.isPending && !tasks.isPending && !counts.isPending,
    refetch: () => Promise.all([events.refetch(), tasks.refetch(), meals.refetch(), counts.refetch()]),
    refreshing: events.isRefetching || tasks.isRefetching,
  };
}
