import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { Query } from '@tanstack/react-query';

/**
 * Offline cache: the household's data is kept on the phone so OneHome opens
 * instantly, works without signal, and an app update never makes anyone wait
 * for their data again. The server stays the source of truth.
 *
 * Bump CACHE_VERSION only when the shape of cached data changes; app updates
 * that don't change it keep the cache.
 */
export const CACHE_VERSION = 'v1';
export const CACHE_KEY = 'onehome.queryCache';
export const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

/**
 * Never written to disk: private health details, invitation codes, signed
 * media URLs, local copies of decrypted photos and files (on the web those
 * are in-memory links that die on reload) and one-off previews. They are
 * fetched fresh every time.
 */
const NEVER_PERSIST = new Set(['food-profile', 'food-rules', 'locations', 'invitations', 'invite-preview', 'attachment', 'memory-photo', 'library-file', 'export', 'neighbourhood', 'history']);

export function shouldPersist(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  const root = String(query.queryKey[0] ?? '');
  return query.state.status === 'success' && !NEVER_PERSIST.has(root);
}

export const queryPersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: CACHE_KEY,
  throttleTime: 2000,
});

/** Removes the on-disk cache (sign-out, account deletion). */
export async function clearQueryCache(): Promise<void> {
  await AsyncStorage.removeItem(CACHE_KEY).catch(() => undefined);
}
