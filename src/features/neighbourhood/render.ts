/**
 * Draws the neighbourhood as one SVG picture in the Home picture's clay-and-lamplight
 * style: a camera looking down the streets at your house, far buildings fading into
 * the haze. Plain vectors, so it needs no 3D engine and no new native code.
 */
import type { SkyPhase } from '@/features/home/day-context';

import { area, centroid, type Building, type Neighbourhood, type Point } from './geo';

interface Palette {
  top: string;
  mid: string;
  horizon: string;
  hill: string;
  fog: string;
  ground: string;
  road: string;
  walls: readonly string[];
  roofs: readonly string[];
  homeWall: string;
  homeRoof: string;
  leaf: string;
  glass: string;
  /** Share of other people's windows that are lit. */
  lit: number;
}

const WINDOW_LIT = '#FFE08A';

export const PALETTES: Record<SkyPhase, Palette> = {
  dawn: { top: '#5B74AE', mid: '#EFAE93', horizon: '#FFD9A8', hill: '#B98A94', fog: '#EFC0A4', ground: '#8A8F5E', road: '#B9A39A', walls: ['#E9BFA6', '#D9C4B0', '#C9B0BC', '#E3CBA0'], roofs: ['#8C4A4A', '#6E5A72', '#9A6B52'], homeWall: '#FFD3AE', homeRoof: '#D8452F', leaf: '#6F8A4C', glass: '#8FA6C4', lit: 0.3 },
  day: { top: '#3A86E2', mid: '#7DBDF6', horizon: '#D6EFFF', hill: '#97B9CF', fog: '#C9E2F2', ground: '#8DB36A', road: '#C7C2BA', walls: ['#F4DFC4', '#E8EEF2', '#F2C9B4', '#E5D8B8'], roofs: ['#B4604E', '#73839B', '#C08A5C'], homeWall: '#FFF0DC', homeRoof: '#E2482E', leaf: '#5E9E47', glass: '#6D8FB8', lit: 0 },
  dusk: { top: '#2A1A5E', mid: '#A8386F', horizon: '#FF9C62', hill: '#8E4A63', fog: '#B8667A', ground: '#4C4A2E', road: '#8A6462', walls: ['#A96A62', '#8F6470', '#9C7258', '#7E5A6A'], roofs: ['#4E2230', '#3D2540', '#5A2E28'], homeWall: '#F09A6C', homeRoof: '#C6362A', leaf: '#4B5426', glass: '#4A3250', lit: 0.6 },
  night: { top: '#070A1E', mid: '#141A40', horizon: '#3B3F78', hill: '#242A54', fog: '#2B3162', ground: '#151C2C', road: '#2D3350', walls: ['#343A63', '#2E3458', '#3B3A66', '#313C5E'], roofs: ['#1C1E3A', '#231C38', '#1A2440'], homeWall: '#7C6A96', homeRoof: '#8E2F45', leaf: '#1C3030', glass: '#1A2038', lit: 0.45 },
};

type Vec = readonly [number, number, number];

const NEAR = 6;
/** Buildings farther than this from home are lost in the haze anyway. */
const FAR = 330;
const MAX_BUILDINGS = 420;

const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);

export function blend(a: string, b: string, t: number, light = 1): string {
  const out = [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round((channel(a, i) * (1 - t) + channel(b, i) * t) * light))));
  return `#${out.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

/** The same "random" number for the same place every time, so the picture never flickers. */
function chance(a: number, b: number): number {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Turns the map so that the home's longest wall looks at the camera. */
export function facing(home: Building): number {
  let best = 0;
  let angle = 0;
  for (let i = 0; i < home.p.length; i++) {
    const [ax, ay] = home.p[i]!;
    const [bx, by] = home.p[(i + 1) % home.p.length]!;
    const d = Math.hypot(bx - ax, by - ay);
    if (d > best) {
      best = d;
      angle = Math.atan2(by - ay, bx - ax);
    }
  }
  // Wall directions repeat every half turn; keep the one nearest to north-up.
  if (angle > Math.PI / 2) angle -= Math.PI;
  if (angle < -Math.PI / 2) angle += Math.PI;
  // A little off square, so two sides of the house show.
  return -angle + 0.5;
}

/** The smallest rectangle around an outline, along one of its walls. */
function box(p: readonly Point[]): { corners: Point[]; fill: number } {
  let best: { corners: Point[]; size: number } | null = null;
  for (let i = 0; i < p.length; i++) {
    const [ax, ay] = p[i]!;
    const [bx, by] = p[(i + 1) % p.length]!;
    const d = Math.hypot(bx - ax, by - ay);
    if (!d) continue;
    const ux = (bx - ax) / d;
    const uy = (by - ay) / d;
    const us = p.map(([x, y]) => x * ux + y * uy);
    const vs = p.map(([x, y]) => -x * uy + y * ux);
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    const size = (u1 - u0) * (v1 - v0);
    if (!best || size < best.size) {
      const at = (u: number, v: number): Point => [u * ux - v * uy, u * uy + v * ux];
      best = { size, corners: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)] };
    }
  }
  return { corners: best?.corners ?? [...p], fill: best?.size ? area(p) / best.size : 0 };
}

export interface Scene {
  svg: string;
  /** Where the home's roof ended up, for tests and for anything placed over it. */
  home: { x: number; y: number };
}

export function renderNeighbourhood(data: Neighbourhood, homeIndex: number, phase: SkyPhase, width: number, height: number): Scene {
  const c = PALETTES[phase];
  const source = data.buildings[homeIndex] ?? data.buildings[0];
  if (!source) return { svg: '', home: { x: 0, y: 0 } };
  const [ox, oy] = centroid(source.p);
  const turn = facing(source);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  /** Home at the middle, the camera south of it looking north. */
  const place = ([x, y]: Point): Point => [(x - ox) * cos - (y - oy) * sin, (x - ox) * sin + (y - oy) * cos];
  const home: Building = { p: source.p.map(place), h: Math.max(source.h, 6.5) };
  const span = Math.max(14, ...home.p.map(([x]) => Math.abs(x) * 2), ...home.p.map(([, y]) => Math.abs(y) * 2));

  // Framing: home sits in the lower part of the picture, above the glass panel, with sky to spare.
  const cx = width / 2;
  const cy = height * 0.58;
  const horizon = height * 0.2;
  const target = Math.min(width * 0.52, height * 0.4);
  const focal = Math.max(width, height * 0.62) * 1.35;
  // Tilted so the true horizon sits where the sky meets the hills.
  const pitch = Math.atan((cy - horizon) / focal);
  const distance = Math.max(45, (focal * span) / target);
  const cam: Vec = [0, -distance * Math.cos(pitch), distance * Math.sin(pitch) + 3];
  const fwd: Vec = [0, Math.cos(pitch), -Math.sin(pitch)];
  const up: Vec = [0, Math.sin(pitch), Math.cos(pitch)];
  const depth = ([, y, z]: Vec) => (y - cam[1]) * fwd[1] + (z - cam[2]) * fwd[2];
  const project = (v: Vec): [number, number] => {
    const d = Math.max(NEAR, depth(v));
    const u = (v[1] - cam[1]) * up[1] + (v[2] - cam[2]) * up[2];
    return [cx + (focal * (v[0] - cam[0])) / d, cy - 3 - (focal * u) / d];
  };
  const haze = (d: number) => Math.max(0, Math.min(0.88, (d - distance * 1.15) / (distance + 190)));

  const parts: string[] = [];
  const poly = (points: Vec[], fill: string, extra = '') => {
    const d = points.map((v) => project(v).map((n) => Math.round(n * 10) / 10).join(' ')).join('L');
    parts.push(`<path d="M${d}Z" fill="${fill}"${extra}/>`);
  };

  // Sky, two rows of hills, and the ground.
  parts.push(
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.top}"/><stop offset="0.6" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.horizon}"/></linearGradient>` +
      `<linearGradient id="land" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.fog}"/><stop offset="0.45" stop-color="${c.ground}"/><stop offset="1" stop-color="${blend(c.ground, '#000000', 0.25)}"/></linearGradient>` +
      `<radialGradient id="glow"><stop offset="0" stop-color="#FFC873" stop-opacity="0.75"/><stop offset="1" stop-color="#FFC873" stop-opacity="0"/></radialGradient></defs>`,
    `<rect width="${width}" height="${Math.ceil(horizon + 2)}" fill="url(#sky)"/>`,
  );
  const ridge = (lift: number, wave: number, seed: number, fill: string) => {
    let d = `M0 ${horizon + 2}`;
    for (let i = 0; i <= 8; i++) d += `L${Math.round((width * i) / 8)} ${Math.round(horizon - lift - chance(seed, i) * wave)}`;
    parts.push(`<path d="${d}L${width} ${horizon + 2}Z" fill="${fill}"/>`);
  };
  ridge(height * 0.02, height * 0.05, 3, blend(c.hill, c.horizon, 0.45));
  ridge(height * 0.002, height * 0.025, 7, c.hill);
  parts.push(`<rect y="${Math.floor(horizon)}" width="${width}" height="${Math.ceil(height - horizon)}" fill="url(#land)"/>`);

  // Roads, in short pieces so each can take its own haze and be cut off behind the camera.
  const segments: { d: number; points: Vec[] }[] = [];
  for (const road of data.roads) {
    const line = road.p.map(place);
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1]!;
      const [bx, by] = line[i]!;
      const length = Math.hypot(bx - ax, by - ay);
      if (!length) continue;
      const steps = Math.ceil(length / 14);
      const nx = (-(by - ay) / length) * (road.w / 2);
      const ny = ((bx - ax) / length) * (road.w / 2);
      // A touch longer than the piece, so bends don't show gaps.
      const ex = ((bx - ax) / length) * 0.8;
      const ey = ((by - ay) / length) * 0.8;
      for (let s = 0; s < steps; s++) {
        const x0 = ax + ((bx - ax) * s) / steps - ex;
        const y0 = ay + ((by - ay) * s) / steps - ey;
        const x1 = ax + ((bx - ax) * (s + 1)) / steps + ex;
        const y1 = ay + ((by - ay) * (s + 1)) / steps + ey;
        const points: Vec[] = [[x0 + nx, y0 + ny, 0], [x1 + nx, y1 + ny, 0], [x1 - nx, y1 - ny, 0], [x0 - nx, y0 - ny, 0]];
        if (points.every((v) => depth(v) > NEAR) && Math.hypot(x0, y0) < FAR) segments.push({ d: depth(points[0]!), points });
      }
    }
  }
  for (const s of segments.sort((a, b) => b.d - a.d)) poly(s.points, blend(c.road, c.fog, haze(s.d)));

  // Everything that stands up, farthest first.
  const things: { d: number; draw: () => void }[] = [];
  const sun: Point = [-0.6, -0.8];

  const window_ = (a: Point, b: Point, t: number, z: number, w: number, h: number, fill: string) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const half = w / 2 / length;
    const at = (s: number, zz: number): Vec => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, zz];
    poly([at(t - half, z), at(t + half, z), at(t + half, z + h), at(t - half, z + h)], fill);
  };

  const building = (b: Building, mine: boolean, seed: number, low: number) => {
    const [mx, my] = centroid(b.p);
    const d = depth([mx, my, 0]);
    const f = mine ? 0 : haze(d);
    const rect = box(b.p);
    const simple = rect.fill > 0.72 && area(b.p) < 450 && b.h <= 11;
    const outline = simple ? rect.corners : b.p;
    const wall = mine ? c.homeWall : c.walls[Math.floor(chance(seed, 1) * c.walls.length)]!;
    const roof = mine ? c.homeRoof : c.roofs[Math.floor(chance(seed, 2) * c.roofs.length)]!;
    const rise = simple ? Math.min(3.6, Math.max(1.6, b.h * 0.34)) : 0;
    const top = Math.max(2.5, b.h - rise * 0.6) * low;
    const roofRise = rise * low;
    const shade = (a: Point, z: Point) => {
      const nx = z[1] - a[1];
      const ny = a[0] - z[0];
      const n = Math.hypot(nx, ny) || 1;
      return { facing: (nx / n) * (cam[0] - a[0]) + (ny / n) * (cam[1] - a[1]), light: 0.78 + 0.34 * Math.max(0, (nx / n) * sun[0] + (ny / n) * sun[1]) };
    };

    const walls = outline
      .map((a, i) => ({ a, z: outline[(i + 1) % outline.length]! }))
      .map((w) => ({ ...w, ...shade(w.a, w.z), d: depth([(w.a[0] + w.z[0]) / 2, (w.a[1] + w.z[1]) / 2, 0]) }))
      .filter((w) => w.facing > 0)
      .sort((x, y) => y.d - x.d);

    for (const w of walls) {
      poly([[...w.a, 0], [...w.z, 0], [...w.z, top], [...w.a, top]], blend(wall, c.fog, f, w.light));
      const length = Math.hypot(w.z[0] - w.a[0], w.z[1] - w.a[1]);
      if (f > 0.55 || top < 3 || length < 2.6) continue;
      const floors = Math.min(mine ? 3 : 5, Math.max(1, Math.floor(top / 2.8)));
      const columns = Math.min(mine ? 4 : 6, Math.max(1, Math.floor(length / 3.2)));
      for (let floor = 0; floor < floors; floor++) {
        for (let col = 0; col < columns; col++) {
          // Leave room for the door.
          if (mine && floor === 0 && w.d === walls[walls.length - 1]!.d && Math.abs((col + 0.5) / columns - 0.5) * length < 1.6) continue;
          const lit = mine ? c.lit > 0 : chance(seed + col * 7, floor + length) < c.lit * 0.6;
          // By day only the near windows are drawn; after dark, lit ones also sparkle far off.
          if (!lit && !mine && f > 0.2) continue;
          window_(w.a, w.z, (col + 0.5) / columns, floor * 2.8 + 0.9, Math.min(1.3, (length / columns) * 0.5), 1.3, blend(lit ? WINDOW_LIT : c.glass, c.fog, lit ? f * 0.5 : f));
        }
      }
    }

    const front = walls[walls.length - 1];
    if (mine && front) {
      // Your front door, on the wall nearest the camera.
      window_(front.a, front.z, 0.5, 0, 1.3, 2.3, blend('#2F6E68', c.fog, 0));
    }

    if (simple) {
      const [p0, p1, p2, p3] = outline as [Point, Point, Point, Point];
      // The ridge runs along the longer side.
      const along = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const [a, b1, c1, d1] = along ? [p0, p1, p2, p3] : [p1, p2, p3, p0];
      const mid = (p: Point, q: Point): Vec => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, top + roofRise];
      const r0 = mid(a, d1);
      const r1 = mid(b1, c1);
      const faces: { points: Vec[]; fill: string }[] = [
        { points: [[...a, top], [...b1, top], r1, r0], fill: blend(roof, c.fog, f, shade(a, b1).light) },
        { points: [[...c1, top], [...d1, top], r0, r1], fill: blend(roof, c.fog, f, shade(c1, d1).light) },
        { points: [[...b1, top], [...c1, top], r1], fill: blend(wall, c.fog, f, shade(b1, c1).light) },
        { points: [[...d1, top], [...a, top], r0], fill: blend(wall, c.fog, f, shade(d1, a).light) },
      ];
      const far = (face: { points: Vec[] }) => face.points.reduce((sum, v) => sum + depth(v), 0) / face.points.length;
      for (const face of faces.sort((x, y) => far(y) - far(x))) poly(face.points, face.fill);
      if (mine) chimney(r0, r1, f);
    } else {
      poly(outline.map((p): Vec => [...p, top]), blend(roof, c.fog, f, 1.15), ` stroke="${blend(wall, c.fog, f)}" stroke-width="1.5"`);
    }
  };

  const chimney = (from: Vec, to: Vec, f: number) => {
    const x = from[0] + (to[0] - from[0]) * 0.75;
    const y = from[1] + (to[1] - from[1]) * 0.75;
    const z = from[2];
    const r = 0.55;
    poly([[x - r, y - r, z - 0.9], [x + r, y - r, z - 0.9], [x + r, y - r, z + 1.2], [x - r, y - r, z + 1.2]], blend(c.homeRoof, c.fog, f, 0.8));
    poly([[x + r, y - r, z - 0.9], [x + r, y + r, z - 0.9], [x + r, y + r, z + 1.2], [x + r, y - r, z + 1.2]], blend(c.homeRoof, c.fog, f, 0.6));
  };

  const tree = (x: number, y: number, r: number) => {
    const d = depth([x, y, 0]);
    const f = haze(d);
    const [px, py] = project([x, y, r * 1.5]);
    const radius = (focal * r) / d;
    const [, ground] = project([x, y, 0]);
    parts.push(
      `<path d="M${px - radius * 0.12} ${ground}L${px + radius * 0.12} ${ground}L${px} ${py}Z" fill="${blend('#5A3A30', c.fog, f)}"/>`,
      `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${radius.toFixed(1)}" fill="${blend(c.leaf, c.fog, f)}"/>`,
      `<circle cx="${(px - radius * 0.25).toFixed(1)}" cy="${(py - radius * 0.3).toFixed(1)}" r="${(radius * 0.55).toFixed(1)}" fill="${blend(c.leaf, c.fog, f, 1.22)}"/>`,
    );
  };

  const placed = data.buildings
    .map((b, i) => ({ i, p: b.p.map(place), h: b.h }))
    .filter((b) => b.i !== homeIndex)
    .map((b) => ({ ...b, at: centroid(b.p) }))
    .filter((b) => Math.hypot(...b.at) < FAR && b.p.every(([x, y]) => depth([x, y, 0]) > distance * 0.4))
    .sort((a, b) => Math.hypot(...a.at) - Math.hypot(...b.at))
    .slice(0, MAX_BUILDINGS);

  for (const b of placed) {
    const [x, y] = b.at;
    // Anything between the camera and home is kept low, so home is never hidden.
    const inFront = y < 2 && b.p.some(([px, py]) => py < 0 && Math.abs(px) < span * 1.2);
    const low = inFront ? Math.min(1, 1.6 / b.h) : 1;
    things.push({ d: depth([x, y, 0]), draw: () => building(b, false, b.i, low) });
  }

  // Decorative trees in the gaps: they are not from the map.
  const busy = [...placed, { at: [0, 0] as Point, p: home.p }];
  for (let i = 0; i < 700; i++) {
    const x = (chance(i, 11) - 0.5) * 240;
    const y = chance(i, 23) * 260 - 60;
    if (Math.hypot(x, y) < span * 0.8 || (y < 0 && Math.abs(x) < span)) continue;
    if (depth([x, y, 0]) < distance * 0.5) continue;
    if (busy.some((b) => Math.abs(b.at[0] - x) < 7 && Math.abs(b.at[1] - y) < 7)) continue;
    if (data.roads.length && segments.some((s) => Math.abs(s.points[0]![0] - x) < 7 && Math.abs(s.points[0]![1] - y) < 7)) continue;
    things.push({ d: depth([x, y, 0]), draw: () => tree(x, y, 1.6 + chance(i, 5) * 1.4) });
  }

  things.push({
    d: depth([0, 0, 0]),
    draw: () => {
      const [gx, gy] = project([0, 0, 0]);
      parts.push(`<ellipse cx="${gx.toFixed(1)}" cy="${gy.toFixed(1)}" rx="${(target * 0.95).toFixed(1)}" ry="${(target * 0.55).toFixed(1)}" fill="url(#glow)" opacity="${phase === 'day' ? 0.45 : 1}"/>`);
      building(home, true, homeIndex, 1);
    },
  });

  for (const t of things.sort((a, b) => b.d - a.d)) t.draw();

  const [hx, hy] = project([0, 0, home.h]);
  // A soft pin over your own roof.
  const pin = Math.max(8, width * 0.022);
  parts.push(
    `<path d="M${hx} ${hy - pin * 1.4}l${-pin * 0.8} ${-pin * 1.1}a${pin} ${pin} 0 1 1 ${pin * 1.6} 0z" fill="#FFFFFF" opacity="0.95"/>`,
    `<circle cx="${hx}" cy="${hy - pin * 3}" r="${pin * 0.4}" fill="${c.homeRoof}"/>`,
  );

  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`, home: { x: hx, y: hy } };
}
