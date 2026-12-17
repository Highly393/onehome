import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Numbers that roll to their value instead of jumping, like an odometer.
 * Small whole numbers only (counts on Home). Reduced motion shows the value at once.
 */
export function useCountUp(value: number | undefined, ms = 700): number | undefined {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (value === undefined || reduced) return;
    const start = from.current;
    if (start === value) return;
    const t0 = Date.now();
    let frame = 0;
    const step = () => {
      const p = Math.min(1, (Date.now() - t0) / ms);
      const n = Math.round(start + (value - start) * (1 - Math.pow(1 - p, 3)));
      from.current = n;
      setShown(n);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, ms, reduced]);

  if (value === undefined || reduced) return value;
  return shown;
}
