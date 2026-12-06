import * as Linking from 'expo-linking';

import { unregisterPush } from '@/features/notifications/push';
import { clearDeviceData } from '@/features/security/api';
import { supabase } from '@/lib/supabase';

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** Where email links (confirmation, password reset) should land. */
function emailLinkTarget(path: string): string {
  // On the web, always come back to the site the person is using,
  // e.g. https://onehome-family.vercel.app, never a dev address.
  if (process.env.EXPO_OS === 'web' && typeof window !== 'undefined') return new URL(path, window.location.origin).toString();
  return Linking.createURL(path);
}

/** Returns true when the account still needs email confirmation. */
export async function signUp(displayName: string, email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName }, emailRedirectTo: emailLinkTarget('/') },
  });
  if (error) throw error;
  return !data.session;
}

export async function signOut() {
  await unregisterPush().catch(() => undefined);
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
  // Reminder notifications contain household details; don't leave them behind.
  await clearDeviceData();
}

/** Ends every session on every device, e.g. after losing a phone. */
export async function signOutEverywhere() {
  await unregisterPush().catch(() => undefined);
  const { error } = await supabase.auth.signOut({ scope: 'global' });
  if (error) throw error;
  await clearDeviceData();
}

export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: emailLinkTarget('/reset-password'),
  });
  if (error) throw error;
}

export async function updatePassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

/** Exchanges the PKCE code from an email link (confirmation or recovery) for a session. */
export async function exchangeCodeFromUrl(url: string): Promise<boolean> {
  const { queryParams } = Linking.parse(url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : null;
  if (!code) return false;
  try {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) throw error;
  } finally {
    clearAuthParamsFromAddressBar();
  }
  return true;
}

/**
 * The error an auth redirect came back with, e.g. an expired confirmation
 * link (Supabase puts it in the #hash on the web, or the query string).
 */
export function authErrorFromUrl(url: string): { code?: string; message: string } | null {
  const params = new URLSearchParams([url.split('?')[1]?.split('#')[0], url.split('#')[1]].filter(Boolean).join('&'));
  const description = params.get('error_description');
  if (!description && !params.get('error')) return null;
  return { code: params.get('error_code') ?? undefined, message: description?.replace(/\+/g, ' ') ?? 'Sign-in didn’t complete.' };
}

/** On the web, stop a used ?code= or #error from lingering in the address bar. */
export function clearAuthParamsFromAddressBar() {
  if (process.env.EXPO_OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(window.history.state, '', window.location.pathname);
}
