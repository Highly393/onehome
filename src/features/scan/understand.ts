import * as chrono from 'chrono-node';

/**
 * Reads the text of a snapped document and works out what it is and what the
 * family might want to do about it. Runs entirely on the phone: no network,
 * no AI service, so the document never leaves the household.
 */

export type DocKind = 'school' | 'appointment' | 'bill' | 'invitation' | 'receipt' | 'travel' | 'letter';

export const docKindMeta: Record<DocKind, { label: string; article: string }> = {
  school: { label: 'School letter', article: 'a school letter' },
  appointment: { label: 'Appointment', article: 'an appointment letter' },
  bill: { label: 'Bill', article: 'a bill' },
  invitation: { label: 'Invitation', article: 'an invitation' },
  receipt: { label: 'Receipt', article: 'a receipt' },
  travel: { label: 'Travel booking', article: 'a travel booking' },
  letter: { label: 'Document', article: 'a document' },
};

export type SuggestionType = 'event' | 'task';

export interface Suggestion {
  id: string;
  type: SuggestionType;
  title: string;
  start: Date;
  /** False when the document gave a time of day. */
  allDay: boolean;
  /** The line of the document the date came from, shown so people can check it. */
  source: string;
}

export interface Amount {
  currency: string;
  value: number;
  text: string;
}

export interface Understanding {
  kind: DocKind;
  title: string;
  summary: string;
  suggestions: Suggestion[];
  amounts: Amount[];
  phones: string[];
  emails: string[];
}

const KEYWORDS: Record<Exclude<DocKind, 'letter'>, string[]> = {
  school: ['school', 'pupil', 'student', 'class', 'grade', 'year group', 'term', 'teacher', 'headteacher', 'principal', 'parents', 'uniform', 'trip', 'homework', 'pta', 'nursery', 'curriculum', 'exam', 'sports day', 'parent-teacher'],
  appointment: ['appointment', 'clinic', 'hospital', 'doctor', 'dr ', 'dentist', 'dental', 'surgery', 'patient', 'vaccination', 'check-up', 'checkup', 'consultation', 'please arrive', 'pharmacy'],
  bill: ['invoice', 'bill', 'amount due', 'total due', 'balance due', 'due date', 'pay by', 'payment due', 'account number', 'outstanding', 'direct debit', 'statement', 'utility', 'electricity', 'water', 'subscription'],
  invitation: ['invite', 'invited', 'invitation', 'party', 'rsvp', 'celebrate', 'join us', 'wedding', 'birthday', 'celebration', 'please come'],
  receipt: ['receipt', 'thank you for your purchase', 'thank you for shopping', 'subtotal', 'change due', 'cashier', 'vat no', 'trn', 'card ending', 'paid'],
  travel: ['flight', 'boarding', 'departure', 'arrival', 'gate', 'booking reference', 'check-in', 'check in', 'hotel', 'reservation', 'pnr', 'itinerary', 'terminal'],
};

/** Words on a line that make a date a deadline (a to-do) rather than an occasion. */
const DEADLINE = /\b(due|pay(?:ment)? by|deadline|rsvp|reply by|respond by|return(?:ed)? by|submit|hand in|sign(?:ed)? and return|by no later than|no later than|before|expires?|expiry|renew(?:al)?|last day)\b|\b(?:return\w*|pay\w*|send|sign\w*|reply|bring)\b.{0,60}\bby\b/i;

// The lookbehind keeps "hours 8" from reading as rupees.
const CURRENCY = /(?<![A-Za-z])(AED|SAR|QAR|KWD|BHD|OMR|USD|GBP|EUR|INR|PKR|Dhs?\.?|Rs\.?|[$£€₹])\s?(\d{1,3}(?:[,\s]\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)|(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?(AED|SAR|QAR|KWD|BHD|OMR|USD|GBP|EUR|INR|PKR|Dhs?)\b/gi;

const PHONE = /(?:\+\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)\d{3,4}[\s-]?\d{3,4}/g;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;

function normalise(lines: string[]): string[] {
  return lines
    .flatMap((l) => l.split(/\r?\n/))
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 0);
}

export function classify(text: string): DocKind {
  const t = ` ${text.toLowerCase()} `;
  let best: DocKind = 'letter';
  let bestScore = 0;
  for (const [kind, words] of Object.entries(KEYWORDS) as [Exclude<DocKind, 'letter'>, string[]][]) {
    const score = words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
    if (score > bestScore) {
      best = kind;
      bestScore = score;
    }
  }
  return bestScore >= 1 ? best : 'letter';
}

export function findAmounts(text: string): Amount[] {
  const out: Amount[] = [];
  for (const m of text.matchAll(CURRENCY)) {
    const rawCur = (m[1] ?? m[4] ?? '').replace(/\.$/, '');
    const rawVal = (m[2] ?? m[3] ?? '').replace(/[,\s]/g, '');
    const value = Number(rawVal);
    if (!Number.isFinite(value) || value <= 0) continue;
    const symbols: Record<string, string> = { $: 'USD', '£': 'GBP', '€': 'EUR', '₹': 'INR', Dh: 'AED', Dhs: 'AED', Rs: 'INR' };
    const currency = symbols[rawCur] ?? rawCur.toUpperCase();
    out.push({ currency, value, text: m[0].trim() });
  }
  return out;
}

/** The largest amount is usually the total. */
export function mainAmount(amounts: Amount[]): Amount | null {
  return amounts.reduce<Amount | null>((best, a) => (!best || a.value > best.value ? a : best), null);
}

function looksLikeHeading(line: string): boolean {
  if (line.length < 4 || line.length > 60) return false;
  if (/^(dear|to|from|date|ref|tel|phone|email|www\.|http)/i.test(line)) return false;
  if (/\d{3,}/.test(line)) return false;
  if (chrono.parse(line).length) return false;
  return /[a-z]/i.test(line);
}

const SUBJECT = /^(re|subject|regarding|about)\s*[:-]\s*/i;

export function pickTitle(lines: string[], kind: DocKind): string {
  const subject = lines.find((l) => SUBJECT.test(l));
  if (subject) return tidy(subject.replace(SUBJECT, ''));
  // Prefer a heading that names the occasion, then any heading-like line.
  const words = kind === 'letter' ? [] : KEYWORDS[kind];
  const named = lines.slice(0, 12).find((l) => looksLikeHeading(l) && words.some((w) => l.toLowerCase().includes(w.trim())));
  const heading = named ?? lines.slice(0, 6).find(looksLikeHeading);
  return heading ? tidy(heading) : docKindMeta[kind].label;
}

function tidy(s: string): string {
  const t = s.replace(/[\s:;,.\-–—]+$/, '').replace(/^[\s:;,.\-–—•*]+/, '').trim();
  if (!t) return t;
  // Shout-case headings read badly in a calendar.
  const caps = t === t.toUpperCase() && /[A-Z]{3}/.test(t);
  const out = caps ? t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : t;
  return out.length > 80 ? `${out.slice(0, 77).trimEnd()}…` : out;
}

function titleFromLine(line: string, dateText: string, fallback: string): string {
  const rest = tidy(
    line
      .replace(dateText, ' ')
      .replace(/\b(on|at|from|by|before|until|date|time|when|day)\s*[:-]?\s*$/i, '')
      .replace(/^\s*(on|at|date|time|when)\s*[:-]\s*/i, '')
      .replace(/\s+/g, ' '),
  );
  // A line that is only a label like "Date:" says nothing; use the document's title.
  if (rest.length < 4 || /^(date|time|when|day|on|at)$/i.test(rest)) return fallback;
  return rest;
}

function hasTime(r: chrono.ParsedResult): boolean {
  return r.start.isCertain('hour');
}

const STRICT_GB = new chrono.Chrono(chrono.en.configuration.createConfiguration(true, true));

/** British-style day-first dates unless the phone is set to US English. */
function parsers(locale?: string): [chrono.Chrono, chrono.Chrono] {
  return locale === 'en-US' ? [chrono.casual, chrono.strict] : [chrono.en.GB, STRICT_GB];
}

const hasDay = (r: chrono.ParsedResult) => r.start.isCertain('day') || r.start.isCertain('weekday');

/**
 * Casual parsing catches "next Friday" but can glue a word like "evening" onto a
 * real date and lose the day. When that happens, read the same words strictly.
 */
function parseLine(line: string, ref: Date, locale?: string): chrono.ParsedResult[] {
  const [casual, strict] = parsers(locale);
  return casual.parse(line, ref, { forwardDate: true }).flatMap((r) =>
    hasDay(r) ? [r] : strict.parse(r.text, ref, { forwardDate: true }).filter(hasDay),
  );
}

export function understand(rawLines: string[], ref: Date = new Date(), locale?: string): Understanding {
  const lines = normalise(rawLines);
  const text = lines.join('\n');
  const kind = classify(text);
  const title = pickTitle(lines, kind);
  const amounts = findAmounts(text);
  const emails = [...new Set(text.match(EMAIL) ?? [])];
  const phones = [...new Set((text.match(PHONE) ?? []).map((p) => p.trim()).filter((p) => p.replace(/\D/g, '').length >= 7))].filter(
    (p) => !emails.some((e) => e.includes(p)),
  );

  const yesterday = new Date(ref.getTime() - 86_400_000);
  const seen = new Set<string>();
  const suggestions: Suggestion[] = [];

  lines.forEach((line, i) => {
    // Receipts record the past; their dates are not plans.
    if (kind === 'receipt') return;
    // Bare numbers or times without a day ("Room 12", "3pm") are dropped by parseLine.
    // A comma before a time range would split the date from its hours.
    const when = line.replace(/,(?=\s*\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm|-|–|to)\b)/gi, '');
    for (const r of parseLine(when, ref, locale)) {
      // "Arrive 10 minutes early", "24 hours' notice": a length of time, not a date.
      if (/\b\d+\s*(?:minutes?|mins?|hours?|hrs?)\b/i.test(r.text) && !/\d\s*[ap]m\b|\d[:.]\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|day\b/i.test(r.text)) continue;
      const start = r.start.date();
      if (start < yesterday) continue;
      const deadline = DEADLINE.test(line) || (kind === 'bill' && amounts.length > 0);
      // A date on a line of its own takes its meaning from the line before.
      const lineTitle = titleFromLine(when, r.text, '');
      const context = lineTitle || (i > 0 ? titleFromLine(lines[i - 1]!, '', '') : '');
      let t = context || title;
      if (deadline && kind === 'bill') {
        const total = mainAmount(amounts);
        t = total ? `Pay ${title}: ${total.currency} ${formatValue(total.value)}` : `Pay ${title}`;
      }
      const type: SuggestionType = deadline ? 'task' : 'event';
      const allDay = !hasTime(r);
      const key = `${type}|${start.toDateString()}|${allDay ? '' : start.toTimeString().slice(0, 5)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push({ id: key, type, title: t, start, allDay, source: line });
    }
  });

  suggestions.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { kind, title, summary: summarise(kind, title, suggestions, amounts), suggestions, amounts, phones, emails };
}

function formatValue(v: number): string {
  return Number.isInteger(v) ? v.toLocaleString('en') : v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function summarise(kind: DocKind, title: string, suggestions: Suggestion[], amounts: Amount[]): string {
  const parts: string[] = [];
  const about = title && title !== docKindMeta[kind].label ? ` about “${title}”` : '';
  parts.push(`This looks like ${docKindMeta[kind].article}${about}.`);
  const total = mainAmount(amounts);
  if (total && (kind === 'bill' || kind === 'receipt' || kind === 'school')) {
    parts.push(kind === 'receipt' ? `Total ${total.currency} ${formatValue(total.value)}.` : `It mentions ${total.currency} ${formatValue(total.value)}.`);
  }
  const tasks = suggestions.filter((s) => s.type === 'task');
  const events = suggestions.filter((s) => s.type === 'event');
  if (tasks[0]) parts.push(`Something needs doing by ${shortDate(tasks[0].start)}.`);
  if (events.length === 1) parts.push(`There’s one date to remember: ${shortDate(events[0]!.start)}.`);
  else if (events.length > 1) parts.push(`There are ${events.length} dates to remember, starting ${shortDate(events[0]!.start)}.`);
  if (!suggestions.length && kind !== 'receipt') parts.push('No upcoming dates were found.');
  return parts.join(' ');
}
