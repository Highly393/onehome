import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { keysReady, openRow, openRows, sealFields } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { ListKind, ShoppingItem } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export interface ListWithCounts {
  id: string;
  name: string;
  kind: ListKind;
  created_by: string | null;
  updated_at: string;
  open: number;
  total: number;
}

export function useLists(householdId: string) {
  return useQuery({
    queryKey: ['lists', householdId],
    queryFn: async (): Promise<ListWithCounts[]> => {
      await keysReady(householdId);
      const rows = unwrap(
        await supabase
          .from('shopping_lists')
          .select('id, name, kind, created_by, updated_at, shopping_items(is_done)')
          .eq('household_id', householdId)
          .is('archived_at', null)
          .order('created_at'),
      );
      return rows.map(({ shopping_items, ...l }) => ({
        ...openRow('shopping_lists', l, householdId),
        total: shopping_items.length,
        open: shopping_items.filter((i) => !i.is_done).length,
      }));
    },
  });
}

export function useList(id: string) {
  return useQuery({
    queryKey: ['lists', 'one', id],
    queryFn: async () => {
      await keysReady();
      return openRow('shopping_lists', unwrap(await supabase.from('shopping_lists').select('*').eq('id', id).single()));
    },
  });
}

export function useItems(listId: string) {
  return useQuery({
    queryKey: ['items', listId],
    queryFn: async () => {
      await keysReady();
      // Categories are encrypted, so grouping happens on the phone (groupItems).
      return openRows(
        'shopping_items',
        unwrap(await supabase.from('shopping_items').select('*').eq('list_id', listId).order('is_done').order('created_at')),
      );
    },
  });
}

export function useListMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['lists'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  return {
    create: useMutation({
      mutationFn: async (v: { name: string; kind: ListKind }) =>
        unwrap(await supabase.from('shopping_lists').insert(sealFields('shopping_lists', { ...v, household_id: householdId })).select('id').single()).id,
      onSuccess: done,
    }),
    rename: useMutation({
      mutationFn: async (v: { id: string; name: string }) =>
        unwrap(await supabase.from('shopping_lists').update(sealFields('shopping_lists', { name: v.name }, householdId)).eq('id', v.id).select('id').single()),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('shopping_lists').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'Only the creator or an admin can delete this list.' };
      },
      onSuccess: done,
    }),
  };
}

export interface ItemInput {
  name: string;
  quantity: string | null;
  category: string | null;
  note: string | null;
}

export function useItemMutations(listId: string, householdId: string) {
  const qc = useQueryClient();
  const key = ['items', listId];
  const done = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ['lists'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  return {
    add: useMutation({
      mutationFn: async (input: ItemInput) =>
        unwrap(
          await supabase
            .from('shopping_items')
            .insert(sealFields('shopping_items', { ...input, list_id: listId, household_id: householdId }))
            .select('id')
            .single(),
        ),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: async ({ id, input }: { id: string; input: Partial<ItemInput> }) =>
        unwrap(await supabase.from('shopping_items').update(sealFields('shopping_items', input, householdId)).eq('id', id).select('id').single()),
      onSuccess: done,
    }),
    toggle: useMutation({
      mutationFn: async (item: Pick<ShoppingItem, 'id' | 'is_done'>) =>
        unwrap(await supabase.from('shopping_items').update({ is_done: !item.is_done }).eq('id', item.id).select('id').single()),
      onMutate: async (item) => {
        await qc.cancelQueries({ queryKey: key });
        const prev = qc.getQueryData<ShoppingItem[]>(key);
        qc.setQueryData<ShoppingItem[]>(key, (d) => d?.map((i) => (i.id === item.id ? { ...i, is_done: !item.is_done } : i)));
        return { prev };
      },
      onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.prev),
      onSettled: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('shopping_items').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'Only the person who added it or an adult can remove this item.' };
      },
      onSuccess: done,
    }),
    clearDone: useMutation({
      mutationFn: async () => unwrap(await supabase.from('shopping_items').delete().eq('list_id', listId).eq('is_done', true).select('id')).length,
      onSuccess: done,
    }),
  };
}

/** Groups items into sections by category, with completed items last. */
export function groupItems(items: ShoppingItem[]): { title: string; data: ShoppingItem[] }[] {
  const open = items.filter((i) => !i.is_done);
  const done = items.filter((i) => i.is_done);
  const groups = new Map<string, ShoppingItem[]>();
  for (const item of open) {
    const k = item.category?.trim() || 'Other';
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  const sections = [...groups.entries()]
    .sort(([a], [b]) => (a === 'Other' ? 1 : b === 'Other' ? -1 : a.localeCompare(b)))
    .map(([title, data]) => ({ title, data }));
  if (done.length) sections.push({ title: 'Completed', data: done });
  return sections;
}
