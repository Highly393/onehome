import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { setHouseholdKeys, updateKeys } from '@/lib/e2ee/keyring';
import { setRandomSource } from '@/lib/e2ee/crypto';
import { useMemoryMutations } from '@/features/memories/api';

const mockStored = new Set<string>();

jest.mock('@/lib/local-file', () => ({
  readPickedPhoto: async (uri: string) => {
    if (uri === 'broken') throw new Error('Couldn’t read that file. Please pick it again.');
    return new Uint8Array([1]);
  },
}));

jest.mock('@/lib/supabase', () => {
  const ok = { data: { id: 'm1' }, error: null };
  const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done(ok) };
  for (const m of ['insert', 'select', 'single', 'delete', 'in', 'eq']) query[m] = () => query;
  return {
    supabase: {
      from: () => query,
      storage: {
        from: () => ({
          // Slow enough to still be running when the broken photo fails.
          upload: async (path: string) => {
            await new Promise((r) => setTimeout(r, 30));
            mockStored.add(path);
            return { error: null };
          },
          remove: async (paths: string[]) => {
            paths.forEach((p) => mockStored.delete(p));
            return { error: null };
          },
        }),
      },
    },
  };
});

beforeAll(() => {
  setRandomSource((n) => new Uint8Array(n).fill(7));
  updateKeys({ activeHousehold: 'h1' });
  setHouseholdKeys('h1', new Map([[1, new Uint8Array(32).fill(1)]]));
});

it('leaves no photo in storage when another one fails mid-upload', async () => {
  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = await renderHook(() => useMemoryMutations('h1'), { wrapper });
  const fields = { title: 'Beach', note: null, place: null, happened_on: '2026-12-29' };
  await expect(
    result.current.create.mutateAsync({ fields, photos: [{ uri: 'good' }, { uri: 'broken' }, { uri: 'later' }] }),
  ).rejects.toThrow('Couldn’t read that file');
  await new Promise((r) => setTimeout(r, 80));
  expect([...mockStored]).toEqual([]);
});
