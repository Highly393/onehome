import { parseWhen, shortDate, shortTime } from '@/features/assistant/when';

// Thursday 3 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 3, 10, 0);
const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const w = (s: string, opts = {}) => parseWhen(s, NOW, opts);

describe('parseWhen: days', () => {
  it.each([
    ['today', at(2026, 12, 3)],
    ['tomorrow', at(2026, 12, 4)],
    ['tmrw', at(2026, 12, 4)],
    ['tomorow', at(2026, 12, 4)],
    ['day after tomorrow', at(2026, 12, 5)],
    ['the day after tomorrow', at(2026, 12, 5)],
    ['yesterday', at(2026, 12, 2)],
    ['in 3 days', at(2026, 12, 6)],
    ['in two weeks', at(2026, 12, 17)],
    ['in a week', at(2026, 12, 10)],
    ['3 days from now', at(2026, 12, 6)],
    ['in a month', at(2027, 1, 3)],
    ['5 December', at(2026, 12, 5)],
    ['5th of december', at(2026, 12, 5)],
    ['the 5th of Dec', at(2026, 12, 5)],
    ['December 5', at(2026, 12, 5)],
    ['Dec 5th, 2027', at(2027, 12, 5)],
    ['on 24 dec', at(2026, 12, 24)],
    ['2027-01-15', at(2027, 1, 15)],
    ['15/1/2027', at(2027, 1, 15)],
    ['15/01/27', at(2027, 1, 15)],
    ['the 20th', at(2026, 12, 20)],
    ['on the 3rd', at(2026, 12, 3)],
    ['end of the month', at(2026, 12, 31)],
    ['end of the week', at(2026, 12, 6)],
    ['this weekend', at(2026, 12, 5)],
    ['next weekend', at(2026, 12, 12)],
  ])('%s', (text, expected) => {
    const r = w(text);
    expect(r.errors).toEqual([]);
    expect(r.start).toEqual(expected);
    expect(r.allDay).toBe(true);
    expect(r.hasDate).toBe(true);
    expect(r.hasTime).toBe(false);
  });

  it('reads weekdays as the next one, today included', () => {
    expect(w('friday').start).toEqual(at(2026, 12, 4));
    expect(w('on Monday').start).toEqual(at(2026, 12, 7));
    expect(w('thursday').start).toEqual(at(2026, 12, 3));
    expect(w('this tuesday').start).toEqual(at(2026, 12, 8));
    expect(w('wed').start).toBeNull(); // "wed" alone is a word
    expect(w('on wed').start).toEqual(at(2026, 12, 9));
    expect(w('last friday').start).toEqual(at(2026, 11, 27));
  });

  it('reads "next <weekday>" as next week and says so when it differs from the soonest', () => {
    // Thursday 3 Dec: this week is Mon 30 Nov – Sun 6 Dec.
    expect(w('next tuesday').start).toEqual(at(2026, 12, 8));
    expect(w('next tuesday').notes).toEqual([]);
    const r = w('next friday');
    expect(r.start).toEqual(at(2026, 12, 11));
    expect(r.notes.join(' ')).toMatch(/Fri 11 Dec, not Fri 4 Dec/);
    // On Thursday, "next Monday" is both next week and the soonest Monday: no note needed.
    const mon = w('next monday');
    expect(mon.start).toEqual(at(2026, 12, 7));
    expect(mon.notes).toEqual([]);
  });

  it('rolls dates without a year into next year once they have passed, and says so', () => {
    const r = w('march 3');
    expect(r.start).toEqual(at(2027, 3, 3));
    expect(r.notes.join(' ')).toMatch(/2027/);
    const r2 = w('1 December');
    expect(r2.start).toEqual(at(2027, 12, 1));
  });

  it('rolls a passed day of the month into next month, and says so', () => {
    const r = w('the 1st');
    expect(r.start).toEqual(at(2027, 1, 1));
    expect(r.notes.length).toBe(1);
  });

  it('rejects dates that do not exist instead of rounding them', () => {
    expect(w('31 february 2027').errors[0]).toMatch(/no 31 February/);
    expect(w('31 February 2027').start).toBeNull();
    expect(w('30/2').errors.length).toBe(1);
    expect(w('31 april').errors.length).toBe(1);
  });

  it('accepts 29 February only in a leap year', () => {
    expect(w('29 feb 2028').start).toEqual(at(2028, 2, 29));
    expect(w('29 feb 2027').errors.length).toBe(1);
    expect(w('29 feb').start).toEqual(at(2028, 2, 29));
  });

  it('flags day/month order when both readings are possible', () => {
    const r = w('5/6');
    expect(r.start).toEqual(at(2027, 6, 5));
    expect(r.notes.join(' ')).toMatch(/5 June/);
    const us = w('5/6', { dayFirst: false });
    expect(us.start).toEqual(at(2027, 5, 6));
    expect(w('25/12').notes.filter((n) => n.includes('day/month'))).toEqual([]);
  });

  it('catches a weekday that does not match the date', () => {
    expect(w('friday 5 december').errors[0]).toMatch(/Saturday, not a Friday/);
    expect(w('saturday 5 december').errors).toEqual([]);
    expect(w('saturday 5 december').start).toEqual(at(2026, 12, 5));
  });

  it('reads next week and next month as their first day, with a note', () => {
    const r = w('next week');
    expect(r.start).toEqual(at(2026, 12, 7));
    expect(r.notes.length).toBe(1);
    expect(w('next month').start).toEqual(at(2027, 1, 1));
  });
});

describe('parseWhen: times', () => {
  it.each([
    ['tomorrow at 4pm', at(2026, 12, 4, 16)],
    ['tomorrow 4 pm', at(2026, 12, 4, 16)],
    ['tomorrow at 4:30pm', at(2026, 12, 4, 16, 30)],
    ['tomorrow 4.30 p.m.', at(2026, 12, 4, 16, 30)],
    ['tomorrow at 16:30', at(2026, 12, 4, 16, 30)],
    ['tomorrow at 07:30', at(2026, 12, 4, 7, 30)],
    ['tomorrow at noon', at(2026, 12, 4, 12)],
    ['tomorrow at midnight', at(2026, 12, 4, 0)],
    ['tomorrow 12am', at(2026, 12, 4, 0)],
    ['tomorrow 12pm', at(2026, 12, 4, 12)],
    ['friday half past 3pm', at(2026, 12, 4, 15, 30)],
    ['friday at quarter to 5 pm', at(2026, 12, 4, 16, 45)],
    ['friday quarter past four pm', at(2026, 12, 4, 16, 15)],
    ['tomorrow at four pm', at(2026, 12, 4, 16)],
    ['tomorrow @ 9am', at(2026, 12, 4, 9)],
  ])('%s', (text, expected) => {
    const r = w(text);
    expect(r.errors).toEqual([]);
    expect(r.start).toEqual(expected);
    expect(r.allDay).toBe(false);
    expect(r.hasTime).toBe(true);
  });

  it('says how a time without am/pm was read', () => {
    const r = w('tomorrow at 7');
    expect(r.start).toEqual(at(2026, 12, 4, 7));
    expect(r.notes).toContain('“7” read as 7 am.');
    const r2 = w('tomorrow at 3');
    expect(r2.start).toEqual(at(2026, 12, 4, 15));
    expect(r2.notes).toContain('“3” read as 3 pm.');
    expect(w('friday ten to 5pm').start).toEqual(at(2026, 12, 4, 16, 50));
    expect(w('friday at 4 o\'clock').start).toEqual(at(2026, 12, 4, 16));
    const r3 = w('saturday at 5:30');
    expect(r3.start).toEqual(at(2026, 12, 5, 17, 30));
  });

  it('uses evening and morning words to settle am/pm without a note', () => {
    expect(w('tonight at 8').start).toEqual(at(2026, 12, 3, 20));
    expect(w('tonight at 8').notes.filter((n) => n.includes('read as 8'))).toEqual([]);
    expect(w('tomorrow morning at 10').start).toEqual(at(2026, 12, 4, 10));
    expect(w('tomorrow evening at 7').start).toEqual(at(2026, 12, 4, 19));
  });

  it('gives a part of the day a time and says so', () => {
    const r = w('tomorrow morning');
    expect(r.start).toEqual(at(2026, 12, 4, 9));
    expect(r.notes.join(' ')).toMatch(/morning.*9 am/);
    expect(w('friday afternoon').start).toEqual(at(2026, 12, 4, 14));
    expect(w('tonight').start).toEqual(at(2026, 12, 3, 19));
  });

  it('moves a time that has already passed today to tomorrow, and says so', () => {
    const r = w('at 9am');
    expect(r.start).toEqual(at(2026, 12, 4, 9));
    expect(r.notes.join(' ')).toMatch(/passed/);
    expect(w('at 11am').start).toEqual(at(2026, 12, 3, 11));
  });

  it('keeps today when today is said, even if the time has passed', () => {
    expect(w('today at 9am').start).toEqual(at(2026, 12, 3, 9));
  });

  it('reads "in 20 minutes" and "in an hour" from now', () => {
    expect(w('in 20 minutes').start).toEqual(at(2026, 12, 3, 10, 20));
    expect(w('in an hour').start).toEqual(at(2026, 12, 3, 11));
    expect(w('in half an hour').start).toEqual(at(2026, 12, 3, 10, 30));
    expect(w('in 2 hours').hasTime).toBe(true);
  });

  it('rejects impossible times', () => {
    expect(w('tomorrow at 13pm').errors.length).toBe(1);
  });

  it('does not read quantities as times', () => {
    expect(w('3 eggs').start).toBeNull();
    expect(w('2 kg rice').start).toBeNull();
    expect(w('buy 12 apples').start).toBeNull();
  });
});

describe('parseWhen: ranges and durations', () => {
  it.each([
    ['tomorrow 3-4pm', at(2026, 12, 4, 15), at(2026, 12, 4, 16)],
    ['tomorrow from 3 to 5pm', at(2026, 12, 4, 15), at(2026, 12, 4, 17)],
    ['tomorrow 9am - 1pm', at(2026, 12, 4, 9), at(2026, 12, 4, 13)],
    ['tomorrow 11-1pm', at(2026, 12, 4, 11), at(2026, 12, 4, 13)],
    ['tomorrow 9am to 5', at(2026, 12, 4, 9), at(2026, 12, 4, 17)],
    ['tomorrow between 2:30 and 4pm', at(2026, 12, 4, 14, 30), at(2026, 12, 4, 16)],
    ['friday 10pm to 1am', at(2026, 12, 4, 22), at(2026, 12, 5, 1)],
    ['tomorrow at 3pm for 2 hours', at(2026, 12, 4, 15), at(2026, 12, 4, 17)],
    ['tomorrow at 3pm for 45 minutes', at(2026, 12, 4, 15), at(2026, 12, 4, 15, 45)],
    ['tomorrow at 3pm for an hour and a half', at(2026, 12, 4, 15), at(2026, 12, 4, 16, 30)],
    ['tomorrow at 3pm for 1.5 hours', at(2026, 12, 4, 15), at(2026, 12, 4, 16, 30)],
    ['tomorrow at 3pm until 6pm', at(2026, 12, 4, 15), at(2026, 12, 4, 18)],
    ['tomorrow 15:00-16:30', at(2026, 12, 4, 15), at(2026, 12, 4, 16, 30)],
  ])('%s', (text, start, end) => {
    const r = w(text);
    expect(r.errors).toEqual([]);
    expect(r.start).toEqual(start);
    expect(r.end).toEqual(end);
  });
});

describe('parseWhen: repeats', () => {
  it('reads every <weekday> as weekly, starting on the next one', () => {
    const r = w('every tuesday at 5pm');
    expect(r.recurrence).toBe('weekly');
    expect(r.start).toEqual(at(2026, 12, 8, 17));
    expect(w('on saturdays at 10am').start).toEqual(at(2026, 12, 5, 10));
    expect(w('mondays').recurrence).toBe('weekly');
  });

  it.each([
    ['every day at 8am', 'daily'],
    ['daily at 8am', 'daily'],
    ['every week on friday', 'weekly'],
    ['weekly', 'weekly'],
    ['every month on the 15th', 'monthly'],
    ['monthly', 'monthly'],
    ['every year on 5 march', 'yearly'],
    ['annually', 'yearly'],
  ])('%s → %s', (text, rule) => {
    expect(w(text).recurrence).toBe(rule);
  });

  it('starts a daily repeat today even when the time has passed', () => {
    expect(w('every day at 8am').start).toEqual(at(2026, 12, 3, 8));
  });

  it('reads "until" as the end of the series', () => {
    const r = w('every tuesday at 5pm until 31 march 2027');
    expect(r.until).toEqual(at(2027, 3, 31));
    expect(r.recurrence).toBe('weekly');
    expect(r.errors).toEqual([]);
  });

  it('refuses repeats OneHome cannot store', () => {
    expect(w('every other tuesday').errors.length).toBe(1);
    expect(w('every weekday at 8').errors.length).toBe(1);
    expect(w('every 2 weeks').errors.length).toBe(1);
  });
});

describe('parseWhen: leftover text and query ranges', () => {
  it('removes the date and time words and keeps the rest', () => {
    expect(w('Dentist next Tuesday at 4pm').rest).toBe('Dentist');
    expect(w('Meeting with Omar tomorrow 3-4pm').rest).toBe('Meeting with Omar');
    expect(w('Football practice every Saturday at 10am').rest).toBe('Football practice');
    expect(w("Layla's birthday on 5 March").rest).toBe("Layla's birthday");
  });

  it('keeps words that only look like dates', () => {
    expect(w('Sat nav service').rest).toBe('Sat nav service');
    expect(w('Sun cream').start).toBeNull();
    expect(w('May I have a cookie').start).toBeNull();
    expect(w('March in the parade').start).toBeNull();
  });

  it('gives a range for questions', () => {
    expect(w("what's on today").range).toEqual({ from: at(2026, 12, 3), to: new Date(2026, 11, 3, 23, 59, 59, 999), label: 'today' });
    expect(w('this week').range?.label).toBe('this week');
    expect(w('this week').range?.to).toEqual(new Date(2026, 11, 6, 23, 59, 59, 999));
    expect(w('next week').range?.from).toEqual(at(2026, 12, 7));
    expect(w('this weekend').range?.from).toEqual(at(2026, 12, 5));
    expect(w('friday').range?.label).toBe('tomorrow');
    expect(w('saturday').range?.label).toBe('Sat 5 Dec');
    expect(w('nothing here').range).toBeNull();
  });

  it('returns nothing for text without dates', () => {
    const r = w('Clean the garage');
    expect(r.start).toBeNull();
    expect(r.hasDate).toBe(false);
    expect(r.rest).toBe('Clean the garage');
  });
});

describe('formatting helpers', () => {
  it('formats short dates and times', () => {
    expect(shortDate(at(2026, 12, 8), NOW)).toBe('Tue 8 Dec');
    expect(shortDate(at(2027, 1, 8), NOW)).toBe('Fri 8 Jan 2027');
    expect(shortTime(at(2026, 12, 8, 16, 30))).toBe('4:30 pm');
    expect(shortTime(at(2026, 12, 8, 0, 0))).toBe('12 am');
    expect(shortTime(at(2026, 12, 8, 12, 5))).toBe('12:05 pm');
  });
});

describe('parseWhen: daylight saving', () => {
  const tz = process.env.TZ;
  afterAll(() => {
    process.env.TZ = tz;
  });
  it('keeps wall-clock times across a clock change (London, March)', () => {
    process.env.TZ = 'Europe/London';
    // Saturday 27 March 2027; clocks go forward on Sunday 28 March.
    const now = new Date(2027, 2, 27, 12, 0);
    const r = parseWhen('tomorrow at 9am', now);
    expect(r.start?.getHours()).toBe(9);
    expect(r.start?.getDate()).toBe(28);
    const r2 = parseWhen('every day at 8am', now);
    expect(r2.start?.getHours()).toBe(8);
  });
});
