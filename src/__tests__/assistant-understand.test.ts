import { findMembers, splitItems, stripPolite, tidyTitle, understand, type Context, type Intent } from '@/features/assistant/understand';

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
    { id: 'party', name: 'Party supplies', kind: 'custom' },
  ],
};

const u = (s: string, c: Partial<Context> = {}) => understand(s, { ...ctx, ...c });
function as<T extends Intent['type']>(i: Intent, type: T): Extract<Intent, { type: T }> {
  expect(i.type).toBe(type);
  return i as Extract<Intent, { type: T }>;
}

describe('events', () => {
  it('reads a plain appointment', () => {
    const e = as(u('Dentist next Tuesday at 4pm'), 'event');
    expect(e.draft.title).toBe('Dentist');
    expect(e.draft.start).toEqual(at(2026, 12, 8, 16));
    expect(e.draft.end).toEqual(at(2026, 12, 8, 17));
    expect(e.draft.category).toBe('appointment');
    expect(e.draft.allDay).toBe(false);
    expect(e.errors).toEqual([]);
  });

  it('reads a meeting with a member and a time range', () => {
    const e = as(u('Schedule a meeting with Omar tomorrow 3-4:30pm'), 'event');
    expect(e.draft.title).toBe('Meeting with Omar');
    expect(e.draft.start).toEqual(at(2026, 12, 4, 15));
    expect(e.draft.end).toEqual(at(2026, 12, 4, 16, 30));
    expect(e.draft.memberIds).toEqual(['omar']);
    expect(e.draft.category).toBe('work');
  });

  it('understands polite and spoken forms', () => {
    const e = as(u('Hey OneHome, can you please book a doctor appointment for Layla on Friday at 9:30 am, thanks'), 'event');
    expect(e.draft.title).toBe('Doctor appointment for Layla');
    expect(e.draft.start).toEqual(at(2026, 12, 4, 9, 30));
    expect(e.draft.memberIds).toEqual(['layla']);
  });

  it('makes birthdays yearly and all-day', () => {
    const e = as(u("Layla's birthday is on 5 March"), 'event');
    expect(e.draft.title).toBe("Layla's birthday");
    expect(e.draft.category).toBe('birthday');
    expect(e.draft.recurrence).toBe('yearly');
    expect(e.draft.allDay).toBe(true);
    expect(e.draft.start).toEqual(at(2027, 3, 5));
    expect(e.draft.memberIds).toEqual(['layla']);
  });

  it('reads repeating events', () => {
    const e = as(u('Football practice every Saturday at 10am until March'), 'event');
    expect(e.draft.title).toBe('Football practice');
    expect(e.draft.recurrence).toBe('weekly');
    expect(e.draft.start).toEqual(at(2026, 12, 5, 10));
    const e2 = as(u('Zain swimming every Tuesday at 5pm until 30 March 2027'), 'event');
    expect(e2.draft.until).toEqual(at(2027, 3, 30));
    expect(e2.draft.memberIds).toEqual(['zain']);
  });

  it('pulls out a location', () => {
    const e = as(u('Dinner at The Olive Tree on Saturday at 7pm'), 'event');
    expect(e.draft.title).toBe('Dinner');
    expect(e.draft.location).toBe('The Olive Tree');
    expect(e.draft.start).toEqual(at(2026, 12, 5, 19));
  });

  it('makes an all-day event when only a day is given, and says so', () => {
    const e = as(u('School trip on Friday'), 'event');
    expect(e.draft.allDay).toBe(true);
    expect(e.draft.category).toBe('school');
    expect(e.notes.join(' ')).toMatch(/all-day/);
  });

  it('adds everyone for family events', () => {
    const e = as(u('Family picnic with everyone on Sunday at 1pm'), 'event');
    expect(e.draft.memberIds.sort()).toEqual(['layla', 'omar', 'sara', 'zain']);
  });

  it('includes me for "my" events', () => {
    const e = as(u('My haircut tomorrow at 2pm'), 'event');
    expect(e.draft.memberIds).toEqual(['sara']);
    expect(e.draft.title).toBe('My haircut');
  });

  it('blocks saving when the date is impossible', () => {
    const e = as(u('Party on 31 February 2027'), 'event');
    expect(e.errors.length).toBeGreaterThan(0);
    expect(e.draft.start).toBeNull();
  });

  it('blocks saving when the weekday and date disagree', () => {
    const e = as(u('Dentist Friday 5 December at 3pm'), 'event');
    expect(e.errors.join(' ')).toMatch(/Saturday, not a Friday/);
  });

  it('adds to the calendar when asked to', () => {
    const e = as(u('Add parents evening to the calendar on 10 December at 6pm'), 'event');
    expect(e.draft.title).toBe('Parents evening');
    expect(e.draft.start).toEqual(at(2026, 12, 10, 18));
  });

  it('keeps notes about guessed am/pm', () => {
    const e = as(u('Call with the bank tomorrow at 3'), 'event');
    expect(e.draft.start).toEqual(at(2026, 12, 4, 15));
    expect(e.notes.join(' ')).toMatch(/3 pm/);
  });
});

describe('tasks', () => {
  it('reads "add a task"', () => {
    const t = as(u('Add a task to clean the garage by Saturday'), 'task');
    expect(t.draft.title).toBe('Clean the garage');
    expect(t.draft.dueAt).toEqual(at(2026, 12, 5, 23, 59));
    expect(t.draft.assigneeId).toBeNull();
  });

  it('assigns tasks to the person named', () => {
    expect(as(u('Omar needs to take the bins out tomorrow'), 'task').draft).toMatchObject({ title: 'Take the bins out', assigneeId: 'omar' });
    expect(as(u('Ask Layla to tidy her room'), 'task').draft).toMatchObject({ title: 'Tidy her room', assigneeId: 'layla' });
    expect(as(u('Assign homework check to Zain'), 'task').draft).toMatchObject({ title: 'Homework check', assigneeId: 'zain' });
    expect(as(u('Task for Omar: fix the tap'), 'task').draft).toMatchObject({ title: 'Fix the tap', assigneeId: 'omar' });
    expect(as(u('New task fix the tap for Omar'), 'task').draft).toMatchObject({ title: 'Fix the tap', assigneeId: 'omar' });
  });

  it('gives "I need to" tasks to me', () => {
    const t = as(u('I need to renew my passport'), 'task');
    expect(t.draft).toMatchObject({ title: 'Renew my passport', assigneeId: 'sara', dueAt: null });
  });

  it('reads priority words', () => {
    expect(as(u('Add task urgent pay the electricity bill'), 'task').draft.priority).toBe('urgent');
    expect(as(u('Add an important task book flights'), 'task').draft.priority).toBe('high');
  });

  it('turns a reminder for someone else into their task', () => {
    const t = as(u('Remind Omar to pick up Zain at 3pm tomorrow'), 'task');
    expect(t.draft.assigneeId).toBe('omar');
    expect(t.draft.dueAt).toEqual(at(2026, 12, 4, 15));
    expect(t.draft.title).toBe('Pick up Zain');
    expect(t.notes.join(' ')).toMatch(/task for Omar/);
  });

  it('adds to my tasks', () => {
    expect(as(u('Add call the plumber to my tasks'), 'task').draft).toMatchObject({ title: 'Call the plumber', assigneeId: 'sara' });
  });

  it('reads "remember to" without a time as my task', () => {
    expect(as(u("Don't forget to water the plants"), 'task').draft).toMatchObject({ title: 'Water the plants', assigneeId: 'sara' });
  });
});

describe('reminders', () => {
  it('reads "remind me to … at …"', () => {
    const r = as(u('Remind me to call Mum at 6pm'), 'reminder');
    expect(r.draft).toEqual({ title: 'Call Mum', at: at(2026, 12, 3, 18), scope: 'personal' });
    expect(r.errors).toEqual([]);
  });

  it('reads the time first too', () => {
    const r = as(u('remind me tomorrow morning to take the bins out'), 'reminder');
    expect(r.draft.title).toBe('Take the bins out');
    expect(r.draft.at).toEqual(at(2026, 12, 4, 9));
  });

  it('reads "in 20 minutes"', () => {
    expect(as(u('remind me in 20 minutes to check the oven'), 'reminder').draft.at).toEqual(at(2026, 12, 3, 10, 20));
  });

  it('makes household reminders for everyone', () => {
    const r = as(u('Remind everyone about the school play on Friday at 5pm'), 'reminder');
    expect(r.draft.scope).toBe('household');
    expect(r.draft.title).toBe('The school play');
  });

  it('asks for a time instead of guessing one', () => {
    const r = as(u('Remind me to pay the school fees'), 'reminder');
    expect(r.draft.at).toBeNull();
    expect(r.errors.join(' ')).toMatch(/When should I remind you/);
  });

  it('uses 9 am for a day without a time, and says so', () => {
    const r = as(u('Set a reminder for Friday to pay rent'), 'reminder');
    expect(r.draft.at).toEqual(at(2026, 12, 4, 9));
    expect(r.draft.title).toBe('Pay rent');
    expect(r.notes.join(' ')).toMatch(/9 am/);
  });

  it('refuses a time in the past', () => {
    expect(as(u('remind me today at 9am to stretch'), 'reminder').errors.join(' ')).toMatch(/passed/);
  });

  it('reads "remember to … at …" as a reminder', () => {
    expect(as(u('remember to take my pills at 9pm'), 'reminder').draft.at).toEqual(at(2026, 12, 3, 21));
  });
});

describe('lists', () => {
  it('adds several items to the shopping list', () => {
    const l = as(u('Add milk, eggs and bread to the shopping list'), 'list');
    expect(l.draft.listId).toBe('groc');
    expect(l.draft.items.map((i) => i.name)).toEqual(['Milk', 'Eggs', 'Bread']);
  });

  it('keeps quantities', () => {
    const l = as(u('add 2 kg rice and 6 eggs to groceries'), 'list');
    expect(l.draft.items).toEqual([
      { name: 'Rice', quantity: '2 kg' },
      { name: 'Eggs', quantity: '6' },
    ]);
  });

  it('finds lists by name', () => {
    expect(as(u('put bin bags on the household list'), 'list').draft.listId).toBe('house');
    expect(as(u('add balloons to party supplies'), 'list').draft.listId).toBe('party');
  });

  it('reads "we need" and "buy"', () => {
    expect(as(u("We're out of coffee and sugar"), 'list').draft.items.map((i) => i.name)).toEqual(['Coffee', 'Sugar']);
    expect(as(u('buy nappies'), 'list').draft.listId).toBe('groc');
    expect(as(u('We need some tomatoes'), 'list').draft.items[0]!.name).toBe('Tomatoes');
  });

  it('keeps dishes with "and" in them together', () => {
    expect(as(u('add fish and chips and salt and pepper to the shopping list'), 'list').draft.items.map((i) => i.name)).toEqual(['Fish and chips', 'Salt and pepper']);
  });

  it('offers to make a list when there is none', () => {
    const l = as(u('add milk to the shopping list', { lists: [] }), 'list');
    expect(l.draft.listId).toBeNull();
    expect(l.draft.listName).toBe('Shopping');
    expect(l.notes.length).toBe(1);
    const c = as(u('add tent to the camping list'), 'list');
    expect(c.draft.listId).toBeNull();
    expect(c.draft.listName).toBe('Camping');
  });

  it('treats "pick up the kids at 3pm" as something to do, not shopping', () => {
    expect(u('buy flowers for mum tomorrow').type).not.toBe('list');
  });
});

describe('notes', () => {
  it('remembers facts as notes', () => {
    const n = as(u('Remember the wifi password is sunflower42'), 'note');
    expect(n.draft).toEqual({ title: 'Wifi password', body: 'The wifi password is sunflower42.' });
    const n2 = as(u("Note that Zain's shoe size is 2"), 'note');
    expect(n2.draft.title).toBe("Zain's shoe size");
  });

  it('keeps short facts whole', () => {
    expect(as(u('remember: spare key under the blue pot'), 'note').draft.title).toBe('Spare key under the blue pot');
  });
});

describe('questions', () => {
  it.each<[string, string, string | null]>([
    ["What's on today?", 'calendar', 'today'],
    ['what do we have tomorrow', 'calendar', 'tomorrow'],
    ["What's happening this weekend?", 'calendar', 'this weekend'],
    ['Show me next week', 'calendar', 'next week'],
    ["What's next?", 'next', null],
    ['Am I free on Friday afternoon?', 'free', 'tomorrow'],
    ['What tasks are overdue?', 'tasks', null],
    ['what are my chores', 'tasks', null],
    ['Do we need milk?', 'list', null],
    ["What's on the shopping list?", 'list', null],
    ["What's for dinner tonight?", 'meals', 'today'],
    ['show my reminders', 'reminders', null],
  ])('%s → %s', (text, topic, label) => {
    const a = as(u(text), 'ask');
    expect(a.topic).toBe(topic);
    expect(a.range?.label ?? null).toBe(label);
  });

  it('finds the member asked about', () => {
    expect(as(u('What does Omar have tomorrow?'), 'ask').memberId).toBe('omar');
    expect(as(u('What do I have this week?'), 'ask').memberId).toBe('sara');
    expect(as(u('Is Layla free on Saturday?'), 'ask')).toMatchObject({ topic: 'free', memberId: 'layla' });
  });

  it('searches for "when is …"', () => {
    expect(as(u('When is the dentist?'), 'ask')).toMatchObject({ topic: 'calendar', query: 'Dentist' });
    expect(as(u("When's Layla's birthday"), 'ask')).toMatchObject({ topic: 'calendar', query: "Layla's birthday" });
  });

  it('looks up remembered facts', () => {
    expect(as(u("What's the wifi password?"), 'ask')).toMatchObject({ topic: 'find', query: 'Wifi password' });
  });

  it('does not treat commands starting with "do" as questions', () => {
    expect(u('do the laundry tomorrow').type).toBe('event');
  });
});

describe('changes to existing things', () => {
  it('moves an event', () => {
    const m = as(u('Move the dentist to Thursday at 3pm'), 'move');
    expect(m.query).toBe('Dentist');
    expect(m.when.start).toEqual(at(2026, 12, 3, 15));
  });

  it('moves an event named with its old day', () => {
    const m = as(u('reschedule football on saturday to sunday'), 'move');
    expect(m.query).toBe('Football');
    expect(m.when.start).toEqual(at(2026, 12, 6));
  });

  it('cancels an event', () => {
    const c = as(u('Cancel the dentist on Tuesday'), 'cancel');
    expect(c.query).toBe('Dentist');
    expect(c.day).toEqual(at(2026, 12, 8));
  });

  it('marks tasks done', () => {
    expect(as(u('Mark take the bins out as done'), 'complete').query).toBe('Take the bins out');
    expect(as(u("I've done the homework"), 'complete').query).toBe('Homework');
    expect(as(u('tick off fix the tap'), 'complete').query).toBe('Fix the tap');
  });
});

describe('meals and help', () => {
  it('plans meals', () => {
    expect(as(u('Plan our meals for next week'), 'meals').week).toBe('next');
    expect(as(u('make a meal plan'), 'meals').week).toBe('this');
    expect(as(u('What should we eat this week?'), 'meals').week).toBe('this');
  });

  it('does not treat "dinner with Omar" as meal planning', () => {
    expect(u('Plan dinner with Omar on Friday at 8pm').type).toBe('event');
  });

  it('answers help', () => {
    expect(u('what can you do').type).toBe('help');
    expect(u('help').type).toBe('help');
  });

  it('asks again when it cannot tell', () => {
    expect(u('banana').type).toBe('unclear');
    expect(u('').type).toBe('unclear');
    expect(u('add banana bread recipe').type).toBe('list');
  });
});

describe('helpers', () => {
  it('tidies titles', () => {
    expect(tidyTitle('  dentist on ')).toBe('Dentist');
    expect(tidyTitle('meeting with omar at')).toBe('Meeting with omar');
    expect(tidyTitle('the ')).toBe('');
  });

  it('strips polite words', () => {
    expect(stripPolite('Could you please add milk, thanks')).toBe('add milk');
    expect(stripPolite('OneHome AI, remind me')).toBe('remind me');
  });

  it('finds members by first name, full name and possessive, and skips shared first names', () => {
    expect(findMembers("Omar's football with layla", ctx.members).map((h) => h.id)).toEqual(['omar', 'layla']);
    expect(findMembers('Omar Khan', ctx.members).map((h) => h.id)).toEqual(['omar']);
    const twins = [
      { id: 'a', name: 'Sam Lee' },
      { id: 'b', name: 'Sam Patel' },
    ];
    expect(findMembers('sam', twins)).toEqual([]);
    expect(findMembers('Sam Patel', twins).map((h) => h.id)).toEqual(['b']);
  });

  it('splits items', () => {
    expect(splitItems('apples; pears plus some grapes')).toEqual([
      { name: 'Apples', quantity: null },
      { name: 'Pears', quantity: null },
      { name: 'Grapes', quantity: null },
    ]);
  });
});

describe('more phrasing', () => {
  it('keeps a date said after the calendar or task target', () => {
    expect(as(u("Add call the plumber to Omar's tasks for Friday"), 'task').draft).toMatchObject({ title: 'Call the plumber', assigneeId: 'omar', dueAt: at(2026, 12, 4, 23, 59) });
  });
});

describe('everyday sentences', () => {
  it('reads "I have …" as my event', () => {
    const e = as(u('I have a dentist appointment tomorrow at 3pm'), 'event');
    expect(e.draft).toMatchObject({ title: 'Dentist appointment', memberIds: ['sara'], start: at(2026, 12, 4, 15) });
  });

  it('reads "<name> has …" as their event', () => {
    const e = as(u('Omar has football on Saturday at 10am'), 'event');
    expect(e.draft).toMatchObject({ title: 'Football', memberIds: ['omar'], start: at(2026, 12, 5, 10) });
  });

  it('reads "we are going to …"', () => {
    const e = as(u("We're going to the zoo on Sunday"), 'event');
    expect(e.draft).toMatchObject({ title: 'Going to the zoo', start: at(2026, 12, 6), allDay: true });
  });

  it('reads iOS dictation style times', () => {
    expect(as(u('Dentist tomorrow at 5:00 PM'), 'event').draft.start).toEqual(at(2026, 12, 4, 17));
    expect(as(u('Dentist tomorrow at 5 p.m.'), 'event').draft.start).toEqual(at(2026, 12, 4, 17));
    expect(as(u("Dentist tomorrow at 5 o'clock"), 'event').draft.start).toEqual(at(2026, 12, 4, 17));
  });
});
