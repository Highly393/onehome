import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { IconName } from '@/components/ui';
import { keysReady, openRow, openRows, sealFields } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { LibraryItem, LibraryKind } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { fileMetaText, parseFileMeta, removeLibraryFile, uploadLibraryFile, type PickedFile } from './files';

export const libraryKindMeta: Record<LibraryKind, { label: string; icon: IconName }> = {
  note: { label: 'Note', icon: 'document-text-outline' },
  link: { label: 'Link', icon: 'link-outline' },
  contact: { label: 'Contact', icon: 'call-outline' },
  document: { label: 'Document info', icon: 'folder-open-outline' },
  photo: { label: 'Photo', icon: 'image-outline' },
  pdf: { label: 'PDF', icon: 'document-attach-outline' },
};

export const libraryKinds: LibraryKind[] = ['note', 'link', 'contact', 'document', 'photo', 'pdf'];

/** Kinds that hold a file, and the file they take. */
export const fileKinds: Partial<Record<LibraryKind, 'photo' | 'pdf'>> = { photo: 'photo', pdf: 'pdf' };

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

/** Encrypts and uploads a file into the item's folder, then records it on the item. Returns the stored path. */
async function attachFile(householdId: string, itemId: string, file: PickedFile): Promise<string> {
  const up = await uploadLibraryFile(householdId, itemId, file);
  try {
    unwrap(
      await supabase
        .from('library_items')
        .update(sealFields('library_items', { file_path: up.path, file_key_version: up.version, file_meta: fileMetaText({ ...file, size: up.size }) }, householdId))
        .eq('id', itemId)
        .select('id')
        .single(),
    );
  } catch (e) {
    // Refused by the server: don't leave the upload behind. Without an answer
    // (no signal) the item may already point at the file, so it has to stay.
    if ((e as { code?: string }).code) await removeLibraryFile(up.path).catch(() => undefined);
    throw e;
  }
  return up.path;
}

export function useLibraryMutations(householdId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['library'] });
  return {
    create: useMutation({
      mutationFn: async ({ file, ...v }: LibraryInput & { file?: PickedFile | null }) => {
        const id = unwrap(await supabase.from('library_items').insert(sealFields('library_items', { ...v, household_id: householdId })).select('id').single()).id;
        if (file) {
          try {
            await attachFile(householdId, id, file);
          } catch (e) {
            // Don't leave an item without the file it was made for.
            await supabase.from('library_items').delete().eq('id', id);
            throw e;
          }
        }
        return id;
      },
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: async ({ id, file, removeFile, oldPath, ...v }: LibraryInput & { id: string; file?: PickedFile | null; removeFile?: boolean; oldPath?: string | null }) => {
        unwrap(await supabase.from('library_items').update(sealFields('library_items', v, householdId)).eq('id', id).select('id').single());
        if (file) {
          await attachFile(householdId, id, file);
          // The new file is saved; the old one is only tidied away.
          await removeLibraryFile(oldPath).catch(() => undefined);
        } else if (removeFile && oldPath) {
          unwrap(await supabase.from('library_items').update({ file_path: null, file_key_version: null, file_meta: null }).eq('id', id).select('id').single());
          await removeLibraryFile(oldPath).catch(() => undefined);
        }
      },
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        // Storage files can only be removed through the Storage API, so the file goes first.
        const row = unwrap(await supabase.from('library_items').select('file_path').eq('id', id).maybeSingle());
        if (row?.file_path) await removeLibraryFile(row.file_path);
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
      (!q || i.title.toLowerCase().includes(q) || (i.body ?? '').toLowerCase().includes(q) || (parseFileMeta(i.file_meta)?.name.toLowerCase().includes(q) ?? false)),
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
