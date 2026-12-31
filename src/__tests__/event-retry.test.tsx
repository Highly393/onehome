import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { type EventInput, useEventMutations } from '@/features/calendar/api';
import { setRandomSource } from '@/lib/e2ee/crypto';
import { openValue, setHouseholdKeys, updateKeys } from '@/lib/e2ee/keyring';

const mockEvents = new Map<string, { title: string; people: string[] }>();
let mockPeopleFail = false;

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      insert: async (row: { id: string; title: string } | { event_id: string; user_id: string }[]) => {
        if (table === 'event_members') {
          if (mockPeopleFail) return { data: null, error: { message: 'Network request failed' } };
          for (const r of row as { event_id: string; user_id: string }[]) mockEvents.get(r.event_id)!.people.push(r.user_id);
          return { data: null, error: null };
        }
        const event = row as { id: string; title: string };
        if (mockEvents.has(event.id)) return { data: null, error: { code: '23505' } };
        mockEvents.set(event.id, { title: event.title, people: [] });
        return { data: null, error: null };
      },
      update: (patch: { title: string }) => ({
        eq: (_: string, id: string) => ({
          select: () => ({
            single: async () => {
              const event = mockEvents.get(id)!;
              event.title = patch.title;
              return { data: { event_members: event.people.map((user_id) => ({ user_id })) }, error: null };
            },
          }),
        }),
      }),
    }),
  },
}));

beforeAll(() => {
  setRandomSource((n) => new Uint8Array(n).fill(7));
  updateKeys({ activeHousehold: 'h1' });
  setHouseholdKeys('h1', new Map([[1, new Uint8Array(32).fill(1)]]));
});

it('finishes a half-saved event instead of adding it twice', async () => {
  const client = new QueryClient({ defaultOptions: { mutations: { gcTime: 0 } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = await renderHook(() => useEventMutations('h1'), { wrapper });
  const event = { title: 'Dentist', memberIds: ['u1'] } as EventInput;
  mockPeopleFail = true;
  await expect(result.current.create.mutateAsync({ ...event, id: 'e1' })).rejects.toBeTruthy();
  mockPeopleFail = false;
  await result.current.create.mutateAsync({ ...event, title: 'Dentist, 3 pm', id: 'e1' });
  const saved = mockEvents.get('e1')!;
  expect([...mockEvents.keys()]).toEqual(['e1']);
  expect(openValue('events.title', saved.title, 'h1')).toBe('Dentist, 3 pm');
  expect(saved.people).toEqual(['u1']);
});
