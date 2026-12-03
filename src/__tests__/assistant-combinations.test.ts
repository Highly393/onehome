import { understand, type Context } from '@/features/assistant/understand';
import { parseWhen } from '@/features/assistant/when';

/**
 * Thousands of combinations of title × day × time × word order. Every one must
 * give exactly the expected date and time and a clean title, or it fails.
 */

const NOW = new Date(2026, 11, 3, 10, 0); // Thursday 3 Dec 2026, 10:00
const ctx: Context = { now: NOW, selfId: 'sara', members: [{ id: 'sara', name: 'Sara' }, { id: 'omar', name: 'Omar' }], lists: [] };

const TITLES = ['Dentist', 'Football practice', 'Meeting with the accountant', 'Piano lesson', 'Parents evening', 'Call with the bank', 'Swimming', 'Haircut', 'Eid prayers', 'Vet appointment'];

const DAYS: [string, [number, number, number]][] = [
  ['today', [2026, 12, 3]],
  ['tomorrow', [2026, 12, 4]],
  ['on friday', [2026, 12, 4]],
  ['saturday', [2026, 12, 5]],
  ['this sunday', [2026, 12, 6]],
  ['on monday', [2026, 12, 7]],
  ['next tuesday', [2026, 12, 8]],
  ['next friday', [2026, 12, 11]],
  ['in 3 days', [2026, 12, 6]],
  ['on 15 december', [2026, 12, 15]],
  ['on december 20th', [2026, 12, 20]],
  ['on the 28th', [2026, 12, 28]],
  ['on 2 january', [2027, 1, 2]],
  ['on 10/01/2027', [2027, 1, 10]],
  ['day after tomorrow', [2026, 12, 5]],
];

const TIMES: [string, [number, number]][] = [
  ['at 4pm', [16, 0]],
  ['at 4:30 pm', [16, 30]],
  ['at 9am', [9, 0]],
  ['at 11.15am', [11, 15]],
  ['at 18:45', [18, 45]],
  ['at noon', [12, 0]],
  ['at half past 2 pm', [14, 30]],
  ['at quarter to 8 am', [7, 45]],
  ['at 7 in the evening', [19, 0]],
  ['at 12:30pm', [12, 30]],
];

const cases: [string, string, Date][] = [];
for (const title of TITLES) {
  for (const [day, [y, m, d]] of DAYS) {
    for (const [time, [h, min]] of TIMES) {
      const expected = new Date(y, m - 1, d, h, min);
      cases.push([`${title} ${day} ${time}`, title, expected]);
      cases.push([`${title} ${time} ${day}`, title, expected]);
      cases.push([`Schedule ${title.toLowerCase()} ${day} ${time}`, title, expected]);
    }
  }
}

describe(`${cases.length} event phrasings`, () => {
  it('all read exactly', () => {
    const failures: string[] = [];
    for (const [text, title, expected] of cases) {
      const i = understand(text, ctx);
      if (i.type !== 'event') {
        failures.push(`${text} → ${i.type}`);
        continue;
      }
      if (i.errors.length) failures.push(`${text} → errors ${i.errors.join('; ')}`);
      if (i.draft.start?.getTime() !== expected.getTime()) failures.push(`${text} → ${i.draft.start?.toString()} (wanted ${expected.toString()})`);
      if (i.draft.title.toLowerCase() !== title.toLowerCase()) failures.push(`${text} → title “${i.draft.title}”`);
      if (i.draft.end && i.draft.start && i.draft.end <= i.draft.start) failures.push(`${text} → end before start`);
    }
    expect(failures.slice(0, 20)).toEqual([]);
  });
});

describe('every hour of the day, with and without am/pm', () => {
  it('reads each clock time the same way it is written', () => {
    const failures: string[] = [];
    for (let h = 0; h < 24; h++) {
      for (const min of [0, 5, 30, 59]) {
        const h12 = h % 12 === 0 ? 12 : h % 12;
        const mer = h < 12 ? 'am' : 'pm';
        const mm = String(min).padStart(2, '0');
        for (const text of [`tomorrow at ${h12}:${mm}${mer}`, `tomorrow at ${h12}:${mm} ${mer.toUpperCase()}`, `tomorrow at ${String(h).padStart(2, '0')}:${mm}`]) {
          const r = parseWhen(text, NOW);
          const want = new Date(2026, 11, 4, h, min);
          if (r.start?.getTime() !== want.getTime()) failures.push(`${text} → ${r.start?.toString()}`);
          if (r.errors.length) failures.push(`${text} → ${r.errors.join('; ')}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('every day of the year', () => {
  it('reads "<day> <month>" and "<month> <day>" for every real date, and refuses the rest', () => {
    const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
    const failures: string[] = [];
    for (let m = 0; m < 12; m++) {
      for (let d = 1; d <= 31; d++) {
        const real = new Date(2027, m, d).getMonth() === m;
        for (const text of [`${d} ${MONTHS[m]} 2027`, `${MONTHS[m]} ${d}, 2027`, `${MONTHS[m]!.slice(0, 3)} ${d} 2027`]) {
          const r = parseWhen(text, NOW);
          if (real && r.start?.getTime() !== new Date(2027, m, d).getTime()) failures.push(`${text} → ${r.start?.toString()} ${r.errors}`);
          if (!real && (r.start || !r.errors.length)) failures.push(`${text} should be refused`);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('never crashes', () => {
  it('handles odd input without throwing', () => {
    const weird = ['', ' ', '???', '!!!', 'at', 'at at at', 'tomorrow tomorrow', '99:99', '0', 'remind', 'remind me', 'add', 'add to', 'move', 'move to', 'cancel', 'mark done', '😀 party tomorrow 🎉', 'عيد الفطر tomorrow at 9am', 'दिवाली on 1 November', 'a'.repeat(2000), 'every', 'until', 'for 3 hours', 'between and', '31/31/31', '2027-13-45', 'the 0th', 'the 32nd', 'in 0 days', 'in -3 days', 'at 25pm', 'from 9 to', 'Dentist at at 4pm'];
    for (const w of weird) {
      expect(() => understand(w, ctx)).not.toThrow();
    }
    expect(understand('2027-13-45', ctx).errors.length).toBeGreaterThan(0);
    expect(understand('party on the 32nd', ctx).errors.length).toBeGreaterThan(0);
  });

  it('keeps non-English titles', () => {
    const i = understand('دعوة عشاء tomorrow at 8pm', ctx);
    expect(i.type).toBe('event');
    if (i.type === 'event') expect(i.draft.title).toBe('دعوة عشاء');
  });
});
