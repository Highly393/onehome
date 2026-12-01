import { countdown, dayNote, daysUntil, greetingFor, skyPhase } from '@/features/home/day-context';

const at = (h: number, m = 0, day = 2) => new Date(2026, 11, day, h, m); // 2 Dec 2026 is a Wednesday

describe('day context', () => {
  it('maps hours to the sky', () => {
    expect(skyPhase(at(6))).toBe('dawn');
    expect(skyPhase(at(13))).toBe('day');
    expect(skyPhase(at(18))).toBe('dusk');
    expect(skyPhase(at(23))).toBe('night');
    expect(skyPhase(at(3))).toBe('night');
  });

  it('greets by time of day', () => {
    expect(greetingFor(at(2))).toBe('Still up');
    expect(greetingFor(at(9))).toBe('Good morning');
    expect(greetingFor(at(15))).toBe('Good afternoon');
    expect(greetingFor(at(19))).toBe('Good evening');
    expect(greetingFor(at(22, 30))).toBe('Good night');
  });

  it('adds a weekday note only on some days', () => {
    expect(dayNote(at(9, 0, 7))).toBe('A fresh week starts here.'); // Monday
    expect(dayNote(at(15, 0, 7))).toBeNull();
    expect(dayNote(at(9, 0, 4))).toBe('Almost the weekend.'); // Friday
    expect(dayNote(at(9, 0, 5))).toBe('Enjoy the weekend together.');
    expect(dayNote(at(9))).toBeNull();
  });

  it('counts down to the next thing', () => {
    const now = at(10);
    expect(countdown(at(10, 25), at(11), now)).toBe('in 25 min');
    expect(countdown(at(9, 30), at(10, 30), now)).toBe('now');
    expect(countdown(at(13), at(14), now)).toBe('in 3 h');
    expect(countdown(at(10, 0), at(10, 30), new Date(at(9, 59).getTime() + 50_000))).toBe('starting');
    expect(countdown(at(8), at(9), now)).toBeNull();
    expect(countdown(new Date(2026, 11, 5, 10), new Date(2026, 11, 5, 11), now)).toBeNull();
  });

  it('counts days to a birthday', () => {
    expect(daysUntil(at(18), at(9))).toBe('Today');
    expect(daysUntil(at(9, 0, 3), at(23))).toBe('Tomorrow');
    expect(daysUntil(at(9, 0, 6), at(23))).toBe('in 4 days');
  });
});
