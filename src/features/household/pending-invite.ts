import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { inviteCodeSchema } from '@/lib/validation';

/**
 * An invitation link opened before signing in. The code is kept on the device
 * until there is an account to use it with, so it survives sign-up, a
 * confirmation email or a trip to Google, and Join opens with it filled in.
 */
const KEY = 'onehome.pendingInvite';
/** Invitations last seven days, so an older code is no use. */
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/** The invitation code in a link to the Join page, or null for any other link. */
export function inviteCodeFromUrl(url: string): string | null {
  // https://…/join on the web, onehome://join in the app.
  const [address = '', query = ''] = url.split('#')[0]!.split('?');
  if (!/\/join\/?$/.test(address)) return null;
  return inviteCodeSchema.safeParse(new URLSearchParams(query).get('code') ?? '').data ?? null;
}

export async function rememberInvite(code: string, now = Date.now()): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify({ code, at: now }));
}

/** The remembered code, once. Asking for it forgets it. */
export async function takeInvite(now = Date.now()): Promise<string | null> {
  const saved = await AsyncStorage.getItem(KEY);
  if (!saved) return null;
  await AsyncStorage.removeItem(KEY);
  try {
    const { code, at } = JSON.parse(saved) as { code: string; at: number };
    return now - at < MAX_AGE ? (inviteCodeSchema.safeParse(code).data ?? null) : null;
  } catch {
    return null;
  }
}

/** The last link kept, so signing out later doesn't bring a used invitation back. */
let kept: string | null = null;

/** Keeps an invitation link for later, and opens it as soon as someone is signed in. */
export function usePendingInvite(url: string | null, { signedIn, ready }: { signedIn: boolean; ready: boolean }) {
  useEffect(() => {
    if (!ready) return;
    const code = url ? inviteCodeFromUrl(url) : null;
    if (!signedIn) {
      if (code && kept !== url) {
        kept = url;
        rememberInvite(code).catch(() => undefined);
      }
      return;
    }
    // Already signed in: the link itself opens Join.
    takeInvite()
      .then((saved) => {
        if (saved) router.push({ pathname: '/join', params: { code: saved } });
      })
      .catch(() => undefined);
  }, [url, signedIn, ready]);
}
