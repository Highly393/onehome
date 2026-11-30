import { expandOccurrences, type RecurringSource } from '@/features/calendar/recurrence';

const ev = (over: Partial<RecurringSource>): RecurringSource => ({
  id: 'e1',
  starts_at: new Date(2026, 0, 5, 9, 0).toISOString(),
  ends_at: new Date(2026, 0, 5, 10, 0).toISOString(),
  recurrence: 'none',
  recurrence_until: null,
  ...over,
});

describe('expandOccurrences', () => {
  const jan = [new Date(2026, 0, 1), new Date(2026, 0, 31, 23, 59)] as const;

  it('returns a one-off event inside the range', () => {
    const out = expandOccurrences([ev({})], ...jan);
    expect(out).toHaveLength(1);
    expect(out[0]!.start.getDate()).toBe(5);
  });

  it('excludes a one-off event outside the range', () => {
    expect(expandOccurrences([ev({})], new Date(2026, 1, 1), new Date(2026, 1, 28))).toHaveLength(0);
  });

  it('includes events that started before the range but overlap it', () => {
    const e = ev({ starts_at: new Date(2025, 11, 30).toISOString(), ends_at: new Date(2026, 0, 2).toISOString() });
    expect(expandOccurrences([e], ...jan)).toHaveLength(1);
  });

  it('expands weekly events and keeps duration', () => {
    const out = expandOccurrences([ev({ recurrence: 'weekly' })], ...jan);
    expect(out.map((o) => o.start.getDate())).toEqual([5, 12, 19, 26]);
    expect(out.every((o) => o.end.getTime() - o.start.getTime() === 3_600_000)).toBe(true);
    expect(new Set(out.map((o) => o.key)).size).toBe(4);
  });

  it('stops at recurrence_until (inclusive)', () => {
    const out = expandOccurrences([ev({ recurrence: 'daily', recurrence_until: '2026-01-07' })], ...jan);
    expect(out.map((o) => o.start.getDate())).toEqual([5, 6, 7]);
  });

  it('expands daily events far into the future without scanning from the start', () => {
    const out = expandOccurrences([ev({ recurrence: 'daily' })], new Date(2030, 5, 1), new Date(2030, 5, 3, 23));
    expect(out.map((o) => o.start.getDate())).toEqual([1, 2, 3]);
  });

  it('clamps monthly recurrences to the end of short months', () => {
    const e = ev({ starts_at: new Date(2026, 0, 31, 9).toISOString(), ends_at: new Date(2026, 0, 31, 10).toISOString(), recurrence: 'monthly' });
    const out = expandOccurrences([e], new Date(2026, 1, 1), new Date(2026, 2, 31, 23));
    expect(out.map((o) => `${o.start.getMonth()}-${o.start.getDate()}`)).toEqual(['1-28', '2-31']);
  });

  it('repeats birthdays yearly', () => {
    const e = ev({ starts_at: new Date(2020, 2, 3).toISOString(), ends_at: new Date(2020, 2, 3, 23, 59).toISOString(), recurrence: 'yearly' });
    const out = expandOccurrences([e], new Date(2026, 0, 1), new Date(2026, 11, 31));
    expect(out).toHaveLength(1);
    expect(out[0]!.start.getFullYear()).toBe(2026);
  });

  it('sorts occurrences across events', () => {
    const a = ev({ id: 'a', starts_at: new Date(2026, 0, 10).toISOString(), ends_at: new Date(2026, 0, 10, 1).toISOString() });
    const b = ev({ id: 'b', starts_at: new Date(2026, 0, 3).toISOString(), ends_at: new Date(2026, 0, 3, 1).toISOString() });
    expect(expandOccurrences([a, b], ...jan).map((o) => o.event.id)).toEqual(['b', 'a']);
  });
});
