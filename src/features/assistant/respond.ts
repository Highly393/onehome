import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { addDays, dayKey, endOfDay, startOfDay } from '@/lib/dates';
import type { Reminder, ShoppingItem, Task } from '@/lib/models';

import {
  answerCalendar,
  answerFind,
  answerFree,
  answerList,
  answerMeals,
  answerNext,
  answerReminders,
  answerTasks,
  bestMatches,
  HELP,
  type Answer,
} from './answer';
import { loadEvents, loadItems, loadLibrary, loadMeals, loadOpenTasks, loadReminders, type LoadedEvent } from './data';
import type { Context, Intent } from './understand';

/**
 * Fetches what a question needs (decrypted on the phone) and builds the answer.
 * The decisions are in answer.ts; this file only chooses what to load.
 */

export interface Env {
  householdId: string;
  ctx: Context;
}

type Ask = Extract<Intent, { type: 'ask' }>;

const nameFor = (env: Env, id: string | null) => (id === null ? null : id === env.ctx.selfId ? 'you' : (env.ctx.members.find((m) => m.id === id)?.name.split(/\s+/)[0] ?? null));

/** "do we need milk" → "milk" */
export function itemAsked(text: string): string {
  const m = /\b(?:do|does)\s+(?:we|i|you)\s+(?:still\s+)?need\s+(?:to\s+(?:buy|get)\s+)?(?:any\s+|some\s+|more\s+)?(.+?)\??$/i.exec(text.trim()) ?? /\bis\s+(.+?)\s+on\s+the\s+.*list\??$/i.exec(text.trim());
  return m ? m[1]!.replace(/\b(?:from\s+the\s+shop|on\s+the\s+.*list)\b/i, '').trim() : '';
}

export async function respond(intent: Ask | Extract<Intent, { type: 'help' | 'unclear' }>, text: string, env: Env): Promise<Answer> {
  if (intent.type === 'help') return HELP;
  if (intent.type === 'unclear') return { text: intent.reason, lines: [] };
  const { now } = env.ctx;
  const hh = env.householdId;
  const memberName = nameFor(env, intent.memberId);

  switch (intent.topic) {
    case 'calendar': {
      const from = intent.query ? startOfDay(addDays(now, -1)) : (intent.range?.from ?? startOfDay(now));
      const to = intent.query ? endOfDay(addDays(now, 400)) : (intent.range?.to ?? endOfDay(addDays(now, 6)));
      return answerCalendar(await loadEvents(hh, from, to), intent.range, intent.memberId, memberName, intent.query, now);
    }
    case 'next':
      return answerNext(await loadEvents(hh, now, endOfDay(addDays(now, 60))), intent.memberId, now);
    case 'free': {
      const r = intent.range ?? { from: startOfDay(now), to: endOfDay(now), label: 'today' };
      return answerFree(await loadEvents(hh, r.from, r.to), r, intent.memberId, memberName, now);
    }
    case 'tasks':
      return answerTasks(await loadOpenTasks(hh), intent.memberId, memberName, intent.range, /\b(overdue|late|missed)\b/i.test(text), now);
    case 'reminders':
      return answerReminders(await loadReminders(hh), env.ctx.selfId, now);
    case 'list': {
      const lists = env.ctx.lists;
      const named = intent.query ? lists.find((l) => l.name.toLowerCase().includes(intent.query.toLowerCase())) : undefined;
      const list = named ?? lists.find((l) => l.kind === 'grocery') ?? lists[0];
      if (!list) return { text: 'There are no lists yet. Say “add milk to the shopping list” to start one.', lines: [] };
      return answerList(list.name, list.id, await loadItems(hh, list.id), itemAsked(text));
    }
    case 'meals': {
      const r = intent.range ?? { from: startOfDay(now), to: endOfDay(now), label: 'today' };
      const rows = await loadMeals(hh, dayKey(r.from), dayKey(r.to));
      const wanted = /\bbreakfast\b/i.test(text) ? 'breakfast' : /\blunch\b/i.test(text) ? 'lunch' : /\b(dinner|supper|tonight)\b/i.test(text) ? 'dinner' : null;
      return answerMeals(
        rows.filter((x) => !wanted || x.slot === wanted).map((x) => ({ day: x.day, slot: x.slot, name: RECIPES_BY_ID.get(x.recipe_id)?.name ?? 'A planned meal' })),
        r,
        now,
      );
    }
    case 'find': {
      const [notes, events, tasks] = await Promise.all([loadLibrary(hh), loadEvents(hh, startOfDay(addDays(now, -1)), endOfDay(addDays(now, 400))), loadOpenTasks(hh)]);
      return answerFind(intent.query, notes, events, tasks, now);
    }
  }
}

/** Events matching "move/cancel the dentist (on Tuesday)": one-off events from today on, or on the day named. */
export async function findEvents(env: Env, query: string, day: Date | null): Promise<LoadedEvent[]> {
  const { now } = env.ctx;
  const from = day ?? startOfDay(now);
  const to = day ? endOfDay(day) : endOfDay(addDays(now, 365));
  const events = await loadEvents(env.householdId, from, to);
  const upcoming = events.filter((e) => new Date(e.ends_at) >= from);
  return bestMatches(query, upcoming, (e) => `${e.title} ${e.location ?? ''}`)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 5);
}

/** Upcoming reminders matching "cancel my reminder about the oven"; all of them (soonest first) when no words were given. */
export async function findReminders(env: Env, query: string): Promise<Reminder[]> {
  const now = env.ctx.now;
  const upcoming = (await loadReminders(env.householdId)).filter((r) => !r.is_done && new Date(r.remind_at) >= now && r.created_by === env.ctx.selfId);
  return (query ? bestMatches(query, upcoming, (r) => r.title) : upcoming).slice(0, 5);
}

/** Open items on a list matching the names said ("milk and eggs"). Each name picks its best item. */
export async function findItems(env: Env, listId: string, names: string[]): Promise<{ items: ShoppingItem[]; missing: string[] }> {
  const open = (await loadItems(env.householdId, listId)).filter((i) => !i.is_done);
  const items: ShoppingItem[] = [];
  const missing: string[] = [];
  for (const n of names) {
    const hit = bestMatches(n, open, (i) => i.name).find((i) => !items.includes(i));
    if (hit) items.push(hit);
    else missing.push(n);
  }
  return { items, missing };
}

export async function findTasks(env: Env, query: string): Promise<Task[]> {
  return bestMatches(query, await loadOpenTasks(env.householdId), (t) => t.title).slice(0, 5);
}
