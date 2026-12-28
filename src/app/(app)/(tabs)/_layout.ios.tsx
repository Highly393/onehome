import { NativeTabs } from 'expo-router/unstable-native-tabs';

import { useUserId } from '@/features/auth/auth-provider';
import { useConversations } from '@/features/chat/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useTheme } from '@/theme/theme-provider';

/**
 * iPhone uses Apple's own tab bar. On iOS 26 it is real Liquid Glass that already swells
 * under the thumb, which a bar drawn by the app can't match. Android and the web draw
 * the bending bar in `_layout.tsx`.
 */
export default function TabsLayout() {
  const { colors, scheme } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const conversations = useConversations(household.id, userId);
  const unreadMessages = conversations.data?.reduce((n, c) => n + c.unreadCount, 0) ?? 0;

  return (
    <NativeTabs
      tintColor={colors.primary}
      minimizeBehavior="onScrollDown"
      // Sky mode can be dark while the phone is light; the bar has to follow the app.
      unstable_nativeProps={{ colorScheme: scheme }}>
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chat">
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left.and.bubble.right', selected: 'bubble.left.and.bubble.right.fill' }} md="chat" />
        <NativeTabs.Trigger.Label>Chats</NativeTabs.Trigger.Label>
        {unreadMessages ? <NativeTabs.Trigger.Badge>{unreadMessages > 99 ? '99+' : String(unreadMessages)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="calendar">
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
        <NativeTabs.Trigger.Label>Calendar</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Icon sf={{ default: 'checkmark.circle', selected: 'checkmark.circle.fill' }} md="task_alt" />
        <NativeTabs.Trigger.Label>Tasks</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
