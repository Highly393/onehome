/**
 * Family keys against the real database: nobody should ever wait for another
 * family member's phone before they can write. Requires the local stack.
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { setRandomSource } from '@/lib/e2ee/crypto';
import { joinWithPhrase, loadIdentity, setSafePhrase, startFresh, syncHousehold, wordsCanHelp } from '@/lib/e2ee/keeper';
import { getKeyState, LOCKED, openValue, resetKeys, sealValue } from '@/lib/e2ee/keyring';

jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

// Which phone is in use: its signed-in client and its keychain.
type Phone = { id: string; client: SupabaseClient; keychain: Map<string, string> };
const mockPhone: { current: Phone | null } = { current: null };
jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => mockPhone.current!.client.from(t),
    rpc: (f: string, a?: object) => mockPhone.current!.client.rpc(f, a),
  },
}));
jest.mock('@/lib/secure-storage', () => ({
  secureStorage: {
    getItem: async (k: string) => mockPhone.current!.keychain.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockPhone.current!.keychain.set(k, v),
    removeItem: async (k: string) => void mockPhone.current!.keychain.delete(k),
  },
}));

setRandomSource((n) => Uint8Array.from(randomBytes(n)));

const URL = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_TEST_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
const WORDS = 'purple tiger eats toast';

async function account(name: string): Promise<Phone> {
  const client = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signUp({ email: `${name}.${randomUUID()}@onehome.test`, password: 'Passw0rd!test' });
  if (error || !data.user) throw error ?? new Error('no user');
  return { id: data.user.id, client, keychain: new Map() };
}

/** Pick up this phone and open the app; every other phone stays closed. */
async function open(phone: Phone, household: string) {
  resetKeys();
  mockPhone.current = phone;
  await loadIdentity(phone.id);
  await syncHousehold(household);
}

let parent: Phone;
let household: string;
let fromParent: string;
let fromKid: string;

async function join(child: Phone) {
  const invite = await parent.client.rpc('create_invitation', { p_household: household, p_role: 'child' });
  const res = await child.client.rpc('accept_invitation', { p_code: invite.data[0].code });
  if (res.error) throw res.error;
}

beforeAll(async () => {
  parent = await account('parent');
  const created = await parent.client.rpc('create_household', { p_name: 'Keys', p_kind: 'family', p_timezone: 'Asia/Dubai' });
  household = created.data;
  await open(parent, household);
  await setSafePhrase(household, WORDS);
  fromParent = sealValue('messages.body', 'Dinner at 7', household);
});

describe('writing without anyone else being active', () => {
  let kid: Phone;

  it('lets a new member write at once', async () => {
    kid = await account('kid');
    await join(kid);
    await open(kid, household);
    expect(getKeyState().waiting.has(household)).toBe(false);
    fromKid = sealValue('messages.body', 'On my way', household);
    expect(openValue('messages.body', fromKid, household)).toBe('On my way');
  });

  it('opens what was saved before once they type the secret words', async () => {
    expect(openValue('messages.body', fromParent, household)).toBe(LOCKED);
    expect(await wordsCanHelp(household)).toBe(true);
    await joinWithPhrase(household, WORDS);
    expect(openValue('messages.body', fromParent, household)).toBe('Dinner at 7');
    expect(openValue('messages.body', fromKid, household)).toBe('On my way');
    expect(await wordsCanHelp(household)).toBe(false);
  });

  it('shows the new member’s writing to the others when they next open the app', async () => {
    await open(parent, household);
    expect(openValue('messages.body', fromKid, household)).toBe('On my way');
  });

  it('doesn’t make another key when this phone already has one', async () => {
    const before = getKeyState().households.get(household)!.current;
    await Promise.all([syncHousehold(household), syncHousehold(household)]);
    expect(getKeyState().households.get(household)!.current).toBe(before);
  });

  it('asks a grown-up for new words when the old ones can no longer open anything', async () => {
    const lost = await account('lost');
    const made = await lost.client.rpc('create_household', { p_name: 'Lost', p_kind: 'family', p_timezone: 'Asia/Dubai' });
    const other = made.data as string;
    await open(lost, other);
    // Words saved by an earlier app, with no locked copy of the keys beside them.
    const saved = await lost.client
      .from('household_safe_phrases')
      .upsert({ household_id: other, phrase: sealValue('x', WORDS, other), set_by: lost.id });
    expect(saved.error).toBeNull();
    lost.keychain.clear(); // the only phone with the key is gone
    await lost.client.from('user_keys').update({ backup: null }).eq('user_id', lost.id);
    resetKeys();
    mockPhone.current = lost;
    expect(await loadIdentity(lost.id)).toBe(false);
    await startFresh(lost.id);
    await syncHousehold(other);
    expect(getKeyState().waiting.has(other)).toBe(false);
    expect(getKeyState().safePhrases.get(other)).toBeNull();
  });

  it('keeps every key version in the copy locked with the words', async () => {
    const third = await account('third');
    await join(third);
    await open(third, household);
    await joinWithPhrase(household, WORDS);
    expect(openValue('messages.body', fromParent, household)).toBe('Dinner at 7');
    expect(openValue('messages.body', fromKid, household)).toBe('On my way');
  });
});
