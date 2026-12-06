import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase';

import { exchangeCodeFromUrl } from './api';

export class SignInCancelled extends Error {
  constructor() {
    super('Sign-in was cancelled');
  }
}

export async function appleSignInAvailable(): Promise<boolean> {
  if (process.env.EXPO_OS !== 'ios') return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

/**
 * Native Sign in with Apple. A random nonce ties Apple's token to this one
 * request: Apple signs its SHA-256, and Supabase checks the raw value.
 */
export async function signInWithApple(): Promise<void> {
  const rawNonce = Crypto.randomUUID() + Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple did not return a sign-in token. Please try again.');

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw error;

  // Apple shares the name only the very first time; keep it if we got it.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ').trim();
  if (name) {
    const { data } = await supabase.auth.getUser();
    if (data.user) await supabase.from('profiles').update({ display_name: name.slice(0, 60) }).eq('id', data.user.id);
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
