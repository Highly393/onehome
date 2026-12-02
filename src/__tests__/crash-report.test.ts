import { scrub } from '@/lib/crash-report';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn() } }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));

describe('crash report scrubbing', () => {
  it('removes email addresses', () => {
    expect(scrub('Failed for sara@example.com today')).toBe('Failed for [email] today');
  });

  it('removes long tokens and sealed content', () => {
    expect(scrub('token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abc failed')).toBe('token [token] failed');
    expect(scrub('bad value oh1.1.QnV5IG1pbGs= here')).toBe('bad value [sealed] here');
  });

  it('keeps ordinary error text', () => {
    expect(scrub('TypeError: x is undefined')).toBe('TypeError: x is undefined');
  });
});
