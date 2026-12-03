import { randomBytes as nodeRandom } from 'node:crypto';

import { safeLink } from '@/features/home/links';
import { can } from '@/features/household/permissions';
import {
  groupByMonth,
  memoryPhotoPath,
  newFileId,
  onThisDay,
  parseDay,
  photoCount,
  sortPhotos,
  toDay,
  validateMemory,
} from '@/features/memories/logic';
import { isSealed, setRandomSource } from '@/lib/e2ee/crypto';
import { LOCKED, openRow, resetKeys, sealFields, setHouseholdKeys, updateKeys } from '@/lib/e2ee/keyring';
import type { MemoryPhoto } from '@/lib/models';

setRandomSource((n) => new Uint8Array(nodeRandom(n)));

const H = '11111111-1111-4111-8111-111111111111';
const M = '22222222-2222-4222-8222-222222222222';

describe('memory photo paths', () => {
  it('keeps every photo inside its household and memory folder', () => {
    expect(memoryPhotoPath(H, M, 'abc')).toBe(`${H}/${M}/abc.bin`);
  });
  it('makes url-safe file ids', () => {
    expect(newFileId(1700000000000, () => 0.123456789)).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
  });
});

describe('days', () => {
  it('reads and writes calendar days without time-zone drift', () => {
    const d = parseDay('2026-03-09');
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 2, 9]);
    expect(toDay(d)).toBe('2026-03-09');
  });
});

describe('on this day', () => {
  const today = new Date(2026, 11, 3);
  const rows = [
    { id: 'a', happened_on: '2025-12-03' },
    { id: 'b', happened_on: '2023-12-03' },
    { id: 'c', happened_on: '2026-12-03' },
    { id: 'd', happened_on: '2025-12-04' },
  ];
  it('finds earlier years on the same day, most recent first', () => {
    expect(onThisDay(rows, today).map((r) => [r.id, r.yearsAgo])).toEqual([
      ['a', 1],
      ['b', 3],
    ]);
  });
});

describe('grouping', () => {
  it('groups by month, newest first', () => {
    const groups = groupByMonth([
      { id: '1', happened_on: '2026-10-02', created_at: '2026-10-02T10:00:00Z' },
      { id: '2', happened_on: '2026-11-20', created_at: '2026-11-21T10:00:00Z' },
      { id: '3', happened_on: '2026-11-28', created_at: '2026-11-28T10:00:00Z' },
    ]);
    expect(groups.map((g) => g.key)).toEqual(['2026-11', '2026-10']);
    expect(groups[0]!.items.map((m) => m.id)).toEqual(['3', '2']);
  });
});

describe('photo order', () => {
  it('follows the chosen position', () => {
    const p = (id: string, position: number) => ({ id, position, created_at: '2026-01-01' }) as MemoryPhoto;
    expect(sortPhotos([p('b', 2), p('a', 0), p('c', 1)]).map((x) => x.id)).toEqual(['a', 'c', 'b']);
  });
  it('counts photos in words', () => {
    expect(photoCount(1)).toBe('1 photo');
    expect(photoCount(4)).toBe('4 photos');
  });
});

describe('validateMemory', () => {
  const today = new Date(2026, 11, 3);
  const ok = { title: 'Hatta weekend', note: '', place: '', happenedOn: new Date(2026, 10, 1), photoCount: 3 };
  it('accepts a named memory with photos', () => {
    expect(validateMemory(ok, today)).toEqual({});
  });
  it('needs a name and at least one photo', () => {
    expect(Object.keys(validateMemory({ ...ok, title: '  ', photoCount: 0 }, today)).sort()).toEqual(['photos', 'title']);
  });
  it('rejects future days and too many photos', () => {
    expect(Object.keys(validateMemory({ ...ok, happenedOn: new Date(2026, 11, 4), photoCount: 31 }, today)).sort()).toEqual(['date', 'photos']);
  });
});

describe('who can share memories', () => {
  it('is family only', () => {
    expect(can.shareMemories('child')).toBe(true);
    expect(can.shareMemories('teen')).toBe(true);
    expect(can.shareMemories('helper')).toBe(false);
    expect(can.shareMemories(null)).toBe(false);
  });
  it('lets notifications open a memory', () => {
    expect(safeLink(`/memories/${M}`)).toBe(`/memories/${M}`);
    expect(safeLink('/memories/../security')).toBeNull();
  });
});

describe('memory encryption', () => {
  afterEach(() => resetKeys());
  it('seals title, story and place, and opens them with the family key', () => {
    updateKeys({ status: 'ready', activeHousehold: H });
    setHouseholdKeys(H, new Map([[1, new Uint8Array(32).fill(7)]]));
    const sealed = sealFields('memories', { household_id: H, title: 'Beach day', note: 'Sandcastles', place: 'Fujairah', happened_on: '2026-11-01' });
    expect(isSealed(sealed.title)).toBe(true);
    expect(isSealed(sealed.note)).toBe(true);
    expect(isSealed(sealed.place)).toBe(true);
    expect(sealed.happened_on).toBe('2026-11-01');
    expect(openRow('memories', sealed)).toMatchObject({ title: 'Beach day', note: 'Sandcastles', place: 'Fujairah' });
  });
  it('shows a memory as locked to anyone without the key', () => {
    updateKeys({ status: 'ready', activeHousehold: H });
    setHouseholdKeys(H, new Map([[1, new Uint8Array(32).fill(7)]]));
    const sealed = sealFields('memories', { household_id: H, title: 'Beach day' });
    setHouseholdKeys(H, new Map([[1, new Uint8Array(32).fill(9)]]));
    expect(openRow('memories', sealed).title).toBe(LOCKED);
  });
});
