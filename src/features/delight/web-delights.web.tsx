import { useEffect } from 'react';

import { useToast } from '@/components/ui';

import { konamiStep } from './moments';

let signed = false;

/**
 * Two small things for people at a keyboard:
 * a signature in the browser console for the curious, and the Konami code,
 * which runs the whole app inverted for a few seconds.
 */
export function WebDelights() {
  const toast = useToast();

  useEffect(() => {
    if (signed) return;
    signed = true;
    console.log(
      '%cONEHOME%c\nYou found the engine room. Everything here is encrypted on the family’s own phones, so there’s nothing to see. Try ↑ ↑ ↓ ↓ ← → ← → B A.',
      'font: 900 28px monospace; letter-spacing: 6px; color: #E8613C;',
      'font: 12px system-ui; color: #8E8E93;',
    );
  }, []);

  useEffect(() => {
    let progress = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const root = document.documentElement;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const step = konamiStep(progress, e.key);
      progress = step.progress;
      if (!step.done || timer) return;
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      root.style.transition = reduced ? '' : 'filter 900ms cubic-bezier(0.65, 0, 0.35, 1)';
      root.style.filter = 'invert(1) hue-rotate(180deg)';
      toast.show('Inverted. Time runs the other way for a moment.', 'info');
      timer = setTimeout(() => {
        root.style.filter = '';
        timer = null;
      }, 6000);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (timer) clearTimeout(timer);
      root.style.filter = '';
    };
  }, [toast]);

  return null;
}
