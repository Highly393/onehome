import { addDays, addMonths, addYears, endOfDay } from '@/lib/dates';
import type { Recurrence } from '@/lib/models';

export interface RecurringSource {
  id: string;
  starts_at: string;
  ends_at: string;
  recurrence: Recurrence;
  recurrence_until: string | null;
}

export interface Occurrence<T> {
  key: string;
  event: T;
  start: Date;
  end: Date;
}

const MAX_OCCURRENCES = 500;

function step(d: Date, rule: Recurrence, n: number): Date {
  switch (rule) {
    case 'daily':
      return addDays(d, n);
    case 'weekly':
      return addDays(d, 7 * n);
    case 'monthly':
      return addMonths(d, n);
    case 'yearly':
      return addYears(d, n);
    default:
      return d;
  }
}

/**
 * Expands events (including recurring ones) into concrete occurrences that
 * overlap [rangeStart, rangeEnd]. Sorted by start time.
 */
export function expandOccurrences<T extends RecurringSource>(events: T[], rangeStart: Date, rangeEnd: Date): Occurrence<T>[] {
  const out: Occurrence<T>[] = [];
  for (const event of events) {
    const baseStart = new Date(event.starts_at);
    const baseEnd = new Date(event.ends_at);
    const duration = baseEnd.getTime() - baseStart.getTime();

    if (event.recurrence === 'none') {
      if (baseEnd >= rangeStart && baseStart <= rangeEnd) {
        out.push({ key: event.id, event, start: baseStart, end: baseEnd });
      }
      continue;
    }

    const until = event.recurrence_until ? endOfDay(new Date(`${event.recurrence_until}T00:00:00`)) : null;
    // Skip ahead cheaply for daily/weekly rules so long-running series stay fast.
    let n = 0;
    if (event.recurrence === 'daily' || event.recurrence === 'weekly') {
      const period = (event.recurrence === 'daily' ? 1 : 7) * 86_400_000;
      n = Math.max(0, Math.floor((rangeStart.getTime() - baseEnd.getTime()) / period));
    }
    for (let guard = 0; guard < MAX_OCCURRENCES; guard++, n++) {
      const start = step(baseStart, event.recurrence, n);
      if (start > rangeEnd) break;
      if (until && start > until) break;
      const end = new Date(start.getTime() + duration);
      if (end >= rangeStart) out.push({ key: `${event.id}:${n}`, event, start, end });
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
