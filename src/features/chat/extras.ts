/**
 * Small pure helpers for the things a chat message can be beyond plain text.
 * Polls and locations travel as ordinary (encrypted) message text that reads
 * sensibly on an older version of the app.
 */
import { understand } from '@/features/scan/understand';

export const MAX_POLL_OPTIONS = 6;
const POLL = '📊 ';
const OPTION = '○ ';

export interface Poll {
  question: string;
  options: string[];
}

export function pollBody({ question, options }: Poll): string {
  const line = (s: string) => s.replace(/\s+/g, ' ').trim();
  return [`${POLL}${line(question)}`, ...options.map(line).filter(Boolean).map((o) => `${OPTION}${o}`)].join('\n');
}

export function parsePoll(body: string | null | undefined): Poll | null {
  if (!body?.startsWith(POLL)) return null;
  const [first, ...rest] = body.split('\n');
  if (rest.length < 2 || rest.length > MAX_POLL_OPTIONS || !rest.every((l) => l.startsWith(OPTION))) return null;
  const question = first!.slice(POLL.length).trim();
  return question ? { question, options: rest.map((l) => l.slice(OPTION.length)) } : null;
}

const PLACE = '📍 My location';

/** A location rounded to about 10 metres, as a map link anyone can open. */
export function locationBody(latitude: number, longitude: number): string {
  return `${PLACE}\nhttps://www.google.com/maps?q=${latitude.toFixed(4)},${longitude.toFixed(4)}`;
}

export function parseLocation(body: string | null | undefined): { url: string } | null {
  const match = body?.match(/^📍 My location\n(https:\/\/www\.google\.com\/maps\?q=-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?)$/);
  return match ? { url: match[1]! } : null;
}

/** "milk, eggs and bread" → three items for a shopping list. */
export function shoppingNames(text: string): string[] {
  return text
    .split(/\n|,|;|\s+and\s+|\s+&\s+/i)
    .map((s) => s.replace(/^[\s\-•*]+|[\s.!?]+$/g, '').replace(/^(?:please\s+)?(?:(?:can|could) (?:you|someone) )?(?:get|buy|grab|pick up|we need|need)\s+(?:some\s+)?/i, ''))
    .filter(Boolean)
    .map((s) => s.slice(0, 80))
    .slice(0, 20);
}

/** The date a message mentions, if any, to start a task or event from. */
export function dateIn(text: string, now: Date = new Date()): { at: Date; allDay: boolean } | null {
  const found = understand([text], now).suggestions[0];
  return found ? { at: found.start, allDay: found.allDay } : null;
}

export interface Mark {
  message_id: string;
  user_id: string;
  kind: string;
  value: string;
  created_at: string;
}

/** Reactions on one message, most used first, then in the order they appeared. */
export function reactionSummary(marks: Mark[], userId: string): { emoji: string; users: string[]; mine: boolean }[] {
  const byEmoji = new Map<string, string[]>();
  for (const m of marks) if (m.kind === 'reaction') byEmoji.set(m.value, [...(byEmoji.get(m.value) ?? []), m.user_id]);
  return [...byEmoji]
    .map(([emoji, users]) => ({ emoji, users, mine: users.includes(userId) }))
    .sort((a, b) => b.users.length - a.users.length);
}

/** Who voted for each option of a poll. Votes for options that no longer exist are ignored. */
export function pollVotes(marks: Mark[], options: number): string[][] {
  const votes: string[][] = Array.from({ length: options }, () => []);
  for (const m of marks) if (m.kind === 'vote') votes[Number(m.value)]?.push(m.user_id);
  return votes;
}
