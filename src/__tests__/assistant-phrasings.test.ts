import { startSuggestions } from '@/features/assistant/answer';
import { reminderFollowUp, sayWhen } from '@/features/assistant/cards';
import { shiftedTimes } from '@/features/assistant/save';
import { splitItems, suggestionsFor, understand, understandAs, type Context, type Intent } from '@/features/assistant/understand';
import { parseWhen } from '@/features/assistant/when';

jest.mock('@/features/household/household-provider', () => ({}));
jest.mock('@/features/auth/auth-provider', () => ({}));
jest.mock('@/features/calendar/api', () => ({ categoryMeta: {} }));
jest.mock('@/features/home/api', () => ({}));
jest.mock('@/features/library/api', () => ({}));
jest.mock('@/features/meals/api', () => ({}));
jest.mock('@/features/tasks/api', () => ({}));
jest.mock('@/features/reminders/local-notifications', () => ({}));
jest.mock('@/features/assistant/data', () => ({}));

// Thursday 3 December 2026, 10:00.
const NOW = new Date(2026, 11, 3, 10, 0);
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

const ctx: Context = {
  now: NOW,
  selfId: 'sara',
  members: [
    { id: 'sara', name: 'Sara Khan' },
    { id: 'omar', name: 'Omar Khan' },
    { id: 'layla', name: 'Layla' },
    { id: 'zain', name: 'Zain' },
  ],
  lists: [
    { id: 'groc', name: 'Groceries', kind: 'grocery' },
    { id: 'house', name: 'Household', kind: 'household' },
  ],
};
const u = (s: string) => understand(s, ctx);
function as<T extends Intent['type']>(i: Intent, type: T): Extract<Intent, { type: T }> {
  expect(i.type).toBe(type);
  return i as Extract<Intent, { type: T }>;
}

describe('events over several days', () => {
  it.each([
    ['Trip to Paris from 20 to 27 December', 'Trip to Paris', at(2026, 12, 20), at(2026, 12, 27)],
    ['Holiday 20-27 Dec', 'Holiday', at(2026, 12, 20), at(2026, 12, 27)],
    ['Camping 28 Dec to 2 Jan', 'Camping', at(2026, 12, 28), at(2027, 1, 2)],
    ['Grandma visiting Dec 20-23', 'Grandma visiting', at(2026, 12, 20), at(2026, 12, 23)],
    ['Swimming camp from the 2nd to the 5th of June', 'Swimming camp', at(2027, 6, 2), at(2027, 6, 5)],
    ['School trip Mon to Fri next week', 'School trip', at(2026, 12, 7), at(2026, 12, 11)],
  ])('%s', (text, title, start, end) => {
    const e = as(u(text), 'event');
    expect(e.draft.title).toBe(title);
    expect(e.draft.start).toEqual(start);
    expect(e.draft.end).toEqual(end);
    expect(e.draft.allDay).toBe(true);
    expect(e.errors).toEqual([]);
  });

  it('keeps a time across days', () => {
    const e = as(u('Conference from 3rd to 5th March at 9am'), 'event');
    expect(e.draft.start).toEqual(at(2027, 3, 3, 9));
    expect(e.draft.end).toEqual(at(2027, 3, 5, 10));
  });

  it('still reads "from 2 to 5pm" as times', () => {
    const e = as(u('Party from 2 to 5pm on Saturday'), 'event');
    expect(e.draft.start).toEqual(at(2026, 12, 5, 14));
    expect(e.draft.end).toEqual(at(2026, 12, 5, 17));
  });

  it('refuses an end before the start', () => {
    expect(parseWhen('from 20 to 27 December 2025', NOW).errors).toEqual([]);
    expect(parseWhen('from 27 to 20 December 2026', NOW).errors).toEqual(['The end date is before the start date.']);
  });

  it('answers questions about a span', () => {
    const q = as(u("What's on from 20 to 27 December?"), 'ask');
    expect(q.range).toMatchObject({ from: at(2026, 12, 20), label: 'Sun 20 Dec to Sun 27 Dec' });
  });
});

describe('morning or evening from the words', () => {
  it.each([
    ['Book a table for dinner Friday at 7:30', at(2026, 12, 4, 19, 30)],
    ['Dinner party Saturday at 8', at(2026, 12, 5, 20)],
    ['Breakfast with Omar tomorrow at 8', at(2026, 12, 4, 8)],
  ])('%s', (text, start) => {
    const e = as(u(text), 'event');
    expect(e.draft.start).toEqual(start);
    expect(e.notes.join(' ')).toMatch(/read as/);
  });

  it('reminds everyone about dinner in the evening', () => {
    expect(as(u('remind everyone that dinner is at 7'), 'reminder').draft.at).toEqual(at(2026, 12, 3, 19));
  });
});

describe('alarms and wake-ups', () => {
  it('turns "wake me up at 6" into a 6 am reminder', () => {
    const r = as(u('wake me up at 6'), 'reminder');
    expect(r.draft.title).toBe('Wake up');
    expect(r.draft.at).toEqual(at(2026, 12, 4, 6));
    expect(r.notes.join(' ')).toMatch(/won’t ring like an alarm clock/);
  });
  it('sets an alarm', () => {
    const r = as(u('set an alarm for 6:30'), 'reminder');
    expect(r.draft.title).toBe('Alarm');
    expect(r.draft.at).toEqual(at(2026, 12, 4, 6, 30));
  });
  it('moves a daily reminder whose time has passed to tomorrow', () => {
    const r = as(u('Remind me every day at 8 to take my pills'), 'reminder');
    expect(r.draft.at).toEqual(at(2026, 12, 4, 8));
    expect(r.errors).toEqual([]);
    expect(r.notes.join(' ')).toMatch(/switch this to a Task/);
  });
});

describe('jobs said as commands become tasks', () => {
  it.each([
    ['call the plumber', 'Call the plumber', null, null, 'none'],
    ['email the school about the trip', 'Email the school about the trip', null, null, 'none'],
    ['pay the electricity bill by Friday', 'Pay the electricity bill', null, at(2026, 12, 4, 23, 59), 'none'],
    ['Take the bins out every Thursday', 'Take the bins out', null, at(2026, 12, 3, 23, 59), 'weekly'],
    ['Clean the garage this weekend', 'Clean the garage', null, at(2026, 12, 5, 23, 59), 'none'],
    ['tidy room for Zain', 'Tidy room', 'zain', null, 'none'],
    ['Omar to take the bins out', 'Take the bins out', 'omar', null, 'none'],
    ['do the laundry tomorrow', 'Do the laundry', null, at(2026, 12, 4, 23, 59), 'none'],
  ])('%s', (text, title, assignee, due, rec) => {
    const t = as(u(text), 'task');
    expect(t.draft.title).toBe(title);
    expect(t.draft.assigneeId).toBe(assignee);
    expect(t.draft.dueAt).toEqual(due);
    expect(t.draft.recurrence).toBe(rec);
  });

  it('makes a job with a clock time a reminder', () => {
    const r = as(u('call mum at 6'), 'reminder');
    expect(r.draft.title).toBe('Call mum');
    expect(r.draft.at).toEqual(at(2026, 12, 3, 18));
  });

  it('keeps meetings as events', () => {
    expect(u('Call with the bank tomorrow at 3').type).toBe('event');
    expect(u('Book a doctor appointment for Layla on Friday at 9:30 am').type).toBe('event');
  });
});

describe('shopping', () => {
  it.each([
    ["we're low on milk", ['Milk']],
    ['we are running low on bread', ['Bread']],
    ['running out of toilet roll and bin bags', ['Toilet roll', 'Bin bags']],
    ['get bread on the way home', ['Bread']],
    ['pick up milk', ['Milk']],
    ['need more nappies', ['Nappies']],
  ])('%s', (text, names) => {
    const l = as(u(text), 'list');
    expect(l.draft.items.map((i) => i.name)).toEqual(names);
    expect(l.draft.listId).toBe('groc');
  });

  it('reads amounts with units', () => {
    expect(splitItems('2 litres of milk, a loaf of bread and 6 cans of tomatoes')).toEqual([
      { name: 'Milk', quantity: '2 litres' },
      { name: 'Bread', quantity: '1 loaf' },
      { name: 'Tomatoes', quantity: '6 cans' },
    ]);
  });

  it('treats a bare list with amounts as shopping', () => {
    expect(as(u('a loaf of bread and 6 cans of tomatoes'), 'list').draft.items).toHaveLength(2);
  });

  it('does not treat picking up a person as shopping', () => {
    expect(u('pick up Zain from school at 3pm').type).toBe('reminder');
  });
});

describe('ticking things off the list', () => {
  it.each([
    ['remove milk and eggs from the shopping list', ['Milk', 'Eggs'], 'groc'],
    ['cross bread off the list', ['Bread'], 'groc'],
    ['take bin bags off the household list', ['Bin bags'], 'house'],
    ['I bought milk and bread', ['Milk', 'Bread'], 'groc'],
    ['just picked up the nappies', ['Nappies'], 'groc'],
  ])('%s', (text, names, listId) => {
    const t = as(u(text), 'tickOff');
    expect(t.names).toEqual(names);
    expect(t.listId).toBe(listId);
  });
  it('does not read "I got a dentist appointment" as shopping', () => {
    expect(u('I got a dentist appointment on Monday at 9').type).not.toBe('tickOff');
  });
});

describe('marking tasks done', () => {
  it.each([
    ['bins done', 'Bins'],
    ['done with homework', 'Homework'],
    ['I took the bins out', 'Bins out'],
    ['I fed the cat', 'Cat'],
  ])('%s', (text, query) => {
    expect(as(u(text), 'complete').query).toBe(query);
  });
});

describe('shifting events', () => {
  it.each([
    ['push football back an hour', 'Football', 60],
    ['push the dentist back 30 minutes', 'Dentist', 30],
    ['move dentist an hour later', 'Dentist', 60],
    ['bring dinner forward by half an hour', 'Dinner', -30],
    ['move the party 2 days later', 'Party', 2880],
  ])('%s', (text, query, mins) => {
    const m = as(u(text), 'move');
    expect(m.query).toBe(query);
    expect(m.shiftMin).toBe(mins);
  });

  it('still moves "on Saturday to Sunday" to Sunday', () => {
    expect(as(u('reschedule football on saturday to sunday'), 'move').when.start).toEqual(at(2026, 12, 6));
  });

  it('shifts times and keeps the length', () => {
    const row = { starts_at: at(2026, 12, 8, 16).toISOString(), ends_at: at(2026, 12, 8, 17).toISOString(), all_day: false, recurrence: 'none' as const };
    expect(shiftedTimes(row, 90)).toEqual({ ok: true, input: { start: at(2026, 12, 8, 17, 30), end: at(2026, 12, 8, 18, 30), allDay: false } });
    expect(shiftedTimes({ ...row, recurrence: 'weekly' }, 60).ok).toBe(false);
    expect(shiftedTimes({ ...row, all_day: true }, 60).ok).toBe(false);
    expect(shiftedTimes({ ...row, all_day: true }, 1440).ok).toBe(true);
  });
});

describe('reminders', () => {
  it.each([
    ['delete the reminder about the oven', 'Oven'],
    ['cancel my reminder to call Mum', 'Call Mum'],
    ['stop the reminder', ''],
  ])('%s', (text, query) => {
    expect(as(u(text), 'cancelReminder').query).toBe(query);
  });
});

describe('facts become notes', () => {
  it.each([
    ['the door code is 4512', 'Door code'],
    ["Zain's shoe size is 13", "Zain's shoe size"],
    ['Layla is allergic to peanuts', "Layla's allergies"],
    ['our wifi password is sunflower42', 'Wifi password'],
  ])('%s', (text, title) => {
    expect(as(u(text), 'note').draft.title).toBe(title);
  });
  it('leaves ordinary sentences alone', () => {
    expect(u("Layla's birthday is on 5 March").type).toBe('event');
    expect(u('Omar is at football').type).toBe('unclear');
  });
});

describe('small talk, undo and help when unclear', () => {
  it('greets by time of day', () => {
    expect(as(u('hi'), 'chat').reply).toBe('Good morning! What can I do for you?');
    expect(as(understand('hello', { ...ctx, now: at(2026, 12, 3, 19) }), 'chat').reply).toMatch(/Good evening/);
  });
  it('says the time and date', () => {
    expect(as(u('what time is it?'), 'chat').reply).toBe('It’s 10 am.');
    expect(as(u("what's the date today"), 'chat').reply).toBe('Today is Thursday 3 December 2026.');
  });
  it('says you’re welcome', () => {
    expect(u('thanks!').type).toBe('chat');
    expect(u('thank you so much').type).toBe('chat');
  });
  it.each(['undo', 'undo that', 'oops', 'cancel that', 'take that back'])('undo: %s', (text) => {
    expect(u(text).type).toBe('undo');
  });
  it('offers commands to tap for one word', () => {
    const x = as(u('eggs'), 'unclear');
    expect(x.suggestions[0]).toBe('Add eggs to the Groceries list');
    const d = as(u('dentist'), 'unclear');
    expect(d.suggestions[0]).toBe('Dentist tomorrow at 9am');
    expect(d.suggestions).toContain('When is the dentist?');
  });
  it('every suggestion is understood when tapped', () => {
    for (const word of ['eggs', 'dentist', 'football practice', 'passport']) {
      for (const s of suggestionsFor(word, ctx)) expect(u(s).type).not.toBe('unclear');
    }
  });
  it('asks if something is on the list', () => {
    expect(as(u('is milk on the list'), 'ask').topic).toBe('list');
    expect(as(u('find passport'), 'ask').query).toBe('Passport');
  });
});

describe('switching a card to another kind', () => {
  const text = 'Dentist tomorrow at 9am';
  it('reads the same words as each kind', () => {
    expect(as(understandAs(text, 'task', ctx), 'task').draft).toMatchObject({ title: 'Dentist', dueAt: at(2026, 12, 4, 9) });
    expect(as(understandAs(text, 'reminder', ctx), 'reminder').draft).toMatchObject({ title: 'Dentist', at: at(2026, 12, 4, 9) });
    expect(as(understandAs(text, 'list', ctx), 'list').draft.items).toEqual([{ name: 'Dentist', quantity: null }]);
    expect(as(understandAs(text, 'note', ctx), 'note').draft.title).toBe('Dentist tomorrow at 9am');
  });
  it('drops the command words', () => {
    expect(as(understandAs('Remind me to call the plumber at 5pm', 'task', ctx), 'task').draft).toMatchObject({ title: 'Call the plumber', dueAt: at(2026, 12, 3, 17) });
    expect(as(understandAs('add a task to clean the garage on Saturday', 'event', ctx), 'event').draft).toMatchObject({ title: 'Clean the garage', start: at(2026, 12, 5) });
    expect(as(understandAs('Remind me every day at 8 to take my pills', 'task', ctx), 'task').draft).toMatchObject({ title: 'Take my pills', recurrence: 'daily' });
  });
});

describe('follow-ups', () => {
  it('offers a reminder an hour before, in words it reads back exactly', () => {
    const f = reminderFollowUp('Dentist', at(2026, 12, 8, 16), false, NOW)!;
    expect(f[0]!.text).toBe('Remind me about Dentist on 8 December at 3 pm');
    expect(as(u(f[0]!.text), 'reminder').draft).toMatchObject({ title: 'Dentist', at: at(2026, 12, 8, 15) });
  });
  it('offers the evening before for an all-day event, with the year when needed', () => {
    const f = reminderFollowUp('Flight', at(2027, 1, 15), true, NOW)!;
    expect(f[0]!.label).toBe('Remind me the evening before');
    expect(as(u(f[0]!.text), 'reminder').draft.at).toEqual(at(2027, 1, 14, 18));
    expect(sayWhen(at(2027, 1, 14, 18), NOW)).toBe('on 14 January 2027 at 6 pm');
  });
  it('offers nothing when that time has passed', () => {
    expect(reminderFollowUp('Now', at(2026, 12, 3, 10, 30), false, NOW)).toBeUndefined();
  });
  it('fits the starting ideas to the time of day', () => {
    expect(startSuggestions(NOW)[0]).toBe("What's on today?");
    expect(startSuggestions(at(2026, 12, 3, 20))[0]).toBe("What's on tomorrow?");
    for (const s of [...startSuggestions(NOW), ...startSuggestions(at(2026, 12, 3, 20))]) expect(u(s).type).not.toBe('unclear');
  });
});
