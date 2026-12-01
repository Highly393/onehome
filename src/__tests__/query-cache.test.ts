import { shouldPersist } from '@/lib/query-cache';

// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const q = (key: string, status: 'success' | 'error' | 'pending' = 'success') => ({ queryKey: [key, 'x'], state: { status } }) as never;

describe('offline cache', () => {
  it('keeps everyday household data', () => {
    for (const k of ['tasks', 'events', 'lists', 'items', 'messages', 'meal-plan', 'households', 'members']) expect(shouldPersist(q(k))).toBe(true);
  });
  it('never writes health details, invite codes or signed URLs to disk', () => {
    for (const k of ['food-profile', 'invitations', 'invite-preview', 'attachment']) expect(shouldPersist(q(k))).toBe(false);
  });
  it('skips failed or loading queries', () => {
    expect(shouldPersist(q('tasks', 'error'))).toBe(false);
    expect(shouldPersist(q('tasks', 'pending'))).toBe(false);
  });
});
