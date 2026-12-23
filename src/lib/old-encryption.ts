/**
 * Reads content saved before the family key was removed.
 *
 * OneHome used to encrypt what families wrote with a key kept on their phones.
 * Nothing is encrypted that way any more, and nothing here can encrypt. This
 * file only opens the older values, on phones that still hold the keys, and it
 * never gets in the way: a value that can't be opened shows as LOCKED.
 *
 * Old text looks like  oh1.<key version>.<base64>, or oh1.s.<base64> for a food
 * profile. Once no such values are left, delete this file, the @noble packages
 * and the key tables.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { x25519 } from '@noble/curves/ed25519';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import { concatBytes } from '@noble/hashes/utils';
import { Platform } from 'react-native';

import { secureStorage as nativeStore } from '@/lib/secure-storage';
import { supabase } from '@/lib/supabase';

export const LOCKED = '🔒 Locked';

const ENVELOPE = /^oh1\.(\d{1,6}|s)\.([A-Za-z0-9+/]+={0,2})$/;

export const isSealed = (v: unknown): v is string => typeof v === 'string' && ENVELOPE.test(v);

// ---------------------------------------------------------------------------
// Bytes and text (Hermes doesn't promise TextDecoder or atob everywhere)
// ---------------------------------------------------------------------------
const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function bytesToUtf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const x = b[i++]!;
    let c: number;
    if (x < 0x80) c = x;
    else if (x < 0xe0) c = ((x & 31) << 6) | (b[i++]! & 63);
    else if (x < 0xf0) c = ((x & 15) << 12) | ((b[i++]! & 63) << 6) | (b[i++]! & 63);
    else c = ((x & 7) << 18) | ((b[i++]! & 63) << 12) | ((b[i++]! & 63) << 6) | (b[i++]! & 63);
    s += String.fromCodePoint(c);
  }
  return s;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let held = 0;
  let o = 0;
  for (const ch of clean) {
    held = ((held << 6) | B64.indexOf(ch)) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (held >> bits) & 255;
    }
  }
  return out;
}

/** version byte, 24-byte nonce, XChaCha20-Poly1305 ciphertext. Throws on the wrong key. */
function openBytes(key: Uint8Array, box: Uint8Array, context = ''): Uint8Array {
  if (box[0] !== 1) throw new Error('Unknown encryption version');
  return xchacha20poly1305(key, box.subarray(1, 25), ascii(context)).decrypt(box.subarray(25));
}

// ---------------------------------------------------------------------------
// The keys this phone still holds
// ---------------------------------------------------------------------------
interface OldKeys {
  /** Opens this person's old food profile. */
  self: Uint8Array | null;
  /** Family keys by version, from every household this person is in. */
  family: Map<number, Uint8Array[]>;
}

const storageKey = (userId: string) => `onehome.e2ee.${userId}`;
const phraseStampKey = (userId: string) => `onehome.e2ee.phrase.${userId}`;

const store =
  Platform.OS === 'web'
    ? {
        getItem: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
        removeItem: async (k: string) => globalThis.localStorage?.removeItem(k),
      }
    : nativeStore;

async function loadKeys(userId: string): Promise<OldKeys> {
  const family: OldKeys['family'] = new Map();
  const stored = await store.getItem(storageKey(userId));
  if (!stored) return { self: null, family };
  const privateKey = fromBase64(stored);
  const publicKey = x25519.getPublicKey(privateKey);
  const { data, error } = await supabase.from('household_keys').select('version, wrapped').eq('user_id', userId);
  if (error) throw error;
  for (const row of data) {
    try {
      const raw = fromBase64(row.wrapped);
      const sender = raw.subarray(0, 32);
      const wrap = hkdf(sha256, x25519.getSharedSecret(privateKey, sender), concatBytes(sender, publicKey), ascii('onehome-wrap-v1'), 32);
      const key = openBytes(wrap, raw.subarray(32));
      family.set(row.version, [...(family.get(row.version) ?? []), key]);
    } catch {
      // Made for a key this phone no longer has.
    }
  }
  return { self: hkdf(sha256, privateKey, undefined, ascii('onehome-self-v1'), 32), family };
}

let loaded: { userId: string; keys: Promise<OldKeys> } | null = null;

/** Loaded once per person, and only when an old value actually turns up. */
async function oldKeys(): Promise<OldKeys> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return { self: null, family: new Map() };
  if (loaded?.userId !== userId) loaded = { userId, keys: loadKeys(userId) };
  const mine = loaded;
  try {
    return await mine.keys;
  } catch {
    // No signal, say: show LOCKED for now and try again next time.
    if (loaded === mine) loaded = null;
    return { self: null, family: new Map() };
  }
}

/** Forgets the keys in memory (tests). */
export function resetOldKeys() {
  loaded = null;
}

/** Removes the old private key from this phone (account deletion). */
export async function forgetOldKeys(userId: string) {
  resetOldKeys();
  await store.removeItem(storageKey(userId));
  await store.removeItem(phraseStampKey(userId));
}

function tryOpen(keys: OldKeys, context: string, value: string): string | null {
  const [, version, body] = ENVELOPE.exec(value)!;
  const candidates = version === 's' ? (keys.self ? [keys.self] : []) : (keys.family.get(Number(version)) ?? []);
  for (const key of candidates) {
    try {
      return bytesToUtf8(openBytes(key, fromBase64(body!), context));
    } catch {
      // Another household's key, or damaged.
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// What the rest of the app uses
// ---------------------------------------------------------------------------
/** Columns that may still hold old encrypted text. */
const OLD_FIELDS = {
  events: ['title', 'description', 'location'],
  tasks: ['title', 'description', 'category'],
  shopping_lists: ['name'],
  shopping_items: ['name', 'quantity', 'category', 'note'],
  reminders: ['title', 'notes'],
  announcements: ['title', 'body'],
  messages: ['body'],
  library_items: ['title', 'body', 'url', 'file_meta'],
  meal_plans: ['recipe_id'],
  memories: ['title', 'note', 'place'],
  rewards: ['title'],
  point_entries: ['note'],
} as const;
export type OldTable = keyof typeof OLD_FIELDS;

/** Readable text passes straight through. */
export async function openValue(context: string, value: string): Promise<string> {
  if (!isSealed(value)) return value;
  return tryOpen(await oldKeys(), context, value) ?? LOCKED;
}

export async function openRows<T>(table: OldTable, rows: T[]): Promise<T[]> {
  return Promise.all(
    rows.map(async (row) => {
      const r = row as Record<string, unknown>;
      const opened: Record<string, string> = {};
      for (const f of OLD_FIELDS[table]) {
        const v = r[f];
        if (isSealed(v)) opened[f] = await openValue(`${table}.${f}`, v);
      }
      return Object.keys(opened).length ? { ...row, ...opened } : row;
    }),
  );
}

export async function openRow<T>(table: OldTable, row: T): Promise<T> {
  return (await openRows(table, [row]))[0]!;
}

/** A JSON value stored as text, old or new. Null when it can't be read. */
export async function openJson<T>(context: string, value: string): Promise<T | null> {
  try {
    return JSON.parse(await openValue(context, value)) as T;
  } catch {
    return null;
  }
}

/** A file's bytes. `version` is only set on files uploaded while the family key existed. */
export async function openFile(bytes: Uint8Array, version: number | null): Promise<Uint8Array> {
  if (!version) return bytes;
  for (const key of (await oldKeys()).family.get(version) ?? []) {
    try {
      return openBytes(key, bytes, 'file');
    } catch {
      // Another household's key.
    }
  }
  throw new Error('This older file was locked with a key that isn’t on this phone, so it can’t be opened here.');
}

/**
 * For edits: leaves out fields that show as LOCKED, so changing a task's date
 * never replaces its unreadable title with the word "Locked".
 */
export function keepLocked<T extends object>(values: T): T {
  return Object.fromEntries(Object.entries(values).filter(([, v]) => v !== LOCKED)) as T;
}

/**
 * Opens every old value it can in a data export. The export doesn't say which
 * table a value came from, so each column that could have held it is tried.
 */
export async function openExport(value: unknown): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map(openExport));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) out[k] = isSealed(v) ? await openAnywhere(k, v) : await openExport(v);
  return out;
}

async function openAnywhere(field: string, value: string): Promise<string> {
  const contexts = [
    ...Object.entries(OLD_FIELDS)
      .filter(([, fields]) => (fields as readonly string[]).includes(field))
      .map(([table]) => `${table}.${field}`),
    'food_profiles.sealed',
    'food_rule_shares.sealed',
    'member_locations.sealed',
  ];
  const keys = await oldKeys();
  for (const c of contexts) {
    const text = tryOpen(keys, c, value);
    if (text !== null) return text;
  }
  return LOCKED;
}
