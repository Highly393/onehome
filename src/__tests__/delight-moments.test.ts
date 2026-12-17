import { anniversaryYears, finalCountdown, isPalindromeTime, KONAMI, konamiStep, momentFor } from '@/features/delight/moments';

const at = (h: number, m = 0, month = 11, day = 2, year = 2026) => new Date(year, month, day, h, m);

describe('delight moments', () => {
  it('spots palindromic times on the 24-hour clock', () => {
    expect(isPalindromeTime(at(12, 21))).toBe(true);
    expect(isPalindromeTime(at(13, 31))).toBe(true);
    expect(isPalindromeTime(at(2, 20))).toBe(true);
    expect(isPalindromeTime(at(12, 22))).toBe(false);
    expect(isPalindromeTime(at(9, 9))).toBe(false); // 0909
  });

  it('counts household anniversaries only on the day', () => {
    expect(anniversaryYears('2025-12-02T08:00:00', at(10))).toBe(1);
    expect(anniversaryYears('2024-12-02T08:00:00', at(10))).toBe(2);
    expect(anniversaryYears('2026-12-02T08:00:00', at(10))).toBe(0); // made today
    expect(anniversaryYears('2025-12-03T08:00:00', at(10))).toBe(0);
    expect(anniversaryYears(null, at(10))).toBe(0);
    expect(anniversaryYears('not a date', at(10))).toBe(0);
  });

  it('picks the rarest moment first', () => {
    expect(momentFor(at(12, 21, 0, 1))?.id).toBe('new-year');
    expect(momentFor(at(12, 21, 0, 1))?.greeting).toBe('Happy New Year');
    expect(momentFor(at(19, 0, 11, 31))?.id).toBe('last-sunset');
    expect(momentFor(at(9, 0, 11, 31))).toBeNull();
    expect(momentFor(at(12, 21), { householdCreatedAt: '2025-12-02T08:00:00' })?.line).toBe('1 year of OneHome together, today.');
    expect(momentFor(at(11, 11))?.line).toBe('11:11. Make a wish.');
    expect(momentFor(at(23, 11))?.id).toBe('wish');
    expect(momentFor(at(14, 41))?.line).toBe('14:41. Reads the same both ways.');
    expect(momentFor(at(3, 0))?.id).toBe('small-hours');
    expect(momentFor(at(15, 7))).toBeNull();
  });

  it('ticks down the last ten minutes', () => {
    const start = at(18, 0);
    expect(finalCountdown(start, new Date(start.getTime() - 5 * 60_000))).toBe('05:00');
    expect(finalCountdown(start, new Date(start.getTime() - 61_500))).toBe('01:02');
    expect(finalCountdown(start, new Date(start.getTime() - 11 * 60_000))).toBeNull();
    expect(finalCountdown(start, start)).toBeNull();
  });

  it('recognises the Konami code, even after a false start', () => {
    const run = (keys: readonly string[]) => keys.reduce((s, k) => (s.done ? s : konamiStep(s.progress, k)), { progress: 0, done: false });
    expect(run(KONAMI).done).toBe(true);
    expect(run(['ArrowUp', ...KONAMI]).done).toBe(true);
    expect(run(['ArrowUp', 'ArrowDown', ...KONAMI]).done).toBe(true);
    expect(run(['B', 'A']).done).toBe(false);
    expect(run([...KONAMI.slice(0, 8), 'B', 'A']).done).toBe(true);
  });
});
