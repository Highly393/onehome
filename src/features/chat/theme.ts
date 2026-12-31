import { useTheme } from '@/theme/theme-provider';
import type { ColorScheme } from '@/theme/tokens';

export interface ChatColors {
  /** Behind the messages. */
  ground: string;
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

/** The chat's own colours: a plain ground, OneHome's hearth orange for your words, a quiet grey for everyone else's. */
const CHAT: Record<ColorScheme, ChatColors> = {
  light: {
    ground: '#FFFFFF', bar: '#FFFFFF', input: '#F3F1F5',
    mine: '#C4472A', onMine: '#FFFFFF', onMineMuted: 'rgba(255,255,255,0.82)',
    theirs: '#F1EFF4', onTheirs: '#1B1A1F', onTheirsMuted: '#66646F',
    pill: '#FFFFFF', accent: '#C4472A', onAccent: '#FFFFFF', read: '#1173BD', link: '#0B62B8',
  },
  dark: {
    ground: '#0C0C0F', bar: '#0C0C0F', input: '#1D1D23',
    mine: '#B84428', onMine: '#FFFFFF', onMineMuted: 'rgba(255,255,255,0.82)',
    theirs: '#202027', onTheirs: '#F3F2F6', onTheirsMuted: '#A19FAC',
    pill: '#26262E', accent: '#FF7A52', onAccent: '#22100A', read: '#5CC1FF', link: '#8CCBFF',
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
