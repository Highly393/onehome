/**
 * A made-up family for the public Family Hub preview. Times are set relative
 * to "now" so the preview always looks like a real, busy day.
 */
import { choreColumns, choreProgress, familyBoard, pointStandings, type HubMember, type HubTask } from './hub-data';
import type { HubAgendaItem, HubData } from './hub-view';
import type { SkyPhase } from '@/features/home/day-context';
import type { WeatherEffect } from '@/theme/ambient';

const MEMBERS: HubMember[] = [
  { user_id: 's', name: 'Sara', color: '#22B45E', role: 'owner' },
  { user_id: 'o', name: 'Omar', color: '#0EA5E9', role: 'adult' },
  { user_id: 'l', name: 'Layla', color: '#8B5CF6', role: 'teen' },
  { user_id: 'a', name: 'Adam', color: '#F59E0B', role: 'child' },
];

const at = (now: Date, hours: number, minutes = 0, dayOffset = 0) => {
  const d = new Date(now);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hours, minutes, 0, 0);
  return d;
};

export function demoHub(now: Date, phase: SkyPhase, effect: WeatherEffect): HubData {
  const item = (key: string, color: string, start: Date, mins: number, title: string, location?: string, allDay = false): HubAgendaItem => ({
    key,
    color,
    start,
    end: new Date(start.getTime() + mins * 60_000),
    allDay,
    title,
    location,
  });
  const h = now.getHours() + now.getMinutes() / 60;
  // A day that always has something happening now, something next and something done.
  const today = [
    item('1', '#EF6236', at(now, Math.max(6, Math.floor(h) - 1), 30), 60, 'School run', 'Hamdan Sports Complex'),
    item('2', '#22B45E', at(now, Math.floor(h), 0), 90, 'Swimming lesson', 'Community pool'),
    item('3', '#8B5CF6', at(now, Math.min(21, Math.floor(h) + 2), 0), 60, 'Piano with Layla'),
    item('4', '#0EA5E9', at(now, Math.min(22, Math.floor(h) + 3), 30), 45, 'Family movie night', 'Living room'),
  ];
  const later = [
    item('5', '#F59E0B', at(now, 10, 0, 1), 60, 'Dentist: Adam', 'Smile Clinic'),
    item('6', '#EC4899', at(now, 0, 0, 3), 0, 'Grandma’s birthday', undefined, true),
    item('7', '#0EA5E9', at(now, 17, 0, 4), 120, 'Football practice', 'Al Wasl Park'),
  ];

  const open: HubTask[] = [
    { id: 't1', title: 'Feed the cat', assignee_id: 'a', due_at: at(now, 9).toISOString(), points: 10 },
    { id: 't2', title: 'Tidy your room', assignee_id: 'a', due_at: at(now, 20, 0).toISOString(), points: 20 },
    { id: 't3', title: 'Science project', assignee_id: 'l', due_at: at(now, 23, 0, 1).toISOString(), points: 30 },
    { id: 't4', title: 'Empty the dishwasher', assignee_id: 'l', due_at: at(now, 21).toISOString(), points: 10 },
    { id: 't5', title: 'Renew car registration', assignee_id: 'o', due_at: at(now, 8, 0, -1).toISOString() },
    { id: 't6', title: 'Order the school uniform', assignee_id: 's', due_at: null },
    { id: 't7', title: 'Water the plants', assignee_id: null, due_at: null, points: 5 },
  ];

  const w = effect === 'rain' || effect === 'storm' ? { label: 'Rain', icon: 'rainy' as const, hint: 'Rain is likely today. Pack umbrellas for the school run.' } : effect === 'snow' ? { label: 'Snow', icon: 'snow' as const, hint: 'Down to 0° tonight. Warm layers for early starts.' } : { label: phase === 'night' ? 'Clear night' : 'Partly cloudy', icon: phase === 'night' ? ('moon' as const) : ('partly-sunny' as const), hint: 'UV is high at midday. Shade for outdoor play.' };

  return {
    householdName: 'The Rahman Family',
    now,
    phase,
    effect,
    daySpans: today,
    agendaToday: today.filter((o) => o.end > now),
    agendaLater: later,
    people: familyBoard(
      choreColumns(open, MEMBERS, now),
      pointStandings(MEMBERS, [
        { user_id: 'l', balance: 65, waiting: 20, earned: 90 },
        { user_id: 'a', balance: 45, waiting: 15, earned: 70 },
        { user_id: 'o', balance: 0, waiting: 0, earned: 0 },
      ]),
      MEMBERS,
    ),
    progress: choreProgress(6, open.length),
    weather: { temp: effect === 'snow' ? -1 : 29, label: w.label, icon: w.icon, place: 'Dubai', hi: 31, lo: 22, hint: w.hint },
    dinner: { name: 'Paneer tikka with jeera rice', vote: '3 of 4 have voted' },
    shopping: 21,
    announcement: { title: 'New Wi-Fi password', body: 'It’s in the family library under “Home Wi-Fi”.' },
  };
}
