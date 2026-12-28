import { useId, useLayoutEffect, useRef } from 'react';
import { useAnimatedReaction } from 'react-native-reanimated';

import type { BarGlassProps } from './bar-glass';
import { bentPill } from './bend';

/** Space around the pill for the dip, the rebound and the shadow. */
const ROOM = 40;

/**
 * The bar's glass on the web: a blurred pane cut to the bent outline, with a lit rim
 * drawn along the same path. The path is written straight to the page on every frame,
 * so React doesn't re-render while the bar moves.
 */
export function BarGlass({ width, height, dark, x, depth }: BarGlassProps) {
  const pane = useRef<HTMLDivElement>(null);
  const shadow = useRef<SVGPathElement>(null);
  const rim = useRef<SVGPathElement>(null);
  const rimId = `rim${useId().replace(/[^a-z0-9]/gi, '')}`;

  const draw = (cx: number, d: number) => {
    const path = bentPill(width, height, cx, d, ROOM);
    if (pane.current) pane.current.style.clipPath = `path("${path}")`;
    shadow.current?.setAttribute('d', path);
    rim.current?.setAttribute('d', path);
  };

  useLayoutEffect(() => draw(x.get(), depth.get()));
  useAnimatedReaction(
    () => [x.get(), depth.get()] as const,
    ([cx, d]) => draw(cx, d),
    [width, height],
  );

  const box = { position: 'absolute', left: 0, top: -ROOM, width, height: height + ROOM * 2, pointerEvents: 'none' } as const;
  return (
    <>
      <svg aria-hidden width={width} height={height + ROOM * 2} style={{ ...box, overflow: 'visible', filter: 'blur(12px)', transform: 'translateY(8px)' }}>
        <path ref={shadow} fill={dark ? 'rgba(0,0,0,0.5)' : 'rgba(40,24,70,0.2)'} />
      </svg>
      <div
        ref={pane}
        style={{
          ...box,
          background: dark
            ? 'linear-gradient(180deg, rgba(70,70,84,0.62), rgba(30,30,40,0.7))'
            : 'linear-gradient(180deg, rgba(255,255,255,0.74), rgba(255,255,255,0.6))',
          backdropFilter: 'blur(22px) saturate(1.7)',
          WebkitBackdropFilter: 'blur(22px) saturate(1.7)',
        }}
      />
      <svg aria-hidden width={width} height={height + ROOM * 2} style={{ ...box, overflow: 'visible' }}>
        <defs>
          <linearGradient id={rimId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FFFFFF" stopOpacity={dark ? 0.6 : 1} />
            <stop offset="0.55" stopColor="#FFFFFF" stopOpacity={dark ? 0.12 : 0.4} />
            <stop offset="1" stopColor="#FFFFFF" stopOpacity={dark ? 0.3 : 0.9} />
          </linearGradient>
        </defs>
        <path ref={rim} fill="none" stroke={`url(#${rimId})`} strokeWidth={1.25} />
      </svg>
    </>
  );
}
