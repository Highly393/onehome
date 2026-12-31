import { randomBytes as nodeRandom } from 'node:crypto';

import { shareablePosition } from '@/features/location/format';
import { combineRules, rulesFromProfile } from '@/features/meals/planner';
import { envelopeVersion, isSealed, newKey, newKeyPair, selfKey, setRandomSource } from '@/lib/e2ee/crypto';
import {
  decryptExport,
  isLockedRow,
  keysReady,
  LOCKED,
  openFile,
  openJson,
  openPersonal,
  openRow,
  resetKeys,
  sealFields,
  sealFile,
  sealJson,
  sealPersonal,
  setHouseholdKeys,
  updateKeys,
} from '@/lib/e2ee/keyring';

setRandomSource((n) => new Uint8Array(nodeRandom(n)));

const H = 'house-1';
const OTHER = 'house-2';

function withKeys(versions: Record<number, Uint8Array>, hid = H) {
  setHouseholdKeys(hid, new Map(Object.entries(versions).map(([v, k]) => [Number(v), k])));
}

beforeEach(() => {
  resetKeys();
  const me = newKeyPair();
  updateKeys({ status: 'ready', userId: 'u1', me, self: selfKey(me.privateKey), activeHousehold: H });
});

describe('sealing rows', () => {
  it('encrypts only the sensitive fields and opens them again', () => {
    withKeys({ 1: newKey() });
    const row = sealFields('tasks', { household_id: H, title: 'Pay school fees', description: null, priority: 'high' });
    expect(isSealed(row.title)).toBe(true);
    expect(row.title).not.toContain('school');
    expect(row.description).toBeNull();
    expect(row.priority).toBe('high');
    expect(openRow('tasks', row).title).toBe('Pay school fees');
  });

  it('uses the newest key version and still reads older ones', () => {
    const v1 = newKey();
    withKeys({ 1: v1 });
    const old = sealFields('events', { household_id: H, title: 'Dentist' });
    withKeys({ 1: v1, 2: newKey() });
    const fresh = sealFields('events', { household_id: H, title: 'Parents evening' });
    expect(envelopeVersion(old.title)).toBe(1);
    expect(envelopeVersion(fresh.title)).toBe(2);
    expect(openRow('events', old).title).toBe('Dentist');
    expect(openRow('events', fresh).title).toBe('Parents evening');
  });

  it('binds a value to its column, so swapped ciphertext stays locked', () => {
    withKeys({ 1: newKey() });
    const sealed = sealFields('tasks', { household_id: H, title: 'secret' });
    const moved = openRow('events', { household_id: H, title: sealed.title });
    expect(moved.title).toBe(LOCKED);
    expect(isLockedRow('events', moved)).toBe(true);
  });

  it('shows another household’s data as locked', () => {
    withKeys({ 1: newKey() });
    withKeys({ 1: newKey() }, OTHER);
    const row = sealFields('library_items', { household_id: OTHER, title: 'Passport number' });
    expect(openRow('library_items', { ...row, household_id: H }).title).toBe(LOCKED);
    expect(openRow('library_items', row).title).toBe('Passport number');
  });

  it('passes older readable values through unchanged', () => {
    withKeys({ 1: newKey() });
    expect(openRow('shopping_items', { household_id: H, name: 'Milk' }).name).toBe('Milk');
  });

  it('refuses to write when the family key isn’t on this phone', () => {
    expect(() => sealFields('messages', { body: 'hello' })).toThrow(/family key/);
  });
});

describe('waiting for keys', () => {
  it('resolves once the household is ready, or when we must wait for family', async () => {
    let done = false;
    const p = keysReady(H, 5000).then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    setHouseholdKeys(H, new Map());
    await p;
    expect(done).toBe(true);
  });
});

describe('JSON, personal values and files', () => {
  it('round-trips a sealed location', () => {
    withKeys({ 1: newKey() });
    const pos = { latitude: 25.2, longitude: 55.27, accuracy_m: 10, place: 'Dubai' };
    expect(openJson('member_locations.sealed', sealJson('member_locations.sealed', pos))).toEqual(pos);
  });

  it('seals personal values with my own key only', () => {
    const sealed = sealPersonal('food_profiles.sealed', { allergies: ['nuts'] });
    expect(envelopeVersion(sealed)).toBe('s');
    expect(openPersonal('food_profiles.sealed', sealed)).toEqual({ allergies: ['nuts'] });
    const other = newKeyPair();
    updateKeys({ self: selfKey(other.privateKey) });
    expect(openPersonal('food_profiles.sealed', sealed)).toBeNull();
  });

  it('encrypts photos and voice notes', () => {
    withKeys({ 3: newKey() });
    const photo = Uint8Array.from([255, 216, 255, 224, 1, 2, 3]);
    const sealed = sealFile(photo);
    expect(sealed.version).toBe(3);
    expect(Buffer.from(sealed.bytes).includes(Buffer.from(photo))).toBe(false);
    expect(openFile(sealed.bytes, 3)).toEqual(photo);
  });

  it('decrypts a data export for the person', () => {
    withKeys({ 1: newKey() });
    const exported = {
      tasks_created_or_assigned: [sealFields('tasks', { household_id: H, title: 'Book flights' })],
      messages_sent: [{ body: sealFields('messages', { body: 'see you soon' }).body }],
    };
    expect(decryptExport(exported)).toEqual({
      tasks_created_or_assigned: [{ household_id: H, title: 'Book flights' }],
      messages_sent: [{ body: 'see you soon' }],
    });
  });
});

describe('what leaves the phone', () => {
  it('approximate location is rounded before encryption', () => {
    const p = shareablePosition({ latitude: 25.118765, longitude: 55.200432, accuracy: 8 }, false, 'Al Barsha 1, Dubai');
    expect(p).toEqual({ latitude: 25.12, longitude: 55.2, accuracy_m: 1000, place: 'Dubai' });
  });

  it('food rules carry no weight and combine anonymously', () => {
    const a = rulesFromProfile({ diet: 'vegetarian', halal: false, allergies: ['nuts'], health: ['low_sugar'], cuisines: ['arabic'], goal: 'lose' });
    const b = rulesFromProfile({ diet: 'any', halal: true, allergies: ['dairy', 'nuts'], health: [], cuisines: [], goal: null });
    expect(JSON.stringify(a)).not.toMatch(/weight|goal/);
    const all = combineRules([a, b], 4);
    expect(all.profiles).toBe(2);
    expect(all.members).toBe(4);
    expect(all.allergies.sort()).toEqual(['dairy', 'nuts']);
    expect(all.health.sort()).toEqual(['light_meals', 'low_sugar']);
    expect(all.halal).toBe(true);
    expect(all.diets).toEqual(['vegetarian']);
  });
});
