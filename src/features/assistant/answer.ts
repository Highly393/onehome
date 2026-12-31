import { expandOccurrences, type RecurringSource } from '@/features/calendar/recurrence';
import { addDays, endOfDay, isSameDay, startOfDay } from '@/lib/dates';

import { shortDate, shortTime, type QueryRange } from './when';

/**
 * Answers questions about the family's plans from data already decrypted on
 * the phone. Pure functions, unit tested in src/__tests__/assistant-answer.test.ts.
 */

export interface AnswerEvent extends RecurringSource {
  title: string;
  all_day: boolean;
  location: string | null;
  memberIds: string[];
}
export interface AnswerTask {
  id: string;
  title: string;
  due_at: string | null;
  assignee_id: string | null;
  status: 'open' | 'done';
  priority: string;
}
export interface AnswerReminder {
  id: string;
  title: string;
  remind_at: string;
  is_done: boolean;
  created_by: string;
}
export interface AnswerNote {
  id: string;
  title: string;
  body: string | null;
  kind: string;
}

/** One line in an answer; `link` opens the item. */
export interface AnswerLine {
  key: string;
  text: string;
  detail?: string;
  link?: { kind: 'event' | 'task' | 'library' | 'list' | 'reminders' | 'meals'; id?: string };
}
export interface Answer {
  text: string;
  lines: AnswerLine[];
  /** Requests to tap next, sent as if typed. */
  suggestions?: string[];
}

const STOP = new Set(['the', 'a', 'an', 'my', 'our', 'is', 'are', 'was', 'of', 'for', 'to', 'at', 'on', 'in', 'and', 'with', 'what', 'whats', "what's", 'when', 'where', 'who', 'event', 'appointment']);

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/'s\b/g, '')
    .split(/[^a-z0-9À-ɏ؀-ۿऀ-ॿ]+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

/** 0–1: how much of the query is in the text. Every query word must appear for 1. */
export function matchScore(query: string, text: string): number {
  const q = tokens(query);
  if (!q.length) return 0;
  const t = new Set(tokens(text));
  const joined = tokens(text).join(' ');
  let hit = 0;
  for (const w of q) if (t.has(w) || (w.length >= 4 && joined.includes(w))) hit++;
  return hit / q.length;
}

/** Best matches with at least half the query's words; ties stay together so the person can choose. */
export function bestMatches<T>(query: string, items: T[], text: (t: T) => string, min = 0.5): T[] {
  const scored = items.map((i) => ({ i, s: matchScore(query, text(i)) })).filter((x) => x.s >= min);
  if (!scored.length) return [];
  const top = Math.max(...scored.map((x) => x.s));
  return scored.filter((x) => x.s === top).map((x) => x.i);
}

function eventWhen(start: Date, end: Date, allDay: boolean, now: Date): string {
  const day = relDay(start, now);
  if (allDay) return isSameDay(start, end) || end.getTime() - start.getTime() < 86_400_000 ? `${day}, all day` : `${day} to ${relDay(end, now)}`;
  return `${day}, ${shortTime(start)}–${shortTime(end)}`;
}

export function relDay(d: Date, now: Date): string {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return shortDate(d, now);
}

/** "today", "tomorrow", "on Tue 8 Dec": for sentences. */
export function dayPhrase(d: Date, now: Date): string {
  const r = relDay(d, now);
  return r === 'Today' || r === 'Tomorrow' || r === 'Yesterday' ? r.toLowerCase() : `on ${r}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function forMember<T extends { memberIds: string[] }>(events: T[], memberId: string | null): T[] {
  // Events with nobody picked are for the whole family, so they count for everyone.
  return memberId ? events.filter((e) => e.memberIds.length === 0 || e.memberIds.includes(memberId)) : events;
}

export function answerCalendar(
  events: AnswerEvent[],
  range: QueryRange | null,
  memberId: string | null,
  memberName: string | null,
  query: string,
  now: Date,
): Answer {
  if (query) {
    const from = startOfDay(addDays(now, -1));
    const to = endOfDay(addDays(now, 400));
    const occ = expandOccurrences(events, from, to).filter((o) => o.end >= now || isSameDay(o.start, now));
    const firstPerEvent = new Map<string, (typeof occ)[number]>();
    for (const o of occ) if (!firstPerEvent.has(o.event.id)) firstPerEvent.set(o.event.id, o);
    const found = bestMatches(query, [...firstPerEvent.values()], (o) => `${o.event.title} ${o.event.location ?? ''}`);
    if (!found.length) return { text: `I couldn't find “${query}” in the calendar for the next year.`, lines: [] };
    const lines = found.slice(0, 5).map((o) => ({
      key: o.key,
      text: o.event.title,
      detail: eventWhen(o.start, o.end, o.event.all_day, now),
      link: { kind: 'event' as const, id: o.event.id },
    }));
    return { text: found.length === 1 ? `${found[0]!.event.title} is ${lowerFirst(lines[0]!.detail!)}.` : `I found ${found.length} matches.`, lines };
  }
  const r = range ?? { from: startOfDay(now), to: endOfDay(addDays(now, 6)), label: 'the next 7 days' };
  const occ = forMember(
    expandOccurrences(events, r.from, r.to).map((o) => ({ ...o, memberIds: o.event.memberIds })),
    memberId,
  );
  const who = memberName ? (memberName === 'you' ? 'You have' : `${memberName} has`) : 'The family has';
  if (!occ.length) {
    const text = memberName === 'you' ? `You have nothing on ${r.label}.` : memberName ? `${memberName} has nothing on ${r.label}.` : `Nothing is planned for ${r.label}.`;
    return { text, lines: [] };
  }
  const multiDay = r.to.getTime() - r.from.getTime() > 86_400_000;
  const lines = occ.slice(0, 20).map((o) => ({
    key: o.key,
    text: o.event.title,
    detail: multiDay ? eventWhen(o.start, o.end, o.event.all_day, now) : o.event.all_day ? 'All day' : `${shortTime(o.start)}–${shortTime(o.end)}`,
    link: { kind: 'event' as const, id: o.event.id },
  }));
  const more = occ.length > 20 ? ` Showing the first 20.` : '';
  return { text: `${who} ${plural(occ.length, 'thing')} on ${r.label}.${more}`, lines };
}

const dayWord = (d: Date, now: Date) => {
  const r = relDay(d, now);
  return r === 'Today' || r === 'Tomorrow' || r === 'Yesterday' ? r.toLowerCase() : r;
};

const lowerFirst = (s: string) => (s.startsWith('Today') || s.startsWith('Tomorrow') ? s[0]!.toLowerCase() + s.slice(1) : `on ${s}`);

export function answerNext(events: AnswerEvent[], memberId: string | null, now: Date): Answer {
  const occ = forMember(
    expandOccurrences(events, now, endOfDay(addDays(now, 60))).map((o) => ({ ...o, memberIds: o.event.memberIds })),
    memberId,
  ).filter((o) => o.start >= now || (!o.event.all_day && o.end > now));
  const next = occ[0];
  if (!next) return { text: 'Nothing is planned for the next 60 days.', lines: [] };
  const mins = Math.round((next.start.getTime() - now.getTime()) / 60_000);
  const inText = next.start <= now ? 'happening now' : mins < 60 ? `in ${plural(mins, 'minute')}` : mins < 24 * 60 ? `in about ${plural(Math.round(mins / 60), 'hour')}` : lowerFirst(relDay(next.start, now));
  return {
    text: `Next up: ${next.event.title}, ${inText}.`,
    lines: occ.slice(0, 3).map((o) => ({ key: o.key, text: o.event.title, detail: eventWhen(o.start, o.end, o.event.all_day, now), link: { kind: 'event', id: o.event.id } })),
  };
}

/** Free gaps of at least 30 minutes between 8 am and 9 pm on each day of the range. */
export function answerFree(events: AnswerEvent[], range: QueryRange | null, memberId: string | null, memberName: string | null, now: Date): Answer {
  const r = range ?? { from: startOfDay(now), to: endOfDay(now), label: 'today' };
  const who = memberName === 'you' ? 'You are' : memberName ? `${memberName} is` : 'The family is';
  const lines: AnswerLine[] = [];
  let days = 0;
  for (let day = startOfDay(r.from); day <= r.to && days < 14; day = addDays(day, 1), days++) {
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 8, 0);
    const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 21, 0);
    let cursor = isSameDay(day, now) && now > dayStart ? roundUp(now) : dayStart;
    if (cursor >= dayEnd) continue;
    const occ = forMember(
      expandOccurrences(events, startOfDay(day), endOfDay(day)).map((o) => ({ ...o, memberIds: o.event.memberIds })),
      memberId,
    );
    if (occ.some((o) => o.event.all_day && /\b(holiday|trip|away|travel|vacation)\b/i.test(o.event.title))) {
      lines.push({ key: day.toISOString(), text: relDay(day, now), detail: 'Away all day' });
      continue;
    }
    const busy = occ.filter((o) => !o.event.all_day).sort((a, b) => a.start.getTime() - b.start.getTime());
    const gaps: string[] = [];
    for (const o of busy) {
      if (o.start.getTime() - cursor.getTime() >= 30 * 60_000 && o.start > cursor) gaps.push(`${shortTime(cursor)}–${shortTime(o.start < dayEnd ? o.start : dayEnd)}`);
      if (o.end > cursor) cursor = o.end;
      if (cursor >= dayEnd) break;
    }
    if (dayEnd.getTime() - cursor.getTime() >= 30 * 60_000) gaps.push(`${shortTime(cursor)}–${shortTime(dayEnd)}`);
    lines.push({ key: day.toISOString(), text: relDay(day, now), detail: gaps.length ? gaps.join(', ') : 'Busy 8 am–9 pm' });
  }
  if (!lines.length) return { text: `${r.label === 'today' ? 'The day is nearly over.' : 'There is no time left in that range.'}`, lines: [] };
  const anyFree = lines.some((l) => l.detail !== 'Busy 8 am–9 pm' && l.detail !== 'Away all day');
  const text = anyFree ? `${who} free at these times ${r.label === 'today' || r.label === 'tomorrow' ? r.label : `on ${r.label}`} (8 am to 9 pm):` : `${who} busy ${r.label}.`;
  return { text, lines };
}

function roundUp(d: Date): Date {
  const r = new Date(d);
  const m = r.getMinutes();
  r.setMinutes(m <= 0 ? 0 : m <= 30 ? 30 : 60, 0, 0);
  return r;
}

export function answerTasks(tasks: AnswerTask[], memberId: string | null, memberName: string | null, range: QueryRange | null, onlyOverdue: boolean, now: Date): Answer {
  let open = tasks.filter((t) => t.status === 'open');
  if (memberId) open = open.filter((t) => t.assignee_id === memberId);
  if (range) open = open.filter((t) => t.due_at && new Date(t.due_at) <= range.to);
  const overdue = open.filter((t) => t.due_at && new Date(t.due_at) < now);
  const list = onlyOverdue ? overdue : open;
  const who = memberName === 'you' ? 'You have' : memberName ? `${memberName} has` : 'There are';
  if (!list.length) {
    return { text: onlyOverdue ? 'Nothing is overdue.' : `${who} no open tasks${range ? ` due by ${range.label}` : ''}.`, lines: [] };
  }
  const sorted = [...list].sort((a, b) => (a.due_at ? new Date(a.due_at).getTime() : Infinity) - (b.due_at ? new Date(b.due_at).getTime() : Infinity));
  const lines = sorted.slice(0, 15).map((t) => {
    const due = t.due_at ? new Date(t.due_at) : null;
    const late = due && due < now;
    return {
      key: t.id,
      text: t.title,
      detail: due ? `${late ? 'Overdue · was due' : 'Due'} ${dayWord(due, now)}${due.getHours() === 23 && due.getMinutes() === 59 ? '' : `, ${shortTime(due)}`}` : 'No due date',
      link: { kind: 'task' as const, id: t.id },
    };
  });
  const count = onlyOverdue ? `${plural(list.length, 'overdue task')}` : `${plural(list.length, 'open task')}${overdue.length ? `, ${overdue.length} overdue` : ''}`;
  return { text: `${who} ${count}.`.replace('There are 1 ', 'There is 1 '), lines };
}

export function answerReminders(reminders: AnswerReminder[], selfId: string, now: Date): Answer {
  const upcoming = reminders.filter((r) => !r.is_done && new Date(r.remind_at) >= now).sort((a, b) => a.remind_at.localeCompare(b.remind_at));
  if (!upcoming.length) return { text: 'You have no upcoming reminders.', lines: [] };
  return {
    text: `${plural(upcoming.length, 'upcoming reminder')}.`,
    lines: upcoming.slice(0, 10).map((r) => {
      const d = new Date(r.remind_at);
      return { key: r.id, text: r.title, detail: `${relDay(d, now)}, ${shortTime(d)}${r.created_by === selfId ? '' : ' · from family'}`, link: { kind: 'reminders' as const } };
    }),
  };
}

export function answerList(listName: string, listId: string, items: { id: string; name: string; quantity: string | null; is_done: boolean }[], query: string): Answer {
  const open = items.filter((i) => !i.is_done);
  if (query) {
    const hit = bestMatches(query, open, (i) => i.name, 1);
    return hit.length
      ? { text: `Yes, ${hit[0]!.name.toLowerCase()} is on the ${listName} list.`, lines: [{ key: hit[0]!.id, text: hit[0]!.name, detail: hit[0]!.quantity ?? undefined, link: { kind: 'list', id: listId } }] }
      : { text: `${capital(query)} isn't on the ${listName} list.`, lines: [] };
  }
  if (!open.length) return { text: `The ${listName} list is empty.`, lines: [] };
  return {
    text: `${plural(open.length, 'item')} on the ${listName} list.`,
    lines: open.slice(0, 30).map((i) => ({ key: i.id, text: i.name, detail: i.quantity ?? undefined, link: { kind: 'list' as const, id: listId } })),
  };
}

const capital = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

export function answerMeals(rows: { day: string; slot: string; name: string }[], range: QueryRange | null, now: Date): Answer {
  const label = range?.label ?? 'today';
  if (!rows.length) return { text: `No meals are planned for ${label}. Say “plan our meals” to make a plan.`, lines: [] };
  const order = { breakfast: 0, lunch: 1, dinner: 2 } as Record<string, number>;
  const sorted = [...rows].sort((a, b) => a.day.localeCompare(b.day) || (order[a.slot] ?? 9) - (order[b.slot] ?? 9));
  const multi = new Set(rows.map((r) => r.day)).size > 1;
  return {
    text: `Planned for ${label}:`,
    lines: sorted.map((r) => ({
      key: `${r.day}|${r.slot}`,
      text: r.name,
      detail: `${multi ? `${relDay(new Date(`${r.day}T12:00:00`), now)}, ` : ''}${capital(r.slot)}`,
      link: { kind: 'meals' as const },
    })),
  };
}

/** Searches remembered notes, then events and tasks, for a question like "what's the wifi password". */
export function answerFind(query: string, notes: AnswerNote[], events: AnswerEvent[], tasks: AnswerTask[], now: Date): Answer {
  if (!query) return { text: 'What should I look for?', lines: [] };
  const noteHits = bestMatches(query, notes, (n) => `${n.title} ${n.title} ${n.body ?? ''}`);
  if (noteHits.length) {
    const first = noteHits[0]!;
    return {
      text: first.body ? first.body : first.title,
      // One match: its text is the answer, so the line is just a link to the note.
      lines: noteHits.slice(0, 5).map((n) => ({ key: n.id, text: n.title, detail: noteHits.length > 1 ? n.body?.slice(0, 120) : undefined, link: { kind: 'library' as const, id: n.id } })),
    };
  }
  const cal = answerCalendar(events, null, null, null, query, now);
  if (cal.lines.length) return cal;
  const taskHits = bestMatches(query, tasks.filter((t) => t.status === 'open'), (t) => t.title);
  if (taskHits.length) {
    return { text: `I found ${plural(taskHits.length, 'task')}.`, lines: taskHits.slice(0, 5).map((t) => ({ key: t.id, text: t.title, link: { kind: 'task' as const, id: t.id } })) };
  }
  return { text: `I couldn't find anything about “${query}”. You can teach me with “Remember …”.`, lines: [] };
}

export const HELP: Answer = {
  text: 'I can add things to your family plan and answer questions about it. Everything I read stays on this phone, and I always show you what I will save first. You can ask for several things at once.',
  lines: [
    { key: 'x', text: 'Dentist Friday at 4pm and add milk to the shopping list', detail: 'Several at once' },
    { key: 'e', text: 'Dentist next Tuesday at 4pm', detail: 'Add an event' },
    { key: 'r', text: 'Football every Saturday 10 to 11am', detail: 'Repeating event' },
    { key: 't', text: 'Omar needs to take the bins out tomorrow', detail: 'Task for someone' },
    { key: 'm', text: 'Remind me to call Mum at 6pm', detail: 'Reminder' },
    { key: 'l', text: 'Add milk, eggs and bread to the shopping list', detail: 'List items' },
    { key: 'n', text: 'Remember the wifi password is …', detail: 'Save a note' },
    { key: 'q', text: "What's on this weekend?", detail: 'Ask about the calendar' },
    { key: 'f', text: 'When am I free tomorrow?', detail: 'Find free time' },
    { key: 'p', text: 'Plan our meals for next week', detail: 'Meal plan' },
    { key: 'v', text: 'Move the dentist to Thursday at 3pm', detail: 'Change an event' },
    { key: 's', text: 'Push football back an hour', detail: 'Shift an event' },
    { key: 'h', text: 'Holiday 20 to 27 December', detail: 'Event over several days' },
    { key: 'x', text: 'I bought milk and bread', detail: 'Tick things off the list' },
    { key: 'd', text: 'Bins done', detail: 'Mark a task done' },
    { key: 'c', text: 'Cancel my reminder about the oven', detail: 'Remove a reminder' },
  ],
};

/** Starting ideas that fit the time of day. */
export function startSuggestions(now: Date): string[] {
  const h = now.getHours();
  const day = h >= 17 ? ["What's on tomorrow?", 'Remind me to put the bins out at 8pm'] : ["What's on today?", 'When am I free this afternoon?'];
  return [...day, 'Dentist next Tuesday at 4pm', 'Add milk and eggs to the shopping list', 'Football every Saturday 10 to 11am', now.getDay() >= 4 || now.getDay() === 0 ? 'Plan our meals for next week' : 'Plan our meals for this week'];
}
