import { randomBytes as nodeRandom } from 'node:crypto';

import {
  backupPrivateKey,
  fromBase64,
  lockFamilyKeys,
  unlockFamilyKeys,
  newKey,
  newKeyPair,
  newRecoveryCode,
  open,
  openBytes,
  restorePrivateKey,
  seal,
  sealBytes,
  selfKey,
  setRandomSource,
  toBase64,
  unwrapKey,
  wrapKey,
} from '@/lib/e2ee/crypto';

beforeAll(() => setRandomSource((n) => new Uint8Array(nodeRandom(n))));

describe('end-to-end encryption', () => {
  it('round-trips base64', () => {
    for (const len of [0, 1, 2, 3, 31, 32, 33, 100]) {
      const b = new Uint8Array(nodeRandom(len));
      expect(Array.from(fromBase64(toBase64(b)))).toEqual(Array.from(b));
    }
    expect(toBase64(new TextEncoder().encode('Man'))).toBe('TWFu');
  });

  it('seals and opens values, and the ciphertext reveals nothing', () => {
    const key = newKey();
    const sealed = seal(key, { title: 'Dentist for Adam', notes: 'Bring the card' }, 'household-1');
    expect(sealed).not.toContain('Dentist');
    expect(open(key, sealed, 'household-1')).toEqual({ title: 'Dentist for Adam', notes: 'Bring the card' });
  });

  it('uses a fresh nonce every time', () => {
    const key = newKey();
    expect(seal(key, 'same', 'h')).not.toBe(seal(key, 'same', 'h'));
  });

  it('rejects the wrong key, a different household, or tampering', () => {
    const key = newKey();
    const sealed = seal(key, 'secret', 'household-1');
    expect(() => open(newKey(), sealed, 'household-1')).toThrow();
    expect(() => open(key, sealed, 'household-2')).toThrow();
    const raw = fromBase64(sealed);
    raw[raw.length - 1]! ^= 1;
    expect(() => open(key, toBase64(raw), 'household-1')).toThrow();
  });

  it('shares a family key only with the intended member', () => {
    const family = newKey();
    const sara = newKeyPair();
    const omar = newKeyPair();
    const forOmar = wrapKey(omar.publicKey, family);
    expect(Array.from(unwrapKey(omar, forOmar))).toEqual(Array.from(family));
    expect(() => unwrapKey(sara, forOmar)).toThrow();
  });

  it('encrypts files (bytes)', () => {
    const key = newKey();
    const photo = new Uint8Array(nodeRandom(200_000));
    const box = sealBytes(key, photo, 'conv-1');
    expect(Array.from(openBytes(key, box, 'conv-1').subarray(0, 50))).toEqual(Array.from(photo.subarray(0, 50)));
    expect(box.length).toBe(photo.length + 1 + 24 + 16);
  });

  it('restores a private key from the recovery key only', () => {
    const me = newKeyPair();
    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){4}$/);
    const backup = backupPrivateKey(me.privateKey, code, 'user-1');
    expect(Array.from(restorePrivateKey(backup, code.toLowerCase().replace(/-/g, ' '), 'user-1'))).toEqual(Array.from(me.privateKey));
    expect(() => restorePrivateKey(backup, newRecoveryCode(), 'user-1')).toThrow();
    expect(() => restorePrivateKey(backup, code, 'user-2')).toThrow();
  });

  it('derives a stable personal key', () => {
    const me = newKeyPair();
    expect(Array.from(selfKey(me.privateKey))).toEqual(Array.from(selfKey(me.privateKey)));
    expect(Array.from(selfKey(me.privateKey))).not.toEqual(Array.from(selfKey(newKeyPair().privateKey)));
  });
});

describe('text envelopes', () => {
  it('round-trips any language and emoji', () => {
    const { sealText, openText, utf8ToBytes, bytesToUtf8 } = jest.requireActual('@/lib/e2ee/crypto');
    const key = newKey();
    for (const text of ['Dinner at 7 🍛', 'عشاء الساعة السابعة', 'रात का खाना', '', 'a'.repeat(4000)]) {
      expect(openText(key, sealText(key, 1, text, 'tasks.title'), 'tasks.title')).toBe(text);
      expect(bytesToUtf8(utf8ToBytes(text))).toBe(text);
      expect(Buffer.from(utf8ToBytes(text)).toString('utf8')).toBe(text);
    }
  });
});

describe('family secret words', () => {
  test('lock and open the family keys', async () => {
    const keys = new Map([
      [1, newKey()],
      [2, newKey()],
    ]);
    const locked = await lockFamilyKeys(keys, 'Purple tiger eats toast', 'house-1');
    const opened = await unlockFamilyKeys(locked, 'purple tiger, eats toast!', 'house-1');
    expect([...opened]).toEqual([...keys]);
    await expect(unlockFamilyKeys(locked, 'green tiger eats toast', 'house-1')).rejects.toThrow();
    await expect(unlockFamilyKeys(locked, 'purple tiger eats toast', 'house-2')).rejects.toThrow();
  });
});
