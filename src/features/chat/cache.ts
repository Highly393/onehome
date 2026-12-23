import type { Message } from '@/lib/models';

import type { SendInput } from './api';

/** A message on its way out, or one that didn't make it. Only ever on this phone. */
export interface LocalState {
  state: 'sending' | 'failed';
  /** What to send again when the person taps "Try again". */
  input: SendInput;
  error?: string;
}
export type ChatMessage = Message & { local?: LocalState };

const time = (m: Pick<Message, 'created_at'>) => new Date(m.created_at).getTime();
const newestFirst = (a: ChatMessage, b: ChatMessage) => time(b) - time(a);

/**
 * Adds a message to a newest-first list, or replaces the copy already there.
 * Messages get their id on the phone, so the one shown while sending and the
 * one that comes back from the server are the same message, never a double.
 */
export function upsertMessage(list: ChatMessage[] | undefined, message: ChatMessage): ChatMessage[] {
  const rest = (list ?? []).filter((m) => m.id !== message.id);
  return [message, ...rest].sort(newestFirst);
}

/**
 * Combines a fresh page from the server with what is on the phone. Keeps
 * messages the server doesn't have yet (sending or failed) and any that arrived
 * live while the page was loading, which the page may have missed.
 */
export function mergeFetched(
  fetched: Message[],
  cached: ChatMessage[],
  idsBefore: ReadonlySet<string>,
  isSending: (id: string) => boolean,
): ChatMessage[] {
  const got = new Set(fetched.map((m) => m.id));
  const extra = cached
    .filter((m) => !got.has(m.id) && (m.local || !idsBefore.has(m.id)))
    // The app was closed halfway through sending: offer to try again.
    .map((m): ChatMessage => (m.local?.state === 'sending' && !isSending(m.id) ? { ...m, local: { ...m.local, state: 'failed' } } : m));
  return extra.length ? [...fetched, ...extra].sort(newestFirst) : fetched;
}

/** A time for a new message that always lands below everything already in the chat, even if this phone's clock is slow. */
export function nextCreatedAt(list: Pick<Message, 'created_at'>[] | undefined, now = Date.now()): string {
  const newest = list?.[0] ? time(list[0]) : 0;
  return new Date(Math.max(now, newest + 1)).toISOString();
}
