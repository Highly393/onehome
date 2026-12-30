import { HOME_KINDS, homeCandidates, homeKind, metresFrom, overpassQuery, parseNeighbourhood, roughCentre } from '@/features/neighbourhood/geo';
import { renderNeighbourhood, schemeFor } from '@/features/neighbourhood/render';

const here = { latitude: 25.20221, longitude: 55.24213 };
const centre = roughCentre(here);

/** A square building, `east`/`north` metres from the phone. */
function square(east: number, north: number, tags: Record<string, string> = { building: 'house' }) {
  const lat = (m: number) => here.latitude + m / 111_320;
  const lon = (m: number) => here.longitude + m / (111_320 * Math.cos((here.latitude * Math.PI) / 180));
  const corners = [[-5, -5], [5, -5], [5, 5], [-5, 5], [-5, -5]];
  return { type: 'way', tags, geometry: corners.map(([x, y]) => ({ lat: lat(north + y!), lon: lon(east + x!) })) };
}

const answer = {
  elements: [
    square(40, 0),
    square(0, 0),
    square(200, 200),
    { type: 'way', tags: { highway: 'residential' }, geometry: [{ lat: 25.2017, lon: 55.2416 }, { lat: 25.2017, lon: 55.2427 }] },
    { type: 'way', tags: { building: 'yes' }, geometry: [{ lat: 25.2, lon: 55.24 }] },
    { type: 'node' },
    null,
  ],
};

describe('the streets around home', () => {
  it('asks only about a rough area, never the phone’s own position', () => {
    expect(centre).toEqual({ latitude: 25.2, longitude: 55.24 });
    const query = overpassQuery(centre);
    expect(query).not.toContain('25.202');
    expect(query).not.toContain('55.242');
  });

  it('keeps buildings and roads and leaves out anything malformed', () => {
    const data = parseNeighbourhood(answer, centre);
    expect(data.buildings).toHaveLength(3);
    expect(data.roads).toHaveLength(1);
    expect(data.buildings[0]!.p).toHaveLength(4);
    expect(parseNeighbourhood({}, centre)).toEqual({ buildings: [], roads: [] });
  });

  it('offers the house you are standing in first, then near ones only', () => {
    const data = parseNeighbourhood(answer, centre);
    expect(homeCandidates(data.buildings, metresFrom(centre, here))).toEqual([1, 0]);
  });

  it('draws the chosen house in the frame it is given, in every light', () => {
    const data = parseNeighbourhood(answer, centre);
    for (const phase of ['dawn', 'day', 'dusk', 'night'] as const) {
      const { svg, home } = renderNeighbourhood(data, 1, phase, 390, 640);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      expect(home.x).toBeCloseTo(195, 0);
      expect(home.y).toBeGreaterThan(640 * 0.3);
      expect(home.y).toBeLessThan(640 * 0.65);
    }
  });

  it('knows a flat from a house, and lets the person say otherwise', () => {
    const data = parseNeighbourhood({ elements: [square(0, 0, { building: 'apartments' }), square(40, 0, { building: 'house' }), square(80, 0, { building: 'yes', 'building:levels': '8' })] }, centre);
    expect(data.buildings.map((b) => homeKind(b))).toEqual(['flats', 'house', 'flats']);
    expect(homeKind(data.buildings[0]!, 'villa')).toBe('villa');
  });

  it('draws each kind of home differently', () => {
    const data = parseNeighbourhood(answer, centre);
    const drawn = HOME_KINDS.map((kind) => renderNeighbourhood(data, 1, 'day', 390, 640, kind).svg);
    expect(new Set(drawn).size).toBe(HOME_KINDS.length);
    for (const svg of drawn) expect(svg).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('gives different places different colours', () => {
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((n) => schemeFor(n * 13.7).wall)).size).toBeGreaterThan(2);
  });
});
