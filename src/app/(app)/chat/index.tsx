import { router } from 'expo-router';
import { View } from 'react-native';

import { Avatar, AvatarStack, Card, Divider, ListRow, QueryState, Screen, SectionHeader, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { type ConversationSummary, messagePreview, useChatMutations, useConversations } from '@/features/chat/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { timeAgo } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

export default function ChatList() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const conversations = useConversations(household.id, userId);
  const { openHousehold, openDirect } = useChatMutations(household.id);

  const open = (id: string) => router.push({ pathname: '/chat/[id]', params: { id } });
  const openFamily = () => openHousehold.mutate(undefined, { onSuccess: open, onError: (e) => toast.error(e) });
  const message = (otherId: string) => openDirect.mutate(otherId, { onSuccess: open, onError: (e) => toast.error(e) });

  const nameOf = (id?: string | null) => (id ? household.membersById.get(id)?.profile?.display_name : undefined) ?? 'Former member';

  const preview = (c: ConversationSummary) => {
    if (!c.lastMessage) return 'No messages yet';
    const who = c.lastMessage.sender_id === userId ? 'You' : nameOf(c.lastMessage.sender_id);
    return `${who}: ${messagePreview(c.lastMessage)}`;
  };

  return (
    <Screen onRefresh={() => conversations.refetch()} refreshing={conversations.isRefetching}>
      <QueryState query={conversations}>
        {(data) => {
          const family = data.find((c) => c.kind === 'household');
          const direct = data.filter((c) => c.kind === 'direct');
          const others = household.members.filter((m) => m.user_id !== userId);
          return (
            <View style={{ gap: spacing.lg }}>
              <Card onPress={family ? () => open(family.id) : openFamily} accessibilityLabel="Family chat" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <AvatarStack people={household.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name, color: m.profile?.avatar_color }))} size={34} max={3} ringColor={colors.surface} />
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="heading" style={{ flex: 1 }}>{household.name} chat</Text>
                    {family?.lastMessage ? <Text variant="caption" tone="textMuted">{timeAgo(new Date(family.lastMessage.created_at))}</Text> : null}
                  </View>
                  <Text tone={family?.unread ? 'text' : 'textSecondary'} numberOfLines={1} style={family?.unread ? { fontWeight: '700' } : undefined}>
                    {family ? preview(family) : 'Everyone in the household'}
                  </Text>
                </View>
                {family?.unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} /> : null}
              </Card>

              {direct.length ? (
                <>
                  <SectionHeader title="Private chats" />
                  <Card style={{ paddingVertical: spacing.xs }}>
                    {direct.map((c, i) => {
                      const otherId = c.memberIds.find((id) => id !== userId);
                      const other = otherId ? household.membersById.get(otherId) : undefined;
                      return (
                        <View key={c.id}>
                          {i ? <Divider /> : null}
                          <ListRow
                            title={nameOf(otherId)}
                            subtitle={preview(c)}
                            onPress={() => open(c.id)}
                            right={
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                {c.unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary }} /> : null}
                                <Avatar name={other?.profile?.display_name} color={other?.profile?.avatar_color} size={28} />
                              </View>
                            }
                          />
                        </View>
                      );
                    })}
                  </Card>
                </>
              ) : null}

              {others.length ? (
                <>
                  <SectionHeader title="Message someone" />
                  <Card style={{ paddingVertical: spacing.xs }}>
                    {others.map((m, i) => (
                      <View key={m.user_id}>
                        {i ? <Divider /> : null}
                        <ListRow icon="chatbubble-outline" title={m.profile?.display_name ?? 'Member'} subtitle="Only the two of you can see this chat" onPress={() => message(m.user_id)} />
                      </View>
                    ))}
                  </Card>
                </>
              ) : (
                <Text tone="textSecondary" align="center">Invite someone to your household to start chatting.</Text>
              )}
            </View>
          );
        }}
      </QueryState>
    </Screen>
  );
}
