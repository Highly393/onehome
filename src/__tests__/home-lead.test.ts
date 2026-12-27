import { heroIsDark, leadFor, timeParts } from '@/features/home/lead';

const at = (h: number, m = 0, s = 0) => new Date(2026, 11, 2, h, m, s);
const swim = { title: 'Swimming lesson', start: at(16), end: at(17) };

describe('the number Home leads with', () => {
  it('counts down to the next thing in hours and minutes', () => {
    const lead = leadFor(at(13, 46), swim, 3);
    expect(lead.label).toBe('Swimming lesson in');
    expect(lead.parts).toEqual([
      { value: '2', unit: 'h' },
      { value: '14', unit: 'm' },
    ]);
    expect(lead.spoken).toBe('Swimming lesson in 2 hours 14 minutes');
  });

  it('ticks by the second in the last ten minutes, but is read out in minutes', () => {
    const lead = leadFor(at(15, 55, 1), swim, 0);
    expect(lead.parts).toEqual([{ value: '04:59' }]);
    expect(lead.spoken).toBe('Swimming lesson in 5 minutes');
  });

  it('counts to the end while something is on', () => {
    const lead = leadFor(at(16, 15), swim, 0);
    expect(lead.label).toBe('Swimming lesson ends in');
    expect(lead.parts).toEqual([{ value: '45', unit: 'm' }]);
  });

  it('falls back to your tasks, then to a clear day', () => {
    expect(leadFor(at(18), swim, 1).parts).toEqual([{ value: '1', unit: 'task' }]);
    expect(leadFor(at(18), undefined, 4).spoken).toBe('4 tasks waiting for you');
    expect(leadFor(at(18), undefined, 0).spoken).toBe('Your day is clear');
  });

  it('drops empty units and never says zero', () => {
    expect(timeParts(2 * 3_600_000).parts).toEqual([{ value: '2', unit: 'h' }]);
    expect(timeParts(10_000).spoken).toBe('1 minute');
  });
});

it('uses dark ink on bright skies and white ink on dark ones', () => {
  expect(heroIsDark('dawn', 'none')).toBe(false);
  expect(heroIsDark('day', 'rain')).toBe(false);
  expect(heroIsDark('day', 'storm')).toBe(true);
  expect(heroIsDark('dusk', 'clear')).toBe(true);
  expect(heroIsDark('night', 'none')).toBe(true);
});
