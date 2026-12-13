import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { useAuth, useUserId } from '@/features/auth/auth-provider';
import { categoryMeta, useEvents } from '@/features/calendar/api';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { useAnnouncements, useDashboardCounts } from '@/features/home/api';
import { choreColumns, choreProgress, HUB_REFRESH_MS, pointStandings, type HubMember } from '@/features/hub/hub-data';
import { HubView, useKeepAwake, useNow, type HubAgendaItem, type HubData } from '@/features/hub/hub-view';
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

/** The Family Hub: the household's day on a big screen, read-only. */
export default function FamilyHub() {
  const { phase } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const { profile } = useAuth();
  const now = useNow();
  useKeepAwake();
  useAutoRefresh();

  const effect = useSkyEffect(household.timezone);
  const members: HubMember[] = useMemo(
    () => household.members.map((m) => ({ user_id: m.user_id, name: m.profile?.display_name?.split(' ')[0] ?? 'Member', color: m.profile?.avatar_color, role: m.role })),
    [household.members],
  );

  const [anchor] = useState(() => new Date());
  const from = useMemo(() => startOfDay(anchor), [anchor]);
  const to = useMemo(() => endOfDay(addDays(anchor, 6)), [anchor]);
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
    const today = upcoming.filter((o) => isSameDay(o.start, now) || o.start < now);
    const later = upcoming.filter((o) => !today.includes(o));

    const w = weather.data?.weather;
    const wd = w ? describeWeather(w.code, w.isDay) : null;
    const dinnerRow = meals.data?.find((r) => r.slot === 'dinner');
    const opts = byMeal(votes.data ?? []).get(`${dayKey(now)}|dinner`);
    const tally = opts?.length ? tallyMeal(opts, household.members.map((m) => m.user_id)) : null;
    const doneToday = (done.data ?? []).filter((t) => t.completed_at && isSameDay(new Date(t.completed_at), now)).length;
    const latest = announcements.data?.[0];

    return {
      householdName: household.name,
      firstName: profile?.display_name.split(' ')[0],
      now,
      phase,
      effect,
      agendaToday: today.slice(0, 7).map(item),
      agendaLater: later.slice(0, 8).map(item),
      agendaLoading: events.isPending,
      chores: choreColumns(tasks.data ?? [], members, now),
      choresLoading: tasks.isPending,
      progress: choreProgress(doneToday, tasks.data?.length ?? 0),
      standings: pointStandings(members, balances.data ?? []),
      weather: w && wd ? { temp: w.temp, label: wd.label, icon: wd.icon, place: weather.data?.place, hi: w.days[0]?.max, lo: w.days[0]?.min, hint: familyHints(w)[0] } : undefined,
      dinner: { name: dinnerRow ? RECIPES_BY_ID.get(dinnerRow.recipe_id)?.name : undefined, vote: tally ? voteStatus(tally) : undefined },
      shopping: counts.data?.open_items ?? 0,
      announcement: latest ? { title: latest.title, body: latest.body, important: latest.is_important } : undefined,
    };
  }, [events.data, events.isPending, tasks.data, tasks.isPending, done.data, balances.data, counts.data, meals.data, votes.data, announcements.data, weather.data, household, members, profile, now, phase, effect, from, to]);

  return <HubView data={data} onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
