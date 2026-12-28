/**
 * A small sock hunt, a nod to the "Mom?" film: five pixel socks hidden around the app.
 * Which ones have been found is kept on this device only.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const SOCKS = ['home', 'calendar', 'tasks', 'lists', 'settings'] as const;
export type SockId = (typeof SOCKS)[number];

const KEY = 'onehome.socks.v1';
const listeners = new Set<() => void>();
/** Null until the saved list is read, so a found sock never flashes back up. */
let found: readonly SockId[] | null = null;
let loading = false;

function set(next: readonly SockId[]) {
  found = next;
  listeners.forEach((l) => l());
}

async function load() {
  if (loading) return;
  loading = true;
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  let ids: unknown = [];
  try {
    ids = JSON.parse(saved ?? '[]');
  } catch {
    // A damaged value just starts the hunt again.
  }
  set(SOCKS.filter((s) => Array.isArray(ids) && ids.includes(s)));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!found) void load();
  return () => {
    listeners.delete(listener);
  };
}

/** The socks found so far, or null while that is still being read. */
export function useFoundSocks() {
  return useSyncExternalStore(subscribe, () => found, () => found);
}

/** Marks a sock found and returns how many that makes. */
export function findSock(id: SockId): number {
  const next = SOCKS.filter((s) => s === id || found?.includes(s));
  set(next);
  void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  return next.length;
}
