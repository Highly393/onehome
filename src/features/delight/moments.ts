/**
 * Rare little moments that make Home feel like someone thought about today.
 * Pure helpers, unit tested. Each returns at most one line, so Home never gets noisy.
 */

export interface Moment {
  /** Stable id, handy for tests and analytics-free debugging. */
  id: 'new-year' | 'last-sunset' | 'anniversary' | 'wish' | 'palindrome' | 'small-hours';
  /** Replaces the greeting when set ("Happy New Year"). */
  greeting?: string;
  /** A short line under the greeting. */
  line: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "12:21", "13:31", "02:20": the 24-hour clock reads the same backwards. */
export function isPalindromeTime(now: Date): boolean {
  const s = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return s === [...s].reverse().join('');
}

/** Whole years since the household was made, when today is its day. Otherwise 0. */
export function anniversaryYears(createdAt: string | Date | null | undefined, now: Date): number {
  if (!createdAt) return 0;
  const c = new Date(createdAt);
  if (Number.isNaN(c.getTime())) return 0;
  if (c.getMonth() !== now.getMonth() || c.getDate() !== now.getDate()) return 0;
  return Math.max(0, now.getFullYear() - c.getFullYear());
}

/**
 * Today's moment, if any. Order matters: the rarer the moment, the higher it sits.
 */
export function momentFor(now: Date, opts: { householdCreatedAt?: string | null } = {}): Moment | null {
  const month = now.getMonth();
  const date = now.getDate();
  const h = now.getHours();
  const m = now.getMinutes();

  if (month === 0 && date === 1) return { id: 'new-year', greeting: 'Happy New Year', line: `A whole new ${now.getFullYear()} to fill together.` };
  if (month === 11 && date === 31 && h >= 17) return { id: 'last-sunset', line: `The last evening of ${now.getFullYear()}.` };

  const years = anniversaryYears(opts.householdCreatedAt, now);
  if (years > 0) return { id: 'anniversary', line: `${years} ${years === 1 ? 'year' : 'years'} of OneHome together, today.` };

  if ((h === 11 || h === 23) && m === 11) return { id: 'wish', line: `${pad(h)}:11. Make a wish.` };
  if (isPalindromeTime(now)) return { id: 'palindrome', line: `${pad(h)}:${pad(m)}. Reads the same both ways.` };
  if (h >= 2 && h < 5) return { id: 'small-hours', line: 'The house is asleep. We’ll keep watch.' };
  return null;
}

/** The ticking clock for the last ten minutes before something starts: "04:59". Null otherwise. */
export function finalCountdown(start: Date, now: Date): string | null {
  const ms = start.getTime() - now.getTime();
  if (ms <= 0 || ms > 10 * 60_000) return null;
  const total = Math.ceil(ms / 1000);
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** The Konami code, for keyboards. */
export const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'] as const;

/** Feed keys in one at a time; returns the new progress and whether the code just completed. */
export function konamiStep(progress: number, key: string): { progress: number; done: boolean } {
  const k = key.length === 1 ? key.toLowerCase() : key;
  if (k === KONAMI[progress]) {
    const next = progress + 1;
    return next === KONAMI.length ? { progress: 0, done: true } : { progress: next, done: false };
  }
  // A third "up" keeps the last two; any other wrong key may start a fresh attempt.
  if (k === 'ArrowUp' && progress === 2) return { progress: 2, done: false };
  return { progress: k === KONAMI[0] ? 1 : 0, done: false };
}
