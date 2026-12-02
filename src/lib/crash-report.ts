import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

/**
 * Sends a short technical note to our own database when the app hits an
 * unexpected error, so problems can be found and fixed. Free, no third party.
 *
 * Only the error text, code location, screen path and platform are sent.
 * Family content is end-to-end encrypted and never goes in a report.
 */

const SEEN = new Set<string>();
let screen: string | undefined;

/** Called by the root layout whenever the route changes. */
export function setCrashScreen(path: string | undefined) {
  screen = path?.slice(0, 200);
}

/** Drops anything that looks like an email address or a long token before sending. */
export function scrub(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]')
    .replace(/oh1\.[\w.+/=-]+/g, '[sealed]');
}

export function reportCrash(error: unknown, fatal = false) {
  try {
    const err = error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Unknown error');
    const message = scrub(`${err.name}: ${err.message}`).slice(0, 500);
    // The same error over and over is one report, not hundreds.
    if (SEEN.has(message) || SEEN.size > 50) return;
    SEEN.add(message);
    void supabase
      .from('crash_reports')
      .insert({
        platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
        app_version: Constants.expoConfig?.version ?? null,
        screen: screen ?? null,
        message,
        stack: err.stack ? scrub(err.stack).slice(0, 4000) : null,
        fatal,
      })
      .then(() => undefined, () => undefined);
  } catch {
    // Reporting must never cause a crash of its own.
  }
}

/** Catches errors nothing else handled. Safe to call once at startup. */
export function installCrashReporting() {
  const g = globalThis as unknown as {
    ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void };
    addEventListener?: (type: string, cb: (ev: { reason?: unknown; error?: unknown }) => void) => void;
  };
  if (g.ErrorUtils) {
    const previous = g.ErrorUtils.getGlobalHandler();
    g.ErrorUtils.setGlobalHandler((e, fatal) => {
      reportCrash(e, !!fatal);
      previous(e, fatal);
    });
  }
  if (Platform.OS === 'web' && g.addEventListener) {
    g.addEventListener('error', (ev) => reportCrash(ev.error ?? 'Script error', true));
    g.addEventListener('unhandledrejection', (ev) => reportCrash(ev.reason ?? 'Unhandled rejection'));
  }
}
