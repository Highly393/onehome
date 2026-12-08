import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * Reading picked files and keeping decrypted copies, on phones and on the web.
 *
 * expo-file-system does nothing in a browser (every call only logs a warning
 * and fails), so on the web picked files are read with fetch (the picker hands
 * back blob: or data: URIs) and decrypted copies live in memory as blob: URLs.
 */
const isWeb = Platform.OS === 'web';

/** The bytes of a file the person just picked, recorded or photographed. */
export async function readPickedBytes(uri: string): Promise<Uint8Array> {
  if (isWeb) {
    const res = await fetch(uri);
    if (!res.ok) throw new Error('Couldn’t read that file. Please pick it again.');
    return new Uint8Array(await res.arrayBuffer());
  }
  // Read straight from disk; fetch(file://) is unreliable on Android.
  return new File(uri).bytes();
}

const webCache = new Map<string, string>();

/**
 * A local URI for decrypted bytes, made once and reused. `name` must be unique
 * for the content (for example the storage path and key version). On phones
 * it is a file in the app's cache, written in full before it's used, so a
 * cut-off download never leaves a broken file behind.
 */
export async function cachedFileUri(
  segments: string[],
  load: () => Promise<Uint8Array>,
  mimeType = 'application/octet-stream',
): Promise<string> {
  if (isWeb) {
    const key = segments.join('/');
    const hit = webCache.get(key);
    if (hit) return hit;
    const bytes = await load();
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeType }));
    webCache.set(key, url);
    return url;
  }
  const file = new File(Paths.cache, ...segments);
  if (file.exists && (file.size ?? 0) > 0) return file.uri;
  const plain = await load();
  const dir = segments.slice(0, -1);
  const part = new File(Paths.cache, ...dir, `${segments[segments.length - 1]}.part`);
  part.create({ intermediates: true, overwrite: true });
  await part.write(plain);
  if (file.exists) file.delete();
  await part.move(file);
  return file.uri;
}

/**
 * Bytes of a Blob. React Native's Blob has no arrayBuffer() (that call threw,
 * so every encrypted photo and voice note failed to open), so this falls
 * back to FileReader, which React Native does support.
 */
export function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof (blob as { arrayBuffer?: unknown }).arrayBuffer === 'function') {
    return blob.arrayBuffer().then((b) => new Uint8Array(b));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Couldn’t read the download.'));
    reader.readAsArrayBuffer(blob);
  });
}
