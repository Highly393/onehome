import { authErrorFromUrl } from '@/features/auth/api';
import { toUserMessage } from '@/lib/errors';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/features/notifications/push', () => ({}));
jest.mock('@/features/security/api', () => ({}));

const shown = (url: string) => {
  const e = authErrorFromUrl(url);
  return e && toUserMessage(e);
};

describe('links that come back with an error', () => {
  it('explain the ones we know', () => {
    expect(shown('https://app.test/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toMatch(/expired or was already used/);
  });
  it('never repeat words from the link', () => {
    expect(shown('https://app.test/?error=x&error_description=Account+locked,+call+555')).toBe('That link didn’t work. Please try again, or ask for a new one.');
    expect(shown('https://app.test/?error_description=hello')).not.toContain('hello');
  });
  it('leave ordinary links alone', () => expect(shown('https://app.test/join?code=1')).toBeNull());
});
