import { useQuery } from '@tanstack/react-query';

import { blobBytes, formatFileSize, safeFileName } from '@/features/chat/api';
import { newFileId } from '@/features/memories/logic';
import { openFile } from '@/lib/old-encryption';
import { cachedFileUri, readPickedBytes, readPickedPhoto } from '@/lib/local-file';
import type { LibraryItem } from '@/lib/models';
import { supabase } from '@/lib/supabase';

/**
 * Photos and PDFs in the family library. A file is uploaded to
 * <household>/<item>/<file>.bin in the private 'library-files' bucket; its name
 * and type are kept in file_meta. Who may open it follows the library item
 * (Adults only included), checked by the server each time. Files with a key
 * version are older ones, encrypted while the family key existed.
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

/** The text stored in file_meta. */
export function fileMetaText(f: Pick<PickedFile, 'name' | 'mimeType' | 'size'>): string {
  return JSON.stringify({ name: safeFileName(f.name), mimeType: f.mimeType, size: f.size ?? null });
}

/** Parsed file_meta, or null when there is none or it can't be read. */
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

/** Reads a picked file and uploads it. */
export async function uploadLibraryFile(householdId: string, itemId: string, file: PickedFile): Promise<{ path: string; size: number }> {
  const bytes = await (isPhoto(file.mimeType) ? readPickedPhoto(file.uri) : readPickedBytes(file.uri));
  if (bytes.byteLength > MAX_LIBRARY_FILE_BYTES) throw new Error('That file is too large (15 MB limit).');
  if (bytes.byteLength === 0) throw new Error('That file is empty.');
  const path = libraryFilePath(householdId, itemId);
  const { error } = await supabase.storage.from(LIBRARY_BUCKET).upload(path, bytes, { contentType: 'application/octet-stream', upsert: false });
  if (error) throw error;
  return { path, size: bytes.byteLength };
}

export async function removeLibraryFile(path: string | null | undefined): Promise<void> {
  if (!path) return;
  const { error } = await supabase.storage.from(LIBRARY_BUCKET).remove([path]);
  if (error) throw error;
}

/** Downloads an item's file. */
export async function libraryFileBytes(item: Pick<LibraryItem, 'file_path' | 'file_key_version'>): Promise<Uint8Array> {
  if (!item.file_path) throw new Error('This item has no file.');
  const { data, error } = await supabase.storage.from(LIBRARY_BUCKET).download(item.file_path);
  if (error) throw error;
  return openFile(await blobBytes(data), item.file_key_version);
}

/**
 * A copy in the app's cache, named as it was added, ready to show
 * or open. Written in full before it's used, so a cut-off download never
 * leaves a broken file behind.
 */
export function useLibraryFile(item: Pick<LibraryItem, 'file_path' | 'file_key_version' | 'file_meta'> | null) {
  const meta = parseFileMeta(item?.file_meta);
  return useQuery({
    queryKey: ['library-file', item?.file_path ?? null, item?.file_key_version ?? null],
    enabled: !!item?.file_path,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const folder = item!.file_path!.replace(/[^A-Za-z0-9.-]/g, '_');
      return cachedFileUri(['library', folder, meta?.name ?? 'file'], () => libraryFileBytes(item!), meta?.mimeType);
    },
  });
}
