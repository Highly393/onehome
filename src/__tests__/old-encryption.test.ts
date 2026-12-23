/**
 * Content saved while the family key existed still opens on phones that hold
 * the key, and never gets in the way on phones that don't. The values are
 * sealed here the way older versions of the app sealed them.
 */
import { randomBytes } from 'node:crypto';

import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { x25519 } from '@noble/curves/ed25519';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';

import { keepLocked, LOCKED, openExport, openFile, openJson, openRow, openRows, openValue, resetOldKeys } from '@/lib/old-encryption';

const mockStore = new Map<string, string>();
jest.mock('@/lib/secure-storage', () => ({
  secureStorage: {
    getItem: async (k: string) => mockStore.get(k) ?? null,
    removeItem: async (k: string) => void mockStore.delete(k),
  },
}));

const mockServer = { rows: [] as { version: number; wrapped: string }[], fail: false, calls: 0 };
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'sara' } } } }) },
    from: () => ({
      select: () => ({
        eq: async () => {
          mockServer.calls++;
          return mockServer.fail ? { data: null, error: new Error('offline') } : { data: mockServer.rows, error: null };
        },
      }),
    }),
  },
}));

const utf8 = (s: string) => new Uint8Array(Buffer.from(s, 'utf8'));
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');
const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts));
const random = (n: number) => new Uint8Array(randomBytes(n));

function seal(key: Uint8Array, plain: Uint8Array, context = '') {
  const nonce = random(24);
  return join(Uint8Array.of(1), nonce, xchacha20poly1305(key, nonce, utf8(context)).encrypt(plain));
}
const text = (key: Uint8Array, version: number | 's', context: string, value: string) => `oh1.${version}.${b64(seal(key, utf8(value), context))}`;

const me = random(32);
const myPublicKey = x25519.getPublicKey(me);
const family = random(32);
const otherFamily = random(32);
const personal = hkdf(sha256, me, undefined, utf8('onehome-self-v1'), 32);

function wrapForMe(key: Uint8Array) {
  const eph = random(32);
  const ephPublic = x25519.getPublicKey(eph);
  const k = hkdf(sha256, x25519.getSharedSecret(eph, myPublicKey), join(ephPublic, myPublicKey), utf8('onehome-wrap-v1'), 32);
  return b64(join(ephPublic, seal(k, key)));
}

beforeEach(() => {
  resetOldKeys();
  mockStore.clear();
  mockStore.set('onehome.e2ee.sara', b64(me));
  // Two households, both on version 1 of their own key.
  mockServer.rows = [
    { version: 1, wrapped: wrapForMe(otherFamily) },
    { version: 1, wrapped: wrapForMe(family) },
  ];
  mockServer.fail = false;
  mockServer.calls = 0;
});

describe('content from before the family key was removed', () => {
  it('passes readable content straight through without looking for a key', async () => {
    mockStore.clear();
    expect(await openRows('tasks', [{ title: 'Buy milk', description: null }])).toEqual([{ title: 'Buy milk', description: null }]);
    expect(await openValue('messages.body', 'Dinner at 7?')).toBe('Dinner at 7?');
    expect(mockServer.calls).toBe(0);
  });

  it('opens older text on a phone that still has the key, in any household', async () => {
    const row = { id: '1', title: text(family, 1, 'tasks.title', 'Dentist 🦷 à 4'), description: text(otherFamily, 1, 'tasks.description', 'Bring the card') };
    expect(await openRow('tasks', row)).toEqual({ id: '1', title: 'Dentist 🦷 à 4', description: 'Bring the card' });
    await openRow('tasks', row);
    expect(mockServer.calls).toBe(1);
  });

  it('shows it as locked on a phone without the key, next to new content that works', async () => {
    mockStore.clear();
    const rows = await openRows('messages', [{ body: text(family, 1, 'messages.body', 'old') }, { body: 'new' }]);
    expect(rows).toEqual([{ body: LOCKED }, { body: 'new' }]);
  });

  it('does not open a value moved to another column', async () => {
    expect(await openValue('tasks.title', text(family, 1, 'messages.body', 'x'))).toBe(LOCKED);
  });

  it('tries again after a failed key download', async () => {
    const old = text(family, 1, 'messages.body', 'hello');
    mockServer.fail = true;
    expect(await openValue('messages.body', old)).toBe(LOCKED);
    mockServer.fail = false;
    expect(await openValue('messages.body', old)).toBe('hello');
  });

  it('reads JSON values, old and new', async () => {
    expect(await openJson('food_rule_shares.sealed', '{"halal":true}')).toEqual({ halal: true });
    expect(await openJson('food_rule_shares.sealed', text(family, 1, 'food_rule_shares.sealed', '{"halal":true}'))).toEqual({ halal: true });
    expect(await openJson('food_profiles.sealed', text(personal, 's', 'food_profiles.sealed', '{"diet":"vegan"}'))).toEqual({ diet: 'vegan' });
    mockStore.clear();
    resetOldKeys();
    expect(await openJson('food_rule_shares.sealed', text(family, 1, 'food_rule_shares.sealed', '{}'))).toBeNull();
  });

  it('opens older files and leaves new ones alone', async () => {
    const photo = random(500);
    expect(await openFile(photo, null)).toBe(photo);
    expect(Array.from(await openFile(seal(family, photo, 'file'), 1))).toEqual(Array.from(photo));
    await expect(openFile(seal(family, photo, 'file'), 2)).rejects.toThrow(/older file/);
  });

  it('never saves the word Locked over something it could not read', () => {
    expect(keepLocked({ title: LOCKED, due_at: '2027-01-01', description: null })).toEqual({ due_at: '2027-01-01', description: null });
  });

  it('makes "Download my data" readable where it can', async () => {
    const data = {
      tasks: [{ title: text(family, 1, 'tasks.title', 'Bins') }, { title: 'Dishes' }],
      food_profile: { sealed: text(personal, 's', 'food_profiles.sealed', '{"diet":"vegan"}') },
      reminders: [{ title: text(random(32), 1, 'reminders.title', 'gone') }],
      count: 2,
    };
    expect(await openExport(data)).toEqual({
      tasks: [{ title: 'Bins' }, { title: 'Dishes' }],
      food_profile: { sealed: '{"diet":"vegan"}' },
      reminders: [{ title: LOCKED }],
      count: 2,
    });
  });
});
