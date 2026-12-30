/**
 * Pure helpers for the Family Hub, the wall-screen view of the household.
 * Kept free of React so they are easy to test.
 */
import type { Balance } from '@/features/rewards/points';
import type { Role } from '@/lib/models';

export interface HubMember {
  user_id: string;
  name: string;
  color?: string | null;
  role: Role;
}

export interface HubTask {
  id: string;
  title: string;
  assignee_id: string | null;
  due_at: string | null;
  points?: number | null;
}

export interface ChoreColumn {
  /** null is "Anyone". */
  userId: string | null;
  name: string;
  color?: string | null;
  tasks: HubTask[];
  overdue: number;
}

/**
 * One column per person with open chores, busiest first, then "Anyone" for
 * unassigned jobs. Overdue chores float to the top of each column.
 */
export function choreColumns(tasks: HubTask[], members: HubMember[], now: Date): ChoreColumn[] {
  const byId = new Map(members.map((m) => [m.user_id, m]));
  const groups = new Map<string | null, HubTask[]>();
  for (const t of tasks) {
    const key = t.assignee_id && byId.has(t.assignee_id) ? t.assignee_id : null;
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const isLate = (t: HubTask) => !!t.due_at && new Date(t.due_at) < now;
  const cols: ChoreColumn[] = [];
  for (const [userId, list] of groups) {
    const m = userId ? byId.get(userId) : undefined;
    const sorted = [...list].sort((a, b) => Number(isLate(b)) - Number(isLate(a)) || (a.due_at ?? '9').localeCompare(b.due_at ?? '9'));
    cols.push({ userId, name: m?.name ?? 'Anyone', color: m?.color, tasks: sorted, overdue: sorted.filter(isLate).length });
  }
  return cols.sort((a, b) => Number(a.userId === null) - Number(b.userId === null) || b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
}

export interface Standing extends Balance {
  name: string;
  color?: string | null;
  /** 0 to 1, against the leader. */
  share: number;
}

/** The family points board: children and teens always, adults once they have points. */
export function pointStandings(members: HubMember[], balances: Balance[]): Standing[] {
  const byId = new Map(balances.map((b) => [b.user_id, b]));
  const rows = members
    .map((m) => {
      const b = byId.get(m.user_id) ?? { user_id: m.user_id, balance: 0, waiting: 0, earned: 0 };
      return { ...b, name: m.name, color: m.color, role: m.role };
    })
    .filter((r) => r.role === 'child' || r.role === 'teen' || r.balance !== 0 || r.earned !== 0)
    .sort((a, b) => b.balance - a.balance || b.earned - a.earned || a.name.localeCompare(b.name));
  const top = Math.max(1, ...rows.map((r) => r.balance));
  return rows.map(({ role: _role, ...r }) => ({ ...r, share: Math.max(0, r.balance) / top }));
}

/** "6 of 9 done" and a 0 to 1 fraction. */
export function choreProgress(doneToday: number, open: number): { label: string; fraction: number } {
  const total = doneToday + open;
  if (total === 0) return { label: 'Nothing to do today', fraction: 1 };
  if (open === 0) return { label: 'All done today', fraction: 1 };
  return { label: `${doneToday} of ${total} done`, fraction: doneToday / total };
}

/** One line of the family board: what a person has left to do, and their stars. */
export interface PersonRow {
  /** null is "Anyone": chores nobody has been given. */
  userId: string | null;
  name: string;
  color?: string | null;
  tasks: HubTask[];
  overdue: number;
  /** Only for people on the points chart. */
  stars?: number;
}

/**
 * Chores and stars on one board. Whoever has the most to do comes first,
 * people who are done stay on it ("All clear"), and "Anyone" is last.
 * Helpers appear only when they have a chore.
 */
export function familyBoard(columns: ChoreColumn[], standings: Standing[], members: HubMember[]): PersonRow[] {
  const stars = new Map(standings.map((s) => [s.user_id, s.balance]));
  const busy: PersonRow[] = columns.map((c) => ({ ...c, stars: c.userId ? stars.get(c.userId) : undefined }));
  const seen = new Set(columns.map((c) => c.userId));
  const clear: PersonRow[] = members
    .filter((m) => !seen.has(m.user_id) && m.role !== 'helper')
    .map((m) => ({ userId: m.user_id, name: m.name, color: m.color, tasks: [], overdue: 0, stars: stars.get(m.user_id) }))
    .sort((a, b) => (b.stars ?? -1) - (a.stars ?? -1) || a.name.localeCompare(b.name));
  return [...busy.filter((r) => r.userId), ...clear, ...busy.filter((r) => !r.userId)];
}

/**
 * How the hub is arranged:
 * - "phone": one scrolling column, for a phone held upright.
 * - "shelf": a phone on its side, like a bedside clock. Everything fits, nothing scrolls.
 * - "tablet": a tablet held upright, two columns.
 * - "wall": a tablet on its side, a laptop or a TV, three columns.
 */
export type HubLayout = 'phone' | 'shelf' | 'tablet' | 'wall';

export function hubLayout(width: number, height: number): HubLayout {
  if (width > height && height < 520 && width >= 540) return 'shelf';
  if (width < 700) return 'phone';
  // Too short for a fixed page (a small desktop window): scroll instead.
  if (height < 640) return 'phone';
  return width >= 1000 && width > height ? 'wall' : 'tablet';
}

/** One unit of size for a layout, so text grows with the screen but never gets too small to read. */
export function hubScale(layout: HubLayout, width: number, height: number): number {
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  if (layout === 'phone') return clamp(width / 393, 0.88, 1.15);
  if (layout === 'shelf') return clamp(Math.min(width / 820, height / 385), 0.86, 1.3);
  if (layout === 'tablet') return clamp(Math.min(width / 800, height / 1080), 0.88, 1.8);
  return clamp(Math.min(width / 1200, height / 780), 0.84, 3.4);
}

/** The clock's digits, "9:05" or "21:05", without AM/PM: the sky already says which. */
export function clockText(now: Date, hour12: boolean): string {
  const h = now.getHours();
  const mm = String(now.getMinutes()).padStart(2, '0');
  return hour12 ? `${h % 12 || 12}:${mm}` : `${String(h).padStart(2, '0')}:${mm}`;
}

/** Whether this device writes one in the afternoon as "1 PM" rather than "13". */
export function usesHour12(): boolean {
  return !new Date(2020, 0, 1, 13, 0).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).includes('13');
}

export interface DaySpan {
  color: string;
  start: Date;
  end: Date;
}
export interface DayDot {
  color: string | null;
  past: boolean;
  now: boolean;
}

/** Today as a row of dots, midnight to midnight. A dot takes the colour of the event it falls in. */
export function dayDots(spans: DaySpan[], now: Date, count = 48): DayDot[] {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const step = 86_400_000 / count;
  const current = Math.min(count - 1, Math.floor((now.getHours() * 60 + now.getMinutes()) / (1440 / count)));
  return Array.from({ length: count }, (_, i) => {
    const from = midnight + i * step;
    const hit = spans.find((s) => s.start.getTime() < from + step && s.end.getTime() > from);
    return { color: hit?.color ?? null, past: i < current, now: i === current };
  });
}

/** How many rows fit in a height; when some won't, room is kept for a "+2 more" line. */
export function rowsThatFit(height: number, row: number, gap: number, total: number, more: number): number {
  const fit = (h: number) => Math.max(0, Math.floor((h + gap) / (row + gap)));
  const all = fit(height);
  return total <= all ? total : Math.max(1, Math.min(total, fit(height - more - gap)));
}

/** Seconds between data refreshes while the hub is open: often enough to feel live. */
export const HUB_REFRESH_MS = 60_000;

/** Safari on iPhone and some TV browsers can't fill the screen, so the button isn't offered there. */
export function canFullscreen(page: { documentElement: object } | undefined): boolean {
  return !!page && 'requestFullscreen' in page.documentElement;
}
