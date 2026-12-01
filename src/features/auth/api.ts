import * as Linking from 'expo-linking';

import { unregisterPush } from '@/features/notifications/push';
import { clearDeviceData } from '@/features/security/api';
import { supabase } from '@/lib/supabase';

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** Returns true when the account still needs email confirmation. */
export async function signUp(displayName: string, email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { display_name: displayName }, emailRedirectTo: Linking.createURL('/') },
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
    redirectTo: Linking.createURL('/reset-password'),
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
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw error;
  return true;
}
