import { buildDigest, digestText, type DigestInput } from '@/features/digest/digest';

const now = new Date(2026, 11, 1, 9, 0); // Tuesday 9am
const at = (h: number, m = 0, d = 1) => new Date(2026, 11, d, h, m);
const fmt = (d: Date) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
const base: DigestInput = { now, events: [], openTasks: [], meals: [], toBuy: 0, unreadAnnouncements: 0, formatTime: fmt };

describe('buildDigest', () => {
  it('describes a quiet day kindly', () => {
    const d = buildDigest(base);
    expect(d.headline).toMatch(/^A quiet .*Nothing booked\.$/);
    expect(d.lines[0]!.icon).toBe('leaf');
    expect(d.lines.find((l) => l.icon === 'restaurant')!.text).toBe('No dinner planned yet.');
  });

  it('summarises plans, who has tasks, overdue items and dinner', () => {
    const d = buildDigest({
      ...base,
      events: [
        { title: 'Swimming', start: at(16), end: at(17), allDay: false, category: 'school', people: [] },
        { title: 'Dentist', start: at(10), end: at(11), allDay: false, category: 'appointment', people: [] },
        { title: 'Yesterday', start: at(10, 0, 0), end: at(11, 0, 0), allDay: false, category: 'general', people: [] },
      ],
      openTasks: [
        { title: 'Bins', dueAt: at(19), assignee: 'Omar' },
        { title: 'Homework', dueAt: at(18), assignee: 'Adam' },
        { title: 'Dishes', dueAt: at(20), assignee: 'Omar' },
        { title: 'Call plumber', dueAt: at(12), assignee: null },
        { title: 'Renew car', dueAt: at(18, 0, 0), assignee: 'Sara' },
      ],
      meals: [{ slot: 'dinner', name: 'Dal tadka' }],
      toBuy: 6,
      unreadAnnouncements: 1,
      nextBirthday: { title: 'Layla’s birthday', when: 'In 4 days' },
    });
    expect(d.headline).toBe('A full Tuesday: 2 plans and 4 tasks.');
    const text = d.lines.map((l) => l.text);
    expect(text[0]).toBe('Dentist at 10:00, then Swimming at 16:00.');
    expect(text).toContain('4 tasks due today: 2 for Omar, 1 for Adam and 1 up for grabs.');
    expect(text).toContain('Overdue: Renew car.');
    expect(text).toContain('Dinner tonight: Dal tadka.');
    expect(text).toContain('6 things on the shopping list.');
    expect(text).toContain('1 new announcement to read.');
    expect(text).toContain('Layla’s birthday: in 4 days.');
  });

  it('names the one person with a task', () => {
    const d = buildDigest({ ...base, openTasks: [{ title: 'Tidy your room', dueAt: at(19), assignee: 'Adam' }] });
    expect(d.lines.map((l) => l.text)).toContain('Adam has one task today: Tidy your room.');
  });

  it('caps long days and shares as plain text', () => {
    const events = Array.from({ length: 5 }, (_, k) => ({ title: `E${k}`, start: at(10 + k), end: at(11 + k), allDay: false, category: 'general', people: [] }));
    const d = buildDigest({ ...base, events });
    expect(d.lines[0]!.text).toContain('plus 2 more');
    expect(digestText(d, 'The Rahmans').split('\n')[0]).toBe('The Rahmans: A busy Tuesday: 5 plans.');
  });
});
