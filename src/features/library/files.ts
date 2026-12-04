import { useQuery } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';

import { blobBytes, formatFileSize, safeFileName } from '@/features/chat/api';
import { newFileId } from '@/features/memories/logic';
import { keysReady, openFile, sealFile } from '@/lib/e2ee/keyring';
import type { LibraryItem } from '@/lib/models';
import { supabase } from '@/lib/supabase';

/**
 * Photos and PDFs in the family library. Like chat documents and memories,
 * a file is encrypted on the phone with the family key and only ciphertext is
 * uploaded, to <household>/<item>/<file>.bin in the private 'library-files'
 * bucket. Its name and type are sealed in file_meta. Who may open it follows
 * the library item (Adults only included), checked by the server each time.
 */

export const LIBRARY_BUCKET = 'library-files';
export const MAX_LIBRARY_FILE_BYTES = 15 * 1024 * 1024;

export type LibraryFileType = 'image/jpeg' | 'image/png' | 'application/pdf';

/** A file picked on this phone, not uploaded yet. */
export interface PickedFile {
  uri: string;
  name: string;
  mimeType: LibraryFileType;
  size: number | null;
}

export interface LibraryFileMeta {
  name: string;
  mimeType: LibraryFileType;
  size: number | null;
}

/** The type to store for a picked photo or document, or null if it isn't a JPEG, PNG or PDF. */
export function libraryFileType(name: string, reported?: string | null): LibraryFileType | null {
  const r = (reported ?? '').toLowerCase();
  if (r === 'image/jpeg' || r === 'image/jpg') return 'image/jpeg';
  if (r === 'image/png') return 'image/png';
  if (r === 'application/pdf') return 'application/pdf';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'pdf') return 'application/pdf';
  return null;
}

export const isPhoto = (t: string | null | undefined) => t === 'image/jpeg' || t === 'image/png';

/** Storage path for an item's file: always inside its household and item folder. */
export function libraryFilePath(householdId: string, itemId: string, id = newFileId()): string {
  return `${householdId}/${itemId}/${id}.bin`;
}

/** Sealed with the rest of the row by sealFields (file_meta is an encrypted column). */
export function fileMetaText(f: Pick<PickedFile, 'name' | 'mimeType' | 'size'>): string {
  return JSON.stringify({ name: safeFileName(f.name), mimeType: f.mimeType, size: f.size ?? null });
}

/** Opened file_meta, or null when there is none or it can't be read. */
export function parseFileMeta(text: string | null | undefined): LibraryFileMeta | null {
  if (!text) return null;
  try {
    const m = JSON.parse(text) as Partial<LibraryFileMeta>;
    const mimeType = libraryFileType(typeof m.name === 'string' ? m.name : '', m.mimeType);
    if (!mimeType) return null;
    return { name: safeFileName(typeof m.name === 'string' ? m.name : 'File'), mimeType, size: typeof m.size === 'number' ? m.size : null };
  } catch {
    return null;
  }
}

/** "PDF · 1.2 MB" */
export function fileLabel(meta: LibraryFileMeta): string {
  return [meta.mimeType === 'application/pdf' ? 'PDF' : meta.mimeType === 'image/png' ? 'PNG photo' : 'JPEG photo', formatFileSize(meta.size)].filter(Boolean).join(' · ');
}

/** Reads a picked file, encrypts it on the phone and uploads only ciphertext. */
export async function uploadLibraryFile(householdId: string, itemId: string, file: PickedFile): Promise<{ path: string; version: number; size: number }> {
  const plain = await new File(file.uri).bytes();
  if (plain.byteLength > MAX_LIBRARY_FILE_BYTES) throw new Error('That file is too large (15 MB limit).');
  if (plain.byteLength === 0) throw new Error('That file is empty.');
  const sealed = sealFile(plain, householdId);
  const path = libraryFilePath(householdId, itemId);
  const { error } = await supabase.storage.from(LIBRARY_BUCKET).upload(path, sealed.bytes, { contentType: 'application/octet-stream', upsert: false });
  if (error) throw error;
  return { path, version: sealed.version, size: plain.byteLength };
}

export async function removeLibraryFile(path: string | null | undefined): Promise<void> {
  if (!path) return;
  const { error } = await supabase.storage.from(LIBRARY_BUCKET).remove([path]);
  if (error) throw error;
}

/** Downloads an item's file and decrypts it on this phone. */
export async function libraryFileBytes(item: Pick<LibraryItem, 'file_path' | 'file_key_version' | 'household_id'>): Promise<Uint8Array> {
  if (!item.file_path || !item.file_key_version) throw new Error('This item has no file.');
  await keysReady(item.household_id);
  const { data, error } = await supabase.storage.from(LIBRARY_BUCKET).download(item.file_path);
  if (error) throw error;
  return openFile(await blobBytes(data), item.file_key_version, item.household_id);
}

/**
 * A decrypted copy in the app's cache, named as it was added, ready to show
 * or open. Written in full before it's used, so a cut-off download never
 * leaves a broken file behind.
 */
export function useLibraryFile(item: Pick<LibraryItem, 'file_path' | 'file_key_version' | 'household_id' | 'file_meta'> | null) {
  const meta = parseFileMeta(item?.file_meta);
  return useQuery({
    queryKey: ['library-file', item?.file_path ?? null, item?.file_key_version ?? null],
    enabled: !!item?.file_path && !!item.file_key_version,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const folder = item!.file_path!.replace(/[^A-Za-z0-9.-]/g, '_');
      const file = new File(Paths.cache, 'library', folder, meta?.name ?? 'file');
      if (file.exists && (file.size ?? 0) > 0) return file.uri;
      const plain = await libraryFileBytes(item!);
      const part = new File(Paths.cache, 'library', folder, `${meta?.name ?? 'file'}.part`);
      part.create({ intermediates: true, overwrite: true });
      await part.write(plain);
      if (file.exists) file.delete();
      await part.move(file);
      return file.uri;
    },
  });
}
