/**
 * The streets and buildings around home, from OpenStreetMap. Only a rough area is
 * ever asked for: the position is rounded to a grid of about 500 m before it
 * leaves the phone, and the house is picked out here, on the phone.
 */
import type { Coords } from '@/features/weather/weather';

/** Metres east and north of the middle of the rough area. */
export type Point = readonly [number, number];

export interface Building {
  /** The outline, counter-clockwise, without repeating the first corner. */
  p: Point[];
  /** Height in metres. */
  h: number;
  /** What the map says it is, when it says. */
  kind?: Kind;
}

export type Kind = 'house' | 'villa' | 'townhouse' | 'flats' | 'mosque';

/** What a home can be drawn as. */
export type HomeKind = Exclude<Kind, 'mosque'>;

export const HOME_KINDS: readonly HomeKind[] = ['house', 'villa', 'townhouse', 'flats'];

export interface Road {
  p: Point[];
  /** Width in metres. */
  w: number;
}

export interface Patch {
  p: Point[];
  water?: boolean;
}

export interface Neighbourhood {
  buildings: Building[];
  roads: Road[];
  /** Parks, gardens and water. Missing on pictures saved by an older version. */
  patches?: Patch[];
  /** Trees the map knows about, one point each. */
  trees?: Point[];
}

/** Degrees between grid points: about 500 m, so the request says which few streets, not which house. */
export const GRID = 0.005;
/** Half the side of the square asked for, in degrees: about 500 m each way. */
const REACH = 0.0045;
const METRES_PER_DEGREE = 111_320;

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

const snap = (n: number) => Number((Math.round(n / GRID) * GRID).toFixed(3));

export function roughCentre({ latitude, longitude }: Coords): Coords {
  return { latitude: snap(latitude), longitude: snap(longitude) };
}

export function overpassQuery(centre: Coords): string {
  const lon = REACH / Math.max(0.2, Math.cos((centre.latitude * Math.PI) / 180));
  const box = [centre.latitude - REACH, centre.longitude - lon, centre.latitude + REACH, centre.longitude + lon].map((n) => n.toFixed(4)).join(',');
  return `[out:json][timeout:25];(way["building"](${box});way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service|pedestrian)$"](${box});way["leisure"~"^(park|garden|pitch|playground)$"](${box});way["landuse"~"^(grass|recreation_ground)$"](${box});way["natural"="water"](${box});node["natural"="tree"](${box}););out tags geom;`;
}

/** Where a position falls, in metres from the middle of the rough area. */
export function metresFrom(centre: Coords, at: Coords): Point {
  const k = Math.cos((centre.latitude * Math.PI) / 180);
  return [(at.longitude - centre.longitude) * METRES_PER_DEGREE * k, (at.latitude - centre.latitude) * METRES_PER_DEGREE];
}

const WIDTHS: Record<string, number> = { motorway: 12, trunk: 11, primary: 10, secondary: 9, tertiary: 8, residential: 6, unclassified: 6, living_street: 5, pedestrian: 4, service: 3.5 };

const round1 = (n: number) => Math.round(n * 10) / 10;

export function area(p: readonly Point[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[(i + 1) % p.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** A plain number from OpenStreetMap's free-text tags, or nothing. */
function tagNumber(v: unknown): number | undefined {
  const n = typeof v === 'string' ? parseFloat(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

interface Element {
  type?: string;
  tags?: Record<string, string>;
  lat?: number;
  lon?: number;
  geometry?: ({ lat?: number; lon?: number } | null)[];
}

/** The kind of building, from OpenStreetMap's tags and its height. */
function kindFrom(tags: Record<string, string>, h: number): Kind | undefined {
  const b = tags.building;
  if (b === 'mosque' || (tags.amenity === 'place_of_worship' && tags.religion === 'muslim')) return 'mosque';
  if (b === 'apartments' || b === 'dormitory' || h >= 12) return 'flats';
  if (b === 'villa') return 'villa';
  if (b === 'terrace' || b === 'semidetached_house') return 'townhouse';
  if (b === 'house' || b === 'detached' || b === 'bungalow') return 'house';
  return undefined;
}

/**
 * How to draw someone's home: what they chose, else what the map says, else a
 * guess from its size.
 */
export function homeKind(b: Building, chosen?: HomeKind): HomeKind {
  if (chosen) return chosen;
  if (b.kind && b.kind !== 'mosque') return b.kind;
  const size = Math.abs(area(b.p));
  if (b.h >= 11 || size > 600) return 'flats';
  return size > 220 ? 'villa' : 'house';
}

/** Turns an Overpass answer into buildings and roads. Anything malformed is left out. */
export function parseNeighbourhood(json: unknown, centre: Coords): Neighbourhood {
  const elements = (json as { elements?: Element[] } | null)?.elements;
  const out = { buildings: [] as Building[], roads: [] as Road[], patches: [] as Patch[], trees: [] as Point[] };
  if (!Array.isArray(elements)) return out;
  for (const e of elements) {
    if (e?.type === 'node' && e.tags?.natural === 'tree' && typeof e.lat === 'number' && typeof e.lon === 'number') {
      const [x, y] = metresFrom(centre, { latitude: e.lat, longitude: e.lon });
      out.trees.push([round1(x), round1(y)]);
    }
    if (e?.type !== 'way' || !Array.isArray(e.geometry)) continue;
    const points: Point[] = [];
    for (const g of e.geometry) {
      if (typeof g?.lat !== 'number' || typeof g.lon !== 'number') continue;
      const [x, y] = metresFrom(centre, { latitude: g.lat, longitude: g.lon });
      points.push([round1(x), round1(y)]);
    }
    const tags = e.tags ?? {};
    if (tags.building) {
      const first = points[0];
      const last = points[points.length - 1];
      if (first && last && points.length > 1 && first[0] === last[0] && first[1] === last[1]) points.pop();
      if (points.length < 3 || points.length > 80) continue;
      if (area(points) < 0) points.reverse();
      if (area(points) < 8) continue;
      const levels = tagNumber(tags['building:levels']);
      const h = tagNumber(tags.height) ?? (levels ? levels * 3 + 0.5 : 6.5);
      const height = Math.min(60, Math.max(2.5, round1(h)));
      const kind = kindFrom(tags, height);
      out.buildings.push({ p: points, h: height, ...(kind ? { kind } : null) });
    } else if (tags.highway && points.length > 1) {
      out.roads.push({ p: points, w: WIDTHS[tags.highway] ?? 5 });
    } else if ((tags.leisure || tags.landuse || tags.natural === 'water') && points.length > 3) {
      out.patches.push({ p: points, ...(tags.natural === 'water' ? { water: true } : null) });
    }
  }
  return out;
}

export function centroid(p: readonly Point[]): Point {
  let x = 0;
  let y = 0;
  for (const [a, b] of p) {
    x += a;
    y += b;
  }
  return [x / p.length, y / p.length];
}

function inside([x, y]: Point, p: readonly Point[]): boolean {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i]!;
    const [xj, yj] = p[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function toEdge([x, y]: Point, p: readonly Point[]): number {
  let best = Infinity;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i]!;
    const [bx, by] = p[(i + 1) % p.length]!;
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** The building someone pointed at: the one under the point, or one within arm's reach of it. */
export function buildingAt(buildings: readonly Building[], at: Point, reach = 6): number | undefined {
  let best: number | undefined;
  let near = reach;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i]!;
    if (inside(at, b.p)) return i;
    const d = toEdge(at, b.p);
    if (d <= near) {
      near = d;
      best = i;
    }
  }
  return best;
}

/** How far from the phone a building may be and still be offered as home. */
const HOME_RANGE = 60;

/** Buildings that could be home, nearest first: the one you're standing in, then its neighbours. */
export function homeCandidates(buildings: readonly Building[], at: Point): number[] {
  return buildings
    .map((b, i) => ({ i, d: inside(at, b.p) ? 0 : toEdge(at, b.p) }))
    .filter((c) => c.d <= HOME_RANGE)
    .sort((a, b) => a.d - b.d)
    .slice(0, 6)
    .map((c) => c.i);
}
