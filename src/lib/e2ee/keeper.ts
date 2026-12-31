/**
 * Key management, run automatically by <KeyKeeper/>:
 *
 *   loadIdentity     this phone's key pair (keychain), created on first use
 *   syncHousehold    unwrap the family keys we hold; make a new one if this phone
 *                    has none, so nobody waits to write; rotate after someone
 *                    leaves; share with members missing it
 *   syncSafePhrase   read the family safe phrase and lock our backup with it
 *   restoreWithPhrase  unlock a new phone with the family safe phrase
 *   restoreWithCode  unlock with an older recovery key (from before safe phrases)
 *   startFresh       new key pair when neither is available
 */
import { Platform } from 'react-native';

import { secureStorage as nativeStore } from '@/lib/secure-storage';
import { supabase } from '@/lib/supabase';

import {
  backupKind,
  backupWithSafePhrase,
  envelopeVersion,
  fromBase64,
  lockFamilyKeys,
  newKey,
  newKeyPair,
  openText,
  publicKeyOf,
  restorePrivateKey,
  restoreWithSafePhrase,
  safePhraseProblem,
  sealText,
  selfKey,
  toBase64,
  unlockFamilyKeys,
  unwrapKey,
  wrapKey,
  type KeyPair,
} from './crypto';
import { getKeyState, setHouseholdKeys, updateKeys } from './keyring';

const storageKey = (userId: string) => `onehome.e2ee.${userId}`;
// Which household's phrase (and which version of it) our backup is locked with.
const phraseStampKey = (userId: string) => `onehome.e2ee.phrase.${userId}`;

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
  const stored = await secureStorage.getItem(storageKey(userId));
  if (error) {
    // No signal: carry on with this phone's own key so saved things still open.
    if (!stored) throw error;
    const privateKey = fromBase64(stored);
    setIdentity(userId, { privateKey, publicKey: publicKeyOf(privateKey) });
    return true;
  }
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
  // No backup until the family safe phrase reaches this phone (syncSafePhrase).
  const values = { user_id: userId, public_key: toBase64(me.publicKey), backup: null };
  const { error } =
    mode === 'insert'
      ? await supabase.from('user_keys').insert(values)
      : await supabase.from('user_keys').update(values).eq('user_id', userId);
  if (error) throw error;
  await secureStorage.setItem(storageKey(userId), toBase64(me.privateKey));
  await secureStorage.removeItem(phraseStampKey(userId));
  setIdentity(userId, me, { households: new Map(), waiting: new Set(), safePhrases: new Map() });
}

export class WrongSecret extends Error {
  constructor(what: 'secret words' | 'recovery key') {
    super(what === 'secret words' ? 'Those secret words don’t match. Check them and try again.' : `That ${what} doesn’t match. Check it and try again.`);
  }
}

/** What a new phone needs to unlock this account: the family safe phrase, an older recovery key, or nothing saved. */
export async function myBackupKind(): Promise<'safe-phrase' | 'recovery-key' | 'none'> {
  const { data: backup, error } = await supabase.rpc('my_key_backup');
  if (error) throw error;
  return backup ? backupKind(backup) : 'none';
}

async function finishRestore(userId: string, privateKey: Uint8Array, what: 'secret words' | 'recovery key') {
  const { data: row } = await supabase.from('user_keys').select('public_key').eq('user_id', userId).single();
  const me = { privateKey, publicKey: publicKeyOf(privateKey) };
  if (row?.public_key !== toBase64(me.publicKey)) throw new WrongSecret(what);
  await secureStorage.setItem(storageKey(userId), toBase64(privateKey));
  setIdentity(userId, me);
}

/** Unlock this phone with the family safe phrase. */
export async function restoreWithPhrase(userId: string, phrase: string) {
  const { data: backup, error } = await supabase.rpc('my_key_backup');
  if (error) throw error;
  if (!backup || backupKind(backup) !== 'safe-phrase') throw new WrongSecret('secret words');
  let privateKey: Uint8Array;
  try {
    privateKey = await restoreWithSafePhrase(backup, phrase, userId);
  } catch {
    throw new WrongSecret('secret words');
  }
  await finishRestore(userId, privateKey, 'secret words');
}

/** Unlock this phone with a recovery key saved before safe phrases existed. */
export async function restoreWithCode(userId: string, code: string) {
  const { data: backup, error } = await supabase.rpc('my_key_backup');
  if (error) throw error;
  if (!backup || backupKind(backup) !== 'recovery-key') throw new WrongSecret('recovery key');
  let privateKey: Uint8Array;
  try {
    privateKey = restorePrivateKey(backup, code, userId);
  } catch {
    throw new WrongSecret('recovery key');
  }
  await finishRestore(userId, privateKey, 'recovery key');
}

/**
 * Can't unlock: make a new key pair. Family members' phones share the
 * family keys again automatically; anything only you could read (your food
 * profile) is lost.
 */
export async function startFresh(userId: string) {
  await createIdentity(userId, 'replace');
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

const syncing = new Map<string, Promise<void>>();

/**
 * Make sure this phone holds a key for the household, creating or rotating one
 * as needed. Runs one at a time per household, so two events arriving together
 * can't both make a key.
 */
export function syncHousehold(householdId: string): Promise<void> {
  const run = (syncing.get(householdId) ?? Promise.resolve()).catch(() => undefined).then(() => syncHouseholdNow(householdId));
  syncing.set(householdId, run);
  return run;
}

async function syncHouseholdNow(householdId: string) {
  const { me, userId } = getKeyState();
  if (!me || !userId) return;

  let keys = await loadHouseholdKeys(householdId, me, userId);
  let latest = await latestVersion(householdId);

  if (!keys.size) {
    // The first phone of a family, or one the others haven't shared the key
    // with: make a new key and give every member a copy, so writing never waits
    // for another phone. Older items open once the secret words are typed here,
    // or a phone that holds the old key shares it.
    for (let attempt = 0; attempt < 3 && !keys.size; attempt++) {
      await createVersion(householdId, latest + 1, me, userId);
      keys = await loadHouseholdKeys(householdId, me, userId);
      latest = await latestVersion(householdId);
    }
  } else {
    const { data: hh } = await supabase.from('households').select('key_rotation_needed').eq('id', householdId).single();
    if (hh?.key_rotation_needed && keys.has(latest)) {
      // Someone left: new content gets a key they never had.
      await createVersion(householdId, latest + 1, me, userId);
      keys = await loadHouseholdKeys(householdId, me, userId);
      latest = await latestVersion(householdId);
    }
  }

  setHouseholdKeys(householdId, keys);
  setOlderLocked(householdId, keys.size > 0 && keys.size < latest);
  if (keys.size) {
    await shareWithMissing(householdId);
    await syncSafePhrase(householdId);
  }
}

function setOlderLocked(householdId: string, locked: boolean) {
  const olderLocked = new Set(getKeyState().olderLocked);
  if (locked) olderLocked.add(householdId);
  else olderLocked.delete(householdId);
  updateKeys({ olderLocked });
}

// ---------------------------------------------------------------------------
// Family safe phrase
// ---------------------------------------------------------------------------
const phraseContext = (householdId: string) => `safe-phrase:${householdId}`;

function setPhraseState(householdId: string, phrase: string | null) {
  const safePhrases = new Map(getKeyState().safePhrases);
  safePhrases.set(householdId, phrase);
  updateKeys({ safePhrases });
}

async function readPhraseRow(householdId: string) {
  const { data, error } = await supabase
    .from('household_safe_phrases')
    .select('phrase, updated_at')
    .eq('household_id', householdId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Lock our private-key backup with the phrase. Slow on purpose (scrypt). */
async function lockBackup(userId: string, me: KeyPair, phrase: string, stamp: string) {
  const backup = await backupWithSafePhrase(me.privateKey, phrase, userId);
  const { error } = await supabase.from('user_keys').update({ backup }).eq('user_id', userId);
  if (error) throw error;
  await secureStorage.setItem(phraseStampKey(userId), stamp);
}

/**
 * Read the family safe phrase and make sure our backup is locked with it.
 * Someone in two families keeps the phrase of the first family that set one.
 */
export async function syncSafePhrase(householdId: string) {
  const { me, userId, households } = getKeyState();
  const keys = households.get(householdId)?.keys;
  if (!me || !userId || !keys) return;

  const row = await readPhraseRow(householdId);
  if (!row) {
    setPhraseState(householdId, null);
    return;
  }
  const version = envelopeVersion(row.phrase);
  const key = typeof version === 'number' ? keys.get(version) : undefined;
  if (!key) {
    // Sealed with an older key this phone doesn't have. If no locked copy of
    // the keys exists either, those words can't open anything: ask for new ones.
    if (!(await readFamilyLock(householdId))) setPhraseState(householdId, null);
    return;
  }
  const phrase = openText(key, row.phrase, phraseContext(householdId));
  setPhraseState(householdId, phrase);
  await writeFamilyLock(householdId, phrase, row.updated_at, false);

  const stamp = `${householdId}:${row.updated_at}`;
  const current = await secureStorage.getItem(phraseStampKey(userId));
  if (current === stamp) return;
  const otherHousehold = current?.split(':')[0];
  if (otherHousehold && otherHousehold !== householdId && (await readPhraseRow(otherHousehold).catch(() => null))) return;
  await lockBackup(userId, me, phrase, stamp);
}

/** Set or change the family safe phrase. Every family phone re-locks its backup with it. */
export async function setSafePhrase(householdId: string, phrase: string) {
  const problem = safePhraseProblem(phrase);
  if (problem) throw new Error(problem);
  const { me, userId, households } = getKeyState();
  const hh = households.get(householdId);
  if (!me || !userId || !hh) throw new Error('Your family key isn’t on this phone yet.');
  const clean = phrase.trim().replace(/\s+/g, ' ');
  const sealed = sealText(hh.keys.get(hh.current)!, hh.current, clean, phraseContext(householdId));
  const { data, error } = await supabase
    .from('household_safe_phrases')
    .upsert({ household_id: householdId, phrase: sealed, set_by: userId })
    .select('updated_at')
    .single();
  if (error) throw error;
  setPhraseState(householdId, clean);
  await writeFamilyLock(householdId, clean, data.updated_at, true);
  await lockBackup(userId, me, clean, `${householdId}:${data.updated_at}`);
}

/** Keeps the locked copy of the family keys up to date with the words and the newest key. */
async function writeFamilyLock(householdId: string, phrase: string, phraseUpdatedAt: string, newWords: boolean) {
  const { userId, households } = getKeyState();
  const mine = households.get(householdId);
  if (!userId || !mine) return;
  const stampKey = `onehome.e2ee.lock.${householdId}`;
  const stamp = `${phraseUpdatedAt}/${mine.current}`;
  if ((await secureStorage.getItem(stampKey)) === stamp) return;
  // A phone that lacks older keys must not replace a locked copy that may hold them.
  if (!newWords && mine.keys.size < mine.current && (await readFamilyLock(householdId))) return;
  const { error } = await supabase.from('household_key_locks').upsert({
    household_id: householdId,
    version: mine.current,
    locked: await lockFamilyKeys(mine.keys, phrase, householdId),
    updated_by: userId,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
  await secureStorage.setItem(stampKey, stamp);
  // It holds only what this phone holds, so there is nothing in it to open here.
  await rememberOpened(householdId);
}

async function readFamilyLock(householdId: string) {
  const { data, error } = await supabase.from('household_key_locks').select('locked, updated_at').eq('household_id', householdId).maybeSingle();
  if (error) throw error;
  return data;
}

const openedKey = (userId: string, householdId: string) => `onehome.e2ee.opened.${userId}.${householdId}`;

/** This phone has everything the current locked copy holds. */
async function rememberOpened(householdId: string) {
  const { userId } = getKeyState();
  const lock = await readFamilyLock(householdId);
  if (userId && lock) await secureStorage.setItem(openedKey(userId, householdId), lock.updated_at);
}

/** True if typing the secret words could open something this phone can't read yet. */
export async function wordsCanHelp(householdId: string): Promise<boolean> {
  const { userId } = getKeyState();
  const lock = await readFamilyLock(householdId);
  return !!userId && !!lock && (await secureStorage.getItem(openedKey(userId, householdId))) !== lock.updated_at;
}

/** Get into a family by typing its secret words. No other phone needs to be online. */
export async function joinWithPhrase(householdId: string, phrase: string) {
  const { me, userId } = getKeyState();
  if (!me || !userId) throw new Error('Your keys aren’t ready yet. Try again.');
  const data = await readFamilyLock(householdId);
  if (!data) throw new Error('Your family hasn’t set secret words yet. Ask a grown-up to set them under Security.');
  let keys: Map<number, Uint8Array>;
  try {
    keys = await unlockFamilyKeys(data.locked, phrase, householdId);
  } catch {
    throw new WrongSecret('secret words');
  }
  for (const [version, key] of keys) {
    const { error: e } = await supabase
      .from('household_keys')
      .insert({ household_id: householdId, version, user_id: userId, wrapped: wrapKey(me.publicKey, key), wrapped_by: userId });
    if (e && !isConflict(e)) throw e;
  }
  setHouseholdKeys(householdId, new Map([...(getKeyState().households.get(householdId)?.keys ?? []), ...keys]));
  await rememberOpened(householdId);
  await syncHousehold(householdId);
}

/** Removes this phone's private key (account deletion). */
export async function forgetDeviceKey(userId: string) {
  await secureStorage.removeItem(storageKey(userId));
}
