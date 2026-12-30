/**
 * Draws the neighbourhood as one SVG picture like a comic book panel
 * (ink outlines, flat colour, printed dots): a camera looking down the streets at
 * your house. Plain vectors, so it needs no 3D engine and no new native code.
 */
import type { SkyPhase } from '@/features/home/day-context';

import { area, centroid, homeKind, type Building, type HomeKind, type Neighbourhood, type Point } from './geo';

interface Palette {
  /** Sky bands, top to bottom. */
  sky: readonly [string, string, string];
  /** Rays, dots and the far skyline. */
  burst: string;
  hill: string;
  /** The colour far things drift towards. */
  fog: string;
  ground: string;
  groundShade: string;
  road: string;
  walls: readonly string[];
  roofs: readonly string[];
  leaf: string;
  glass: string;
  /** Share of other people's windows that are lit. */
  lit: number;
}

/** The pen every outline is drawn with. */
export const INK = '#1A1030';
const WINDOW_LIT = '#FFE14D';
const PAPER = '#FFFDF4';

export const PALETTES: Record<SkyPhase, Palette> = {
  dawn: { sky: ['#6FA8FF', '#FFA9C6', '#FFD98A'], burst: '#FFF1C2', hill: '#C68AE0', fog: '#FFD2B8', ground: '#8FDB5A', groundShade: '#5FB24A', road: '#B9B4D6', walls: ['#FFB38A', '#8ED9FF', '#FFE27A', '#D7A8FF'], roofs: ['#E8567A', '#5A67D8', '#FF8A3D'], leaf: '#3FBF5A', glass: '#BDEBFF', lit: 0.3 },
  day: { sky: ['#1E8BFF', '#55BEFF', '#B5ECFF'], burst: '#FFFFFF', hill: '#5CC9A7', fog: '#CDEFFF', ground: '#7ED957', groundShade: '#4CB548', road: '#A9B3C9', walls: ['#FF9E7A', '#7FD1FF', '#FFDD57', '#C9A0FF'], roofs: ['#E5484D', '#3E63DD', '#F76B15'], leaf: '#2FAE4E', glass: '#C9F1FF', lit: 0 },
  dusk: { sky: ['#3B1C8C', '#B02A9C', '#FF7A3D'], burst: '#FFC247', hill: '#6B2A8F', fog: '#D9628A', ground: '#3FA66B', groundShade: '#24704F', road: '#7A6A9E', walls: ['#E8708A', '#8C7AE6', '#F59F4C', '#4FB3C9'], roofs: ['#8E1F5C', '#3B2A8C', '#B8432F'], leaf: '#1F8A5B', glass: '#7FD8FF', lit: 0.55 },
  night: { sky: ['#0B0B3B', '#1D1B6B', '#3A2F9E'], burst: '#6B5BE0', hill: '#241B63', fog: '#3B329A', ground: '#1F5C6B', groundShade: '#143F52', road: '#45437A', walls: ['#4C53B8', '#6B46A8', '#2F6F99', '#7A4F8F'], roofs: ['#2A1F6B', '#4A1D5E', '#1E3A6E'], leaf: '#1B6B66', glass: '#2B2F6E', lit: 0.45 },
};

/** Each family's home gets its own colours, from where it stands, so no two look alike. */
export const SCHEMES = [
  { wall: '#FFE94A', roof: '#F5222D', door: '#12A594' },
  { wall: '#7FE3D0', roof: '#F76B15', door: '#C2255C' },
  { wall: '#FFB3C7', roof: '#5B3CC4', door: '#1C7ED6' },
  { wall: '#FFF6E0', roof: '#1C7ED6', door: '#F03E3E' },
  { wall: '#FFC078', roof: '#2B8A3E', door: '#7048E8' },
  { wall: '#B5D8FF', roof: '#C92A2A', door: '#F59F00' },
] as const;

export function schemeFor(seed: number): (typeof SCHEMES)[number] {
  return SCHEMES[Math.floor(chance(seed, 97) * SCHEMES.length)]!;
}

type Vec = readonly [number, number, number];

const NEAR = 6;
/** Buildings farther than this from home are lost in the distance anyway. */
const FAR = 300;
const MAX_BUILDINGS = 380;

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
  return -angle + 0.42;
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

/** "HOME", drawn as strokes so it looks the same whatever fonts a phone has. */
const LETTERS = 'M0 10V0M0 5H6M6 0V10M10 0H16V10H10ZM20 10V0L23 6L26 0V10M36 0H30V10H36M30 5H35';

export function renderNeighbourhood(data: Neighbourhood, homeIndex: number, phase: SkyPhase, width: number, height: number, chosen?: HomeKind): Scene {
  const c = PALETTES[phase];
  const source = data.buildings[homeIndex] ?? data.buildings[0];
  if (!source) return { svg: '', home: { x: 0, y: 0 } };
  const [ox, oy] = centroid(source.p);
  const turn = facing(source);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  /** Home at the middle, the camera south of it looking north. */
  const place = ([x, y]: Point): Point => [(x - ox) * cos - (y - oy) * sin, (x - ox) * sin + (y - oy) * cos];
  const kind = homeKind(source, chosen);
  const tall = kind === 'flats' ? Math.min(30, Math.max(source.h, 17)) : Math.min(9, Math.max(source.h, 7));
  const home: Building = { p: source.p.map(place), h: tall };
  // Colours follow the home's own corner of the map, so they stay the same from day to day.
  const scheme = schemeFor(ox * 3.1 + oy * 7.7 + source.p.length);
  // By night the walls and roof take on the evening's blue.
  const night = (hex: string) => (phase === 'night' ? blend(hex, '#2A2470', 0.28) : hex);
  const homeWall = night(scheme.wall);
  const homeRoof = night(scheme.roof);
  const span = Math.max(12, ...home.p.map(([x]) => Math.abs(x) * 2), ...home.p.map(([, y]) => Math.abs(y) * 2));
  /** A tower needs the camera further back than its footprint alone would ask. */
  const reach = kind === 'flats' ? Math.max(span, home.h * 1.25) : span;

  // Framing: home is big, in the lower middle, above the glass panel.
  const cx = width / 2;
  const cy = height * 0.6;
  const horizon = height * 0.24;
  const target = Math.min(width * 0.6, height * 0.42);
  const focal = Math.max(width, height * 0.62) * 1.3;
  // Tilted so the true horizon sits where the sky meets the hills.
  const pitch = Math.atan((cy - horizon) / focal);
  const distance = Math.max(36, (focal * reach) / target);
  const cam: Vec = [0, -distance * Math.cos(pitch), distance * Math.sin(pitch) + 3];
  const fwd: Vec = [0, Math.cos(pitch), -Math.sin(pitch)];
  const up: Vec = [0, Math.sin(pitch), Math.cos(pitch)];
  const depth = ([, y, z]: Vec) => (y - cam[1]) * fwd[1] + (z - cam[2]) * fwd[2];
  const project = (v: Vec): [number, number] => {
    const d = Math.max(NEAR, depth(v));
    const u = (v[1] - cam[1]) * up[1] + (v[2] - cam[2]) * up[2];
    return [cx + (focal * (v[0] - cam[0])) / d, cy - 3 - (focal * u) / d];
  };
  const haze = (d: number) => Math.max(0, Math.min(0.75, (d - distance * 1.4) / (distance + 210)));
  /** Heavier lines up close, fine ones far away. */
  const unit = width / 390;
  const pen = (d: number) => Math.round(Math.max(0.5, Math.min(3, (2.6 * distance) / d)) * unit * 10) / 10;

  const parts: string[] = [];
  const f1 = (n: number) => Math.round(n * 10) / 10;
  const path = (points: Vec[]) => `M${points.map((v) => project(v).map(f1).join(' ')).join('L')}Z`;
  const poly = (points: Vec[], fill: string, line = 0, extra = '') => {
    parts.push(`<path d="${path(points)}" fill="${fill}"${line ? ` stroke="${INK}" stroke-width="${line}"` : ''}${extra}/>`);
  };
  const dot = (x: number, y: number, r: number) => `M${f1(x - r)} ${f1(y)}a${f1(r)} ${f1(r)} 0 1 0 ${f1(r * 2)} 0a${f1(r)} ${f1(r)} 0 1 0 ${f1(-r * 2)} 0Z`;

  // The sky: three flat bands, printed dots, a burst of rays behind home and fat clouds.
  parts.push(`<g stroke-linejoin="round" stroke-linecap="round">`);
  const sky = horizon + 4;
  c.sky.forEach((fill, i) => parts.push(`<rect y="${f1((sky * i) / 3)}" width="${width}" height="${f1(sky - (sky * i) / 3)}" fill="${fill}"/>`));
  let rays = '';
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI + (Math.PI * i) / 18;
    const r = height;
    rays += `M${cx} ${f1(horizon)}L${f1(cx + r * Math.cos(a))} ${f1(horizon + r * Math.sin(a))}L${f1(cx + r * Math.cos(a + 0.075))} ${f1(horizon + r * Math.sin(a + 0.075))}Z`;
  }
  parts.push(`<path d="${rays}" fill="${c.burst}" opacity="0.22"/>`);
  const gap = 9 * unit;
  let dots = '';
  for (let row = 0; row * gap < horizon * 0.62; row++) {
    const r = gap * 0.34 * (1 - (row * gap) / (horizon * 0.62));
    for (let x = (row % 2) * gap * 0.5; x < width + gap; x += gap) if (r > 0.5) dots += dot(x, row * gap, r);
  }
  parts.push(`<path d="${dots}" fill="${c.burst}" opacity="0.35"/>`);
  const [sx, sy, sr] = [width * 0.82, height * 0.13, width * 0.07];
  parts.push(`<path d="${dot(sx, sy, sr)}" fill="${phase === 'night' ? PAPER : '#FFD93D'}" stroke="${INK}" stroke-width="${2.5 * unit}"/>`);
  if (phase === 'night') parts.push(`<path d="${dot(sx - sr * 0.4, sy - sr * 0.25, sr * 0.75)}" fill="${c.sky[0]}"/>`);
  const cloud = (x: number, y: number, s: number) =>
    `<path d="M${f1(x)} ${f1(y)}c${f1(-s * 0.5)} 0 ${f1(-s * 0.5)} ${f1(-s * 0.6)} 0 ${f1(-s * 0.6)}c0 ${f1(-s * 0.7)} ${f1(s * 0.9)} ${f1(-s * 0.8)} ${f1(s * 1.1)} ${f1(-s * 0.2)}c${f1(s * 0.3)} ${f1(-s * 0.4)} ${f1(s * 0.9)} ${f1(-s * 0.2)} ${f1(s * 0.8)} ${f1(s * 0.25)}c${f1(s * 0.6)} ${f1(-s * 0.05)} ${f1(s * 0.6)} ${f1(s * 0.55)} 0 ${f1(s * 0.55)}Z" fill="${blend(PAPER, c.sky[1], phase === 'night' ? 0.65 : 0.08)}" stroke="${INK}" stroke-width="${2.2 * unit}"/>`;
  parts.push(cloud(width * 0.06, height * 0.14, width * 0.09), cloud(width * 0.55, height * 0.19, width * 0.06));
  const ridge = (lift: number, wave: number, seed: number, fill: string) => {
    let d = `M-4 ${horizon + 4}`;
    for (let i = 0; i <= 6; i++) {
      const x = (width * i) / 6;
      d += `Q${f1(x - width / 12)} ${f1(horizon - lift - chance(seed, i) * wave * 1.8)} ${f1(x)} ${f1(horizon - lift)}`;
    }
    parts.push(`<path d="${d}L${width + 4} ${horizon + 4}Z" fill="${fill}" stroke="${INK}" stroke-width="${1.6 * unit}"/>`);
  };
  ridge(height * 0.012, height * 0.035, 3, c.hill);
  parts.push(`<rect x="-4" y="${f1(horizon)}" width="${width + 8}" height="${f1(height - horizon + 4)}" fill="${c.ground}" stroke="${INK}" stroke-width="${1.6 * unit}"/>`);
  let grass = '';
  for (let row = 0, y = horizon + gap; y < height; row++, y += gap) {
    const r = gap * 0.3 * ((y - horizon) / (height - horizon));
    for (let x = (row % 2) * gap * 0.5; x < width + gap; x += gap) if (r > 0.6) grass += dot(x, y, r);
  }
  parts.push(`<path d="${grass}" fill="${c.groundShade}" opacity="0.55"/>`);

  // Roads: all the ink first, then all the tarmac, so junctions join up cleanly.
  const segments: { d: number; mid: Point; ink: Vec[]; top: Vec[]; line: Vec[] }[] = [];
  for (const road of data.roads) {
    const line = road.p.map(place);
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1]!;
      const [bx, by] = line[i]!;
      const length = Math.hypot(bx - ax, by - ay);
      if (!length) continue;
      const steps = Math.ceil(length / 12);
      const dx = (bx - ax) / length;
      const dy = (by - ay) / length;
      const strip = (from: number, to: number, half: number): Vec[] => [
        [ax + dx * from - dy * half, ay + dy * from + dx * half, 0],
        [ax + dx * to - dy * half, ay + dy * to + dx * half, 0],
        [ax + dx * to + dy * half, ay + dy * to - dx * half, 0],
        [ax + dx * from + dy * half, ay + dy * from - dx * half, 0],
      ];
      for (let s = 0; s < steps; s++) {
        const from = (length * s) / steps;
        const to = (length * (s + 1)) / steps;
        const ink = strip(from - 0.9, to + 0.9, road.w / 2 + 0.45);
        const mid: Point = [ax + (dx * (from + to)) / 2, ay + (dy * (from + to)) / 2];
        if (!ink.every((v) => depth(v) > NEAR) || Math.hypot(...mid) > FAR) continue;
        segments.push({ d: depth([...mid, 0]), mid, ink, top: strip(from - 0.9, to + 0.9, road.w / 2), line: strip(from + (to - from) * 0.25, from + (to - from) * 0.7, 0.18) });
      }
    }
  }
  segments.sort((a, b) => b.d - a.d);
  for (const s of segments) poly(s.ink, INK);
  for (const s of segments) poly(s.top, blend(c.road, c.fog, haze(s.d)));
  for (const s of segments) if (s.d < distance * 3) poly(s.line, PAPER);

  // Everything that stands up, farthest first.
  const things: { d: number; draw: () => void }[] = [];
  const sun: Point = [-0.6, -0.8];

  /** A panel on a wall: `t` along it, `z` up it, `w` by `h` metres. */
  const panel = (a: Point, b: Point, t: number, z: number, w: number, h: number): Vec[] => {
    const half = w / 2 / Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (s: number, zz: number): Vec => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, zz];
    return [at(t - half, z), at(t + half, z), at(t + half, z + h), at(t - half, z + h)];
  };

  const building = (b: Building, mine: boolean, seed: number) => {
    const [mx, my] = centroid(b.p);
    const d = depth([mx, my, 0]);
    const f = mine ? 0 : haze(d);
    const line = mine ? pen(distance) : pen(d) * 0.85;
    const rect = box(b.p);
    const kindOf = mine ? kind : b.kind;
    // Flats and villas have flat roofs; houses and townhouses get a pitched one.
    const flatRoofed = kindOf === 'flats' || kindOf === 'villa' || kindOf === 'mosque';
    const simple = !flatRoofed && (mine ? rect.fill > 0.6 : rect.fill > 0.72 && area(b.p) < 450 && b.h <= 11);
    const outline = simple || (mine && rect.fill > 0.6) ? rect.corners : b.p;
    const wall = mine ? homeWall : c.walls[Math.floor(chance(seed, 1) * c.walls.length)]!;
    const roof = mine ? homeRoof : c.roofs[Math.floor(chance(seed, 2) * c.roofs.length)]!;
    const rise = simple ? Math.min(mine ? 4.2 : 3.6, Math.max(mine ? 2.6 : 1.6, b.h * 0.36)) : 0;
    const top = mine && flatRoofed ? b.h : Math.max(2.8, b.h - rise * 0.6);
    // Two tones only, like ink and flat colour: in the sun, or not.
    const shade = (a: Point, z: Point) => {
      const nx = z[1] - a[1];
      const ny = a[0] - z[0];
      const n = Math.hypot(nx, ny) || 1;
      return { facing: (nx / n) * (cam[0] - a[0]) + (ny / n) * (cam[1] - a[1]), light: (nx / n) * sun[0] + (ny / n) * sun[1] > 0.25 ? 1.06 : 0.7 };
    };

    // A hard printed shadow to one side.
    if (f < 0.4) poly(outline.map(([x, y]): Vec => [x + top * 0.45, y + top * 0.2, 0]), INK, 0, ' opacity="0.3"');

    const walls = outline
      .map((a, i) => ({ a, z: outline[(i + 1) % outline.length]! }))
      .map((w) => ({ ...w, ...shade(w.a, w.z), length: Math.hypot(w.z[0] - w.a[0], w.z[1] - w.a[1]), d: depth([(w.a[0] + w.z[0]) / 2, (w.a[1] + w.z[1]) / 2, 0]) }))
      .filter((w) => w.facing > 0)
      .sort((x, y) => y.d - x.d);
    /** The wall that gets the front door: the widest one you can see. */
    const front = [...walls].sort((x, y) => y.length - x.length)[0];

    for (const w of walls) {
      poly([[...w.a, 0], [...w.z, 0], [...w.z, top], [...w.a, top]], blend(wall, c.fog, f, w.light), line);
      if (f > 0.45 || w.length < 2.6) continue;
      const block = kindOf === 'flats';
      const floors = Math.min(block ? 9 : mine ? 3 : 4, Math.max(1, Math.floor(top / 2.7)));
      const columns = Math.min(block ? 6 : mine ? 3 : 5, Math.max(1, Math.floor(w.length / (mine ? 3.4 : 3.6))));
      const door = mine && w === front;
      for (let floor = 0; floor < floors; floor++) {
        for (let col = 0; col < columns; col++) {
          const t = (col + 0.5) / columns;
          // Leave room for the door.
          if (door && floor === 0 && Math.abs(t - 0.5) * w.length < 1.9) continue;
          const lit = mine ? c.lit > 0 : chance(seed + col * 7, floor + w.length) < c.lit * 0.6;
          const size = Math.min(mine ? 1.7 : 1.3, (w.length / columns) * 0.55);
          const z = floor * 2.7 + 0.85;
          const tall = mine ? 1.5 : 1.3;
          if (mine) poly(panel(w.a, w.z, t, z - 0.18, size + 0.36, tall + 0.36), PAPER, line * 0.7);
          poly(panel(w.a, w.z, t, z, size, tall), blend(lit ? WINDOW_LIT : c.glass, c.fog, lit ? 0 : f), line * (mine ? 0.7 : 0.55));
          if (mine) {
            poly(panel(w.a, w.z, t, z, 0.1, tall), INK);
            poly(panel(w.a, w.z, t, z + tall * 0.5, size, 0.1), INK);
          }
          // Flats have a balcony under each window.
          if (mine && block && floor > 0) poly(panel(w.a, w.z, t, z - 0.45, size + 0.9, 0.55), night(scheme.door), line * 0.7);
        }
      }
      if (door) {
        const wide = block ? 1.6 : 1;
        poly(panel(w.a, w.z, 0.5, 0, 2 * wide, 2.75), PAPER, line * 0.8);
        poly(panel(w.a, w.z, 0.5, 0, 1.55 * wide, 2.5), scheme.door, line * 0.8);
        if (block) poly(panel(w.a, w.z, 0.5, 0, 0.12, 2.5), INK);
        // A striped awning over the entrance to the flats; an arch over a villa's door.
        if (block) for (let i = 0; i < 5; i++) poly(panel(w.a, w.z, 0.5 + ((i - 2) * 0.8) / w.length, 2.75, 0.8, 0.8), i % 2 ? PAPER : homeRoof, line * 0.7);
        if (kindOf === 'villa') {
          const [ax, ay] = project(panel(w.a, w.z, 0.5 - 1 / w.length, 2.75, 0.1, 0.1)[0]!);
          const [bx, by] = project(panel(w.a, w.z, 0.5 + 1 / w.length, 2.75, 0.1, 0.1)[0]!);
          const [mx2, my2] = project(panel(w.a, w.z, 0.5, 4.1, 0.1, 0.1)[0]!);
          parts.push(`<path d="M${f1(ax)} ${f1(ay)}Q${f1(mx2)} ${f1(my2)} ${f1(bx)} ${f1(by)}Z" fill="${homeRoof}" stroke="${INK}" stroke-width="${line}"/>`);
        }
        const [kx, ky] = project(panel(w.a, w.z, 0.5 + 0.42 / w.length, 1.2, 0.1, 0.1)[0]!);
        parts.push(`<path d="${dot(kx, ky, line * 0.9)}" fill="${WINDOW_LIT}" stroke="${INK}" stroke-width="${line * 0.4}"/>`);
      }
    }

    if (simple) {
      const [p0, p1, p2, p3] = outline as [Point, Point, Point, Point];
      // The ridge runs along the longer side.
      const along = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const [a, b1, c1, d1] = along ? [p0, p1, p2, p3] : [p1, p2, p3, p0];
      // The eaves hang a little over the walls.
      const over = (q: Point): Point => [mx + (q[0] - mx) * (mine ? 1.14 : 1.07), my + (q[1] - my) * (mine ? 1.14 : 1.07)];
      const [ea, eb, ec, ed] = [over(a), over(b1), over(c1), over(d1)];
      const mid = (q: Point, r: Point): Vec => [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2, top + rise];
      const r0 = mid(ea, ed);
      const r1 = mid(eb, ec);
      const g0 = mid(a, d1);
      const g1 = mid(b1, c1);
      const faces: { points: Vec[]; fill: string }[] = [
        { points: [[...b1, top], [...c1, top], g1], fill: blend(wall, c.fog, f, shade(b1, c1).light) },
        { points: [[...d1, top], [...a, top], g0], fill: blend(wall, c.fog, f, shade(d1, a).light) },
        { points: [[...ea, top], [...eb, top], r1, r0], fill: blend(roof, c.fog, f, shade(a, b1).light) },
        { points: [[...ec, top], [...ed, top], r0, r1], fill: blend(roof, c.fog, f, shade(c1, d1).light) },
      ];
      const far = (face: { points: Vec[] }) => face.points.reduce((sum, v) => sum + depth(v), 0) / face.points.length;
      for (const face of faces.sort((x, y) => far(y) - far(x))) poly(face.points, face.fill, line);
      if (mine) chimney(r0, r1, line);
    } else {
      poly(outline.map((q): Vec => [...q, top]), blend(roof, c.fog, f, 1.1), line);
      if (mine) {
        // A rim round the flat roof.
        for (const w of walls) poly([[...w.a, top], [...w.z, top], [...w.z, top + 0.7], [...w.a, top + 0.7]], blend(wall, '#FFFFFF', 0.45, w.light), line);
      }
      const size = Math.sqrt(area(outline));
      if (kindOf === 'mosque' && f < 0.6) dome(mx, my, top, size * 0.28, line, f);
      else if (kindOf === 'flats' && f < 0.45) cube(mx + size * 0.12, my, top, Math.min(2, size * 0.14), 1.8, blend(PAPER, c.fog, f), line);
      else if (kindOf === 'villa' && mine) cube(mx - size * 0.18, my + size * 0.15, top, size * 0.2, 2.4, homeWall, line);
    }
  };

  /** A little block standing on a roof: a water tank or a stair room. */
  const cube = (x: number, y: number, z: number, r: number, h: number, fill: string, line: number) => {
    poly([[x - r, y - r, z], [x + r, y - r, z], [x + r, y - r, z + h], [x - r, y - r, z + h]], fill, line);
    const side = x > cam[0] ? -r : r;
    poly([[x + side, y - r, z], [x + side, y + r, z], [x + side, y + r, z + h], [x + side, y - r, z + h]], blend(fill, INK, 0.3), line);
    poly([[x - r, y - r, z + h], [x + r, y - r, z + h], [x + r, y + r, z + h], [x - r, y + r, z + h]], blend(fill, '#FFFFFF', 0.3), line);
  };

  const dome = (x: number, y: number, z: number, r: number, line: number, f: number) => {
    const [px, py] = project([x, y, z]);
    const rad = (focal * r) / depth([x, y, z]);
    parts.push(
      `<path d="M${f1(px - rad)} ${f1(py)}a${f1(rad)} ${f1(rad)} 0 0 1 ${f1(rad * 2)} 0Z" fill="${blend('#2FC4B2', c.fog, f)}" stroke="${INK}" stroke-width="${line}"/>`,
      `<path d="M${f1(px)} ${f1(py - rad)}v${f1(-rad * 0.45)}" stroke="${INK}" stroke-width="${line}"/>`,
    );
    // The minaret beside it.
    cube(x + r * 1.7, y, z - 0.5, r * 0.18, r * 2.6, blend(PAPER, c.fog, f), line * 0.8);
  };

  /** A palm, beside villas and flats. */
  const palm = (x: number, y: number) => {
    const line = pen(depth([x, y, 0]));
    const [bx, by] = project([x, y, 0]);
    const [tx, ty] = project([x, y, 6]);
    const r = (focal * 2.4) / depth([x, y, 6]);
    parts.push(`<path d="M${f1(bx - r * 0.1)} ${f1(by)}L${f1(tx - r * 0.05)} ${f1(ty)}H${f1(tx + r * 0.05)}L${f1(bx + r * 0.1)} ${f1(by)}Z" fill="#A5673F" stroke="${INK}" stroke-width="${line}"/>`);
    for (const [dx, dy] of [[-1, 0.25], [-0.75, -0.45], [0, -0.75], [0.75, -0.45], [1, 0.25]] as const) {
      parts.push(`<path d="M${f1(tx)} ${f1(ty)}Q${f1(tx + dx * r * 0.45)} ${f1(ty + dy * r - r * 0.45)} ${f1(tx + dx * r)} ${f1(ty + dy * r)}Q${f1(tx + dx * r * 0.45)} ${f1(ty + dy * r * 0.45)} ${f1(tx)} ${f1(ty)}Z" fill="${c.leaf}" stroke="${INK}" stroke-width="${line}"/>`);
    }
  };

  const chimney = (from: Vec, to: Vec, line: number) => {
    const x = from[0] + (to[0] - from[0]) * 0.74;
    const y = from[1] + (to[1] - from[1]) * 0.74;
    const z = from[2];
    const r = 0.55;
    const brick = blend(homeRoof, '#FFFFFF', 0.15);
    poly([[x - r, y - r, z - 0.7], [x + r, y - r, z - 0.7], [x + r, y - r, z + 1.3], [x - r, y - r, z + 1.3]], brick, line);
    poly([[x + r, y - r, z - 0.7], [x + r, y + r, z - 0.7], [x + r, y + r, z + 1.3], [x + r, y - r, z + 1.3]], blend(brick, INK, 0.3), line);
  };

  const tree = (x: number, y: number, r: number) => {
    const d = depth([x, y, 0]);
    const f = haze(d);
    const [px, py] = project([x, y, r * 1.6]);
    const radius = (focal * r) / d;
    const [, ground] = project([x, y, 0]);
    const line = pen(d);
    parts.push(
      `<path d="M${f1(px - radius * 0.16)} ${f1(ground)}L${f1(px + radius * 0.16)} ${f1(ground)}L${f1(px)} ${f1(py)}Z" fill="#8A4B2A" stroke="${INK}" stroke-width="${line}"/>`,
      `<path d="${dot(px, py, radius)}" fill="${blend(c.leaf, c.fog, f)}" stroke="${INK}" stroke-width="${line}"/>`,
      `<path d="${dot(px - radius * 0.3, py - radius * 0.32, radius * 0.42)}" fill="${blend(c.leaf, c.fog, f, 1.35)}"/>`,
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
    // Anything that would stand between you and home is drawn as its outline on the ground.
    const inFront = y < 2 && b.p.some(([px, py]) => py < 0 && Math.abs(px) < span * 0.95);
    if (inFront) {
      if (b.p.every(([, py]) => py < span)) poly(b.p.map((q): Vec => [...q, 0]), blend(c.groundShade, c.road, 0.45), pen(distance) * 0.6);
    } else things.push({ d: depth([x, y, 0]), draw: () => building(b, false, b.i) });
  }

  // Decorative trees in the gaps: they are not from the map.
  const busy = [...placed, { at: [0, 0] as Point, p: home.p }];
  for (let i = 0; i < 600; i++) {
    const x = (chance(i, 11) - 0.5) * 220;
    const y = chance(i, 23) * 240 - 30;
    if (Math.hypot(x, y) < span * 0.95 || (y < 4 && Math.abs(x) < span * 0.8)) continue;
    if (depth([x, y, 0]) < distance * 0.6) continue;
    if (busy.some((b) => Math.abs(b.at[0] - x) < 8 && Math.abs(b.at[1] - y) < 8)) continue;
    if (segments.some((s) => Math.abs(s.mid[0] - x) < 7 && Math.abs(s.mid[1] - y) < 7)) continue;
    things.push({ d: depth([x, y, 0]), draw: () => tree(x, y, 1.5 + chance(i, 5) * 1.3) });
  }

  things.push({
    d: depth([0, 0, 0]),
    draw: () => {
      const line = pen(distance);
      const frontY = Math.min(...home.p.map(([, y]) => y));
      const left = Math.min(...home.p.map(([x]) => x)) - 2.5;
      const right = Math.max(...home.p.map(([x]) => x)) + 2.5;
      const gate = frontY - 4.5;
      // The garden, with a path to the door.
      poly([[left, gate, 0], [right, gate, 0], [right, frontY + 3, 0], [left, frontY + 3, 0]], blend(c.ground, '#FFF59D', 0.22), line);
      poly([[-1.1, gate, 0], [1.1, gate, 0], [0.9, frontY + 1, 0], [-0.9, frontY + 1, 0]], PAPER, line * 0.8);
      if (kind === 'townhouse') {
        // Three in a row, yours in the middle with its own colour and door.
        const [x0, x1] = [Math.min(...home.p.map(([x]) => x)), Math.max(...home.p.map(([x]) => x))];
        const [y0, y1] = [frontY, Math.max(...home.p.map(([, y]) => y))];
        const third = Math.max(5, (x1 - x0) / 3);
        const bay = (i: number): Building => ({
          p: [[(i - 0.5) * third, y0], [(i + 0.5) * third, y0], [(i + 0.5) * third, y1], [(i - 0.5) * third, y1]],
          h: home.h + (i ? -0.8 : 0),
          kind: 'townhouse',
        });
        building(bay(-1), false, homeIndex + 1);
        building(bay(1), false, homeIndex + 2);
        building(bay(0), true, homeIndex);
      } else {
        building(home, true, homeIndex);
      }
      for (const [x, y] of [[left + 1, frontY - 1], [left + 2.3, frontY - 1.8], [right - 1, frontY - 1], [right - 2.4, frontY - 1.7]] as const) {
        const [px, py] = project([x, y, 0.6]);
        const radius = (focal * 0.85) / depth([x, y, 0]);
        parts.push(`<path d="${dot(px, py, radius)}" fill="${c.leaf}" stroke="${INK}" stroke-width="${line}"/>`, `<path d="${dot(px - radius * 0.2, py - radius * 0.3, radius * 0.18)}${dot(px + radius * 0.4, py, radius * 0.16)}" fill="#FF6FB5"/>`);
      }
      if (kind === 'villa' || kind === 'flats') {
        // A low garden wall, open at the path, with palms.
        for (const [a, b] of [[left, -1.7], [1.7, right]] as const) if (b > a) poly([[a, gate, 0], [b, gate, 0], [b, gate, 1.1], [a, gate, 1.1]], blend(PAPER, homeWall, 0.25), line);
        for (const x of [left, -1.7, 1.7, right]) poly([[x - 0.35, gate - 0.05, 0], [x + 0.35, gate - 0.05, 0], [x + 0.35, gate - 0.05, 1.6], [x - 0.35, gate - 0.05, 1.6]], homeRoof, line);
        palm(left - 1.6, frontY + 1);
        palm(right + 1.6, frontY + 1);
        return;
      }
      // A white picket fence, open at the path.
      const posts: number[] = [];
      for (let x = left; x <= right; x += 1.15) if (Math.abs(x) > 1.6) posts.push(x);
      for (const [a, b] of [[left, -1.7], [1.7, right]] as const) if (b > a) poly([[a, gate, 0.55], [b, gate, 0.55], [b, gate, 0.8], [a, gate, 0.8]], PAPER, line * 0.6);
      for (const x of posts) poly([[x - 0.18, gate - 0.05, 0], [x + 0.18, gate - 0.05, 0], [x + 0.18, gate - 0.05, 1.05], [x, gate - 0.05, 1.35], [x - 0.18, gate - 0.05, 1.05]], PAPER, line * 0.6);
      tree(left - 2.2, frontY + 1.5, 2.2);
    },
  });

  for (const t of things.sort((a, b) => b.d - a.d)) t.draw();

  // A speech bubble over your own roof.
  const [hx, hy] = project([0, 0, home.h + 0.5]);
  const s = 2.1 * unit;
  const [bw, bh] = [52 * s, 22 * s];
  const by = Math.max(height * 0.27, hy - bh - 34 * unit);
  const bx = hx - bw * 0.72;
  parts.push(
    `<path d="M${f1(bx + 10 * unit)} ${f1(by)}h${f1(bw - 20 * unit)}q${10 * unit} 0 ${10 * unit} ${10 * unit}v${f1(bh - 20 * unit)}q0 ${10 * unit} ${-10 * unit} ${10 * unit}h${f1(-bw * 0.12)}L${f1(hx - 3 * unit)} ${f1(by + bh + 17 * unit)}L${f1(hx - bw * 0.14)} ${f1(by + bh)}H${f1(bx + 10 * unit)}q${-10 * unit} 0 ${-10 * unit} ${-10 * unit}v${f1(20 * unit - bh)}q0 ${-10 * unit} ${10 * unit} ${-10 * unit}Z" fill="${PAPER}" stroke="${INK}" stroke-width="${3 * unit}"/>`,
    `<path transform="translate(${f1(bx + 8 * s)} ${f1(by + 6 * s)}) scale(${f1(s)})" d="${LETTERS}" fill="none" stroke="${INK}" stroke-width="2.1"/>`,
    '</g>',
  );

  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`, home: { x: hx, y: hy } };
}
