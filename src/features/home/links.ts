import type { Href } from 'expo-router';

/** Only follow links into known in-app routes. */
export function safeLink(link: string | null): Href | null {
  if (!link) return null;
  return /^\/(task|event|announcement|chat|memories)\/[0-9a-f-]{36}$|^\/reminders$/.test(link) ? (link as Href) : null;
}
