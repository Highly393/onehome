/** Centralised mapping of backend/auth errors to messages people can act on. */

interface MaybeError {
  message?: unknown;
  code?: unknown;
  status?: unknown;
}

const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match. Please try again.',
  email_not_confirmed: 'Please confirm your email address first. Check your inbox for the link.',
  user_already_exists: 'An account with this email already exists. Try signing in instead.',
  weak_password: 'Choose a stronger password (at least 8 characters, mixing letters and numbers).',
  over_email_send_rate_limit: 'We can’t send any more sign-up emails right now. Please try again in an hour, or continue with Google.',
  email_address_invalid: 'That email address doesn’t look right. Please check it and try again.',
  signup_disabled: 'New sign-ups are paused right now. Please try again later.',
  otp_expired: 'That email link has expired or was already used. Sign in, or ask for a new link.',
  flow_state_not_found: 'That link was opened in a different browser. Open it in the browser you signed up in, or just sign in.',
  over_request_rate_limit: 'Too many attempts. Please wait a moment and try again.',
  same_password: 'Your new password must be different from the old one.',
};

const PG_MESSAGES: Record<string, string> = {
  // Saving or ticking something another family member has just deleted.
  PGRST116: 'That’s already been removed.',
  '42501': 'You don’t have permission to do that in this household.',
  '23514': 'Some of the details aren’t valid. Please check and try again.',
  '23505': 'That already exists.',
  P0002: 'We couldn’t find that. It may have expired or been removed.',
};

/** Messages raised deliberately by our RPCs are already user-facing. */
const PASSTHROUGH_CODES = new Set(['E2EE_NOT_READY', '42501', 'P0001', 'P0002', '23505', '23514', '28000', 'P0429']);

export function toUserMessage(error: unknown): string {
  if (!error) return 'Something went wrong.';
  if (typeof error === 'string') return error;
  const e = error as MaybeError;
  const code = typeof e.code === 'string' ? e.code : undefined;
  const message = typeof e.message === 'string' ? e.message : undefined;

  if (code && AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];
  if (message && /provider is not enabled|unsupported provider/i.test(message)) {
    return 'This sign-in option isn’t switched on yet. Please use email for now.';
  }
  if (code === 'ERR_WEB_BROWSER_BLOCKED') {
    return 'Your browser blocked the sign-in window. Open this page in Safari or Chrome and try again.';
  }
  if (message && /network request failed|fetch failed|failed to fetch|load failed|networkerror/i.test(message)) {
    return 'You appear to be offline. Check your connection and try again.';
  }
  if (code === '22023' && message && /encrypted/i.test(message)) {
    return 'This version of OneHome can’t save that securely. Please update the app and try again.';
  }
  if (code && PASSTHROUGH_CODES.has(code) && message && !/violates|policy|relation|column/i.test(message)) {
    return message;
  }
  if (code && PG_MESSAGES[code]) return PG_MESSAGES[code];
  if (message && message.length < 220 && !/violates|policy|relation|column|syntax/i.test(message)) return message;
  return 'Something went wrong. Please try again.';
}

/**
 * Throws when a Supabase response carries an error; returns data otherwise.
 * Supabase only returns null data without an error for writes without
 * `.select()` and for `.maybeSingle()`, which callers handle explicitly.
 */
export function unwrap<T>(result: { data: T; error: unknown }): NonNullable<T> {
  if (result.error) throw result.error;
  return result.data as NonNullable<T>;
}
