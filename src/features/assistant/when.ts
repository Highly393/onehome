import { addDays, addMonths, endOfDay, endOfMonth, startOfDay, startOfMonth, startOfWeek } from '@/lib/dates';
import type { Recurrence } from '@/lib/models';

/**
 * Reads dates and times out of a typed or spoken request, on the phone, with
 * fixed rules. Every rule is unit tested (src/__tests__/assistant-when.test.ts).
 *
 * The rules never guess silently: whenever a phrase could mean two things
 * ("next Tuesday", "at 7", "5/6"), the reading chosen is written into `notes`,
 * and the assistant shows it on the confirmation card before anything is saved.
 * A date that cannot exist ("31 February") is an error, never rounded.
 *
 * All Dates are local time, like the rest of the app.
 */

export interface WhenOptions {
  /** True when "5/6" means 5 June (most of the world). False for the US order. */
  dayFirst?: boolean;
  /** Morning or evening, from words the caller already removed ("wake me up at 6"). */
  soft?: 'am' | 'pm';
}

export interface QueryRange {
  from: Date;
  to: Date;
  /** "today", "tomorrow", "this week", "Fri 5 Dec"… */
  label: string;
}

export interface When {
  /** The start, or null when no date or time was said. */
  start: Date | null;
  /** An end that was said ("3 to 5pm", "for 2 hours"), else null. */
  end: Date | null;
  /** A date was said but no time. */
  allDay: boolean;
  hasDate: boolean;
  hasTime: boolean;
  recurrence: Recurrence;
  /** Last day of a repeating series ("until June"), at the start of that day. */
  until: Date | null;
  /** Readings that had more than one meaning, in plain words. */
  notes: string[];
  /** Things that could not be read safely. Nothing may be saved while non-empty. */
  errors: string[];
  /** The request with every date and time phrase removed. */
  rest: string;
  /** For questions: the span of time asked about. */
  range: QueryRange | null;
}

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5,
  jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10,
  dec: 11, december: 11,
};
const MONTH_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const WEEKDAYS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Full names always count; short forms only when they can't be ordinary words ("sat", "sun", "wed" can).
const WEEKDAY_FULL = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const WEEKDAY_SHORT = 'mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun';

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, 'forty five': 45, 'forty-five': 45, 'a couple of': 2, 'a few': 3,
};
const NUM = '\\d+(?:\\.\\d+)?|a couple of|a few|an|a|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty[- ]five';
const HOUR_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const HOUR = '\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';

const num = (s: string) => NUMBER_WORDS[s.toLowerCase()] ?? Number(s);
const hourNum = (s: string) => HOUR_WORDS[s] ?? Number(s);
const ordinal = (n: number) => {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`;
};

/** True when this phone writes the day before the month (31/12), as most of the world does. */
export function localeDayFirst(): boolean {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric' }).formatToParts(new Date(2000, 11, 31));
    return parts.findIndex((p) => p.type === 'day') < parts.findIndex((p) => p.type === 'month');
  } catch {
    return true;
  }
}

/** "Tue 8 Dec" (adds the year when it isn't this year). */
export function shortDate(d: Date, now: Date): string {
  const base = `${DAY_NAMES[d.getDay()]!.slice(0, 3)} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]!.slice(0, 3)}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** "4:30 pm", "9 am", "12 pm". */
export function shortTime(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}

type DateSpec =
  | { kind: 'absolute'; y: number | null; m: number; d: number; text: string }
  | { kind: 'dayOfMonth'; d: number; text: string }
  | { kind: 'offset'; days: number; text: string }
  | { kind: 'weekday'; dow: number; mod: 'this' | 'next' | 'last' | null; text: string }
  | { kind: 'exact'; at: Date; text: string }
  | { kind: 'weekRel'; which: 'this' | 'next' | 'weekend' | 'nextWeekend' | 'endWeek' | 'endMonth' | 'thisMonth' | 'nextMonth'; text: string };

interface TimeSpec {
  h: number;
  min: number;
  /** am/pm was said, or the 24-hour form makes it certain. */
  certain: boolean;
  text: string;
  /** A part of day ("morning") rather than a clock time. */
  approx?: boolean;
}

interface Found {
  date: DateSpec | null;
  time: TimeSpec | null;
  endTime: TimeSpec | null;
  durationMin: number | null;
  recurrence: Recurrence;
  recurWeekday: number | null;
  untilText: string | null;
  meridiemHint: 'am' | 'pm' | null;
  /** Last day of a multi-day span ("20 to 27 Dec", "Mon to Fri"). */
  endDate?: DateSpec | null;
  notes: string[];
  errors: string[];
}

/** Text with claimed spans blanked out, so one phrase is never read twice. */
class Claims {
  private chars: string[];
  constructor(public readonly lower: string) {
    this.chars = lower.split('');
  }
  get text() {
    return this.chars.join('');
  }
  /** Runs a global regex over the unclaimed text; the callback returns false to leave a match unclaimed. */
  each(re: RegExp, fn: (m: RegExpExecArray) => boolean | void) {
    const src = this.text;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    const hits: RegExpExecArray[] = [];
    while ((m = re.exec(src))) {
      hits.push(m);
      if (m[0].length === 0) re.lastIndex++;
    }
    for (const h of hits) {
      const seg = this.text.slice(h.index, h.index + h[0].length);
      if (seg.includes('\u0000')) continue; // overlaps something already read
      if (fn(h) === false) continue;
      for (let i = h.index; i < h.index + h[0].length; i++) this.chars[i] = '\u0000';
    }
  }
  isClaimed(i: number) {
    return this.chars[i] === '\u0000';
  }
}

function validDay(y: number, m: number, d: number): boolean {
  if (m < 0 || m > 11 || d < 1) return false;
  return d <= new Date(y, m + 1, 0).getDate();
}

/** Lower-cases and tidies a request without changing its length, so spans map back to the original. */
export function normalise(input: string): string {
  return input
    .normalize('NFC')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00A0/g, ' ');
}

function parseHourMin(hRaw: string, minRaw: string | undefined, mer: string | undefined): TimeSpec | null {
  let h = hourNum(hRaw.toLowerCase());
  const min = minRaw ? Number(minRaw) : 0;
  if (!Number.isFinite(h) || min > 59) return null;
  if (mer) {
    if (h < 1 || h > 12) return null;
    const pm = mer.startsWith('p');
    if (pm && h !== 12) h += 12;
    if (!pm && h === 12) h = 0;
    return { h, min, certain: true, text: '' };
  }
  if (h > 23) return null;
  // "16:30" and "07:30" are 24-hour clock times; "7:30" and "7" are not certain.
  const certain = h >= 13 || h === 0 || (hRaw.length === 2 && hRaw.startsWith('0'));
  return { h, min, certain, text: '' };
}

function scan(c: Claims, f: Found) {
  const B = '(?<![\\w:/.-])';
  const E = '(?![\\w:/])';

  // ---- Repeats -----------------------------------------------------------
  c.each(new RegExp(`${B}(?:every|each)\\s+(?:other|second|2nd|alternate|\\d+|two|three|four)\\s+\\w+${E}`, 'g'), (m) => {
    f.errors.push(`OneHome can repeat daily, weekly, monthly or yearly, but not “${m[0].trim()}”. Choose a repeat on the card.`);
  });
  c.each(new RegExp(`${B}(?:every\\s+weekday|on\\s+weekdays|weekdays|every\\s+weekend|on\\s+weekends|weekends)${E}`, 'g'), (m) => {
    f.errors.push(`OneHome can repeat daily, weekly, monthly or yearly, but not “${m[0].trim()}”. Add one event per day you need.`);
  });
  c.each(new RegExp(`${B}(?:every|each)\\s+(${WEEKDAY_FULL}|${WEEKDAY_SHORT})s?${E}|${B}on\\s+(${WEEKDAY_FULL})s${E}|${B}(${WEEKDAY_FULL})s${E}`, 'g'), (m) => {
    const dow = WEEKDAYS[(m[1] ?? m[2] ?? m[3])!];
    if (dow === undefined) return false;
    f.recurrence = 'weekly';
    f.recurWeekday = dow;
  });
  c.each(new RegExp(`${B}(?:every|each)\\s+(morning|afternoon|evening|night)${E}`, 'g'), (m) => {
    f.recurrence = 'daily';
    const part = PARTS[m[1]!]!;
    if (!f.time) f.time = { ...part, text: m[1]! };
  });
  c.each(new RegExp(`${B}(?:every\\s*day|everyday|each\\s+day|daily|every\\s+single\\s+day)${E}`, 'g'), () => {
    f.recurrence = 'daily';
  });
  c.each(new RegExp(`${B}(?:every\\s+week|each\\s+week|weekly|once\\s+a\\s+week)${E}`, 'g'), () => {
    f.recurrence = 'weekly';
  });
  c.each(new RegExp(`${B}(?:every\\s+month|each\\s+month|monthly|once\\s+a\\s+month)${E}`, 'g'), () => {
    f.recurrence = 'monthly';
  });
  c.each(new RegExp(`${B}(?:every\\s+year|each\\s+year|yearly|annually|once\\s+a\\s+year)${E}`, 'g'), () => {
    f.recurrence = 'yearly';
  });
}

/** Words that make a bare "at 7" an evening or a morning time. */
const SOFT_PM = /\b(dinner|supper|evening|party|drinks|bedtime|bed\s+time|date\s+night|movie\s+night|film\s+night|pub|disco|sleepover|bonfire|fireworks)\b/;
const SOFT_AM = /\b(breakfast|wake|waking|alarm|school\s+run|before\s+school)\b/;

const PARTS: Record<string, TimeSpec> = {
  morning: { h: 9, min: 0, certain: true, text: 'morning', approx: true },
  afternoon: { h: 14, min: 0, certain: true, text: 'afternoon', approx: true },
  evening: { h: 18, min: 0, certain: true, text: 'evening', approx: true },
  night: { h: 20, min: 0, certain: true, text: 'night', approx: true },
  tonight: { h: 19, min: 0, certain: true, text: 'tonight', approx: true },
  lunchtime: { h: 12, min: 30, certain: true, text: 'lunchtime', approx: true },
};

function scanUntil(c: Claims, f: Found) {
  // "until 20 June" ends a repeating series; "until 5pm" is an end time (read later).
  if (f.recurrence === 'none') return;
  c.each(new RegExp(`(?<![\\w])(?:until|till|til|through|thru|up\\s+to)\\s+((?:the\\s+)?(?:end\\s+of\\s+)?[\\w ,/-]+?)(?=$|[.!?;]|\\s+(?:at|from|for|with)\\b)`, 'g'), (m) => {
    const tail = m[1]!.trim();
    if (/^(\d{1,2}(:\d{2})?\s*(am|pm)?|noon|midnight|midday)$/.test(tail)) return false;
    f.untilText = tail;
  });
}

function scanTimes(c: Claims, f: Found) {
  const B = '(?<![\\w:/.-])';
  const E = '(?![\\w:/])';
  const MER = '(a\\.?m\\.?|p\\.?m\\.?)';

  // "half past 3", "quarter past four", "quarter to 5", "20 past 6", "4 o'clock"
  c.each(new RegExp(`${B}(?:at\\s+)?(half|quarter|\\d{1,2}|ten|twenty|five|twenty[- ]five)\\s+(past|to)\\s+(${HOUR})(?:\\s*${MER})?${E}`, 'gi'), (m) => {
    // "3 to 5pm" is a range, not "3 minutes to 5".
    if (m[2] === 'to' && /^\d/.test(m[1]!)) return false;
    const mins = m[1] === 'half' ? 30 : m[1] === 'quarter' ? 15 : num(m[1]!.replace('-', ' '));
    const base = parseHourMin(m[3]!, undefined, m[4]);
    if (!base || !Number.isFinite(mins) || mins >= 60) return false;
    let total = base.h * 60 + (m[2] === 'past' ? mins : -mins);
    if (total < 0) total += 24 * 60;
    setTime(f, { h: Math.floor(total / 60) % 24, min: total % 60, certain: base.certain, text: m[0] });
  });
  // Ranges first: "3-4pm", "from 3 to 5 pm", "between 2:30 and 4", "9am - 1pm".
  c.each(
    new RegExp(
      `${B}(?:from\\s+|between\\s+)?(${HOUR})(?:[:.](\\d{2}))?\\s*${MER}?\\s*(?:-|to|till|until|and)\\s*(${HOUR})(?:[:.](\\d{2}))?\\s*${MER}?(?![\\w:/])(?!\\s*(?:of\\s+)?(?:${MONTH_RE})\\b)`,
      'gi',
    ),
    (m) => {
      const raw = m[0];
      // Needs a clue that these are times: am/pm, minutes, "from"/"between", or a preceding "at".
      const clue = !!(m[3] || m[6] || m[2] || m[5] || /^(from|between)\b/.test(raw));
      if (!clue) return false;
      // "between 2 and 4 kids" etc. are not times; "and" only with "between".
      if (/\band\b/.test(raw) && !/^between\b/.test(raw)) return false;
      let endT = parseHourMin(m[4]!, m[5], m[6]);
      let startT = parseHourMin(m[1]!, m[2], m[3] ?? undefined);
      if (!endT || !startT) return false;
      if (!m[3] && m[6]) {
        // The first time borrows am/pm from the second unless that would put it after the end ("11-1pm" is 11 am).
        const borrowed = parseHourMin(m[1]!, m[2], m[6]);
        if (borrowed && borrowed.h * 60 + borrowed.min < endT.h * 60 + endT.min) startT = borrowed;
        else if (borrowed) {
          const other = parseHourMin(m[1]!, m[2], m[6].startsWith('p') ? 'am' : 'pm');
          if (other) startT = other;
        }
      } else if (m[3] && !m[6] && !endT.certain) {
        // "9am to 5": the end follows on from the start.
        const asPm = parseHourMin(m[4]!, m[5], 'pm');
        const asAm = parseHourMin(m[4]!, m[5], 'am');
        const s = startT.h * 60 + startT.min;
        if (asAm && asAm.h * 60 + asAm.min > s) endT = asAm;
        else if (asPm) endT = asPm;
      }
      f.time = { ...startT, text: raw };
      f.endTime = { ...endT, text: raw };
    },
  );

  // "4pm", "4:30 p.m.", "4.30pm", "four pm"
  c.each(new RegExp(`${B}(?:at\\s+|@\\s*)?(${HOUR})(?:[:.](\\d{2}))?\\s*${MER}(?![\\w])`, 'gi'), (m) => {
    const t = parseHourMin(m[1]!, m[2], m[3]);
    if (!t) {
      f.errors.push(`“${m[0].trim()}” isn't a time I can read.`);
      return;
    }
    setTime(f, { ...t, text: m[0] });
  });
  // "16:30", "7:15", "at 7.30"
  c.each(new RegExp(`${B}(?:at\\s+|@\\s*)?([01]?\\d|2[0-3])[:](\\d{2})${E}|${B}at\\s+([01]?\\d|2[0-3])[.](\\d{2})${E}`, 'g'), (m) => {
    const t = parseHourMin((m[1] ?? m[3])!, m[2] ?? m[4], undefined);
    if (!t) return false;
    setTime(f, { ...t, text: m[0] });
  });
  c.each(new RegExp(`${B}(?:at\\s+)?(noon|midday|12\\s+noon|midnight)${E}`, 'g'), (m) => {
    setTime(f, { h: m[1] === 'midnight' ? 0 : 12, min: 0, certain: true, text: m[0] });
  });
  c.each(new RegExp(`${B}(?:at\\s+)?(${HOUR})\\s+o'?\\s?clock${E}`, 'g'), (m) => {
    const t = parseHourMin(m[1]!, undefined, undefined);
    if (!t) return false;
    setTime(f, { ...t, text: m[0] });
  });
  // Bare "at 7" (needs "at" so "3 eggs" is never a time).
  c.each(new RegExp(`${B}at\\s+(${HOUR})${E}(?!\\s*(?:kids|people|of|eggs|items|x\\b))`, 'g'), (m) => {
    const t = parseHourMin(m[1]!, undefined, undefined);
    if (!t) return false;
    setTime(f, { ...t, text: m[0] });
  });
  // Lone "until 5pm" / "till 6" after a start time.
  c.each(new RegExp(`${B}(?:until|till|til|to)\\s+(${HOUR})(?:[:.](\\d{2}))?\\s*${MER}?${E}`, 'gi'), (m) => {
    if (!f.time) return false;
    const t = parseHourMin(m[1]!, m[2], m[3]);
    if (!t) return false;
    f.endTime = { ...t, text: m[0] };
  });
  // Durations: "for 2 hours", "for an hour and a half", "for 45 minutes", "for 1.5 hrs"
  c.each(new RegExp(`${B}for\\s+(?:(${NUM})\\s+(hours?|hrs?|h|minutes?|mins?)(?:\\s+and\\s+(a\\s+half|(\\d+)\\s+(?:minutes?|mins?)))?|half\\s+an\\s+hour|an\\s+hour\\s+and\\s+a\\s+half)${E}`, 'g'), (m) => {
    if (m[0].includes('half an hour')) f.durationMin = 30;
    else if (m[0].includes('an hour and a half')) f.durationMin = 90;
    else {
      const n = num(m[1]!);
      if (!Number.isFinite(n) || n <= 0) return false;
      const unit = m[2]!.startsWith('h') ? 60 : 1;
      let total = n * unit;
      if (m[3]?.startsWith('a')) total += 30;
      if (m[4]) total += Number(m[4]);
      f.durationMin = Math.round(total);
    }
    if (f.durationMin > 24 * 60 * 14) {
      f.errors.push('That is longer than two weeks. Set the end date on the card.');
    }
  });
  // Parts of the day: give a rough time unless a clock time was said.
  c.each(new RegExp(`${B}(?:in\\s+the\\s+|this\\s+|tomorrow\\s+)?(morning|afternoon|evening|lunchtime|lunch\\s+time|night)${E}`, 'g'), (m) => {
    const key = m[1]!.replace(/\s+/, '');
    // A bare "evening" only counts after a day word ("Friday evening"), so "parents evening" stays a title.
    if (!/^(in|this|tomorrow)/.test(m[0])) {
      const before = c.lower.slice(0, m.index).trimEnd();
      if (!new RegExp(`(?:${WEEKDAY_FULL}|${WEEKDAY_SHORT}|today|tomorrow|tmrw|\\d|st|nd|rd|th|${MONTH_RE})\\.?$`).test(before) && before.length) return false;
    }
    f.meridiemHint = key === 'morning' ? 'am' : key === 'lunchtime' ? null : 'pm';
    if (m[0].startsWith('tomorrow')) {
      // Leave "tomorrow" for the date reader by only claiming the part of day.
      return false;
    }
    if (!f.time) f.time = { ...PARTS[key]!, text: m[0] };
  });
}

function setTime(f: Found, t: TimeSpec) {
  if (f.time && !f.time.approx) {
    if (!f.endTime) f.endTime = t;
    return;
  }
  f.time = t;
}

function scanDates(c: Claims, f: Found, opts: WhenOptions) {
  const B = '(?<![\\w:/.-])';
  const E = '(?![\\w:/])';
  const set = (d: DateSpec) => {
    if (d.kind === 'weekday' && (f.date?.kind === 'absolute' || f.date?.kind === 'dayOfMonth')) {
      (f as Found & { checkWeekday?: number }).checkWeekday = d.dow;
      return;
    }
    if (f.date && f.date.kind !== 'weekday') {
      if (f.date.text.trim() !== d.text.trim()) f.notes.push(`I used “${f.date.text.trim()}” and ignored “${d.text.trim()}”.`);
      return;
    }
    // A weekday plus a full date ("Tuesday 8 Dec"): keep the date and check they agree.
    if (f.date?.kind === 'weekday' && (d.kind === 'absolute' || d.kind === 'dayOfMonth')) {
      const wd = f.date.dow;
      f.date = d;
      (f as Found & { checkWeekday?: number }).checkWeekday = wd;
      return;
    }
    f.date = d;
  };

  // Multi-day spans: "20 to 27 December", "from the 20th-27th Dec", "28 Dec to 2 Jan", "Dec 20-27", "Mon to Fri".
  const TO = '\\s*(?:-|to|till|until|through|thru)\\s*';
  const ORD = '(?:st|nd|rd|th)?';
  c.each(new RegExp(`${B}(?:from\\s+)?(?:the\\s+)?(\\d{1,2})${ORD}(?:\\s+of)?(?:\\s+(${MONTH_RE})\\.?)?${TO}(?:the\\s+)?(\\d{1,2})${ORD}(?:\\s+of)?\\s+(${MONTH_RE})\\.?(?:,?\\s+(\\d{4}))?${E}`, 'g'), (m) => {
    const y = m[5] ? Number(m[5]) : null;
    const m2 = MONTHS[m[4]!]!;
    // "28 to 2 January" starts in the month before.
    const m1 = m[2] ? MONTHS[m[2]]! : Number(m[1]) - Number(m[3]) > 14 ? (m2 + 11) % 12 : m2;
    set({ kind: 'absolute', y: y !== null && m1 > m2 ? y - 1 : y, m: m1, d: Number(m[1]), text: m[0] });
    f.endDate = { kind: 'absolute', y, m: m2, d: Number(m[3]), text: m[0] };
  });
  c.each(new RegExp(`${B}(?:from\\s+)?(${MONTH_RE})\\.?\\s+(?:the\\s+)?(\\d{1,2})${ORD}${TO}(?:(${MONTH_RE})\\.?\\s+)?(?:the\\s+)?(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?${E}`, 'g'), (m) => {
    const y = m[5] ? Number(m[5]) : null;
    const m1 = MONTHS[m[1]!]!;
    const m2 = m[3] ? MONTHS[m[3]]! : m1;
    set({ kind: 'absolute', y: y !== null && m1 > m2 ? y - 1 : y, m: m1, d: Number(m[2]), text: m[0] });
    f.endDate = { kind: 'absolute', y, m: m2, d: Number(m[4]), text: m[0] };
  });
  c.each(new RegExp(`${B}(?:from\\s+)?(?:(this|next)\\s+)?(${WEEKDAY_FULL}|${WEEKDAY_SHORT})\\.?${TO}(${WEEKDAY_FULL}|${WEEKDAY_SHORT})\\.?${E}`, 'g'), (m) => {
    const a = WEEKDAYS[m[2]!];
    const b = WEEKDAYS[m[3]!];
    if (a === undefined || b === undefined) return false;
    const mod = m[1] === 'next' ? 'next' : m[1] === 'this' ? 'this' : null;
    set({ kind: 'weekday', dow: a, mod, text: m[0] });
    f.endDate = { kind: 'offset', days: (b - a + 7) % 7, text: m[0] };
  });

  c.each(new RegExp(`${B}(\\d{4})-(\\d{1,2})-(\\d{1,2})${E}`, 'g'), (m) => {
    set({ kind: 'absolute', y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]), text: m[0] });
  });
  // "5 December 2026", "5th of Dec", "the 5th of december"
  c.each(new RegExp(`${B}(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+(${MONTH_RE})\\.?(?:,?\\s+(\\d{4}))?${E}`, 'g'), (m) => {
    set({ kind: 'absolute', y: m[3] ? Number(m[3]) : null, m: MONTHS[m[2]!]!, d: Number(m[1]), text: m[0] });
  });
  // "December 5", "Dec 5th, 2026", "march the 3rd"
  c.each(new RegExp(`${B}(?:on\\s+)?(${MONTH_RE})\\.?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?${E}`, 'g'), (m) => {
    set({ kind: 'absolute', y: m[3] ? Number(m[3]) : null, m: MONTHS[m[1]!]!, d: Number(m[2]), text: m[0] });
  });
  // "5/6", "05/06/2027", "5.6.2027"
  c.each(new RegExp(`${B}(?:on\\s+)?(\\d{1,2})/(\\d{1,2})(?:/(\\d{2}|\\d{4}))?${E}|${B}(?:on\\s+)?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{2}|\\d{4})${E}`, 'g'), (m) => {
    const a = Number(m[1] ?? m[4]);
    const b = Number(m[2] ?? m[5]);
    const yRaw = m[3] ?? m[6];
    const y = yRaw ? (yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw)) : null;
    const dayFirst = opts.dayFirst !== false;
    const [d, mo] = dayFirst ? [a, b] : [b, a];
    if (a <= 12 && b <= 12 && a !== b) {
      f.notes.push(`I read ${m[0].replace(/^on\s+/, '').trim()} as ${d} ${MONTH_NAMES[mo - 1] ?? '?'} (${dayFirst ? 'day/month' : 'month/day'}).`);
    }
    set({ kind: 'absolute', y, m: mo - 1, d, text: m[0] });
  });
  c.each(new RegExp(`${B}(?:on\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)${E}|${B}on\\s+(\\d{1,2})(?:st|nd|rd|th)${E}`, 'g'), (m) => {
    set({ kind: 'dayOfMonth', d: Number(m[1] ?? m[2]), text: m[0] });
  });

  c.each(new RegExp(`${B}(?:the\\s+)?day\\s+after\\s+(?:tomorrow|tmrw|tmr)${E}|${B}overmorrow${E}`, 'g'), (m) => {
    set({ kind: 'offset', days: 2, text: m[0] });
  });
  c.each(new RegExp(`${B}(?:the\\s+)?day\\s+before\\s+yesterday${E}`, 'g'), (m) => set({ kind: 'offset', days: -2, text: m[0] }));
  c.each(new RegExp(`${B}(?:today|this\\s+day)${E}`, 'g'), (m) => set({ kind: 'offset', days: 0, text: m[0] }));
  c.each(new RegExp(`${B}tonight${E}`, 'g'), (m) => {
    set({ kind: 'offset', days: 0, text: m[0] });
    f.meridiemHint = 'pm';
    if (!f.time) f.time = { ...PARTS.tonight!, text: m[0] };
  });
  c.each(new RegExp(`${B}(?:tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr|tmw)(?:\\s+(morning|afternoon|evening|night|lunchtime))?${E}`, 'g'), (m) => {
    set({ kind: 'offset', days: 1, text: m[0] });
    if (m[1]) {
      f.meridiemHint = m[1] === 'morning' ? 'am' : m[1] === 'lunchtime' ? null : 'pm';
      if (!f.time) f.time = { ...PARTS[m[1]]!, text: m[1] };
    }
  });
  c.each(new RegExp(`${B}yesterday${E}`, 'g'), (m) => set({ kind: 'offset', days: -1, text: m[0] }));

  // "in 3 days", "in two weeks", "in an hour", "in 20 minutes", "in a month", "3 days from now"
  c.each(
    new RegExp(`${B}(?:in\\s+(${NUM}|half\\s+an)\\s+(minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)|(${NUM})\\s+(minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?)\\s+from\\s+(?:now|today))${E}`, 'g'),
    (m) => {
      const nRaw = (m[1] ?? m[3])!;
      const unit = (m[2] ?? m[4])!;
      const n = nRaw.startsWith('half') ? 0.5 : num(nRaw);
      if (!Number.isFinite(n) || n <= 0) return false;
      if (/^(minute|min|hour|hr)/.test(unit)) {
        const mins = /^(hour|hr)/.test(unit) ? n * 60 : n;
        (f as Found & { inMinutes?: number }).inMinutes = Math.round(mins);
        set({ kind: 'offset', days: 0, text: m[0] });
        return;
      }
      if (unit.startsWith('day')) set({ kind: 'offset', days: Math.round(n), text: m[0] });
      else if (unit.startsWith('week')) set({ kind: 'offset', days: Math.round(n * 7), text: m[0] });
      else {
        set({ kind: 'offset', days: 0, text: m[0] });
        (f as Found & { inMonths?: number }).inMonths = Math.round(unit.startsWith('month') ? n : n * 12);
      }
    },
  );

  c.each(new RegExp(`${B}(?:by\\s+|at\\s+|before\\s+)?(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?(week|month)${E}`, 'g'), (m) => {
    set({ kind: 'weekRel', which: m[1] === 'week' ? 'endWeek' : 'endMonth', text: m[0] });
  });
  c.each(new RegExp(`${B}next\\s+weekend${E}`, 'g'), (m) => set({ kind: 'weekRel', which: 'nextWeekend', text: m[0] }));
  c.each(new RegExp(`${B}(?:this\\s+|on\\s+the\\s+|over\\s+the\\s+)?weekend${E}`, 'g'), (m) => set({ kind: 'weekRel', which: 'weekend', text: m[0] }));
  c.each(new RegExp(`${B}(?:next|the\\s+coming|the\\s+following)\\s+week${E}`, 'g'), (m) => set({ kind: 'weekRel', which: 'next', text: m[0] }));
  c.each(new RegExp(`${B}this\\s+week${E}`, 'g'), (m) => set({ kind: 'weekRel', which: 'this', text: m[0] }));
  c.each(new RegExp(`${B}next\\s+month${E}`, 'g'), (m) => set({ kind: 'weekRel', which: 'nextMonth', text: m[0] }));
  c.each(new RegExp(`${B}this\\s+month${E}`, 'g'), (m) => set({ kind: 'weekRel', which: 'thisMonth', text: m[0] }));

  // Weekdays: "next Tuesday", "this Fri", "on Monday", "Wednesday"
  c.each(new RegExp(`${B}(?:(this|next|coming|this\\s+coming|last|on)\\s+)?(${WEEKDAY_FULL}|${WEEKDAY_SHORT})\\.?${E}`, 'g'), (m) => {
    const word = m[2]!;
    const dow = WEEKDAYS[word];
    if (dow === undefined) return false;
    // "sat", "sun" and "wed" alone are ordinary words.
    if (!m[1] && ['sat', 'sun', 'wed', 'weds'].includes(word)) return false;
    const mod = m[1] === 'next' ? 'next' : m[1] === 'last' ? 'last' : m[1] === 'this' || m[1]?.includes('coming') ? 'this' : null;
    set({ kind: 'weekday', dow, mod, text: m[0] });
  });
}

function resolveDate(spec: DateSpec, now: Date, f: Found): Date | null {
  const today = startOfDay(now);
  switch (spec.kind) {
    case 'absolute': {
      let y = spec.y ?? now.getFullYear();
      if (spec.y !== null && spec.y < 100) y += 2000;
      const someYear = spec.y === null && [0, 1, 2, 3, 4, 5, 6, 7, 8].some((k) => validDay(y + k, spec.m, spec.d));
      if (!validDay(y, spec.m, spec.d) && !someYear) {
        const mName = MONTH_NAMES[spec.m];
        f.errors.push(mName ? `There's no ${spec.d} ${mName}${spec.y ? ` ${y}` : ''}.` : `“${spec.text.trim()}” isn't a date I can read.`);
        return null;
      }
      let d = validDay(y, spec.m, spec.d) ? new Date(y, spec.m, spec.d) : null;
      if (spec.y === null && (!d || d < today)) {
        // No year said and the date has passed: the next one.
        let ny = y + 1;
        while (!validDay(ny, spec.m, spec.d)) ny++; // 29 Feb waits for a leap year
        d = new Date(ny, spec.m, spec.d);
        f.notes.push(`No year given, so I picked ${d.getDate()} ${MONTH_NAMES[spec.m]} ${ny}.`);
      }
      return d;
    }
    case 'dayOfMonth': {
      if (spec.d < 1 || spec.d > 31) {
        f.errors.push(`“${spec.text.trim()}” isn't a day of the month.`);
        return null;
      }
      let base = startOfMonth(today);
      for (let i = 0; i < 13; i++) {
        const cand = addMonths(base, i);
        if (validDay(cand.getFullYear(), cand.getMonth(), spec.d)) {
          const d = new Date(cand.getFullYear(), cand.getMonth(), spec.d);
          if (d >= today) {
            if (i > 0) f.notes.push(`The ${ordinal(spec.d)} of this month has passed, so I picked ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}.`);
            return d;
          }
        }
      }
      base = today;
      return null;
    }
    case 'offset':
      return addDays(today, spec.days);
    case 'exact':
      return spec.at;
    case 'weekday': {
      const diff = (spec.dow - today.getDay() + 7) % 7;
      if (spec.mod === 'last') {
        return addDays(today, diff === 0 ? -7 : diff - 7);
      }
      if (spec.mod === 'next') {
        // "next Tuesday": the Tuesday of next week (weeks start on Monday). Said out loud because people differ.
        const target = addDays(startOfWeek(today), 7 + ((spec.dow + 6) % 7));
        const soonest = addDays(today, diff === 0 ? 7 : diff);
        if (target.getTime() !== soonest.getTime()) {
          f.notes.push(`“Next ${DAY_NAMES[spec.dow]}” read as ${shortDate(target, now)}, not ${shortDate(soonest, now)}.`);
        }
        return target;
      }
      return addDays(today, diff);
    }
    case 'weekRel': {
      const monday = startOfWeek(today);
      switch (spec.which) {
        case 'this':
          return today;
        case 'next': {
          const d = addDays(monday, 7);
          f.notes.push(`“Next week” read as Monday ${shortDate(d, now).slice(4)}.`);
          return d;
        }
        case 'weekend': {
          const sat = addDays(monday, 5);
          return today > sat ? today : sat; // on Sunday "this weekend" is today
        }
        case 'nextWeekend':
          return addDays(monday, 12);
        case 'endWeek':
          return addDays(monday, 6);
        case 'endMonth':
          return startOfDay(endOfMonth(today));
        case 'thisMonth':
          return today;
        case 'nextMonth': {
          const d = addMonths(startOfMonth(today), 1);
          f.notes.push(`“Next month” read as ${shortDate(d, now)}.`);
          return d;
        }
      }
    }
  }
  return null;
}

function queryRange(spec: DateSpec | null, day: Date | null, now: Date): QueryRange | null {
  const today = startOfDay(now);
  if (!spec || !day) return null;
  if (spec.kind === 'weekRel') {
    const monday = startOfWeek(today);
    switch (spec.which) {
      case 'this':
        return { from: today, to: endOfDay(addDays(monday, 6)), label: 'this week' };
      case 'next':
        return { from: addDays(monday, 7), to: endOfDay(addDays(monday, 13)), label: 'next week' };
      case 'weekend':
        return { from: day, to: endOfDay(addDays(monday, 6)), label: 'this weekend' };
      case 'nextWeekend':
        return { from: addDays(monday, 12), to: endOfDay(addDays(monday, 13)), label: 'next weekend' };
      case 'thisMonth':
        return { from: today, to: endOfMonth(today), label: 'this month' };
      case 'nextMonth': {
        const first = addMonths(startOfMonth(today), 1);
        return { from: first, to: endOfMonth(first), label: 'next month' };
      }
      default:
        break;
    }
  }
  const diff = Math.round((day.getTime() - today.getTime()) / 86_400_000);
  const label = diff === 0 ? 'today' : diff === 1 ? 'tomorrow' : diff === -1 ? 'yesterday' : shortDate(day, now);
  return { from: day, to: endOfDay(day), label };
}

/** Applies an uncertain clock time, using hints, and explains the choice. */
function settleHour(t: TimeSpec, hint: 'am' | 'pm' | null, f: Found, soft: 'am' | 'pm' | null = null): TimeSpec {
  if (t.certain) return t;
  let h = t.h;
  const said = `${t.h}${t.min ? `:${String(t.min).padStart(2, '0')}` : ''}`;
  if (h === 12) return { ...t, h: 12, certain: true };
  if (hint === 'pm') h = h < 12 ? h + 12 : h;
  else if (hint === 'am') h = h % 12;
  else {
    // No am/pm: words like "dinner" or "wake me" decide; otherwise 1–6 is afternoon,
    // 7–11 is morning. Said on the card either way so a wrong guess is caught.
    if (soft === 'pm') h = h < 12 ? h + 12 : h;
    else if (soft === 'am') h = h % 12;
    else h = h >= 1 && h <= 6 ? h + 12 : h;
    const d = new Date(2000, 0, 1, h, t.min);
    f.notes.push(`“${said}” read as ${shortTime(d)}.`);
  }
  return { ...t, h, certain: true };
}

export function parseWhen(input: string, now: Date = new Date(), opts: WhenOptions = {}): When {
  const original = normalise(input);
  const lower = original.toLowerCase();
  // toLowerCase can change length for a few scripts; fall back to working on the lower-case text.
  const base = lower.length === original.length ? original : lower;
  const c = new Claims(lower);
  const f: Found = {
    date: null, time: null, endTime: null, durationMin: null, recurrence: 'none', recurWeekday: null,
    untilText: null, meridiemHint: null, notes: [], errors: [],
  };

  scan(c, f);
  scanUntil(c, f);
  scanTimes(c, f);
  scanDates(c, f, opts);

  const ext = f as Found & { inMinutes?: number; inMonths?: number; checkWeekday?: number };
  let day: Date | null = null;
  let start: Date | null = null;
  let hasDate = !!f.date;

  if (ext.inMinutes !== undefined) {
    start = new Date(now.getTime() + ext.inMinutes * 60_000);
    start.setSeconds(0, 0);
    day = startOfDay(start);
  } else if (ext.inMonths !== undefined) {
    day = addMonths(startOfDay(now), ext.inMonths);
  } else if (f.date) {
    day = resolveDate(f.date, now, f);
  }

  if (f.recurWeekday !== null && !f.date) {
    // "every Tuesday": the series starts on the next Tuesday (today if it's Tuesday).
    const diff = (f.recurWeekday - now.getDay() + 7) % 7;
    day = addDays(startOfDay(now), diff);
    hasDate = true;
  } else if (f.recurWeekday !== null && day && day.getDay() !== f.recurWeekday) {
    f.errors.push(`${shortDate(day, now)} isn't a ${DAY_NAMES[f.recurWeekday]}.`);
  }

  if (ext.checkWeekday !== undefined && day && day.getDay() !== ext.checkWeekday) {
    f.errors.push(`${shortDate(day, now)} is a ${DAY_NAMES[day.getDay()]}, not a ${DAY_NAMES[ext.checkWeekday]}. Which did you mean?`);
  }

  const soft = opts.soft ?? (SOFT_PM.test(lower) ? 'pm' : SOFT_AM.test(lower) ? 'am' : null);
  let time = f.time ? settleHour(f.time, f.meridiemHint, f, soft) : null;
  let endTime = f.endTime ? settleHour(f.endTime, time && time.h >= 12 && !f.endTime.certain ? 'pm' : f.meridiemHint, f, soft) : null;
  if (time && time.approx && endTime && !endTime.approx) {
    // "tomorrow morning at 10": the clock time wins over the part of day.
    time = endTime;
    endTime = null;
  }

  if (!start && time) {
    if (!day) {
      day = startOfDay(now);
      const cand = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.h, time.min);
      if (cand <= now && f.recurrence === 'none') {
        day = addDays(day, 1);
        f.notes.push(`${shortTime(cand)} today has passed, so I picked tomorrow.`);
      }
      hasDate = true;
    }
    start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.h, time.min);
    if (time.approx) f.notes.push(`“${time.text.trim()}” read as ${shortTime(start)}.`);
  } else if (!start && day) {
    start = day;
  }

  // The last day of a span ("20 to 27 Dec"), always on or after the first.
  let endDay: Date | null = null;
  if (day && f.endDate) {
    const scratch: Found = { ...f, notes: [], errors: [] };
    endDay = f.endDate.kind === 'offset' ? addDays(day, f.endDate.days) : resolveDate(f.endDate, day, scratch);
    if (!endDay) f.errors.push(...scratch.errors);
    else {
      while (endDay < day && f.endDate.kind === 'absolute' && f.endDate.y === null) endDay = new Date(endDay.getFullYear() + 1, endDay.getMonth(), endDay.getDate());
      if (endDay < day) {
        f.errors.push('The end date is before the start date.');
        endDay = null;
      } else if (endDay.getTime() - day.getTime() > 366 * 86_400_000) {
        f.errors.push('That is longer than a year. Set the end date on the card.');
        endDay = null;
      } else if (endDay.getTime() === day.getTime()) endDay = null;
    }
  }

  let end: Date | null = null;
  if (start && endDay) {
    const t = endTime ?? time;
    end = t ? new Date(endDay.getFullYear(), endDay.getMonth(), endDay.getDate(), t.h, t.min + (endTime ? 0 : 60)) : endDay;
  } else if (start && endTime) {
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), endTime.h, endTime.min);
    if (end <= start) end = addDays(end, 1); // "10pm to 1am"
  } else if (start && f.durationMin) {
    end = new Date(start.getTime() + f.durationMin * 60_000);
  }

  let until: Date | null = null;
  if (f.untilText) {
    const u = parseWhen(f.untilText, now, opts);
    if (u.start && u.hasDate) {
      until = startOfDay(u.start);
      f.notes.push(...u.notes);
      if (start && until < startOfDay(start)) f.errors.push('The repeat ends before it starts.');
    } else {
      f.errors.push(`I couldn't read “until ${f.untilText}” as a date.`);
    }
  }

  // Rebuild the leftover text from the original casing.
  let rest = '';
  for (let i = 0; i < base.length; i++) rest += c.isClaimed(i) ? ' ' : base[i];
  rest = rest.replace(/\s+/g, ' ').trim();

  return {
    start,
    end,
    allDay: !!start && !time && ext.inMinutes === undefined,
    hasDate: hasDate || ext.inMinutes !== undefined,
    hasTime: !!time || ext.inMinutes !== undefined,
    recurrence: f.recurrence,
    until,
    notes: [...new Set(f.notes)],
    errors: [...new Set(f.errors)],
    rest,
    range: endDay && day ? { from: day, to: endOfDay(endDay), label: `${shortDate(day, now)} to ${shortDate(endDay, now)}` } : queryRange(f.date, day, now),
  };
}
