import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { IconName } from '@/components/ui';
import { keysReady, openRow, openRows, sealFields } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { LibraryItem, LibraryKind } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export const libraryKindMeta: Record<LibraryKind, { label: string; icon: IconName }> = {
  note: { label: 'Note', icon: 'document-text-outline' },
  link: { label: 'Link', icon: 'link-outline' },
  contact: { label: 'Contact', icon: 'call-outline' },
  document: { label: 'Document info', icon: 'folder-open-outline' },
};

export const libraryKinds: LibraryKind[] = ['note', 'link', 'contact', 'document'];

export function useLibrary(householdId: string) {
  return useQuery({
    queryKey: ['library', householdId],
    queryFn: async () => {
      await keysReady(householdId);
      return openRows(
        'library_items',
        unwrap(
          await supabase
            .from('library_items')
            .select('*')
            .eq('household_id', householdId)
            .order('updated_at', { ascending: false }),
        ),
      );
    },
  });
}

export function useLibraryItem(id: string | null) {
  return useQuery({
    queryKey: ['library', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      await keysReady();
      return openRow('library_items', unwrap(await supabase.from('library_items').select('*').eq('id', id!).single()));
    },
  });
}

export type LibraryInput = Pick<LibraryItem, 'kind' | 'title' | 'body' | 'url' | 'adults_only'>;

export function useLibraryMutations(householdId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['library'] });
  return {
    create: useMutation({
      mutationFn: async (v: LibraryInput) =>
        unwrap(await supabase.from('library_items').insert(sealFields('library_items', { ...v, household_id: householdId })).select('id').single()).id,
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: async ({ id, ...v }: LibraryInput & { id: string }) =>
        unwrap(await supabase.from('library_items').update(sealFields('library_items', v, householdId)).eq('id', id).select('id').single()),
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('library_items').delete().eq('id', id).select('id'));
        if (!rows.length) throw new Error('You can only delete items you added');
      },
      onSuccess: invalidate,
    }),
  };
}

/** Case-insensitive search over title and body. */
export function filterLibrary(items: LibraryItem[], query: string, kind: LibraryKind | 'all'): LibraryItem[] {
  const q = query.trim().toLowerCase();
  return items.filter(
    (i) =>
      (kind === 'all' || i.kind === kind) &&
      (!q || i.title.toLowerCase().includes(q) || (i.body ?? '').toLowerCase().includes(q)),
  );
}

/** Normalises a typed link to https, or returns null if it isn't a usable web address. */
export function normaliseUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//i.test(raw) ? raw.replace(/^http:\/\//i, 'https://') : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes('.') ? u.toString() : null;
  } catch {
    return null;
  }
}
