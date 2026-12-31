import type { EventInput } from '@/features/calendar/api';
import type { ReminderInput } from '@/features/home/api';
import type { TaskInput } from '@/features/tasks/api';
import { dayKey, endOfDay, startOfDay } from '@/lib/dates';
import type { EventRow } from '@/lib/models';
import { titleSchema } from '@/lib/validation';

import type { EventDraft, ReminderDraft, TaskDraft } from './understand';
import type { When } from './when';

/**
 * Turns a confirmed card into exactly what the app's own forms save, with the
 * same checks. Pure and unit tested (src/__tests__/assistant-save.test.ts).
 */

export type Checked<T> = { ok: true; input: T } | { ok: false; error: string };

export function eventInput(d: EventDraft): Checked<EventInput> {
  const t = titleSchema.safeParse(d.title);
  if (!t.success) return { ok: false, error: t.error.issues[0]?.message ?? 'Add a title' };
  if (!d.start) return { ok: false, error: 'Pick a date.' };
  const s = d.allDay ? startOfDay(d.start) : d.start;
  const rawEnd = d.end ?? new Date(s.getTime() + 60 * 60_000);
  const e = d.allDay ? endOfDay(rawEnd < s ? s : rawEnd) : rawEnd;
  if (e < s) return { ok: false, error: 'The end must be after the start.' };
  if (e.getTime() - s.getTime() > 31 * 86_400_000) return { ok: false, error: 'Events can last up to 31 days. Pick a nearer end date.' };
  if (d.recurrence !== 'none' && d.until && d.until < startOfDay(s)) return { ok: false, error: 'The repeat must end after the first event.' };
  return {
    ok: true,
    input: {
      title: t.data,
      description: null,
      location: d.location?.trim() || null,
      category: d.category,
      all_day: d.allDay,
      starts_at: s.toISOString(),
      ends_at: e.toISOString(),
      recurrence: d.recurrence,
      recurrence_until: d.recurrence !== 'none' && d.until ? dayKey(d.until) : null,
      memberIds: [...new Set(d.memberIds)],
    },
  };
}

export function taskInput(d: TaskDraft): Checked<TaskInput> {
  const t = titleSchema.safeParse(d.title);
  if (!t.success) return { ok: false, error: t.error.issues[0]?.message ?? 'Add a title' };
  return {
    ok: true,
    input: {
      title: t.data,
      description: null,
      category: null,
      priority: d.priority,
      assignee_id: d.assigneeId,
      due_at: d.dueAt ? d.dueAt.toISOString() : null,
      recurrence: d.dueAt ? d.recurrence : 'none',
      event_id: null,
    },
  };
}

export function reminderInput(d: ReminderDraft, now: Date): Checked<ReminderInput> {
  const t = titleSchema.safeParse(d.title);
  if (!t.success) return { ok: false, error: t.error.issues[0]?.message ?? 'Add a title' };
  if (!d.at) return { ok: false, error: 'Pick a time.' };
  if (d.at <= now) return { ok: false, error: 'Pick a time in the future.' };
  return { ok: true, input: { title: t.data, notes: null, remind_at: d.at.toISOString(), scope: d.scope, event_id: null, task_id: null } };
}

/**
 * The new start and end for "move X to …". A new day keeps the old time of day;
 * a new time keeps the old length. Repeating events are refused: moving one
 * would move the whole series.
 */
export function movedTimes(row: Pick<EventRow, 'starts_at' | 'ends_at' | 'all_day' | 'recurrence'>, w: When): Checked<{ start: Date; end: Date; allDay: boolean }> {
  if (row.recurrence !== 'none') return { ok: false, error: 'This event repeats. Open it to change the whole series.' };
  if (!w.start) return { ok: false, error: 'Pick the new date.' };
  const oldStart = new Date(row.starts_at);
  const oldEnd = new Date(row.ends_at);
  const length = oldEnd.getTime() - oldStart.getTime();
  if (w.hasTime) {
    const start = w.start;
    const end = w.end ?? new Date(start.getTime() + (row.all_day ? 60 * 60_000 : length));
    return { ok: true, input: { start, end, allDay: false } };
  }
  const day = startOfDay(w.start);
  if (row.all_day) {
    const days = Math.round((startOfDay(oldEnd).getTime() - startOfDay(oldStart).getTime()) / 86_400_000);
    const endDay = new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
    return { ok: true, input: { start: day, end: endOfDay(endDay), allDay: true } };
  }
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), oldStart.getHours(), oldStart.getMinutes());
  return { ok: true, input: { start, end: new Date(start.getTime() + length), allDay: false } };
}

/** "Push it back an hour": the same event, shifted. All-day events move by whole days only. */
export function shiftedTimes(row: Pick<EventRow, 'starts_at' | 'ends_at' | 'all_day' | 'recurrence'>, minutes: number): Checked<{ start: Date; end: Date; allDay: boolean }> {
  if (row.recurrence !== 'none') return { ok: false, error: 'This event repeats. Open it to change the whole series.' };
  if (row.all_day && minutes % 1440 !== 0) return { ok: false, error: 'This is an all-day event, so it can only move by whole days. Pick the new day below.' };
  const start = new Date(new Date(row.starts_at).getTime() + minutes * 60_000);
  const end = new Date(new Date(row.ends_at).getTime() + minutes * 60_000);
  return { ok: true, input: { start, end, allDay: row.all_day } };
}

export function movedEventInput(
  row: EventRow & { event_members: { user_id: string }[] },
  times: { start: Date; end: Date; allDay: boolean },
): EventInput {
  return {
    title: row.title,
    description: row.description,
    location: row.location,
    category: row.category,
    all_day: times.allDay,
    starts_at: times.start.toISOString(),
    ends_at: times.end.toISOString(),
    recurrence: row.recurrence,
    recurrence_until: row.recurrence_until,
    memberIds: row.event_members.map((m) => m.user_id),
  };
}
