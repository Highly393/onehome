/** The one thing Home says first, as a big number. Pure helpers, unit tested. */
import { finalCountdown } from '@/features/delight/moments';
import type { WeatherEffect } from '@/theme/ambient';

import type { SkyPhase } from './day-context';

export interface LeadPart {
  value: string;
  /** Set small beside the number: "h", "m", "tasks". */
  unit?: string;
}

export interface Lead {
  /** Read just before the number: "Swimming lesson in". */
  label: string;
  parts: LeadPart[];
  /** The whole thing as a sentence, for screen readers. */
  spoken: string;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Time left as hours and minutes, rounded up so it never says 0 before the moment comes. */
export function timeParts(ms: number): { parts: LeadPart[]; spoken: string } {
  const mins = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (!h) return { parts: [{ value: `${m}`, unit: 'm' }], spoken: plural(m, 'minute') };
  if (!m) return { parts: [{ value: `${h}`, unit: 'h' }], spoken: plural(h, 'hour') };
  return {
    parts: [
      { value: `${h}`, unit: 'h' },
      { value: `${m}`, unit: 'm' },
    ],
    spoken: `${plural(h, 'hour')} ${plural(m, 'minute')}`,
  };
}

/** What's on now, then what's next within a day, then tasks waiting, then a clear day. */
export function leadFor(now: Date, next: { title: string; start: Date; end: Date } | undefined, openTasks: number): Lead {
  if (next && next.end > now) {
    const live = next.start <= now;
    const label = `${next.title} ${live ? 'ends in' : 'in'}`;
    const ticking = live ? null : finalCountdown(next.start, now);
    const { parts, spoken } = timeParts((live ? next.end : next.start).getTime() - now.getTime());
    return { label, parts: ticking ? [{ value: ticking }] : parts, spoken: `${label} ${spoken}` };
  }
  if (openTasks > 0) {
    const unit = openTasks === 1 ? 'task' : 'tasks';
    return { label: 'Waiting for you', parts: [{ value: `${openTasks}`, unit }], spoken: `${openTasks} ${unit} waiting for you` };
  }
  return { label: 'Your day is', parts: [{ value: 'Clear' }], spoken: 'Your day is clear' };
}

/** Whether the hero is dark enough for white text. Sunrise and daylight take dark ink. */
export function heroIsDark(phase: SkyPhase, effect: WeatherEffect): boolean {
  return phase === 'night' || phase === 'dusk' || effect === 'storm';
}
