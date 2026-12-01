import { distanceLabel, distanceM, freshness, placeLabel, regionFor, seenLabel } from '@/features/location/format';

const now = new Date('2026-12-01T12:00:00Z');
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();

describe('family map helpers', () => {
  it('grades freshness', () => {
    expect(freshness(ago(2), now)).toBe('live');
    expect(freshness(ago(30), now)).toBe('recent');
    expect(freshness(ago(300), now)).toBe('stale');
  });

  it('labels when someone was last seen', () => {
    expect(seenLabel(ago(0), now)).toBe('Now');
    expect(seenLabel(ago(12), now)).toBe('12 min ago');
    expect(seenLabel(ago(180), now)).toBe('3 h ago');
    expect(seenLabel(ago(60 * 26), now)).toBe('Yesterday');
  });

  it('measures distance', () => {
    const marina = { latitude: 25.0805, longitude: 55.1403 };
    const downtown = { latitude: 25.1972, longitude: 55.2744 };
    const d = distanceM(marina, downtown);
    expect(d).toBeGreaterThan(18_000);
    expect(d).toBeLessThan(20_000);
    expect(distanceLabel(d)).toBe('19 km away');
    expect(distanceLabel(40)).toBe('With you');
    expect(distanceLabel(4321)).toBe('4.3 km away');
  });

  it('builds short place names', () => {
    expect(placeLabel({ district: 'Dubai Marina', city: 'Dubai' })).toBe('Dubai Marina, Dubai');
    expect(placeLabel({ name: 'Dubai', city: 'Dubai' })).toBe('Dubai');
    expect(placeLabel({})).toBeNull();
  });

  it('fits a region around everyone', () => {
    expect(regionFor([])).toBeNull();
    const r = regionFor([{ latitude: 25, longitude: 55 }, { latitude: 25.2, longitude: 55.4 }])!;
    expect(r.latitude).toBeCloseTo(25.1);
    expect(r.longitudeDelta).toBeCloseTo(0.64);
  });
});
