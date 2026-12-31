import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase';

import { exchangeCodeFromUrl } from './api';

export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled');
  }
}

/**
 * True inside the browsers built into Instagram, Facebook, TikTok and similar
 * apps. Google refuses to sign people in there, and pop-ups are blocked.
 */
export function isInAppBrowser(): boolean {
  if (process.env.EXPO_OS !== 'web' || typeof navigator === 'undefined') return false;
  return /Instagram|FBAN|FBAV|FB_IAB|TikTok|musical_ly|Snapchat|LinkedInApp|Line\/|; wv\)/i.test(navigator.userAgent);
}

/**
 * Google through Supabase's OAuth flow, finished with the same PKCE code
 * exchange as email links. Native apps use a secure in-app browser; the web
 * app leaves the page and comes back with ?code=, which the root layout handles.
 */
export async function signInWithGoogle(): Promise<void> {
  if (process.env.EXPO_OS === 'web') {
    if (isInAppBrowser()) {
      throw new Error('Google sign-in doesn’t work inside this app’s browser. Tap ••• and choose “Open in browser”, then try again.');
    }
    // A full-page redirect: pop-ups are blocked on most phones.
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
    // The browser is now leaving the page; keep the button busy until it does.
    await new Promise(() => undefined);
  }

  const redirectTo = Linking.createURL('/');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
  });
  if (error) throw error;
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') throw new SignInCancelled();
  const params = Linking.parse(result.url).queryParams ?? {};
  if (typeof params.error_description === 'string') throw new Error(params.error_description);
  if (!(await exchangeCodeFromUrl(result.url))) throw new Error('Google sign-in did not complete. Please try again.');
}
