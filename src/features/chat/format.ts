import { formatTime, isSameDay, relativeDay, startOfDay, DAY_MS } from '@/lib/dates';

/** The time beside a chat in the list: a time today, then "Yesterday", a weekday, then a date. */
export function listTime(d: Date, now: Date = new Date()): string {
  if (isSameDay(d, now)) return formatTime(d);
  const days = Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / DAY_MS);
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: '2-digit' }) });
}

/** The day pill between messages. */
export function dayLabel(d: Date, now: Date = new Date()): string {
  const days = Math.round((startOfDay(now).getTime() - startOfDay(d).getTime()) / DAY_MS);
  if (days > 1 && days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return relativeDay(d, now);
}

const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|\u200d|\ufe0f|\s)+$/u;

/** One to three emoji and nothing else, which are shown big. */
export function isBigEmoji(body: string | null | undefined): boolean {
  const s = body?.trim();
  if (!s || s.length > 40 || !EMOJI.test(s)) return false;
  const joined = s.replace(/\s/g, '').replace(/\p{Regional_Indicator}{2}/gu, 'F').replace(/[\p{Emoji_Modifier}\ufe0f]/gu, '').replace(/\u200d./gu, '');
  return [...joined].length <= 3;
}

/** Arabic, Hebrew, Urdu and so on: the last line ends on the left, so the time can't tuck in beside it. */
export function isRightToLeft(body: string): boolean {
  return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/.test(body);
}

export interface TextPart {
  text: string;
  /** Set when this part is a web address. */
  url?: string;
}

/** Splits a message so web addresses can be tapped. Only http and https ever become links. */
export function splitLinks(body: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const match of body.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"]+/gi)) {
    // A full stop or bracket at the end belongs to the sentence, not the link.
    const text = match[0].replace(/[.,!?;:)\]}'’]+$/, '');
    if (!text) continue;
    if (match.index > at) parts.push({ text: body.slice(at, match.index) });
    parts.push({ text, url: /^https?:/i.test(text) ? text : `https://${text}` });
    at = match.index + text.length;
  }
  if (at < body.length) parts.push({ text: body.slice(at) });
  return parts;
}
