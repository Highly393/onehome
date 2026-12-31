import { changedFields } from '@/lib/changed-fields';
import { toUserMessage } from '@/lib/errors';

test('only what was edited is saved', () => {
  expect(changedFields({ title: 'Feed the cat', priority: 'high' }, { title: 'Feed the cat', priority: 'normal' })).toEqual({ priority: 'high' });
});

test('offline and already-deleted errors read plainly', () => {
  expect(toUserMessage({ message: 'TypeError: Failed to fetch' })).toMatch(/offline/);
  expect(toUserMessage({ code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object' })).toBe('That’s already been removed.');
});
