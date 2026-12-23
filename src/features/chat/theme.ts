import { useTheme } from '@/theme/theme-provider';
import type { ColorScheme } from '@/theme/tokens';

export interface ChatColors {
  wallpaper: string;
  wallpaperDot: string;
  bar: string;
  input: string;
  mine: string;
  onMine: string;
  onMineMuted: string;
  theirs: string;
  onTheirs: string;
  onTheirsMuted: string;
  pill: string;
  /** Send button, unread counts, "typing…". */
  accent: string;
  onAccent: string;
  /** Ticks once everyone has read it. */
  read: string;
  link: string;
}

/** The chat's own colours: a warm wallpaper, soft green for your messages, and white (or charcoal) for everyone else's. */
const CHAT: Record<ColorScheme, ChatColors> = {
  light: {
    wallpaper: '#F2EDE4', wallpaperDot: 'rgba(122,98,62,0.13)', bar: '#FFFFFF', input: '#F2F2F4',
    mine: '#D8F5CE', onMine: '#13241A', onMineMuted: 'rgba(19,36,26,0.62)',
    theirs: '#FFFFFF', onTheirs: '#1C1C1E', onTheirsMuted: '#6C6C72',
    pill: '#FFFFFF', accent: '#0F8A4B', onAccent: '#FFFFFF', read: '#1687D9', link: '#0B62B8',
  },
  dark: {
    wallpaper: '#0B110F', wallpaperDot: 'rgba(255,255,255,0.055)', bar: '#141A18', input: '#242C29',
    mine: '#124D3A', onMine: '#EDF7F1', onMineMuted: 'rgba(237,247,241,0.66)',
    theirs: '#202826', onTheirs: '#F2F5F4', onTheirsMuted: '#9BA8A3',
    pill: '#202826', accent: '#27C46F', onAccent: '#06140D', read: '#5CC1FF', link: '#7CC8FF',
  },
};

export function useChatColors(): ChatColors {
  return CHAT[useTheme().scheme];
}

/** An avatar colour made readable as a name on a bubble. */
export function nameColor(color: string | null | undefined, scheme: ColorScheme, fallback: string): string {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return fallback;
  const [to, t] = scheme === 'light' ? [0, 0.35] : [255, 0.3];
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * (1 - t) + to * t).toString(16).padStart(2, '0')).join('')}`;
}
