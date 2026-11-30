import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { safeLink } from '@/features/home/links';
import { ensurePermission } from '@/features/reminders/local-notifications';
import { supabase } from '@/lib/supabase';

const TOKEN_KEY = 'onehome.pushToken';

/**
 * Registers this phone for push notifications (Expo's free push service)
 * once the person is signed in. Silently does nothing on simulators, on the
 * web, without permission, or before push credentials are configured.
 */
export async function registerForPush(): Promise<string | null> {
  if (Platform.OS === 'web' || !Device.isDevice) return null;
  if (!(await ensurePermission())) return null;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return null;
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) return null;
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    return token;
  } catch {
    // Typically: Android push credentials (FCM) not set up yet.
    return null;
  }
}

/** Stops pushes to this phone. Called before signing out. */
export async function unregisterPush(): Promise<void> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (!token) return;
  await supabase.from('push_tokens').delete().eq('token', token);
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => undefined);
}

/** Registers on sign-in and opens the right screen when a push is tapped. */
export function usePushNotifications(userId: string | null) {
  useEffect(() => {
    if (!userId || Platform.OS === 'web') return;
    registerForPush().catch(() => undefined);
    const open = (data: unknown) => {
      const href = safeLink((data as { link?: string } | undefined)?.link ?? null);
      if (href) router.push(href);
    };
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification.request.content.data));
    const last = Notifications.getLastNotificationResponse();
    if (last) open(last.notification.request.content.data);
    return () => sub.remove();
  }, [userId]);
}
