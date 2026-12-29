import { Platform } from 'react-native';

import { unreadableMessage } from '@/features/memories/logic';

type LocalFile = typeof import('@/lib/local-file');

/** local-file.ts reads the platform once, when it loads. */
function load(os: 'web' | 'ios'): LocalFile {
  let mod!: LocalFile;
  jest.isolateModules(() => {
    jest.doMock('react-native', () => ({ Platform: { ...Platform, OS: os } }));
    jest.doMock('expo-file-system', () => ({ File: class {}, Paths: {} }));
    mod = require('@/lib/local-file');
  });
  return mod;
}

describe('picked files in a browser', () => {
  const realFetch = globalThis.fetch;
  const { createObjectURL, revokeObjectURL } = URL;
  beforeEach(() => {
    let n = 0;
    URL.createObjectURL = jest.fn(() => `blob:copy-${++n}`);
    URL.revokeObjectURL = jest.fn();
    // Firefox's words for a file it can't open any more.
    globalThis.fetch = jest.fn(async (uri: string) => {
      if (uri === 'blob:gone') throw new TypeError('NetworkError when attempting to fetch resource.');
      return { ok: true, arrayBuffer: async () => new Uint8Array(uri === 'blob:empty' ? [] : [1, 2, 3]).buffer };
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    Object.assign(URL, { createObjectURL, revokeObjectURL });
  });

  it('keeps the readable photos, in order, and counts the rest', async () => {
    const { kept, unreadable } = await load('web').keepReadable([
      { uri: 'blob:a', width: 10 }, { uri: 'blob:gone', width: 0 }, { uri: 'blob:empty', width: 0 }, { uri: 'blob:b', width: 20 },
    ]);
    expect(kept.map((k) => k.width)).toEqual([10, 20]);
    expect(kept.every((k) => k.uri.startsWith('blob:copy-'))).toBe(true);
    expect(unreadable).toBe(2);
  });

  it('never blames the network for a file it can’t read', async () => {
    await expect(load('web').readPickedBytes('blob:gone')).rejects.toThrow('Couldn’t read that file. Please pick it again.');
  });

  it('leaves files alone on phones', async () => {
    const files = [{ uri: 'file:///a.jpg' }];
    expect(await load('ios').keepReadable(files)).toEqual({ kept: files, unreadable: 0 });
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

it('says how many photos were left out', () => {
  expect(unreadableMessage(1)).toMatch(/^One photo couldn’t be opened/);
  expect(unreadableMessage(3)).toMatch(/^3 photos couldn’t be opened/);
});
