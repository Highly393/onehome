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

/** Sends the confirmation link once more. */
export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: emailLinkTarget('/') } });
  if (error) throw error;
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
  // A lost phone must stop getting family notifications too. RLS limits this to
  // the person's own phones; the ones they still use register again on sign-in.
  await supabase.from('push_tokens').delete().not('token', 'is', null);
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

/**
 * Signs in with the code from the password reset email. Unlike the link, this
 * works wherever the email is read and needs no deep link back into the app.
 * The session arrives as PASSWORD_RECOVERY, so the new-password screen opens.
 */
export async function verifyResetCode(email: string, code: string) {
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'recovery' });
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
  if (!params.get('error_description') && !params.get('error')) return null;
  // Known codes get their own wording (see errors.ts). The link's own text is never shown: anyone can write a link.
  return { code: params.get('error_code') ?? undefined, message: 'That link didn’t work. Please try again, or ask for a new one.' };
}

/** On the web, stop a used ?code= or #error from lingering in the address bar. */
export function clearAuthParamsFromAddressBar() {
  if (process.env.EXPO_OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(window.history.state, '', window.location.pathname);
}
