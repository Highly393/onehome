/**
 * How far a scroll view is pulled down past its resting place, in points.
 * With automatic content insets iOS rests at minus the top inset, not at 0.
 */
export function pullDistance(offset: number, topInset: number): number {
  'worklet';
  return Math.max(0, -(offset + topInset));
}
