import { router, useFocusEffect, useScrollToTop } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabBarFade } from '@/components/tab-bar-fade';

import { Avatar, EmptyState, ErrorState, Icon, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { type ConversationSummary, messagePreview, readBy, useChatMutations, useConversations } from '@/features/chat/api';
import { listTime } from '@/features/chat/format';
import { useChatColors } from '@/features/chat/theme';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { MenuButton } from '@/features/navigation/menu-button';
import { useTabBarSpace } from '@/features/navigation/tab-bar-space';
import { toUserMessage } from '@/lib/errors';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';

const AVATAR = 54;

interface Row {
  key: string;
  name: string;
  color?: string | null;
  family?: boolean;
  conversation?: ConversationSummary;
  /** Opens (and, the first time, creates) the chat. */
  open: () => void;
}

/** The Chats tab: the family chat on top, then private chats by newest, then anyone not yet messaged. */
export default function ChatList() {
  const { colors, spacing } = useTheme();
  const chat = useChatColors();
  const insets = useSafeAreaInsets();
  const barSpace = useTabBarSpace();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const conversations = useConversations(household.id, userId);
  const { openHousehold, openDirect } = useChatMutations(household.id);
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(listRef);
  const [search, setSearch] = useState('');
  const [pulling, setPulling] = useState(false);

  const { refetch } = conversations;
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const go = (id: string) => router.push({ pathname: '/chat/[id]', params: { id } });
  const onError = (e: unknown) => toast.error(e);
  const data = conversations.data ?? [];
  const nameOf = (id?: string | null) => (id ? household.membersById.get(id)?.profile?.display_name : undefined) ?? 'Former member';

  const family = data.find((c) => c.kind === 'household');
  const direct = data.filter((c) => c.kind === 'direct');
  const rows: Row[] = [
    {
      key: 'family',
      name: `${household.name} chat`,
      family: true,
      conversation: family,
      open: family ? () => go(family.id) : () => openHousehold.mutate(undefined, { onSuccess: go, onError }),
    },
    ...direct.map((c): Row => {
      const otherId = c.memberIds.find((id) => id !== userId);
      return { key: c.id, name: nameOf(otherId), color: otherId ? household.membersById.get(otherId)?.profile?.avatar_color : undefined, conversation: c, open: () => go(c.id) };
    }),
    ...household.members
      .filter((m) => m.user_id !== userId && !direct.some((c) => c.memberIds.includes(m.user_id)))
      .map((m): Row => ({
        key: m.user_id,
        name: m.profile?.display_name ?? 'Member',
        color: m.profile?.avatar_color,
        open: () => openDirect.mutate(m.user_id, { onSuccess: go, onError }),
      })),
  ];
  const wanted = search.trim().toLowerCase();
  const shown = rows.filter((r) => !wanted || r.name.toLowerCase().includes(wanted) || (r.conversation?.lastMessage?.body ?? '').toLowerCase().includes(wanted));

  const preview = (r: Row) => {
    const last = r.conversation?.lastMessage;
    if (!last) return r.family ? 'Everyone in the household' : 'Tap to send a private message';
    const who = last.sender_id !== userId && r.family ? `${nameOf(last.sender_id).split(' ')[0]}: ` : '';
    return `${who}${messagePreview(last)}`;
  };

  return (
    <View style={{ flex: 1, backgroundColor: chat.bar }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <MenuButton />
          <Text style={{ fontSize: 32, lineHeight: 40, fontFamily: fonts.bold }} accessibilityRole="header">
            Chats
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: chat.input, borderRadius: 12, paddingHorizontal: 12, height: 40 }}>
          <Icon name="search" size={17} color={colors.textSecondary} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Search chats"
            testID="chat-search"
            autoCorrect={false}
            clearButtonMode="while-editing"
            style={{ flex: 1, height: 40, fontSize: 16, fontFamily: fonts.regular, color: colors.text }}
          />
        </View>
      </View>
      <ScrollView
        ref={listRef}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: barSpace + spacing.huge }}
        refreshControl={
          <RefreshControl
            refreshing={pulling}
            onRefresh={() => {
              setPulling(true);
              refetch().finally(() => setPulling(false));
            }}
            tintColor={colors.textSecondary}
          />
        }>
        {conversations.isPending ? (
          <View style={{ padding: spacing.lg }}>
            <SkeletonList rows={4} />
          </View>
        ) : conversations.error && !conversations.data ? (
          <View style={{ padding: spacing.xl }}>
            <ErrorState message={toUserMessage(conversations.error)} onRetry={() => refetch()} />
          </View>
        ) : (
          <>
            {shown.map((r, i) => {
              const c = r.conversation;
              const last = c?.lastMessage;
              const mine = last?.sender_id === userId;
              const seen = c && last && mine && readBy(last, c.members).length >= (r.family ? Math.max(1, household.members.length - 1) : 1);
              return (
                <Pressable
                  key={r.key}
                  onPress={r.open}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.name}. ${preview(r)}${c?.unread ? `. ${c.unreadCount} unread` : ''}`}
                  testID={r.family ? 'chat-row-family' : 'chat-row'}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg, backgroundColor: pressed ? chat.input : 'transparent' })}>
                  {r.family ? (
                    <View style={{ width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: chat.accent }}>
                      <Icon name="home" size={26} color={chat.onAccent} />
                    </View>
                  ) : (
                    <Avatar name={r.name} color={r.color} size={AVATAR} />
                  )}
                  <View style={{ flex: 1, paddingRight: spacing.lg, paddingVertical: 12, gap: 3, borderBottomWidth: i === shown.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text variant="heading" numberOfLines={1} style={{ flex: 1, fontSize: 16.5 }}>
                        {r.name}
                      </Text>
                      {last ? (
                        <Text variant="caption" style={{ color: c?.unread ? chat.accent : colors.textSecondary, fontWeight: c?.unread ? '600' : '400' }}>
                          {listTime(new Date(last.created_at))}
                        </Text>
                      ) : null}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 21 }}>
                      {mine ? <Icon name={seen ? 'checkmark-done' : 'checkmark'} size={16} color={seen ? chat.read : colors.textSecondary} /> : null}
                      <Text numberOfLines={1} tone={c?.unread ? 'text' : 'textSecondary'} style={{ flex: 1, fontSize: 14, fontWeight: c?.unread ? '600' : '400' }}>
                        {preview(r)}
                      </Text>
                      {c?.unread ? (
                        <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: chat.accent }}>
                          <Text style={{ color: chat.onAccent, fontSize: 12, lineHeight: 16, fontWeight: '700' }}>{c.unreadCount > 99 ? '99+' : c.unreadCount}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
            {!shown.length ? <EmptyState icon="search" title="No chats found" message="Try a name or a word from a message." /> : null}
            {household.members.length < 2 && !wanted ? (
              <Text tone="textSecondary" align="center" style={{ padding: spacing.xl }}>
                Invite someone to your household to start chatting.
              </Text>
            ) : null}
          </>
        )}
      </ScrollView>
      <TabBarFade color={chat.bar} />
    </View>
  );
}
