import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { NEIGHBOURHOOD_KEY } from '@/features/neighbourhood/api';
import { clearDeviceFiles } from '@/lib/device-files';
import { forgetDeviceKey } from '@/lib/e2ee/keeper';
import { decryptExport } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import { clearQueryCache } from '@/lib/query-cache';
import { supabase } from '@/lib/supabase';

/** Everything the server stores about the signed-in person, as formatted JSON. */
export async function exportMyData(): Promise<string> {
  // The server only holds ciphertext; decrypt on this phone for a readable copy.
  const data = decryptExport(unwrap(await supabase.rpc('export_my_data')));
  return JSON.stringify(data, null, 2);
}

/** Removes on-device traces of the account: scheduled reminders, saved choices and copies of files. */
export async function clearDeviceData(): Promise<void> {
  await Promise.allSettled([
    Notifications.cancelAllScheduledNotificationsAsync(),
    SecureStore.deleteItemAsync('onehome.currentHousehold'),
    // Streets around home say roughly where the family lives.
    AsyncStorage.removeItem(NEIGHBOURHOOD_KEY),
    clearQueryCache(),
    clearDeviceFiles(),
  ]);
}

/** Permanently deletes the account on the server, then clears this device. */
export async function deleteAccount(): Promise<void> {
  // Uploaded photos and voice notes go first (Storage only allows deletes
  // through its API), then devices, then the account itself.
  const paths = unwrap(await supabase.rpc('my_chat_media_paths'));
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await supabase.storage.from('chat-media').remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
  const memoryPaths = unwrap(await supabase.rpc('my_memory_photo_paths'));
  for (let i = 0; i < memoryPaths.length; i += 100) {
    const { error } = await supabase.storage.from('family-memories').remove(memoryPaths.slice(i, i + 100));
    if (error) throw error;
  }
  await supabase.from('push_tokens').delete().not('token', 'is', null);
  const { data: user } = await supabase.auth.getUser();
  unwrap(await supabase.rpc('delete_account'));
  if (user.user) await forgetDeviceKey(user.user.id);
  await clearDeviceData();
  // The server-side user is gone; drop the local session without a network call.
  await supabase.auth.signOut({ scope: 'local' });
}
