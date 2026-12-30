import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { forgetWebCopies } from './local-file';

/** Folders and file names the app uses for copies of family photos and documents. */
const FOLDERS = new Set(['chat-docs', 'library']);
const COPY = /^(m|mem)-/;

/**
 * Removes copies of the family's photos and documents from this device, along
 * with alerts already on the lock screen. Used on sign-out and account deletion.
 */
export async function clearDeviceFiles(): Promise<void> {
  if (Platform.OS === 'web') {
    forgetWebCopies();
    return;
  }
  for (const item of Paths.cache.list()) {
    const ours = item instanceof Directory ? FOLDERS.has(item.name) : item instanceof File && COPY.test(item.name);
    if (!ours) continue;
    try {
      item.delete();
    } catch {
      // One stuck file shouldn't keep the rest.
    }
  }
  await Promise.allSettled([Image.clearMemoryCache(), Image.clearDiskCache(), Notifications.dismissAllNotificationsAsync()]);
}
