/**
 * A flat, north-up plan of the buildings around you, for pointing at your own.
 * Drawn to true scale from the same map data as the picture.
 */
import { centroid, type Neighbourhood, type Point } from './geo';

/** Metres across the plan. */
export const PLAN_SPAN = 120;

const INK = '#1A1030';

export function planScale(width: number, height: number, middle: Point) {
  const k = width / PLAN_SPAN;
  return {
    toScreen: ([x, y]: Point): [number, number] => [width / 2 + (x - middle[0]) * k, height / 2 - (y - middle[1]) * k],
    toMap: (sx: number, sy: number): Point => [middle[0] + (sx - width / 2) / k, middle[1] - (sy - height / 2) / k],
    k,
  };
}

export function renderPlan(data: Neighbourhood, chosen: number, you: Point, width: number, height: number): string {
  const { toScreen, k } = planScale(width, height, you);
  const line = (p: readonly Point[]) => p.map((q) => toScreen(q).map((n) => Math.round(n * 10) / 10).join(' ')).join('L');
  const near = (p: readonly Point[]) => {
    const [x, y] = centroid(p);
    return Math.hypot(x - you[0], y - you[1]) < PLAN_SPAN * 1.5;
  };
  const parts = [`<rect width="${width}" height="${height}" fill="#E9F5DC"/>`];
  for (const patch of data.patches ?? []) parts.push(`<path d="M${line(patch.p)}Z" fill="${patch.water ? '#8FD0FF' : '#B7E59A'}"/>`);
  for (const road of data.roads) parts.push(`<path d="M${line(road.p)}" fill="none" stroke="#B9B4C9" stroke-width="${road.w * k}" stroke-linecap="round" stroke-linejoin="round"/>`);
  data.buildings.forEach((b, i) => {
    if (near(b.p)) parts.push(`<path d="M${line(b.p)}Z" fill="${i === chosen ? '#FF3B30' : '#FFD9A8'}" stroke="${INK}" stroke-width="${i === chosen ? 3 : 1}"/>`);
  });
  const [x, y] = toScreen(you);
  parts.push(`<circle cx="${x}" cy="${y}" r="16" fill="#1C7ED6" opacity="0.2"/><circle cx="${x}" cy="${y}" r="6" fill="#1C7ED6" stroke="#FFFFFF" stroke-width="2.5"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}
