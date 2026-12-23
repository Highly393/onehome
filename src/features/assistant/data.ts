import type { EventWithMembers } from '@/features/calendar/api';
import { openRows } from '@/lib/old-encryption';
import { unwrap } from '@/lib/errors';
import type { LibraryItem, ListKind, MealPlanRow, Reminder, ShoppingItem, Task } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import type { AnswerEvent } from './answer';

/**
 * Reads what OneHome AI needs to answer a question, exactly as the other
 * screens do. Nothing here is sent anywhere else, and nothing is cached to disk.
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
  const select = '*, event_members(user_id)';
  const [single, recurring] = await Promise.all([
    supabase.from('events').select(select).eq('household_id', householdId).eq('recurrence', 'none').lte('starts_at', to.toISOString()).gte('ends_at', from.toISOString()).order('starts_at'),
    supabase.from('events').select(select).eq('household_id', householdId).neq('recurrence', 'none').lte('starts_at', to.toISOString()),
  ]);
  const rows = await openRows('events', [...unwrap(single), ...unwrap(recurring)] as EventWithMembers[]);
  return rows.map(toAnswerEvent);
}

export async function loadOpenTasks(householdId: string): Promise<Task[]> {
  return openRows('tasks', unwrap(await supabase.from('tasks').select('*').eq('household_id', householdId).eq('status', 'open').order('due_at', { ascending: true, nullsFirst: false })));
}

export async function loadReminders(householdId: string): Promise<Reminder[]> {
  return openRows('reminders', unwrap(await supabase.from('reminders').select('*').eq('household_id', householdId).eq('is_done', false).order('remind_at')));
}

export async function loadLibrary(householdId: string): Promise<LibraryItem[]> {
  return openRows('library_items', unwrap(await supabase.from('library_items').select('*').eq('household_id', householdId).order('updated_at', { ascending: false })));
}

export async function loadItems(householdId: string, listId: string): Promise<ShoppingItem[]> {
  return openRows('shopping_items', unwrap(await supabase.from('shopping_items').select('*').eq('list_id', listId).order('is_done').order('created_at')));
}

export async function loadMeals(householdId: string, from: string, to: string): Promise<MealPlanRow[]> {
  return openRows('meal_plans', unwrap(await supabase.from('meal_plans').select('*').eq('household_id', householdId).gte('day', from).lte('day', to).order('day')) as MealPlanRow[]);
}

/** Adds items to a list (creating the list first when needed). */
export async function addItemsToList(
  householdId: string,
  target: { listId: string | null; listName: string },
  items: { name: string; quantity: string | null }[],
): Promise<{ listId: string; itemIds: string[] }> {
  let listId = target.listId;
  if (!listId) {
    const kind: ListKind = /^(shopping|groceries|grocery)$/i.test(target.listName) ? 'grocery' : 'custom';
    listId = unwrap(
      await supabase.from('shopping_lists').insert({ name: target.listName, kind, household_id: householdId }).select('id').single(),
    ).id;
  }
  let itemIds: string[] = [];
  if (items.length) {
    itemIds = unwrap(
      await supabase
        .from('shopping_items')
        .insert(items.map((i) => ({ name: i.name, quantity: i.quantity, category: null, note: null, list_id: listId, household_id: householdId })))
        .select('id'),
    ).map((r) => r.id);
  }
  return { listId: listId!, itemIds };
}

/** Undo for "add … to the list": removes exactly the items that were added. */
export async function removeItems(ids: string[]): Promise<void> {
  if (ids.length) unwrap(await supabase.from('shopping_items').delete().in('id', ids).select('id'));
}

/** Ticks list items off (bought) or back on. */
export async function setItemsDone(ids: string[], done: boolean): Promise<void> {
  if (ids.length) unwrap(await supabase.from('shopping_items').update({ is_done: done }).in('id', ids).select('id'));
}
