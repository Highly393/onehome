import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';

import { removeLeftoverFiles } from '@/features/household/leftover-files';
import { forgetNeighbourhood } from '@/features/neighbourhood/api';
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
    clearQueryCache(),
    clearDeviceFiles(),
  ]);
}

/** Households that go with the account. Throws if one needs a new owner first. */
async function householdsToDeleteWithAccount(userId: string): Promise<string[]> {
  const owned = unwrap(
    await supabase.from('household_members').select('household_id, household:households(name)').eq('user_id', userId).eq('role', 'owner'),
  );
  if (!owned.length) return [];
  const others = unwrap(
    await supabase
      .from('household_members')
      .select('household_id')
      .in('household_id', owned.map((o) => o.household_id))
      .neq('user_id', userId),
  );
  const shared = new Set(others.map((o) => o.household_id));
  const blocking = owned.filter((o) => shared.has(o.household_id)).map((o) => o.household?.name ?? 'your household');
  if (blocking.length) throw new Error(`Transfer ownership of ${blocking.join(', ')} before deleting your account`);
  return owned.map((o) => o.household_id);
}

/** Permanently deletes the account on the server, then clears this device. */
export async function deleteAccount(): Promise<void> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) throw new Error('Please sign in again.');
  // Everything that can refuse comes first: what is removed below can't be got back.
  const soloHouseholds = await householdsToDeleteWithAccount(user.user.id);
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
  // Households nobody else is in go too, with their files, which only this
  // account can remove.
  for (const id of soloHouseholds) {
    unwrap(await supabase.from('households').delete().eq('id', id));
  }
  if (soloHouseholds.length) await removeLeftoverFiles();
  await supabase.from('push_tokens').delete().not('token', 'is', null);
  unwrap(await supabase.rpc('delete_account'));
  if (user.user) {
    await forgetDeviceKey(user.user.id);
    // Streets around home say roughly where the family lives.
    await forgetNeighbourhood(user.user.id);
  }
  await clearDeviceData();
  // The server-side user is gone; drop the local session without a network call.
  await supabase.auth.signOut({ scope: 'local' });
}
