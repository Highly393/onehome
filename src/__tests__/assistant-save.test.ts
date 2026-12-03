import { eventInput, movedEventInput, movedTimes, reminderInput, taskInput } from '@/features/assistant/save';
import { understand, type Context, type EventDraft } from '@/features/assistant/understand';
import { parseWhen } from '@/features/assistant/when';
import type { EventRow } from '@/lib/models';

const NOW = new Date(2026, 11, 3, 10, 0);
const at = (m: number, d: number, h = 0, min = 0, y = 2026) => new Date(y, m - 1, d, h, min);
const ctx: Context = { now: NOW, selfId: 'sara', members: [{ id: 'sara', name: 'Sara' }, { id: 'omar', name: 'Omar' }], lists: [] };

const draft = (over: Partial<EventDraft> = {}): EventDraft => ({
  title: 'Dentist',
  start: at(12, 8, 16),
  end: at(12, 8, 17),
  allDay: false,
  recurrence: 'none',
  until: null,
  category: 'appointment',
  location: null,
  memberIds: [],
  ...over,
});

describe('eventInput', () => {
  it('builds what the event form saves', () => {
    const r = eventInput(draft({ location: '  Smile Clinic ', memberIds: ['sara', 'sara'] }));
    expect(r).toEqual({
      ok: true,
      input: {
        title: 'Dentist',
        description: null,
        location: 'Smile Clinic',
        category: 'appointment',
        all_day: false,
        starts_at: at(12, 8, 16).toISOString(),
        ends_at: at(12, 8, 17).toISOString(),
        recurrence: 'none',
        recurrence_until: null,
        memberIds: ['sara'],
      },
    });
  });

  it('stretches all-day events to whole days', () => {
    const r = eventInput(draft({ allDay: true, start: at(12, 4, 0), end: at(12, 4, 0) }));
    if (!r.ok) throw new Error(r.error);
    expect(r.input.starts_at).toBe(at(12, 4).toISOString());
    expect(r.input.ends_at).toBe(new Date(2026, 11, 4, 23, 59, 59, 999).toISOString());
  });

  it('saves the repeat end as a date', () => {
    const r = eventInput(draft({ recurrence: 'weekly', until: at(3, 30, 0, 0, 2027) }));
    if (!r.ok) throw new Error(r.error);
    expect(r.input.recurrence_until).toBe('2027-03-30');
  });

  it('refuses empty titles, missing dates and backwards times', () => {
    expect(eventInput(draft({ title: '  ' })).ok).toBe(false);
    expect(eventInput(draft({ start: null })).ok).toBe(false);
    expect(eventInput(draft({ end: at(12, 8, 15) })).ok).toBe(false);
    expect(eventInput(draft({ recurrence: 'weekly', until: at(12, 1) })).ok).toBe(false);
  });

  it('round-trips a spoken request into the exact saved times', () => {
    const i = understand('Meeting with Omar on Friday from 3 to 4:30pm', ctx);
    if (i.type !== 'event') throw new Error(i.type);
    const r = eventInput(i.draft);
    if (!r.ok) throw new Error(r.error);
    expect(r.input.starts_at).toBe(at(12, 4, 15).toISOString());
    expect(r.input.ends_at).toBe(at(12, 4, 16, 30).toISOString());
    expect(r.input.memberIds).toEqual(['omar']);
  });
});

describe('taskInput and reminderInput', () => {
  it('builds tasks', () => {
    const r = taskInput({ title: 'Bins', dueAt: at(12, 4, 18), assigneeId: 'omar', priority: 'normal', recurrence: 'weekly' });
    expect(r).toEqual({
      ok: true,
      input: { title: 'Bins', description: null, category: null, priority: 'normal', assignee_id: 'omar', due_at: at(12, 4, 18).toISOString(), recurrence: 'weekly', event_id: null },
    });
    const noDue = taskInput({ title: 'Bins', dueAt: null, assigneeId: null, priority: 'low', recurrence: 'weekly' });
    expect(noDue.ok && noDue.input.recurrence).toBe('none');
  });

  it('builds reminders and refuses past times', () => {
    expect(reminderInput({ title: 'Call Mum', at: at(12, 3, 18), scope: 'personal' }, NOW)).toEqual({
      ok: true,
      input: { title: 'Call Mum', notes: null, remind_at: at(12, 3, 18).toISOString(), scope: 'personal', event_id: null, task_id: null },
    });
    expect(reminderInput({ title: 'Call Mum', at: at(12, 3, 9), scope: 'personal' }, NOW).ok).toBe(false);
    expect(reminderInput({ title: 'Call Mum', at: null, scope: 'personal' }, NOW).ok).toBe(false);
  });
});

describe('moving events', () => {
  const row = { starts_at: at(12, 8, 16).toISOString(), ends_at: at(12, 8, 17, 30).toISOString(), all_day: false, recurrence: 'none' as const };

  it('keeps the time of day when only a new day is given', () => {
    const r = movedTimes(row, parseWhen('thursday', NOW));
    expect(r).toEqual({ ok: true, input: { start: at(12, 3, 16), end: at(12, 3, 17, 30), allDay: false } });
  });

  it('keeps the length when a new time is given', () => {
    const r = movedTimes(row, parseWhen('friday at 9am', NOW));
    expect(r).toEqual({ ok: true, input: { start: at(12, 4, 9), end: at(12, 4, 10, 30), allDay: false } });
  });

  it('uses a new end when one is said', () => {
    const r = movedTimes(row, parseWhen('friday 9-10am', NOW));
    expect(r.ok && r.input.end).toEqual(at(12, 4, 10));
  });

  it('moves all-day events by whole days', () => {
    const allDay = { starts_at: at(12, 8).toISOString(), ends_at: new Date(2026, 11, 9, 23, 59, 59, 999).toISOString(), all_day: true, recurrence: 'none' as const };
    const r = movedTimes(allDay, parseWhen('15 december', NOW));
    expect(r).toEqual({ ok: true, input: { start: at(12, 15), end: new Date(2026, 11, 16, 23, 59, 59, 999), allDay: true } });
  });

  it('refuses to move a repeating event', () => {
    expect(movedTimes({ ...row, recurrence: 'weekly' }, parseWhen('friday', NOW)).ok).toBe(false);
  });

  it('keeps everything else about the event', () => {
    const full = {
      id: 'e1', household_id: 'h', created_by: 'sara', created_at: '', updated_at: '',
      title: 'Dentist', description: 'Bring card', location: 'Clinic', category: 'appointment',
      starts_at: row.starts_at, ends_at: row.ends_at, all_day: false, recurrence: 'none', recurrence_until: null,
      event_members: [{ user_id: 'sara' }],
    } as EventRow & { event_members: { user_id: string }[] };
    const input = movedEventInput(full, { start: at(12, 3, 16), end: at(12, 3, 17), allDay: false });
    expect(input).toMatchObject({ title: 'Dentist', description: 'Bring card', location: 'Clinic', memberIds: ['sara'], starts_at: at(12, 3, 16).toISOString() });
  });
});
