import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { keysReady, openFile, openRow, openRows, sealFields, sealFile } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import { blobBytes, cachedFileUri, readPickedPhoto } from '@/lib/local-file';
import type { MemoryPhoto } from '@/lib/models';
import { optimistic, rollBack } from '@/lib/optimistic';
import { supabase } from '@/lib/supabase';

import { MAX_PHOTO_BYTES, type Memory, memoryPhotoPath, newFileId, withHeart } from './logic';

export const MEMORIES_BUCKET = 'family-memories';

/** A photo picked on this phone, not uploaded yet. */
export interface PickedPhoto {
  uri: string;
  width?: number;
  height?: number;
}

export type MemoryFields = {
  title: string;
  note: string | null;
  place: string | null;
  happened_on: string;
};

const SELECT = '*, photos:memory_photos(*), hearts:memory_hearts(user_id)';

type MemoryQueryRow = Omit<Memory, 'hearts'> & { hearts: { user_id: string }[] };
const toMemory = (r: MemoryQueryRow): Memory => ({ ...r, hearts: r.hearts.map((h) => h.user_id) });

export function useMemories(householdId: string) {
  return useQuery({
    queryKey: ['memories', householdId],
    queryFn: async () => {
      await keysReady(householdId);
      const rows = unwrap(
        await supabase
          .from('memories')
          .select(SELECT)
          .eq('household_id', householdId)
          .order('happened_on', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(500),
      ) as unknown as MemoryQueryRow[];
      return openRows('memories', rows.map(toMemory), householdId);
    },
  });
}

export function useMemory(id: string | null) {
  return useQuery({
    queryKey: ['memories', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      await keysReady();
      const row = unwrap(await supabase.from('memories').select(SELECT).eq('id', id!).single()) as unknown as MemoryQueryRow;
      return openRow('memories', toMemory(row));
    },
  });
}

/**
 * Local file URI for a memory photo. The encrypted file is downloaded,
 * decrypted on the phone and kept in the app's cache, so it opens instantly
 * next time. The file is written in full before it's used, so a cut-off
 * download never leaves a broken photo behind. On the web the copy is kept
 * in memory instead.
 */
export function useMemoryPhoto(photo: Pick<MemoryPhoto, 'path' | 'key_version' | 'household_id'> | null) {
  return useQuery({
    queryKey: ['memory-photo', photo?.path ?? null, photo?.key_version ?? null],
    enabled: !!photo,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const p = photo!;
      return cachedFileUri([`mem-${p.path.replace(/[^A-Za-z0-9.-]/g, '_')}-v${p.key_version}.jpg`], async () => {
        await keysReady(p.household_id);
        const { data, error } = await supabase.storage.from(MEMORIES_BUCKET).download(p.path);
        if (error) throw error;
        return openFile(await blobBytes(data), p.key_version, p.household_id);
      }, 'image/jpeg');
    },
  });
}

/** Reads a picked photo, encrypts it on the phone and uploads only ciphertext. */
async function uploadPhoto(householdId: string, memoryId: string, photo: PickedPhoto) {
  const bytes = await readPickedPhoto(photo.uri);
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new Error('One of the photos is too large (15 MB limit).');
  const sealed = sealFile(bytes, householdId);
  const path = memoryPhotoPath(householdId, memoryId, newFileId());
  const { error } = await supabase.storage
    .from(MEMORIES_BUCKET)
    .upload(path, sealed.bytes, { contentType: 'application/octet-stream', upsert: false });
  if (error) throw error;
  return { path, version: sealed.version };
}

async function removeFiles(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage.from(MEMORIES_BUCKET).remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
}

/** Uploads photos two at a time and records each one. Returns the uploaded paths. */
async function addPhotos(
  householdId: string,
  memoryId: string,
  photos: PickedPhoto[],
  firstPosition: number,
  onProgress?: (done: number, total: number) => void,
): Promise<string[]> {
  const uploaded: string[] = [];
  let done = 0;
  onProgress?.(0, photos.length);
  const queue = photos.map((p, i) => ({ p, position: firstPosition + i }));
  const worker = async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const { path, version } = await uploadPhoto(householdId, memoryId, item.p);
      uploaded.push(path);
      unwrap(
        await supabase.from('memory_photos').insert({
          memory_id: memoryId,
          household_id: householdId,
          path,
          key_version: version,
          width: item.p.width ? Math.round(item.p.width) : null,
          height: item.p.height ? Math.round(item.p.height) : null,
          position: item.position,
        }),
      );
      onProgress?.(++done, photos.length);
    }
  };
  const stopOnError = (e: unknown) => {
    queue.length = 0;
    throw e;
  };
  // Wait for both, so the clean-up below also covers an upload that was still
  // under way when the other one failed.
  const results = await Promise.allSettled([worker().catch(stopOnError), worker().catch(stopOnError)]);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) {
    // Don't leave half-added photos behind.
    if (uploaded.length) {
      await supabase.from('memory_photos').delete().in('path', uploaded);
      await removeFiles(uploaded).catch(() => undefined);
    }
    throw failed.reason;
  }
  return uploaded;
}

type HeartInput = { memoryId: string; userId: string; on: boolean };

export function useMemoryMutations(householdId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['memories'] });
  return {
    create: useMutation({
      mutationFn: async ({ fields, photos, onProgress }: { fields: MemoryFields; photos: PickedPhoto[]; onProgress?: (done: number, total: number) => void }) => {
        const id = unwrap(
          await supabase
            .from('memories')
            .insert(sealFields('memories', { ...fields, household_id: householdId }))
            .select('id')
            .single(),
        ).id;
        try {
          await addPhotos(householdId, id, photos, 0, onProgress);
        } catch (e) {
          await supabase.from('memories').delete().eq('id', id);
          throw e;
        }
        return id;
      },
      onSuccess: invalidate,
    }),
    update: useMutation({
      mutationFn: async ({
        id,
        fields,
        add,
        remove,
        nextPosition,
        onProgress,
      }: {
        id: string;
        fields: MemoryFields;
        add: PickedPhoto[];
        remove: MemoryPhoto[];
        nextPosition: number;
        onProgress?: (done: number, total: number) => void;
      }) => {
        unwrap(await supabase.from('memories').update(sealFields('memories', fields, householdId)).eq('id', id).select('id').single());
        if (remove.length) {
          // The album lets go of a photo before its file does, so a cut-off save never shows a broken one.
          unwrap(await supabase.from('memory_photos').delete().in('id', remove.map((p) => p.id)));
          await removeFiles(remove.map((p) => p.path));
        }
        if (add.length) await addPhotos(householdId, id, add, nextPosition, onProgress);
      },
      onSuccess: invalidate,
    }),
    remove: useMutation({
      mutationFn: async (memory: Pick<Memory, 'id' | 'photos'>) => {
        // Storage only deletes through its API, so files go first.
        await removeFiles(memory.photos.map((p) => p.path));
        const rows = unwrap(await supabase.from('memories').delete().eq('id', memory.id).select('id'));
        if (!rows.length) throw new Error('You can only delete memories you shared');
      },
      onSuccess: invalidate,
    }),
    heart: useMutation({
      mutationFn: async ({ memoryId, on }: HeartInput) => {
        if (on) {
          const { error } = await supabase.from('memory_hearts').insert({ memory_id: memoryId });
          if (error && error.code !== '23505') throw error;
        } else {
          // Row-level security only lets people remove their own heart.
          const { error } = await supabase.from('memory_hearts').delete().eq('memory_id', memoryId);
          if (error) throw error;
        }
      },
      // The heart fills in straight away, in the album and on the open memory.
      onMutate: optimistic<HeartInput, Memory | Memory[]>(qc, ['memories'], (cached, input) =>
        Array.isArray(cached) ? cached.map((m) => withHeart(m, input)) : withHeart(cached, input),
      ),
      onError: rollBack,
      onSettled: invalidate,
    }),
  };
}
