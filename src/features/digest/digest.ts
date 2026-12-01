/**
 * The family digest: today in a few plain sentences, built on the phone from
 * the household's own data. No AI and nothing leaves the device.
 */

export interface DigestEvent {
  title: string;
  start: Date;
  end: Date;
  allDay: boolean;
  category: string;
  people: string[];
}

export interface DigestTask {
  title: string;
  dueAt: Date | null;
  assignee: string | null;
}

export interface DigestInput {
  now: Date;
  events: DigestEvent[];
  openTasks: DigestTask[];
  meals: { slot: 'breakfast' | 'lunch' | 'dinner'; name: string }[];
  toBuy: number;
  unreadAnnouncements: number;
  nextBirthday?: { title: string; when: string } | null;
  formatTime: (d: Date) => string;
}

export type DigestIcon = 'calendar' | 'checkmark-circle' | 'alert-circle' | 'restaurant' | 'cart' | 'megaphone' | 'gift' | 'leaf';

export interface DigestLine {
  icon: DigestIcon;
  text: string;
}

export interface Digest {
  headline: string;
  lines: DigestLine[];
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildDigest(input: DigestInput): Digest {
  const { now, formatTime } = input;
  const weekday = now.toLocaleDateString(undefined, { weekday: 'long' });
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);

  const today = input.events
    .filter((e) => (sameDay(e.start, now) || (e.start < now && e.end > now)) && e.end > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
  const dueToday = input.openTasks.filter((t) => t.dueAt && t.dueAt >= new Date(now.getFullYear(), now.getMonth(), now.getDate()) && t.dueAt <= endOfToday);
  const overdue = input.openTasks.filter((t) => t.dueAt && t.dueAt < new Date(now.getFullYear(), now.getMonth(), now.getDate()));

  const busy = today.length + dueToday.length;
  const mood = busy >= 6 ? 'A full' : busy >= 3 ? 'A busy' : busy >= 1 ? 'A steady' : 'A quiet';
  const counts = [today.length ? plural(today.length, 'plan') : null, dueToday.length ? plural(dueToday.length, 'task') : null].filter(Boolean) as string[];
  const headline = counts.length ? `${mood} ${weekday}: ${listJoin(counts)}.` : `A quiet ${weekday}. Nothing booked.`;

  const lines: DigestLine[] = [];

  if (today.length) {
    const shown = today.slice(0, 3).map((e) => (e.allDay ? `${e.title} (all day)` : `${e.title} at ${formatTime(e.start)}`));
    const more = today.length > 3 ? `, plus ${today.length - 3} more` : '';
    lines.push({ icon: 'calendar', text: `${shown.join(', then ')}${more}.` });
  }

  if (dueToday.length === 1) {
    const t = dueToday[0]!;
    lines.push({ icon: 'checkmark-circle', text: t.assignee ? `${t.assignee} has one task today: ${t.title}.` : `One task today, up for grabs: ${t.title}.` });
  } else if (dueToday.length) {
    const byPerson = new Map<string, number>();
    for (const t of dueToday) if (t.assignee) byPerson.set(t.assignee, (byPerson.get(t.assignee) ?? 0) + 1);
    const who = [...byPerson.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${n} for ${name}`);
    const unassigned = dueToday.filter((t) => !t.assignee).length;
    const parts = [...who, unassigned ? `${unassigned} up for grabs` : ''].filter(Boolean);
    lines.push({ icon: 'checkmark-circle', text: `${plural(dueToday.length, 'task')} due today: ${listJoin(parts)}.` });
  }

  if (overdue.length) {
    lines.push({
      icon: 'alert-circle',
      text: overdue.length === 1 ? `Overdue: ${overdue[0]!.title}.` : `${overdue.length} overdue, starting with ${overdue[0]!.title}.`,
    });
  }

  const dinner = input.meals.find((m) => m.slot === 'dinner');
  lines.push({ icon: 'restaurant', text: dinner ? `Dinner tonight: ${dinner.name}.` : 'No dinner planned yet.' });

  if (input.toBuy) lines.push({ icon: 'cart', text: `${plural(input.toBuy, 'thing')} on the shopping list.` });
  if (input.unreadAnnouncements) lines.push({ icon: 'megaphone', text: `${plural(input.unreadAnnouncements, 'new announcement')} to read.` });
  if (input.nextBirthday) lines.push({ icon: 'gift', text: `${input.nextBirthday.title}: ${input.nextBirthday.when.toLowerCase()}.` });

  if (!busy && !overdue.length) lines.unshift({ icon: 'leaf', text: 'A good day to catch up, or just rest.' });

  return { headline, lines };
}

/** Plain text for sharing the digest to another app. */
export function digestText(d: Digest, household: string): string {
  return [`${household}: ${d.headline}`, ...d.lines.map((l) => `• ${l.text}`)].join('\n');
}
