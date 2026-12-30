import { router, Stack } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Card, EmptyState, Icon, QueryState, Screen, Text, useToast, type IconName } from '@/components/ui';
import { useNotificationMutations, useNotifications } from '@/features/home/api';
import { safeLink } from '@/features/home/links';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { timeAgo } from '@/lib/dates';
import type { AppNotification } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

const KIND_ICON: Record<string, IconName> = {
  task: 'checkmark-circle-outline',
  event: 'calendar-outline',
  announcement: 'megaphone-outline',
  reminder: 'alarm-outline',
  member: 'person-add-outline',
  memory: 'images-outline',
};

export default function Notifications() {
  const { colors, spacing, radius } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const notifications = useNotifications(household.id);
  const { markRead, markAllRead, clear } = useNotificationMutations(household.id);

  const open = (n: AppNotification) => {
    if (!n.read_at) markRead.mutate(n.id);
    const href = safeLink(n.link);
    if (href) router.push(href);
  };

  const hasUnread = notifications.data?.some((n) => !n.read_at);
  const hasRead = notifications.data?.some((n) => n.read_at);

  return (
    <Screen onRefresh={() => notifications.refetch()} refreshing={notifications.isRefetching}>
      <Stack.Screen
        options={{
          headerRight: () =>
            hasUnread ? (
              <Pressable accessibilityRole="button" onPress={() => markAllRead.mutate(undefined, { onError: (e) => toast.error(e) })} hitSlop={10}>
                <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>Mark all read</Text>
              </Pressable>
            ) : hasRead ? (
              <Pressable accessibilityRole="button" onPress={() => clear.mutate(undefined, { onSuccess: () => toast.success('Cleared'), onError: (e) => toast.error(e) })} hitSlop={10}>
                <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>Clear</Text>
              </Pressable>
            ) : null,
        }}
      />
      <QueryState
        query={notifications}
        isEmpty={(d) => d.length === 0}
        empty={<EmptyState icon="notifications-off-outline" scene="bell" title="You’re all caught up" message="When someone assigns you a task, adds you to an event or posts an announcement, it shows up here." />}>
        {(data) => (
          <View style={{ gap: spacing.sm }}>
            {data.map((n) => (
              <Card key={n.id} onPress={() => open(n)} accessibilityLabel={`${n.read_at ? '' : 'Unread. '}${n.title}. ${n.body ?? ''}`} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', opacity: n.read_at ? 0.7 : 1 }}>
                <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 9 }}>
                  <Icon name={KIND_ICON[n.kind] ?? 'notifications-outline'} size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{n.title}</Text>
                  {n.body ? <Text variant="caption" tone="textSecondary" numberOfLines={2}>{n.body}</Text> : null}
                  <Text variant="caption" tone="textMuted">{timeAgo(new Date(n.created_at))}</Text>
                </View>
                {!n.read_at ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary }} /> : null}
              </Card>
            ))}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
