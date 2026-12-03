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
  matchScore,
  type AnswerEvent,
  type AnswerTask,
} from '@/features/assistant/answer';
import { parseWhen } from '@/features/assistant/when';

const NOW = new Date(2026, 11, 3, 10, 0); // Thu 3 Dec 2026, 10:00
const at = (m: number, d: number, h = 0, min = 0, y = 2026) => new Date(y, m - 1, d, h, min);
const iso = (d: Date) => d.toISOString();

let n = 0;
const ev = (title: string, start: Date, end: Date, over: Partial<AnswerEvent> = {}): AnswerEvent => ({
  id: `e${++n}`,
  title,
  starts_at: iso(start),
  ends_at: iso(end),
  all_day: false,
  location: null,
  recurrence: 'none',
  recurrence_until: null,
  memberIds: [],
  ...over,
});

const events: AnswerEvent[] = [
  ev('Dentist', at(12, 8, 16), at(12, 8, 17), { memberIds: ['sara'] }),
  ev('Football', at(12, 5, 10), at(12, 5, 11), { recurrence: 'weekly', memberIds: ['zain'] }),
  ev('Meeting with Omar', at(12, 3, 14), at(12, 3, 15), { memberIds: ['omar', 'sara'] }),
  ev('School play', at(12, 4), at(12, 4, 23, 59), { all_day: true }),
  ev("Layla's birthday", at(3, 5, 0, 0, 2027), at(3, 5, 23, 59, 2027), { all_day: true, recurrence: 'yearly', memberIds: ['layla'] }),
];
const range = (s: string) => parseWhen(s, NOW).range;

describe('matching', () => {
  it('scores word overlap and ignores filler words', () => {
    expect(matchScore('the dentist', 'Dentist')).toBe(1);
    expect(matchScore('dentist appointment', 'Dentist')).toBe(1); // "appointment" is filler
    expect(matchScore("layla's birthday", "Layla's birthday")).toBe(1);
    expect(matchScore('football', 'Football practice')).toBe(1);
    expect(matchScore('swimming', 'Football')).toBe(0);
    expect(matchScore('bins', 'Take the bins out')).toBe(1);
  });

  it('keeps ties so the person can choose', () => {
    const items = ['Dentist Sara', 'Dentist Zain', 'Doctor'];
    expect(bestMatches('dentist', items, (s) => s)).toEqual(['Dentist Sara', 'Dentist Zain']);
    expect(bestMatches('vet', items, (s) => s)).toEqual([]);
  });
});

describe('answerCalendar', () => {
  it("lists today's events", () => {
    const a = answerCalendar(events, range('today'), null, null, '', NOW);
    expect(a.text).toBe('The family has 1 thing on today.');
    expect(a.lines[0]).toMatchObject({ text: 'Meeting with Omar', detail: '2 pm–3 pm' });
  });

  it('lists a weekend including repeating events', () => {
    const a = answerCalendar(events, range('this weekend'), null, null, '', NOW);
    expect(a.lines.map((l) => l.text)).toEqual(['Football']);
  });

  it('filters by person and keeps family-wide events', () => {
    const a = answerCalendar(events, range('this week'), 'omar', 'Omar', '', NOW);
    expect(a.lines.map((l) => l.text)).toEqual(['Meeting with Omar', 'School play']);
    expect(a.text).toBe('Omar has 2 things on this week.');
  });

  it('says when nothing is on', () => {
    expect(answerCalendar([], range('tomorrow'), null, null, '', NOW).text).toBe('Nothing is planned for tomorrow.');
    expect(answerCalendar([], range('tomorrow'), 'sara', 'you', '', NOW).text).toBe('You have nothing on tomorrow.');
  });

  it('finds when something is', () => {
    const a = answerCalendar(events, null, null, null, 'dentist', NOW);
    expect(a.text).toBe('Dentist is on Tue 8 Dec, 4 pm–5 pm.');
    const b = answerCalendar(events, null, null, null, "Layla's birthday", NOW);
    expect(b.text).toBe("Layla's birthday is on Fri 5 Mar 2027, all day.");
    expect(answerCalendar(events, null, null, null, 'vet', NOW).text).toMatch(/couldn't find/);
  });

  it('defaults to the next 7 days', () => {
    expect(answerCalendar(events, null, null, null, '', NOW).text).toMatch(/next 7 days/);
  });
});

describe('answerNext', () => {
  it('names the next event and how soon', () => {
    expect(answerNext(events, null, NOW).text).toBe('Next up: Meeting with Omar, in about 4 hours.');
    expect(answerNext(events, 'zain', NOW).text).toMatch(/^Next up: School play/);
    expect(answerNext([], null, NOW).text).toMatch(/Nothing/);
  });
});

describe('answerFree', () => {
  it('finds gaps between events today from now', () => {
    const a = answerFree(events, range('today'), 'sara', 'you', NOW);
    expect(a.lines).toEqual([{ key: expect.any(String), text: 'Today', detail: '10 am–2 pm, 3 pm–9 pm' }]);
    expect(a.text).toMatch(/^You are free/);
  });

  it('reports a busy day', () => {
    const busy = [ev('Work', at(12, 4, 7), at(12, 4, 22))];
    const a = answerFree(busy, range('tomorrow'), null, null, NOW);
    expect(a.lines[0]!.detail).toBe('Busy 8 am–9 pm');
    expect(a.text).toMatch(/busy/);
  });

  it('treats overlapping events correctly', () => {
    const over = [ev('A', at(12, 4, 9), at(12, 4, 12)), ev('B', at(12, 4, 10), at(12, 4, 11)), ev('C', at(12, 4, 13), at(12, 4, 14))];
    expect(answerFree(over, range('tomorrow'), null, null, NOW).lines[0]!.detail).toBe('8 am–9 am, 12 pm–1 pm, 2 pm–9 pm');
  });
});

describe('answerTasks', () => {
  const tasks: AnswerTask[] = [
    { id: 't1', title: 'Bins', due_at: iso(at(12, 2, 18)), assignee_id: 'omar', status: 'open', priority: 'normal' },
    { id: 't2', title: 'Homework', due_at: iso(at(12, 4, 23, 59)), assignee_id: 'zain', status: 'open', priority: 'normal' },
    { id: 't3', title: 'Passport', due_at: null, assignee_id: 'sara', status: 'open', priority: 'normal' },
    { id: 't4', title: 'Done thing', due_at: null, assignee_id: 'sara', status: 'done', priority: 'normal' },
  ];
  it('lists open tasks with overdue first', () => {
    const a = answerTasks(tasks, null, null, null, false, NOW);
    expect(a.text).toBe('There are 3 open tasks, 1 overdue.');
    expect(a.lines.map((l) => l.text)).toEqual(['Bins', 'Homework', 'Passport']);
    expect(a.lines[0]!.detail).toBe('Overdue · was due yesterday, 6 pm');
    expect(a.lines[1]!.detail).toBe('Due tomorrow');
  });
  it('filters by person and overdue', () => {
    expect(answerTasks(tasks, 'sara', 'you', null, false, NOW).text).toBe('You have 1 open task.');
    expect(answerTasks(tasks, null, null, null, true, NOW).text).toBe('There is 1 overdue task.');
    expect(answerTasks(tasks, 'layla', 'Layla', null, false, NOW).text).toBe('Layla has no open tasks.');
  });
});

describe('other answers', () => {
  it('lists upcoming reminders', () => {
    const a = answerReminders(
      [
        { id: 'r1', title: 'Call Mum', remind_at: iso(at(12, 3, 18)), is_done: false, created_by: 'sara' },
        { id: 'r2', title: 'Old', remind_at: iso(at(12, 1, 18)), is_done: false, created_by: 'sara' },
      ],
      'sara',
      NOW,
    );
    expect(a.text).toBe('1 upcoming reminder.');
    expect(a.lines[0]!.detail).toBe('Today, 6 pm');
  });

  it('answers list questions', () => {
    const items = [
      { id: 'i1', name: 'Milk', quantity: '2', is_done: false },
      { id: 'i2', name: 'Eggs', quantity: null, is_done: true },
    ];
    expect(answerList('Groceries', 'g', items, '').text).toBe('1 item on the Groceries list.');
    expect(answerList('Groceries', 'g', items, 'milk').text).toBe('Yes, milk is on the Groceries list.');
    expect(answerList('Groceries', 'g', items, 'eggs').text).toBe("Eggs isn't on the Groceries list.");
  });

  it('answers meal questions', () => {
    expect(answerMeals([], range('tonight'), NOW).text).toMatch(/No meals are planned for today/);
    const a = answerMeals([{ day: '2026-12-03', slot: 'dinner', name: 'Dal tadka' }, { day: '2026-12-03', slot: 'lunch', name: 'Hummus wrap' }], range('today'), NOW);
    expect(a.lines.map((l) => `${l.detail}: ${l.text}`)).toEqual(['Lunch: Hummus wrap', 'Dinner: Dal tadka']);
  });

  it('finds remembered notes first', () => {
    const notes = [{ id: 'n1', title: 'Wifi password', body: 'The wifi password is sunflower42.', kind: 'note' }];
    expect(answerFind('wifi password', notes, events, [], NOW).text).toBe('The wifi password is sunflower42.');
    expect(answerFind('dentist', notes, events, [], NOW).text).toMatch(/Dentist is on/);
    expect(answerFind('gas meter', notes, events, [], NOW).text).toMatch(/couldn't find/);
  });
});
