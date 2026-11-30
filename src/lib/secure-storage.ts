import * as SecureStore from 'expo-secure-store';

/**
 * Supabase session storage backed by the device keychain/keystore.
 * SecureStore values are limited to ~2 KB, so long values are split into
 * chunks with a small manifest entry.
 */
const CHUNK = 1800;
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safeKey(key);
    const manifest = await SecureStore.getItemAsync(k);
    if (manifest === null) return null;
    const match = /^chunks:(\d+)$/.exec(manifest);
    if (!match) return manifest;
    const count = Number(match[1]);
    const parts = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`)),
    );
    if (parts.some((p) => p === null)) return null;
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    const k = safeKey(key);
    await secureStorage.removeItem(key);
    if (value.length <= CHUNK) {
      await SecureStore.setItemAsync(k, value);
      return;
    }
    const count = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < count; i++) {
      await SecureStore.setItemAsync(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK));
    }
    await SecureStore.setItemAsync(k, `chunks:${count}`);
  },

  async removeItem(key: string): Promise<void> {
    const k = safeKey(key);
    const manifest = await SecureStore.getItemAsync(k);
    const match = manifest ? /^chunks:(\d+)$/.exec(manifest) : null;
    if (match) {
      await Promise.all(
        Array.from({ length: Number(match[1]) }, (_, i) => SecureStore.deleteItemAsync(`${k}.${i}`)),
      );
    }
    await SecureStore.deleteItemAsync(k);
  },
};
