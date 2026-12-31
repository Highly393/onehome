import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { Reminder } from '@/lib/models';

/**
 * Device-local reminder alerts. These are scheduled on each device from the
 * reminders the user can see, so they work without a push-notification
 * server. Remote push (alerts while the app has never been opened) needs EAS
 * credentials and is documented as not yet configured.
 */
const PREFIX = 'reminder:';

let configured = false;
let activeConversation: string | null = null;
/** The chat screen reports which conversation is open so its pushes stay quiet. */
export function setActiveConversation(id: string | null) {
  activeConversation = id;
}
export function configureNotifications() {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      // Don't banner a chat message while that chat is already open.
      const conv = (n.request.content.data as { conversation?: string } | undefined)?.conversation;
      const quiet = !!conv && conv === activeConversation;
      return { shouldShowBanner: !quiet, shouldShowList: !quiet, shouldPlaySound: !quiet, shouldSetBadge: false };
    },
  });
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('reminders', {
      name: 'Reminders',
      importance: AndroidImportance.HIGH,
      lightColor: '#E8613C',
    }).catch(() => undefined);
    Notifications.setNotificationChannelAsync('messages', {
      name: 'Messages',
      importance: AndroidImportance.HIGH,
      lightColor: '#E8613C',
    }).catch(() => undefined);
  }
}

export async function ensurePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

/** Which reminders should have a device alert right now. Pure; unit-tested. */
export function remindersToSchedule(reminders: Reminder[], now: Date = new Date()): Reminder[] {
  return reminders.filter((r) => !r.is_done && new Date(r.remind_at).getTime() > now.getTime()).slice(0, 60);
}

/** Reconciles scheduled device alerts with the current reminder list. */
export async function syncReminderNotifications(reminders: Reminder[]): Promise<void> {
  if (Platform.OS === 'web') return;
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;

  const wanted = new Map(remindersToSchedule(reminders).map((r) => // The words are part of the identity, so an edit replaces the old alert.
  [PREFIX + r.id + ':' + r.remind_at + ':' + r.title + ':' + (r.notes ?? ''), r]));
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const existing = new Set<string>();

  for (const s of scheduled) {
    if (!s.identifier.startsWith(PREFIX)) continue;
    if (wanted.has(s.identifier)) existing.add(s.identifier);
    else await Notifications.cancelScheduledNotificationAsync(s.identifier);
  }
  for (const [identifier, r] of wanted) {
    if (existing.has(identifier)) continue;
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: { title: r.title, body: r.notes ?? 'OneHome reminder', data: { link: '/reminders' } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(r.remind_at),
        channelId: 'reminders',
      },
    });
  }
}
