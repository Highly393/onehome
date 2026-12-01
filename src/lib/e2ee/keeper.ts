/**
 * Key management, run automatically by <KeyKeeper/>:
 *
 *   loadIdentity     this phone's key pair (keychain), created on first use
 *   syncHousehold    unwrap the family keys we hold; create the first one;
 *                    rotate after someone leaves; share with members missing it
 *   restoreWithCode  unlock a new phone with the recovery key
 *   startFresh       new key pair when the recovery key is lost
 */
import { Platform } from 'react-native';

import { secureStorage as nativeStore } from '@/lib/secure-storage';
import { supabase } from '@/lib/supabase';

import {
  backupPrivateKey,
  fromBase64,
  newKey,
  newKeyPair,
  newRecoveryCode,
  publicKeyOf,
  restorePrivateKey,
  selfKey,
  toBase64,
  unwrapKey,
  wrapKey,
  type KeyPair,
} from './crypto';
import { getKeyState, setHouseholdKeys, updateKeys } from './keyring';

const storageKey = (userId: string) => `onehome.e2ee.${userId}`;

// The private key lives in the phone's keychain/keystore. The web build (used
// only for previews) falls back to the browser's storage.
const secureStorage =
  Platform.OS === 'web'
    ? {
        getItem: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
        setItem: async (k: string, v: string) => globalThis.localStorage?.setItem(k, v),
        removeItem: async (k: string) => globalThis.localStorage?.removeItem(k),
      }
    : nativeStore;

const isConflict = (e: { code?: string } | null) => e?.code === '23505';

function setIdentity(userId: string, me: KeyPair, extra: Partial<Parameters<typeof updateKeys>[0]> = {}) {
  updateKeys({ userId, me, self: selfKey(me.privateKey), status: 'ready', error: null, ...extra });
}

/** Load (or create) this person's key pair. Returns false if a restore is needed. */
export async function loadIdentity(userId: string): Promise<boolean> {
  updateKeys({ status: 'loading', userId });
  const { data: row, error } = await supabase
    .from('user_keys')
    .select('public_key')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;

  const stored = await secureStorage.getItem(storageKey(userId));
  if (stored) {
    const privateKey = fromBase64(stored);
    const me = { privateKey, publicKey: publicKeyOf(privateKey) };
    if (!row) {
      // Key exists here but not on the server (e.g. a failed first upload).
      const { error: e } = await supabase.from('user_keys').insert({ user_id: userId, public_key: toBase64(me.publicKey) });
      if (e && !isConflict(e)) throw e;
      setIdentity(userId, me);
      return true;
    }
    if (row.public_key === toBase64(me.publicKey)) {
      setIdentity(userId, me);
      return true;
    }
    // The account moved to a new key on another phone; this copy is stale.
    await secureStorage.removeItem(storageKey(userId));
  }

  if (row) {
    updateKeys({ status: 'needs-restore', me: null, self: null });
    return false;
  }

  await createIdentity(userId, 'insert');
  return true;
}

async function createIdentity(userId: string, mode: 'insert' | 'replace') {
  const me = newKeyPair();
  const code = newRecoveryCode();
  const values = {
    user_id: userId,
    public_key: toBase64(me.publicKey),
    backup: backupPrivateKey(me.privateKey, code, userId),
  };
  const { error } =
    mode === 'insert'
      ? await supabase.from('user_keys').insert(values)
      : await supabase.from('user_keys').update(values).eq('user_id', userId);
  if (error) throw error;
  await secureStorage.setItem(storageKey(userId), toBase64(me.privateKey));
  setIdentity(userId, me, { newRecoveryCode: code, households: new Map(), waiting: new Set() });
}

export class WrongRecoveryCode extends Error {
  constructor() {
    super('That recovery key doesn’t match. Check it and try again.');
  }
}

/** Unlock this phone with the recovery key saved earlier. */
export async function restoreWithCode(userId: string, code: string) {
  const { data: backup, error } = await supabase.rpc('my_key_backup');
  if (error) throw error;
  if (!backup) throw new WrongRecoveryCode();
  let privateKey: Uint8Array;
  try {
    privateKey = restorePrivateKey(backup, code, userId);
  } catch {
    throw new WrongRecoveryCode();
  }
  const { data: row } = await supabase.from('user_keys').select('public_key').eq('user_id', userId).single();
  const me = { privateKey, publicKey: publicKeyOf(privateKey) };
  if (row?.public_key !== toBase64(me.publicKey)) throw new WrongRecoveryCode();
  await secureStorage.setItem(storageKey(userId), toBase64(privateKey));
  setIdentity(userId, me);
}

/**
 * Lost recovery key: make a new key pair. Family members' phones share the
 * family keys again automatically; anything only you could read (your food
 * profile) is lost.
 */
export async function startFresh(userId: string) {
  await createIdentity(userId, 'replace');
}

/** Hide the recovery key once it's been saved. */
export function dismissRecoveryCode() {
  updateKeys({ newRecoveryCode: null });
}

/** Replace the recovery key: a new code re-locks the same private key. */
export async function newRecoveryKey(userId: string): Promise<string> {
  const { me } = getKeyState();
  if (!me) throw new Error('Keys not loaded');
  const code = newRecoveryCode();
  const { error } = await supabase
    .from('user_keys')
    .update({ backup: backupPrivateKey(me.privateKey, code, userId) })
    .eq('user_id', userId);
  if (error) throw error;
  return code;
}

// ---------------------------------------------------------------------------
// Family keys
// ---------------------------------------------------------------------------
async function loadHouseholdKeys(householdId: string, me: KeyPair, userId: string) {
  const { data, error } = await supabase
    .from('household_keys')
    .select('version, wrapped')
    .eq('household_id', householdId)
    .eq('user_id', userId);
  if (error) throw error;
  const keys = new Map<number, Uint8Array>();
  for (const row of data) {
    try {
      keys.set(row.version, unwrapKey(me, row.wrapped));
    } catch {
      // Wrapped for an older key pair; a family member will re-share it.
    }
  }
  return keys;
}

async function latestVersion(householdId: string): Promise<number> {
  const { data, error } = await supabase
    .from('household_key_versions')
    .select('version')
    .eq('household_id', householdId)
    .order('version', { ascending: false })
    .limit(1);
  if (error) throw error;
  return data[0]?.version ?? 0;
}

/** Create key version `version` and keep our own copy. False if someone beat us to it. */
async function createVersion(householdId: string, version: number, me: KeyPair, userId: string): Promise<boolean> {
  const { error } = await supabase.from('household_key_versions').insert({ household_id: householdId, version, created_by: userId });
  if (isConflict(error)) return false;
  if (error) throw error;
  const key = newKey();
  const { error: e } = await supabase.from('household_keys').insert({
    household_id: householdId,
    version,
    user_id: userId,
    wrapped: wrapKey(me.publicKey, key),
    wrapped_by: userId,
  });
  if (e) throw e;
  return true;
}

/** Wrap every key version we hold for members who don't have it yet. */
export async function shareWithMissing(householdId: string) {
  const { me, userId, households } = getKeyState();
  const mine = households.get(householdId);
  if (!me || !userId || !mine) return 0;
  const { data, error } = await supabase.rpc('members_missing_key', { p_household: householdId });
  if (error) throw error;
  let shared = 0;
  for (const m of data ?? []) {
    const key = mine.keys.get(m.version);
    if (!key) continue;
    const { error: e } = await supabase.from('household_keys').insert({
      household_id: householdId,
      version: m.version,
      user_id: m.user_id,
      wrapped: wrapKey(fromBase64(m.public_key), key),
      wrapped_by: userId,
    });
    if (!e) shared++;
    else if (!isConflict(e)) console.warn('[e2ee] share failed', e.message);
  }
  return shared;
}

/** Make sure this phone holds the household's key, creating or rotating it as needed. */
export async function syncHousehold(householdId: string) {
  const { me, userId } = getKeyState();
  if (!me || !userId) return;

  let keys = await loadHouseholdKeys(householdId, me, userId);
  const latest = await latestVersion(householdId);

  if (latest === 0) {
    // First person to open the app after encryption arrived: make the family key.
    await createVersion(householdId, 1, me, userId);
    keys = await loadHouseholdKeys(householdId, me, userId);
  } else if (keys.size) {
    const { data: hh } = await supabase.from('households').select('key_rotation_needed').eq('id', householdId).single();
    if (hh?.key_rotation_needed && keys.has(latest)) {
      // Someone left: new content gets a key they never had.
      await createVersion(householdId, latest + 1, me, userId);
      keys = await loadHouseholdKeys(householdId, me, userId);
    }
  }

  setHouseholdKeys(householdId, keys);
  if (keys.size) await shareWithMissing(householdId);
}

/** Removes this phone's private key (account deletion). */
export async function forgetDeviceKey(userId: string) {
  await secureStorage.removeItem(storageKey(userId));
}
