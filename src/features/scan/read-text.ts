import { File } from 'expo-file-system';

/**
 * On-device text recognition (Apple Vision on iPhone, Google ML Kit on Android)
 * through expo-text-extractor. Nothing is uploaded.
 *
 * The native module is missing in Expo Go and on the web, so it is loaded lazily
 * and callers fall back to pasting text.
 */
type Extractor = { isSupported: boolean; extractTextFromImage: (uri: string) => Promise<string[]> };

let cached: Extractor | null | undefined;

function extractor(): Extractor | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-text-extractor') as Extractor;
    cached = mod.isSupported ? mod : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function canReadPhotos(): boolean {
  return process.env.EXPO_OS !== 'web' && extractor() !== null;
}

/** Reads the text in a photo, then deletes the photo's temporary copy. */
export async function readTextFromPhoto(uri: string): Promise<string[]> {
  const ex = extractor();
  if (!ex) throw new Error('Reading photos needs the full OneHome app. Paste the text instead.');
  try {
    return await ex.extractTextFromImage(uri);
  } finally {
    try {
      const f = new File(uri);
      if (f.exists) f.delete();
    } catch {
      // A photo picked from the library may not be ours to delete; that's fine.
    }
  }
}
