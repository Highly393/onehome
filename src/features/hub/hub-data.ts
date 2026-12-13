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

/** Scale for the wall: one unit is a tidy fraction of the screen width, within limits. */
export function wallScale(width: number, height?: number): number {
  let base = width / 1500;
  // On a wide screen the whole wall should fit without scrolling, so height limits the scale too.
  if (height && width >= 1180) base = Math.min(base, height / 940);
  return Math.min(2.2, Math.max(0.6, base));
}

/** How many columns fit: a TV gets three, a tablet two, a phone one. */
export function hubColumns(width: number): 1 | 2 | 3 {
  if (width >= 1180) return 3;
  if (width >= 760) return 2;
  return 1;
}

/** Seconds between data refreshes while the hub is open: often enough to feel live. */
export const HUB_REFRESH_MS = 60_000;
