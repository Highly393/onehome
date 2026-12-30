import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Card, EmptyState, Icon, QueryState, Screen, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useAnnouncementMutations, useAnnouncements } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { timeAgo } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

export default function Announcements() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const announcements = useAnnouncements(household.id, userId);
  const { markRead } = useAnnouncementMutations(household.id);

  // Opening the feed marks everything visible as read.
  const unread = announcements.data?.filter((a) => !a.isRead).map((a) => a.id) ?? [];
  const unreadKey = unread.join(',');
  useEffect(() => {
    if (unreadKey) markRead.mutate(unreadKey.split(','));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadKey]);

  return (
    <Screen onRefresh={() => announcements.refetch()} refreshing={announcements.isRefetching}>
      <Stack.Screen
        options={{
          headerRight: can.postAnnouncement(household.role)
            ? () => (
                <Pressable accessibilityRole="button" accessibilityLabel="New announcement" onPress={() => router.push('/announcement/edit')} hitSlop={10} testID="announcement-add">
                  <Icon name="add-circle" size={26} color={colors.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <QueryState
        query={announcements}
        isEmpty={(d) => d.length === 0}
        empty={
          <EmptyState
            icon="megaphone-outline" scene="bell"
            title="No announcements yet"
            message="Share news with the whole household, like plans for the weekend or a change to pickup times."
            actionLabel={can.postAnnouncement(household.role) ? 'Post one' : undefined}
            onAction={() => router.push('/announcement/edit')}
          />
        }>
        {(data) => (
          <View style={{ gap: spacing.md }}>
            {data.map((a) => {
              const author = a.author_id ? household.membersById.get(a.author_id) : undefined;
              return (
                <Card key={a.id} onPress={() => router.push({ pathname: '/announcement/[id]', params: { id: a.id } })} style={{ gap: 8, borderLeftWidth: a.is_important ? 4 : 0, borderLeftColor: colors.warning }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Avatar name={author?.profile?.display_name} color={author?.profile?.avatar_color} size={26} />
                    <Text variant="caption" tone="textSecondary" style={{ flex: 1 }}>
                      {author?.profile?.display_name ?? 'Former member'} · {timeAgo(new Date(a.created_at))}
                    </Text>
                    {a.is_important ? <Icon name="alert-circle" size={16} color={colors.warning} /> : null}
                  </View>
                  <Text variant="heading">{a.title}</Text>
                  <Text tone="textSecondary" numberOfLines={3}>{a.body}</Text>
                  <Text variant="caption" tone="textMuted">Seen by {a.readCount} of {household.members.length}</Text>
                </Card>
              );
            })}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
