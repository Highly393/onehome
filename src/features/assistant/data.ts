import type { EventWithMembers } from '@/features/calendar/api';
import { keysReady, openRows } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { LibraryItem, MealPlanRow, Reminder, ShoppingItem, Task } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import type { AnswerEvent } from './answer';

/**
 * Reads what OneHome AI needs to answer a question. Rows arrive encrypted and
 * are opened on the phone with the family key, exactly as the other screens
 * do. Nothing here is sent anywhere else, and nothing is cached to disk.
 */

const toAnswerEvent = (e: EventWithMembers): AnswerEvent & { raw: EventWithMembers } => ({
  id: e.id,
  title: e.title,
  starts_at: e.starts_at,
  ends_at: e.ends_at,
  all_day: e.all_day,
  location: e.location,
  recurrence: e.recurrence,
  recurrence_until: e.recurrence_until,
  memberIds: e.event_members.map((m) => m.user_id),
  raw: e,
});

export type LoadedEvent = ReturnType<typeof toAnswerEvent>;

export async function loadEvents(householdId: string, from: Date, to: Date): Promise<LoadedEvent[]> {
  await keysReady(householdId);
  const select = '*, event_members(user_id)';
  const [single, recurring] = await Promise.all([
    supabase.from('events').select(select).eq('household_id', householdId).eq('recurrence', 'none').lte('starts_at', to.toISOString()).gte('ends_at', from.toISOString()).order('starts_at'),
    supabase.from('events').select(select).eq('household_id', householdId).neq('recurrence', 'none').lte('starts_at', to.toISOString()),
  ]);
  const rows = openRows('events', [...unwrap(single), ...unwrap(recurring)] as EventWithMembers[]);
  return rows.map(toAnswerEvent);
}

export async function loadOpenTasks(householdId: string): Promise<Task[]> {
  await keysReady(householdId);
  return openRows('tasks', unwrap(await supabase.from('tasks').select('*').eq('household_id', householdId).eq('status', 'open').order('due_at', { ascending: true, nullsFirst: false })));
}

export async function loadReminders(householdId: string): Promise<Reminder[]> {
  await keysReady(householdId);
  return openRows('reminders', unwrap(await supabase.from('reminders').select('*').eq('household_id', householdId).eq('is_done', false).order('remind_at')));
}

export async function loadLibrary(householdId: string): Promise<LibraryItem[]> {
  await keysReady(householdId);
  return openRows('library_items', unwrap(await supabase.from('library_items').select('*').eq('household_id', householdId).order('updated_at', { ascending: false })));
}

export async function loadItems(householdId: string, listId: string): Promise<ShoppingItem[]> {
  await keysReady(householdId);
  return openRows('shopping_items', unwrap(await supabase.from('shopping_items').select('*').eq('list_id', listId).order('is_done').order('created_at')));
}

export async function loadMeals(householdId: string, from: string, to: string): Promise<MealPlanRow[]> {
  await keysReady(householdId);
  return openRows('meal_plans', unwrap(await supabase.from('meal_plans').select('*').eq('household_id', householdId).gte('day', from).lte('day', to).order('day')) as MealPlanRow[]);
}
