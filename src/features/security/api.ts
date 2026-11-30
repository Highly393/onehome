import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

/** Everything the server stores about the signed-in person, as formatted JSON. */
export async function exportMyData(): Promise<string> {
  const data = unwrap(await supabase.rpc('export_my_data'));
  return JSON.stringify(data, null, 2);
}

/** Removes on-device traces of the account: scheduled reminders and saved choices. */
export async function clearDeviceData(): Promise<void> {
  await Promise.allSettled([
    Notifications.cancelAllScheduledNotificationsAsync(),
    SecureStore.deleteItemAsync('onehome.currentHousehold'),
  ]);
}

/** Permanently deletes the account on the server, then clears this device. */
export async function deleteAccount(): Promise<void> {
  unwrap(await supabase.rpc('delete_account'));
  await clearDeviceData();
  // The server-side user is gone; drop the local session without a network call.
  await supabase.auth.signOut({ scope: 'local' });
}
