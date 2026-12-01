import type { IconName } from '@/components/ui';
import { pastel } from '@/theme/tokens';

export type HeroKind = 'calendar' | 'list' | 'task' | 'map';

export interface Piece {
  icon: IconName;
  /** Position as a fraction of the stage, size in points, base rotation in degrees. */
  x: number;
  y: number;
  size: number;
  rotate: number;
  tint: string;
  corner?: boolean;
}

export interface Slide {
  word: string;
  color: string;
  tagline: string;
  hero: HeroKind;
  pieces: Piece[];
}

const W = '#FFFFFF';

export const SLIDES: Slide[] = [
  {
    word: 'Plan',
    color: pastel.lilac,
    tagline: 'One calendar for school runs, birthdays and dentist days.',
    hero: 'calendar',
    pieces: [
      { icon: 'gift', x: 0.12, y: 0.1, size: 54, rotate: -8, tint: '#FF2D55' },
      { icon: 'school', x: 0.76, y: 0.16, size: 58, rotate: 10, tint: '#5E5CE6' },
      { icon: 'medkit', x: 0.08, y: 0.62, size: 50, rotate: 12, tint: '#FF3B30' },
      { icon: 'airplane', x: 0.8, y: 0.6, size: 56, rotate: -14, tint: '#0A84FF' },
      { icon: 'football', x: -0.08, y: 0.84, size: 120, rotate: 0, tint: W, corner: true },
      { icon: 'calendar', x: 0.84, y: -0.08, size: 110, rotate: 16, tint: W, corner: true },
    ],
  },
  {
    word: 'Share',
    color: pastel.mint,
    tagline: 'Shopping lists that tick off on everyone’s phone at once.',
    hero: 'list',
    pieces: [
      { icon: 'cart', x: 0.1, y: 0.12, size: 56, rotate: 8, tint: '#34C759' },
      { icon: 'nutrition', x: 0.78, y: 0.14, size: 54, rotate: -10, tint: '#FF9500' },
      { icon: 'cafe', x: 0.06, y: 0.6, size: 52, rotate: -6, tint: '#A2845E' },
      { icon: 'basket', x: 0.8, y: 0.62, size: 58, rotate: 14, tint: '#30B0C7' },
      { icon: 'leaf', x: -0.08, y: 0.82, size: 120, rotate: -20, tint: W, corner: true },
      { icon: 'pricetag', x: 0.84, y: -0.06, size: 104, rotate: 20, tint: W, corner: true },
    ],
  },
  {
    word: 'Do',
    color: pastel.butter,
    tagline: 'Chores with names on them, and a little cheer when they’re done.',
    hero: 'task',
    pieces: [
      { icon: 'trash', x: 0.12, y: 0.12, size: 52, rotate: -10, tint: '#8E8E93' },
      { icon: 'paw', x: 0.78, y: 0.12, size: 56, rotate: 12, tint: '#A2845E' },
      { icon: 'water', x: 0.06, y: 0.62, size: 52, rotate: 8, tint: '#32ADE6' },
      { icon: 'shirt', x: 0.8, y: 0.6, size: 56, rotate: -8, tint: '#AF52DE' },
      { icon: 'sparkles', x: -0.06, y: 0.82, size: 118, rotate: 0, tint: W, corner: true },
      { icon: 'checkmark-circle', x: 0.84, y: -0.06, size: 104, rotate: 12, tint: W, corner: true },
    ],
  },
  {
    word: 'Find',
    color: pastel.pink,
    tagline: 'See who’s home, who’s on the way, only if they choose to share.',
    hero: 'map',
    pieces: [
      { icon: 'home', x: 0.1, y: 0.1, size: 56, rotate: -6, tint: '#E8613C' },
      { icon: 'car', x: 0.78, y: 0.16, size: 56, rotate: 10, tint: '#0A84FF' },
      { icon: 'school', x: 0.06, y: 0.6, size: 50, rotate: 10, tint: '#5E5CE6' },
      { icon: 'navigate', x: 0.8, y: 0.62, size: 54, rotate: -12, tint: '#34C759' },
      { icon: 'location', x: -0.06, y: 0.82, size: 120, rotate: -10, tint: W, corner: true },
      { icon: 'heart', x: 0.84, y: -0.06, size: 104, rotate: 18, tint: W, corner: true },
    ],
  },
];

/** Measured panel-wipe rhythm: slow start, rush through the middle, soft settle. */
export const COVER_T = [0, 0.031, 0.134, 0.206, 0.278, 0.34, 0.412, 0.485, 0.546, 0.583, 0.62, 0.69, 0.79, 0.85, 0.93, 1];
export const COVER_C = [0, 0.006, 0.012, 0.023, 0.047, 0.07, 0.105, 0.158, 0.246, 0.55, 0.825, 0.9, 0.94, 0.956, 0.975, 1];

/** How far each layer travels as a new slide arrives: the near things move most. */
export const PARALLAX = { word: 0.4, hero: 0.15, pieces: 0.55, corner: 0.75 } as const;

/** Coverage with smoothstep between the measured points (worklet-safe). */
export function cover(t: number): number {
  'worklet';
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let i = 0;
  while (i < COVER_T.length - 2 && t > COVER_T[i + 1]!) i++;
  const t0 = COVER_T[i]!;
  const t1 = COVER_T[i + 1]!;
  const k = (t - t0) / (t1 - t0);
  const s = 3 * k * k - 2 * k * k * k;
  return COVER_C[i]! + (COVER_C[i + 1]! - COVER_C[i]!) * s;
}

/** Arrival progress for the incoming slide: starts halfway through the wipe. */
export function arrival(t: number): number {
  'worklet';
  const k = Math.min(1, Math.max(0, (t - 0.5) / 0.42));
  return 1 - (1 - k) * (1 - k);
}

/** A word size that fills about 92% of the width without overflowing. */
export function wordSize(word: string, width: number): number {
  return Math.min(190, (width * 0.92) / (word.length * 0.62));
}
