/** The shape of the bending tab bar. Plain maths, so the web outline and the icons always agree. */

/** How far the glass gives under a thumb, in points. */
export const BEND_DEPTH = 15;
/** How wide the dip is. About one tab each side. */
const SPREAD = 46;

/** How strongly a point `distance` away from the thumb is pulled: 1 under it, fading to 0. */
export function pullAt(distance: number): number {
  'worklet';
  const d = distance / SPREAD;
  return Math.exp(-d * d);
}

/** The middle of tab `index` when `count` tabs share the bar. */
export function tabCenter(index: number, count: number, width: number, inset: number): number {
  'worklet';
  return inset + ((width - inset * 2) / count) * (index + 0.5);
}

/** The tab under a thumb at `x`, held to the first and last tab. */
export function tabAt(x: number, count: number, width: number, inset: number): number {
  'worklet';
  const i = Math.floor((x - inset) / ((width - inset * 2) / count));
  return Math.max(0, Math.min(count - 1, i));
}

/**
 * The bar's outline as an SVG path: a pill whose edges sag by `depth` around `x`.
 * The lower edge gives more than the upper one, which is what makes it look like
 * glass being pushed rather than a pill sliding down. A negative depth springs up.
 */
export function bentPill(width: number, height: number, x: number, depth: number, top: number): string {
  const r = height / 2;
  const points: string[] = [];
  const add = (px: number, py: number) => {
    const give = 0.72 + 0.42 * (py / height);
    points.push(`${px.toFixed(2)} ${(top + py + depth * give * pullAt(px - x)).toFixed(2)}`);
  };
  const straight = Math.max(0, width - height);
  const steps = Math.max(1, Math.round(straight / 6));
  const arc = 18;
  for (let i = 0; i <= steps; i++) add(r + (straight * i) / steps, 0);
  for (let i = 1; i < arc; i++) {
    const a = -Math.PI / 2 + (Math.PI * i) / arc;
    add(width - r + r * Math.cos(a), r + r * Math.sin(a));
  }
  for (let i = steps; i >= 0; i--) add(r + (straight * i) / steps, height);
  for (let i = 1; i < arc; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / arc;
    add(r + r * Math.cos(a), r + r * Math.sin(a));
  }
  return `M${points.join('L')}Z`;
}
