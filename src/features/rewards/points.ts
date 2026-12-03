import type { Role } from '@/lib/models';

/** Points a parent can put on a task with one tap. */
export const POINT_PRESETS = [0, 5, 10, 20, 50] as const;

export interface Balance {
  user_id: string;
  balance: number;
  waiting: number;
  earned: number;
}

export const pointsLabel = (n: number) => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;

/** "+10" / "−8": a proper minus sign reads better than a hyphen. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');

/** How far along someone is toward a reward, 0 to 1. */
export function progressToward(balance: number, cost: number): number {
  if (cost <= 0) return 1;
  return Math.max(0, Math.min(1, balance / cost));
}

/** Short line under a reward: what's still needed, or that it's ready. */
export function rewardStatus(balance: number, cost: number): string {
  const short = cost - balance;
  return short <= 0 ? 'Ready to claim' : `${pointsLabel(short)} to go`;
}

/**
 * Who appears on the family points chart: children and teens always (it's
 * their chart), anyone else once they have points. Highest balance first, then
 * by total earned, then by name.
 */
export function chartOrder<M extends { user_id: string; role: Role; name: string }>(
  members: M[],
  balances: Balance[],
): (M & Balance)[] {
  const byId = new Map(balances.map((b) => [b.user_id, b]));
  return members
    .map((m) => ({ ...m, ...(byId.get(m.user_id) ?? { user_id: m.user_id, balance: 0, waiting: 0, earned: 0 }) }))
    .filter((m) => m.role === 'child' || m.role === 'teen' || m.balance !== 0 || m.waiting !== 0 || m.earned !== 0)
    .sort((a, b) => b.balance - a.balance || b.earned - a.earned || a.name.localeCompare(b.name));
}

/** The toast after ticking off a chore. */
export function earnedMessage(points: number, isAdult: boolean, completerIsEarner: boolean): string | null {
  if (points <= 0) return null;
  if (isAdult) return completerIsEarner ? `${signed(points)} points` : `${signed(points)} points given`;
  return `${pointsLabel(points)} waiting for a parent’s OK`;
}
