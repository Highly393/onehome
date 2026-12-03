import { parseQuickAdd } from '@/features/lists/quick-add';
import { startOfDay } from '@/lib/dates';
import type { EventCategory, ListKind, Recurrence, ReminderScope, TaskPriority } from '@/lib/models';

import { normalise, parseWhen, shortDate, type QueryRange, type When } from './when';

/**
 * Turns one typed or spoken request into an action OneHome AI can show on a
 * confirmation card, using fixed rules on the phone. Nothing is saved here and
 * nothing leaves the phone. Tested in src/__tests__/assistant-understand.test.ts.
 */

export interface AssistantMember {
  id: string;
  name: string;
}
export interface AssistantList {
  id: string;
  name: string;
  kind: ListKind;
}
export interface Context {
  now: Date;
  selfId: string;
  members: AssistantMember[];
  lists: AssistantList[];
  /** "5/6" is 5 June unless the phone uses the US order. */
  dayFirst?: boolean;
}

export interface EventDraft {
  title: string;
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  recurrence: Recurrence;
  until: Date | null;
  category: EventCategory;
  location: string | null;
  memberIds: string[];
}
export interface TaskDraft {
  title: string;
  dueAt: Date | null;
  assigneeId: string | null;
  priority: TaskPriority;
  recurrence: Recurrence;
}
export interface ReminderDraft {
  title: string;
  at: Date | null;
  scope: ReminderScope;
}
export interface ListDraft {
  listId: string | null;
  /** Name for a new list when the household has none that fits. */
  listName: string;
  items: { name: string; quantity: string | null }[];
}
export interface NoteDraft {
  title: string;
  body: string;
}

export type AskTopic = 'calendar' | 'next' | 'free' | 'tasks' | 'reminders' | 'list' | 'meals' | 'find';

/** Readings that had more than one meaning, and problems that block saving. */
interface Checks {
  notes: string[];
  errors: string[];
}

export type Intent =
  | ({ type: 'event'; draft: EventDraft } & Checks)
  | ({ type: 'task'; draft: TaskDraft } & Checks)
  | ({ type: 'reminder'; draft: ReminderDraft } & Checks)
  | ({ type: 'list'; draft: ListDraft } & Checks)
  | ({ type: 'note'; draft: NoteDraft } & Checks)
  | ({ type: 'meals'; week: 'this' | 'next' } & Checks)
  | ({ type: 'complete'; query: string } & Checks)
  | ({ type: 'move'; query: string; when: When } & Checks)
  | ({ type: 'cancel'; query: string; day: Date | null } & Checks)
  | ({ type: 'ask'; topic: AskTopic; range: QueryRange | null; query: string; memberId: string | null } & Checks)
  | { type: 'help'; notes: []; errors: [] }
  | { type: 'unclear'; text: string; reason: string; notes: []; errors: [] };

// ---------------------------------------------------------------------------
// Helpers

const capitalise = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** Words that are glue once the date and time have been taken out. */
const DANGLING = /\s*\b(on|at|for|from|by|in|the|this|next|until|till|starting|beginning|every|each|due|before|around|about|is|are|will be|to|and|with|of|between|starts?|scheduled|please|then|also)\s*$/i;
const LEADING = /^\s*(on|at|for|to|that|about|please|and|then|also)\b\s*/i;

export function tidyTitle(raw: string): string {
  let t = raw.replace(/\s+/g, ' ').trim();
  t = t.replace(/[\s,.;:!?-]+$/g, '').replace(/^[\s,.;:!?-]+/g, '');
  for (let i = 0; i < 6; i++) {
    const before = t;
    t = t.replace(DANGLING, '').replace(LEADING, '').replace(/[\s,.;:!?-]+$/g, '').trim();
    if (t === before) break;
  }
  return capitalise(t).slice(0, 120);
}

/** Strips "can you", "please", "hey OneHome" and similar from the front. */
export function stripPolite(s: string): string {
  let t = s.trim();
  for (let i = 0; i < 4; i++) {
    const before = t;
    t = t
      .replace(/^(?:hey|hi|ok|okay|hello)\s+(?:one\s*home(?:\s+ai)?|assistant)[,!.]?\s*/i, '')
      .replace(/^(?:one\s*home(?:\s+ai)?)[,:!]?\s+/i, '')
      .replace(/^(?:please|pls|plz|kindly)\s+/i, '')
      .replace(/^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i, '')
      .replace(/^(?:i\s+(?:want|would\s+like|'d\s+like|wanna)\s+(?:you\s+)?to\s+)(?=add|schedule|book|set|create|make|put|plan|remind|move|cancel|delete)/i, '')
      .replace(/^(?:help\s+me\s+)(?=add|schedule|book|set|create|make|put|plan)/i, '')
      .replace(/^(?:let's|lets)\s+(?=add|schedule|book|set|create|make|put|plan)/i, '')
      .replace(/[,\s]+(?:please|thanks|thank you|thx|cheers)[.!]*$/i, '')
      .trim();
    if (t === before) break;
  }
  return t;
}

interface MemberHit {
  id: string;
  start: number;
  end: number;
}

/** Finds household members named in the text ("Omar", "Omar's", "omar"). First names count. */
export function findMembers(text: string, members: AssistantMember[]): MemberHit[] {
  const hits: MemberHit[] = [];
  const lower = text.toLowerCase();
  const seen = new Set<string>();
  // Longer names first so "Omar Khan" wins over "Omar".
  const names = members
    .flatMap((m) => {
      const full = m.name.trim().toLowerCase();
      const first = full.split(/\s+/)[0] ?? '';
      return [...new Set([full, first])].filter((n) => n.length >= 2).map((n) => ({ id: m.id, n }));
    })
    .sort((a, b) => b.n.length - a.n.length);
  // A first name shared by two people is ambiguous; it is left out.
  const firstCount = new Map<string, number>();
  for (const m of members) {
    const f = m.name.trim().toLowerCase().split(/\s+/)[0] ?? '';
    firstCount.set(f, (firstCount.get(f) ?? 0) + 1);
  }
  const taken: [number, number][] = [];
  for (const { id, n } of names) {
    if (!n.includes(' ') && (firstCount.get(n) ?? 0) > 1) continue;
    const re = new RegExp(`(?<![\\w])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:'s|s')?(?![\\w])`, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(lower))) {
      const s = m.index;
      const e = s + m[0].length;
      if (taken.some(([a, b]) => s < b && e > a)) continue;
      taken.push([s, e]);
      if (!seen.has(id)) {
        hits.push({ id, start: s, end: e });
        seen.add(id);
      }
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

const EVERYONE = /\b(everyone|everybody|the\s+(?:whole\s+)?family|all\s+of\s+us|whole\s+family|the\s+whole\s+house(?:hold)?|the\s+kids\s+and\s+us)\b/i;

const CATEGORY_WORDS: [EventCategory, RegExp][] = [
  ['birthday', /\b(birthday|bday|b-day)\b/i],
  ['appointment', /\b(dentist|doctor|doctors|gp|clinic|hospital|appointment|appt|check-?up|vaccin\w*|jab|therapy|therapist|physio\w*|optician|eye test|scan|blood test|vet|haircut|hairdresser|barber|salon)\b/i],
  ['school', /\b(school|parents'? evening|parent[- ]teacher|pta|homework|exam|exams|test day|class|lesson|tuition|tutor|nursery|kindergarten|sports day|term|graduation)\b/i],
  ['travel', /\b(flight|fly|flying|trip|travel|airport|train|ferry|cruise|check-?in)\b/i],
  ['holiday', /\b(holiday|vacation|eid|diwali|christmas|ramadan|new year|easter|onam|pongal|holi|national day)\b/i],
  ['work', /\b(meeting|work|office|client|standup|stand-up|interview|conference|call with|zoom|teams call|deadline|presentation)\b/i],
  ['social', /\b(party|dinner with|lunch with|brunch|playdate|play date|visit|visiting|wedding|bbq|barbecue|picnic|gathering|drinks|coffee with|sleepover)\b/i],
];

export function guessCategory(title: string): EventCategory {
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(title)) return cat;
  return 'general';
}

const KEEP_TOGETHER = ['mac and cheese', 'fish and chips', 'salt and pepper', 'bread and butter', 'oil and vinegar', 'sweet and sour', 'peanut butter and jelly', 'rice and peas', 'pen and paper', 'cookies and cream'];

/** "milk, 2 kg rice and eggs" → three items with quantities. */
export function splitItems(text: string): { name: string; quantity: string | null }[] {
  let t = ` ${text.trim()} `;
  const keep: string[] = [];
  for (const k of KEEP_TOGETHER) {
    t = t.replace(new RegExp(k, 'gi'), (m) => {
      keep.push(m);
      return `\u0001${keep.length - 1}\u0001`;
    });
  }
  return t
    .split(/\s*(?:,|;|\n|\band\b|&|\bplus\b|\balso\b)\s*/i)
    .map((s) => s.replace(/\u0001(\d+)\u0001/g, (_, i) => keep[Number(i)]!).trim())
    .map((s) => s.replace(/^(?:some|a\s+few|a\s+bit\s+of|more|the|a|an)\s+/i, '').replace(/[.!?]+$/, '').trim())
    .filter((s) => s.length > 0)
    .map((s) => {
      const { name, quantity } = parseQuickAdd(s);
      return { name: capitalise(name).slice(0, 120), quantity: quantity ? quantity.slice(0, 30) : null };
    })
    .slice(0, 30);
}

function pickList(target: string | null, lists: AssistantList[]): { listId: string | null; listName: string; note: string | null } {
  const t = (target ?? '').toLowerCase().replace(/\b(the|my|our|list|lists)\b/g, '').replace(/\s+/g, ' ').trim();
  if (t) {
    const exact = lists.find((l) => l.name.toLowerCase() === t);
    if (exact) return { listId: exact.id, listName: exact.name, note: null };
    const partial = lists.find((l) => l.name.toLowerCase().includes(t) || t.includes(l.name.toLowerCase()));
    if (partial) return { listId: partial.id, listName: partial.name, note: null };
  }
  const groceryWords = !t || /^(shopping|grocery|groceries|food|supermarket|shop|basket|cart)$/.test(t);
  if (groceryWords) {
    const grocery = lists.find((l) => l.kind === 'grocery') ?? lists.find((l) => /shop|grocer/i.test(l.name));
    if (grocery) return { listId: grocery.id, listName: grocery.name, note: null };
    return { listId: null, listName: 'Shopping', note: 'There is no shopping list yet, so I will make one called Shopping.' };
  }
  return { listId: null, listName: capitalise(t).slice(0, 60), note: `There is no “${capitalise(t)}” list yet, so I will make one.` };
}

/** Pulls "at <place>" out of an event title once the time words are gone. */
function splitLocation(title: string): { title: string; location: string | null } {
  const m = /^(.+?)\s+(?:at|@)\s+(?!home\b)(.{2,80})$/i.exec(title);
  if (!m) return { title, location: null };
  const place = tidyTitle(m[2]!);
  const rest = tidyTitle(m[1]!);
  if (!rest || !place) return { title, location: null };
  return { title: rest, location: place };
}

function checksFrom(w: When): Checks {
  return { notes: [...w.notes], errors: [...w.errors] };
}

const DAY_END = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59);

// ---------------------------------------------------------------------------
// Builders

function buildEvent(body: string, ctx: Context, opts: { titleHint?: string } = {}): Intent {
  const w = parseWhen(body, ctx.now, { dayFirst: ctx.dayFirst });
  const checks = checksFrom(w);
  let raw = w.rest
    .replace(/^(?:a|an|the)\s+(?:new\s+)?(?:event|calendar\s+event|entry)\s*(?:called|named|for|about|:)?\s*/i, '')
    .replace(/^(?:new\s+)?(?:event|calendar\s+event)\s*(?:called|named|for|about|:)\s*/i, '')
    .replace(/^(?:a|an)\s+/i, '')
    .replace(/\s+(?:to|in|on|into)\s+(?:the|my|our)\s+(?:family\s+)?calendar\b/i, '')
    .replace(/\s+(?:in|on)\s+(?:the\s+)?(?:family\s+)?calendar\b/i, '');
  // "I have a dentist appointment", "We're going to the zoo", "Omar has football": the people go to the event.
  const extraIds: string[] = [];
  const who = /^(i|we|i've|we've|i'm|we're|i am|we are)\s+(?:have\s+got|have|got|has|'ve\s+got)?\s*(?:a|an)?\s+/i.exec(raw);
  const going = /^(?:i'm|we're|i\s+am|we\s+are)\s+(?=going\b)/i.exec(raw);
  if (going) {
    if (/^i/i.test(going[0])) extraIds.push(ctx.selfId);
    raw = raw.slice(going[0].length);
  } else if (who && /\b(have|got|has)\b/i.test(who[0])) {
    if (/^i/i.test(who[1]!)) extraIds.push(ctx.selfId);
    raw = raw.slice(who[0].length);
  } else {
    const named = /^(\w+(?:\s+\w+)?)\s+(?:has|have|has\s+got|is\s+going\s+to|is\s+at|is\s+doing)\s+(?:a\s+|an\s+|his\s+|her\s+|their\s+)?/i.exec(raw);
    const hit = named ? findMembers(named[1]!, ctx.members)[0] : undefined;
    if (hit && named![1]!.split(/\s+/).length <= 2 && findMembers(named![1]!, ctx.members).length === 1) {
      extraIds.push(hit.id);
      raw = raw.slice(named![0].length);
    }
  }
  const everyone = EVERYONE.test(raw);
  raw = raw.replace(EVERYONE, ' ').replace(/\s+for\s+(?=\s*$)/, ' ');
  const hits = [...extraIds.map((id) => ({ id, start: -1, end: -1 })), ...findMembers(raw, ctx.members).filter((h) => !extraIds.includes(h.id))];
  let memberIds = everyone ? ctx.members.map((m) => m.id) : hits.map((h) => h.id);
  if (!everyone && /(?<![\w'])(my|i|me)(?![\w'])/i.test(raw) && !memberIds.includes(ctx.selfId)) memberIds = [ctx.selfId, ...memberIds];
  // "is" left over from "Layla's birthday is on 5 March".
  raw = raw.replace(/\s+(?:is|are|will\s+be)\s*$/i, '').replace(/\s+(?:is|are)\s+(?=at\s)/i, ' ');
  let title = tidyTitle(raw);
  const loc = splitLocation(title);
  title = loc.title;
  if (!title) title = opts.titleHint ?? '';
  const category = guessCategory(title);
  let { start, end, allDay, recurrence } = w;
  if (category === 'birthday') {
    if (start && !w.hasTime) allDay = true;
    if (recurrence === 'none' && !/\bparty\b/i.test(title)) {
      recurrence = 'yearly';
      checks.notes.push('Birthdays repeat every year.');
    }
  }
  if (!start) checks.errors.push('When is it? Pick a date on the card.');
  if (!title) checks.errors.push('What should I call it?');
  if (start && !allDay && !end) end = new Date(start.getTime() + 60 * 60_000);
  if (start && allDay) end = end ?? start;
  if (start && allDay && !w.hasDate) allDay = false;
  if (start && allDay) checks.notes.push('No time given, so it is an all-day event.');
  return {
    type: 'event',
    draft: { title, start, end, allDay, recurrence, until: w.until, category, location: loc.location, memberIds },
    ...checks,
  };
}

function buildTask(body: string, ctx: Context, assigneeId: string | null): Extract<Intent, { type: 'task' }> {
  const w = parseWhen(body, ctx.now, { dayFirst: ctx.dayFirst });
  const checks = checksFrom(w);
  let raw = w.rest;
  let priority: TaskPriority = 'normal';
  if (/\b(urgent|urgently|asap|as soon as possible|right away|immediately)\b/i.test(raw)) priority = 'urgent';
  else if (/\b(important|high priority|priority)\b/i.test(raw)) priority = 'high';
  else if (/\b(low priority|whenever|no rush|sometime)\b/i.test(raw)) priority = 'low';
  raw = raw.replace(/\b(urgent(?:ly)?|asap|as soon as possible|right away|immediately|important|high priority|low priority|whenever|no rush|it's)\b/gi, ' ');
  raw = raw
    .replace(/^(?:a|an|the)?\s*(?:new\s+)?(?:task|to-?do|todo|chore|job)s?\s*(?:called|named|for|to|:)?\s*/i, '')
    .replace(/\s+(?:to|on|in|into)\s+(?:the|my|our|his|her|their)\s+(?:task\s*list|tasks|to-?do\s*list|to-?dos|todo\s*list|chores)\b/i, '')
    .replace(/^(?:to)\s+/i, '');
  let title = tidyTitle(raw);
  let dueAt = w.start;
  if (dueAt && w.allDay) {
    dueAt = DAY_END(dueAt);
    checks.notes.push(`No time given, so it is due by the end of ${shortDate(dueAt, ctx.now)}.`);
  }
  if (!title) {
    checks.errors.push('What is the task?');
    title = '';
  }
  return { type: 'task', draft: { title, dueAt, assigneeId, priority, recurrence: dueAt ? w.recurrence : 'none' }, ...checks };
}

function buildReminder(body: string, ctx: Context, scope: ReminderScope): Intent {
  const w = parseWhen(body, ctx.now, { dayFirst: ctx.dayFirst });
  const checks = checksFrom(w);
  const title = tidyTitle(w.rest.replace(/^(?:to|about|that|of)\s+/i, '').replace(/^(?:a|an)\s+reminder\s+(?:to|for|about)?\s*/i, ''));
  let at = w.start;
  if (at && w.allDay) {
    // A day with no time: remind at 9 in the morning, said on the card.
    at = new Date(at.getFullYear(), at.getMonth(), at.getDate(), 9, 0);
    checks.notes.push(`No time given, so I set it for 9 am on ${shortDate(at, ctx.now)}.`);
  }
  if (!at) checks.errors.push('When should I remind you? Pick a time on the card.');
  else if (at <= ctx.now) checks.errors.push('That time has already passed. Pick a time in the future.');
  if (w.recurrence !== 'none') checks.notes.push('Reminders go off once. For a repeating one, add a repeating task or event.');
  if (!title) checks.errors.push('What should I remind you about?');
  return { type: 'reminder', draft: { title, at, scope }, ...checks };
}

function buildNote(body: string): Intent {
  const text = body.replace(/^(?:that|this)\s*:?\s+/i, '').trim();
  const clean = capitalise(text.replace(/[\s.]+$/, ''));
  if (!clean) return { type: 'note', draft: { title: '', body: '' }, notes: [], errors: ['What should I remember?'] };
  // "the wifi password is sunflower42" → title "Wifi password".
  const isMatch = /^(?:the\s+|our\s+|my\s+)?(.{2,60}?)\s+(?:is|are|=|was|goes)\s+(.+)$/i.exec(clean);
  const title = isMatch ? capitalise(isMatch[1]!.replace(/^(?:the|our|my)\s+/i, '')) : capitalise(clean.split(/\s+/).slice(0, 6).join(' '));
  return { type: 'note', draft: { title: title.slice(0, 120), body: `${clean}.`.slice(0, 5000) }, notes: [], errors: [] };
}

// ---------------------------------------------------------------------------
// Questions

const QUESTION_START = /^(what|what's|whats|what're|when|when's|whens|who|who's|whos|where|where's|which|how\s+many|how\s+much|how's|anything|any|show|list|tell\s+me|check|give\s+me|read\s+me|whose|remind\s+me\s+what|is\s+there|are\s+there)\b/i;
const AUX_START = /^(?:(?:do|does|did|have|has|will|can|could)\s+(?:i|we|you|they|he|she|it|anyone|anybody|someone|somebody|there)|(?:is|are|am|was|were)\s+(?:i|we|you|they|he|she|it|anyone|anybody|someone|somebody|there|my|our|the))\b/i;

function looksLikeQuestion(t: string, ctx: Context): boolean {
  if (/\?\s*$/.test(t)) return true;
  if (QUESTION_START.test(t)) return !/^(list|check)\s+(?:off|out)\b/i.test(t);
  if (AUX_START.test(t)) return true;
  // "does Omar have …", "is Layla free …"
  const aux = /^(do|does|did|is|are|has|have|will)\s+(\w+)/i.exec(t);
  if (aux && findMembers(aux[2]!, ctx.members).length) return true;
  return false;
}

function buildQuestion(t: string, ctx: Context): Intent {
  const w = parseWhen(t, ctx.now, { dayFirst: ctx.dayFirst });
  const lower = t.toLowerCase();
  const hits = findMembers(t, ctx.members);
  let memberId = hits[0]?.id ?? null;
  if (!memberId && /(?<![\w'])(i|my|me|am\s+i)(?![\w'])/i.test(lower)) memberId = ctx.selfId;
  const range = w.range;
  const notes = w.notes;
  const errors = w.errors;
  const base = { range, memberId, notes, errors } as const;

  if (/\b(what('s|s| is)?\s+(next|coming\s+up|up\s+next)|next\s+(event|thing|appointment)|coming\s+up)\b/i.test(lower)) {
    return { type: 'ask', topic: 'next', query: '', ...base };
  }
  if (/\b(tasks?|to-?dos?|todo|chores?|overdue|jobs)\b/i.test(lower)) return { type: 'ask', topic: 'tasks', query: '', ...base };
  if (/\breminders?\b/i.test(lower)) return { type: 'ask', topic: 'reminders', query: '', ...base };
  if (/\b(shopping|grocer\w*|buy|need\s+to\s+get|need\s+from\s+the\s+shop|lists?)\b/i.test(lower) || /\bdo\s+we\s+need\b/i.test(lower)) {
    const target = /\bon\s+(?:the|my|our)\s+(.+?)\s+list\b/i.exec(lower)?.[1] ?? null;
    return { type: 'ask', topic: 'list', query: target ?? '', ...base };
  }
  if (/\b(dinner|lunch|breakfast|eating|eat|meals?|cook|cooking|menu|food)\b/i.test(lower) && !/\b(with|at)\b.*\b(dinner|lunch)\b/i.test(lower)) {
    return { type: 'ask', topic: 'meals', query: '', ...base };
  }
  if (/\b(free|available|busy|any\s+time|spare\s+time|a\s+gap)\b/i.test(lower)) return { type: 'ask', topic: 'free', query: '', ...base };
  // "when is the dentist", "when's Layla's birthday"
  const when = /^(?:when(?:'s|s|\s+is|\s+are|\s+was|\s+will)?|what\s+(?:day|time|date)\s+(?:is|are|was))\s+(.+?)\??$/i.exec(t.trim());
  if (when) {
    return { type: 'ask', topic: 'calendar', query: tidyTitle(parseWhen(when[1]!, ctx.now).rest.replace(/^(?:the|my|our)\s+/i, '')), ...base };
  }
  if (range || /\b(on|happening|planned|plans|schedule|calendar|agenda|events?|appointments?|doing|going\s+on|have)\b/i.test(lower)) {
    return { type: 'ask', topic: 'calendar', query: '', ...base, range: range };
  }
  // Anything else is looked up in notes, events and tasks: "what's the wifi password".
  const query = tidyTitle(
    t
      .replace(/^(do\s+you\s+know|search\s+for|tell\s+me|remind\s+me|show\s+me|look\s+up|what\s+is|what\s+are|where\s+is|where\s+are|what's|whats|where's|who's|what|where|which|who|find)(?![\w'])/i, '')
      .replace(/^\s*(is|are|was|were)\b/i, '')
      .replace(/^\s*(the|our|my|a|an)\b/i, '')
      .replace(/\?+$/, ''),
  );
  return { type: 'ask', topic: 'find', query, ...base };
}

// ---------------------------------------------------------------------------
// Main entry

export function understand(input: string, ctx: Context): Intent {
  const original = stripPolite(normalise(input).replace(/\s+/g, ' ').trim());
  const t = original.replace(/[.!]+$/, '').trim();
  const lower = t.toLowerCase();

  if (!t) return { type: 'unclear', text: '', reason: 'Type or say what you need.', notes: [], errors: [] };
  if (/^(help|\?|what can you do|what do you do|how do(?:es)? (?:this|it|you) work|commands|examples?)\??$/i.test(lower)) {
    return { type: 'help', notes: [], errors: [] };
  }

  // Remember a fact: "remember the wifi password is …", "note that …". ("remember to …" is a to-do.)
  const remember = /^(?:remember|note\s+down|note|make\s+a\s+note(?:\s+that)?|take\s+a\s+note(?:\s+that)?|save\s+a\s+note(?:\s+that)?|jot\s+down|keep\s+in\s+mind|save\s+this|don't\s+forget\s+that|do\s+not\s+forget\s+that|for\s+the\s+record)\b[:,]?\s*(?!to\b)(.+)$/i.exec(t);
  if (remember && !/^(?:remember|don't\s+forget|do\s+not\s+forget)\s+to\b/i.test(lower)) {
    return buildNote(remember[1]!);
  }

  // Mark a task done: "mark bins as done", "I've done the bins", "tick off homework".
  const complete =
    /^(?:mark|set)\s+(.+?)\s+(?:as\s+)?(?:done|complete|completed|finished)$/i.exec(t) ??
    /^(?:tick\s+off|check\s+off|cross\s+off|complete|finish)\s+(.+)$/i.exec(t) ??
    /^(?:i(?:'ve|\s+have)?\s+)?(?:done|did|finished|completed)\s+(.+)$/i.exec(t) ??
    /^(.+?)\s+(?:is|are)\s+(?:done|finished|complete|completed)$/i.exec(t);
  if (complete && !/\b(list)\b/i.test(complete[1]!)) {
    return { type: 'complete', query: tidyTitle(complete[1]!.replace(/^(?:the|my|our)\s+(?:task\s+)?/i, '')), notes: [], errors: [] };
  }

  // Cancel an event: "cancel the dentist on Tuesday".
  const cancel = /^(?:cancel|delete|remove|call\s+off|scrap|drop)\s+(.+)$/i.exec(t);
  if (cancel && !/\b(from|off)\s+(?:the|my|our)?\s*.*\blist\b/i.test(lower) && !/\breminder\b/i.test(lower)) {
    const w = parseWhen(cancel[1]!, ctx.now, { dayFirst: ctx.dayFirst });
    const query = tidyTitle(w.rest.replace(/^(?:the|my|our|a|an)\s+/i, '').replace(/\b(event|appointment|meeting)\s*$/i, (m) => (w.rest.trim().split(/\s+/).length > 1 ? '' : m)));
    return { type: 'cancel', query, day: w.start && w.hasDate ? startOfDay(w.start) : null, notes: w.notes, errors: query ? w.errors : [...w.errors, 'Which event should I cancel?'] };
  }

  // Move an event: "move the dentist to Thursday at 3pm".
  const move = /^(?:move|reschedule|re-schedule|push|postpone|shift|bring\s+forward|change|switch)\s+(.+?)\s+(?:to|till|until|for|on)\s+(.+)$/i.exec(t);
  if (move) {
    const w = parseWhen(move[2]!, ctx.now, { dayFirst: ctx.dayFirst });
    if (w.start && w.rest.replace(/[\s,.]/g, '').length <= 3) {
      const from = parseWhen(move[1]!, ctx.now, { dayFirst: ctx.dayFirst });
      const query = tidyTitle(from.rest.replace(/^(?:the|my|our|a|an)\s+/i, ''));
      return { type: 'move', query, when: w, notes: w.notes, errors: query ? w.errors : [...w.errors, 'Which event should I move?'] };
    }
  }

  // Meals: "plan meals for next week", "make a meal plan".
  if (/\b(plan|make|create|sort\s+out|generate|do|suggest|fill)\b.*\b(meals?|meal\s+plan|menu|dinners?)\b|^meal\s+plan\b|\bwhat\s+should\s+we\s+(?:eat|cook|have)\b/i.test(lower) && !/\b(with|at)\s+\w+/.test(lower.replace(/\b(?:for|this|next)\s+week\b/g, ''))) {
    return { type: 'meals', week: /\bnext\s+week\b/i.test(lower) ? 'next' : 'this', notes: [], errors: [] };
  }

  if (looksLikeQuestion(t, ctx)) return buildQuestion(t, ctx);

  // Reminders: "remind me to call mum at 6pm", "set a reminder for…", "remind everyone…", "remind Omar to…"
  const remind = /^(?:remind|set\s+(?:a|an|me\s+a)\s+reminder|add\s+(?:a\s+)?reminder|create\s+(?:a\s+)?reminder|new\s+reminder|reminder)\b\s*(.*)$/i.exec(t);
  if (remind) {
    let body = remind[1]!.trim();
    let scope: ReminderScope = 'personal';
    const who = /^(me|us|everyone|everybody|the\s+family|the\s+whole\s+family|all\s+of\s+us)\b\s*/i.exec(body);
    if (who) {
      if (who[1]!.toLowerCase() !== 'me') scope = 'household';
      body = body.slice(who[0].length);
    } else {
      const named = /^(\w+(?:\s+\w+)?)\s+(?=to\b|about\b|that\b)/i.exec(body);
      const hit = named ? findMembers(named[1]!, ctx.members)[0] : undefined;
      if (hit && hit.id !== ctx.selfId) {
        // Reminders only alert the person who made them, so a reminder for someone else becomes their task.
        const intent = buildTask(body.slice(named![0].length).replace(/^(?:to|about|that)\s+/i, ''), ctx, hit.id);
        intent.notes.push(`Saved as a task for ${ctx.members.find((m) => m.id === hit.id)?.name ?? 'them'}, because reminders only alert the person who sets them.`);
        return intent;
      }
      if (hit && hit.id === ctx.selfId) body = body.slice(named![0].length);
    }
    body = body.replace(/^(?:for|to|about|that)\s+(?=\S)/i, (m) => (/^(for)\s+/i.test(m) ? '' : m));
    return buildReminder(body, ctx, scope);
  }
  // "remember to call the plumber at 5" / "don't forget to…"
  const todo = /^(?:remember|don't\s+forget|do\s+not\s+forget|dont\s+forget)\s+to\s+(.+)$/i.exec(t);
  if (todo) {
    const w = parseWhen(todo[1]!, ctx.now, { dayFirst: ctx.dayFirst });
    return w.hasTime ? buildReminder(todo[1]!, ctx, 'personal') : buildTask(todo[1]!, ctx, ctx.selfId);
  }

  // Lists: "add milk and eggs to the shopping list", "put bin bags on the household list".
  const addTo = /^(?:add|put|throw|stick|pop|include|write|jot)\s+(.+?)\s+(?:to|on|onto|in|into)\s+(?:the\s+|my\s+|our\s+)?(.+?)$/i.exec(t);
  if (addTo) {
    const target = addTo[2]!.trim();
    const isCalendar = /\b(calendar|diary|schedule|agenda)\b/i.test(target);
    const isTasks = /\b(tasks?|to-?dos?|todo|chores?|task\s*list|to-?do\s*list)\b/i.test(target);
    const listy = /\b(list|shopping|grocer\w*|basket|cart|trolley)\b/i.test(target) || ctx.lists.some((l) => l.name.toLowerCase() === target.toLowerCase().replace(/\s+list$/, ''));
    // Keep any date said after the target: "add X to the calendar on Friday".
    const whole = t.replace(/^\S+\s+/, '');
    if (isCalendar) return buildEvent(whole, ctx);
    if (isTasks) {
      const owner = findMembers(target, ctx.members)[0]?.id ?? (/\bmy\b/i.test(t) ? ctx.selfId : null);
      return buildTask(whole.replace(/\s+(?:to|on|in|into)\s+(?:\w+'s?)\s+(?:task\s*list|tasks|to-?do\s*list|to-?dos|todo\s*list|chores)\b/i, ''), ctx, owner);
    }
    if (listy) {
      const w = parseWhen(addTo[1]!, ctx.now);
      const items = splitItems(w.hasDate ? w.rest : addTo[1]!);
      const pick = pickList(target.replace(/\s+list$/i, ''), ctx.lists);
      return listIntent(items, pick);
    }
  }
  // Tasks: "add a task to clean the garage", "Omar needs to take the bins out", "ask Layla to tidy her room".
  const taskCmd = /^(?:add|create|new|make|set)?\s*(?:a\s+|an\s+)?(?:(?:new|urgent|important|quick|small|big)\s+)*(?:task|to-?do|todo|chore)s?\b[:,]?\s*(?:for\s+(\w+(?:\s+\w+)?)\s*[:,]?\s*)?(?:to\s+)?(.+)$/i.exec(t);
  if (taskCmd) {
    const forHit = taskCmd[1] ? findMembers(taskCmd[1], ctx.members)[0] : undefined;
    const body = forHit ? taskCmd[2]! : `${taskCmd[1] ? `for ${taskCmd[1]} ` : ''}${taskCmd[2]!}`;
    // "task for Omar to …" or "… for Omar" at the end
    const forEnd = /\s+for\s+(\w+(?:\s+\w+)?)\s*$/i.exec(body);
    const endHit = forEnd ? findMembers(forEnd[1]!, ctx.members)[0] : undefined;
    const assignee = forHit?.id ?? endHit?.id ?? null;
    const prefix = t.slice(0, t.length - taskCmd[2]!.length);
    const adj = /\b(urgent|important)\b/i.exec(prefix)?.[1];
    const cleaned = `${adj ? `${adj} ` : ''}${endHit && !forHit ? body.slice(0, forEnd!.index) : body}`;
    return buildTask(cleaned, ctx, assignee);
  }
  // "buy milk", "we need eggs", "we're out of bread", "get nappies"
  const need = /^(?:we\s+need(?:\s+to\s+(?:buy|get))?|need\s+to\s+buy|i\s+need\s+to\s+buy|we're\s+out\s+of|we\s+are\s+out\s+of|we've\s+run\s+out\s+of|we\s+have\s+run\s+out\s+of|out\s+of|run\s+out\s+of|buy|get\s+some|grab|pick\s+up\s+some|add)\s+(.+)$/i.exec(t);
  if (need) {
    const w = parseWhen(need[1]!, ctx.now);
    const verbIsAdd = /^add\b/i.test(t);
    if (!w.hasDate && !w.hasTime && !(verbIsAdd && looksLikeEvent(need[1]!))) {
      const tail = /^(.+?)\s+(?:from|at)\s+(?:the\s+)?(.+?)(?:\s+list)?$/i.exec(need[1]!);
      const items = splitItems(tail && !verbIsAdd ? tail[1]! : need[1]!);
      return listIntent(items, pickList(null, ctx.lists));
    }
  }

  const assign = /^assign\s+(.+?)\s+to\s+(\w+(?:\s+\w+)?)$/i.exec(t);
  if (assign) {
    const hit = findMembers(assign[2]!, ctx.members)[0];
    if (hit) return buildTask(assign[1]!, ctx, hit.id);
  }
  const askSomeone = /^(?:ask|tell|get|have)\s+(\w+(?:\s+\w+)?)\s+to\s+(.+)$/i.exec(t);
  if (askSomeone) {
    const hit = findMembers(askSomeone[1]!, ctx.members)[0];
    if (hit) return buildTask(askSomeone[2]!, ctx, hit.id);
  }
  const someoneMust = /^(\w+(?:\s+\w+)?)\s+(?:needs\s+to|has\s+to|must|should|is\s+to|have\s+to|need\s+to|gotta|got\s+to)\s+(.+)$/i.exec(t);
  if (someoneMust) {
    const who = someoneMust[1]!.toLowerCase();
    const self = /^(i|we)$/.test(who);
    const hit = self ? undefined : findMembers(someoneMust[1]!, ctx.members)[0];
    if (self || hit) return buildTask(someoneMust[2]!, ctx, self ? (who === 'i' ? ctx.selfId : null) : hit!.id);
  }
  const iNeed = /^(?:i\s+)?(?:need\s+to|have\s+to|must|should|gotta|got\s+to)\s+(.+)$/i.exec(t);
  if (iNeed) return buildTask(iNeed[1]!, ctx, ctx.selfId);

  // Events: "schedule a meeting with Omar tomorrow at 3", "dentist next Tuesday 4pm", "Layla's birthday is 5 March".
  const eventCmd = /^(?:schedule|book|set\s+up|arrange|organi[sz]e|plan|add|put|create|make|new|pencil\s+in|block\s+(?:out|off)|save|enter|log)\b\s*(?:in\s+)?(.*)$/i.exec(t);
  const body = eventCmd ? eventCmd[1]! : t;
  const w = parseWhen(body, ctx.now, { dayFirst: ctx.dayFirst });
  if (eventCmd || w.hasDate || w.hasTime || w.recurrence !== 'none') {
    if (!w.hasDate && !w.hasTime && w.recurrence === 'none' && eventCmd && !/\b(event|meeting|appointment|calendar)\b/i.test(body)) {
      return { type: 'unclear', text: t, reason: `Should “${tidyTitle(body)}” be an event, a task or a list item? Add a day or time for an event, or say “add … to the shopping list”.`, notes: [], errors: [] };
    }
    return buildEvent(body, ctx);
  }

  return {
    type: 'unclear',
    text: t,
    reason: `I'm not sure what to do with “${t.slice(0, 80)}”. Try “Dentist Tuesday at 4pm”, “Add milk to the shopping list”, “Remind me to call Mum at 6” or “What's on tomorrow?”.`,
    notes: [],
    errors: [],
  };
}

function looksLikeEvent(text: string): boolean {
  return /\b(event|meeting|appointment|calendar|party|dinner\s+with|lunch\s+with)\b/i.test(text);
}

function listIntent(items: { name: string; quantity: string | null }[], pick: ReturnType<typeof pickList>): Intent {
  const notes = pick.note ? [pick.note] : [];
  const errors = items.length ? [] : ['What should I add?'];
  return { type: 'list', draft: { listId: pick.listId, listName: pick.listName, items }, notes, errors };
}
