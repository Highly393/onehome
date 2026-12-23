import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';

import { useUserId } from '@/features/auth/auth-provider';
import { categoryMeta, useEvents } from '@/features/calendar/api';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { useAnnouncements, useDashboardCounts } from '@/features/home/api';
import { choreColumns, choreProgress, familyBoard, HUB_REFRESH_MS, pointStandings, type HubMember } from '@/features/hub/hub-data';
import { HubView, useNow, type HubAgendaItem, type HubData, type HubPlace } from '@/features/hub/hub-view';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useMealsToday, useMealVotes } from '@/features/meals/api';
import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { byMeal, tallyMeal, voteStatus } from '@/features/meals/votes';
import { usePointBalances } from '@/features/rewards/api';
import { useTasks } from '@/features/tasks/api';
import { useWeather } from '@/features/weather/api';
import { useSkyEffect } from '@/features/weather/use-sky-effect';
import { describeWeather, familyHints } from '@/features/weather/weather';
import { addDays, dayKey, endOfDay, isSameDay, startOfDay } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

/** Refresh everything on a slow beat, so a wall screen never goes stale. */
function useAutoRefresh() {
  const qc = useQueryClient();
  useEffect(() => {
    const id = setInterval(() => qc.invalidateQueries(), HUB_REFRESH_MS);
    return () => clearInterval(id);
  }, [qc]);
}

const PLACES = { calendar: '/calendar', tasks: '/tasks', meals: '/meals', weather: '/weather', announcements: '/announcements' } as const satisfies Record<HubPlace, string>;

/** The Family Hub: the household's day at a glance, on a phone, tablet or TV. */
export default function FamilyHub() {
  const { phase } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const now = useNow();
  useAutoRefresh();

  const effect = useSkyEffect(household.timezone);
  const members: HubMember[] = useMemo(
    () => household.members.map((m) => ({ user_id: m.user_id, name: m.profile?.display_name?.split(' ')[0] ?? 'Member', color: m.profile?.avatar_color, role: m.role })),
    [household.members],
  );

  // The week moves on at midnight, so a hub left open for days stays right.
  const today = startOfDay(now).getTime();
  const from = useMemo(() => new Date(today), [today]);
  const to = useMemo(() => endOfDay(addDays(new Date(today), 6)), [today]);
  const events = useEvents(household.id, from, to);
  const tasks = useTasks(household.id, 'open', userId);
  const done = useTasks(household.id, 'done', userId);
  const balances = usePointBalances(household.id);
  const counts = useDashboardCounts(household.id);
  const meals = useMealsToday(household.id, dayKey(now));
  const votes = useMealVotes(household.id, dayKey(now), dayKey(now));
  const announcements = useAnnouncements(household.id, userId, 1);
  const weather = useWeather(household.timezone);

  const data: HubData = useMemo(() => {
    const occ = events.data ? expandOccurrences(events.data, from, to) : [];
    const item = (o: (typeof occ)[number]): HubAgendaItem => ({ key: o.key, color: categoryMeta[o.event.category].color, start: o.start, end: o.end, allDay: o.event.all_day, title: o.event.title, location: o.event.location });
    const upcoming = occ.filter((o) => o.end > now);
    const current = upcoming.filter((o) => isSameDay(o.start, now) || o.start < now);
    const later = upcoming.filter((o) => !current.includes(o));

    const w = weather.data?.weather;
    const wd = w ? describeWeather(w.code, w.isDay) : null;
    const dinnerRow = meals.data?.find((r) => r.slot === 'dinner');
    const opts = byMeal(votes.data ?? []).get(`${dayKey(now)}|dinner`);
    const tally = opts?.length ? tallyMeal(opts, household.members.map((m) => m.user_id)) : null;
    const doneToday = (done.data ?? []).filter((t) => t.completed_at && isSameDay(new Date(t.completed_at), now)).length;
    const latest = announcements.data?.[0];

    return {
      householdName: household.name,
      now,
      phase,
      effect,
      daySpans: occ.filter((o) => !o.event.all_day && o.start.getTime() < today + 86_400_000 && o.end.getTime() > today).map((o) => ({ color: categoryMeta[o.event.category].color, start: o.start, end: o.end })),
      agendaToday: current.slice(0, 7).map(item),
      agendaLater: later.slice(0, 8).map(item),
      agendaLoading: events.isPending,
      people: familyBoard(choreColumns(tasks.data ?? [], members, now), pointStandings(members, balances.data ?? []), members),
      peopleLoading: tasks.isPending,
      progress: choreProgress(doneToday, tasks.data?.length ?? 0),
      weather: w && wd ? { temp: w.temp, label: wd.label, icon: wd.icon, place: weather.data?.place, hi: w.days[0]?.max, lo: w.days[0]?.min, hint: familyHints(w)[0] } : undefined,
      dinner: { name: dinnerRow ? RECIPES_BY_ID.get(dinnerRow.recipe_id)?.name : undefined, vote: tally ? voteStatus(tally) : undefined },
      shopping: counts.data?.open_items ?? 0,
      announcement: latest ? { title: latest.title, body: latest.body, important: latest.is_important } : undefined,
    };
  }, [events.data, events.isPending, tasks.data, tasks.isPending, done.data, balances.data, counts.data, meals.data, votes.data, announcements.data, weather.data, household, members, now, phase, effect, from, to, today]);

  return <HubView data={data} onOpen={(place) => router.push(PLACES[place])} onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
