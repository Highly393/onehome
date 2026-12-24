import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, DotField, ErrorState, Icon, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import {
  isSending,
  MESSAGE_PAGE,
  messagePreview,
  outgoing,
  readBy,
  useChatChannel,
  useConversation,
  useMessageMutations,
  useMessages,
  useOlderMessages,
} from '@/features/chat/api';
import { MessageBubble } from '@/features/chat/bubble';
import type { ChatMessage } from '@/features/chat/cache';
import { Composer } from '@/features/chat/composer';
import { dayLabel } from '@/features/chat/format';
import { type MenuAction, MessageMenu } from '@/features/chat/message-menu';
import { nameColor, useChatColors } from '@/features/chat/theme';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { setActiveConversation } from '@/features/reminders/local-notifications';
import { formatTime, isSameDay } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, scheme, spacing } = useTheme();
  const chat = useChatColors();
  const insets = useSafeAreaInsets();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const older = useOlderMessages(id);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [highlight, setHighlight] = useState<string | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const [focused, setFocused] = useState(true);
  const list = useRef<FlatList<ChatMessage>>(null);

  const { sendTyping, sendRemoved } = useChatChannel(id, userId, (from) => setTyping((t) => ({ ...t, [from]: Date.now() + 4000 })));
  const { send, discard, remove, markRead } = useMessageMutations(id, userId, sendRemoved);

  // Expire typing indicators.
  useEffect(() => {
    if (!Object.keys(typing).length) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTyping((t) => Object.fromEntries(Object.entries(t).filter(([, until]) => until > now)));
    }, 1000);
    return () => clearInterval(timer);
  }, [typing]);

  // Keep pushes for this chat quiet while it's on screen.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setActiveConversation(id);
      return () => {
        setFocused(false);
        setActiveConversation(null);
      };
    }, [id]),
  );

  const data = useMemo(() => messages.data ?? [], [messages.data]);

  // Mark read whenever someone else's newest message is on screen.
  const newestTheirs = data.find((m) => m.sender_id !== userId)?.id;
  useEffect(() => {
    if (focused && newestTheirs) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestTheirs, focused]);

  // Whoever just sent something has stopped typing.
  const newest = data[0];
  const typingNow = Object.keys(typing).filter((u) => !(newest?.sender_id === u && typing[u]! - 4000 < new Date(newest.created_at).getTime()));

  const nameOf = useCallback(
    (uid?: string | null) => (uid ? household.membersById.get(uid)?.profile?.display_name : undefined) ?? 'Former member',
    [household.membersById],
  );
  const firstName = (uid: string) => nameOf(uid).split(' ')[0]!;
  const isDirect = conversation.data?.kind === 'direct';
  const members = useMemo(() => conversation.data?.conversation_members ?? [], [conversation.data]);
  const otherId = isDirect ? members.find((m) => m.user_id !== userId)?.user_id : undefined;
  const otherCount = isDirect ? 1 : Math.max(1, household.members.length - 1);
  const title = !conversation.data ? 'Chat' : isDirect ? nameOf(otherId) : `${household.name} chat`;
  const typingText = !typingNow.length
    ? null
    : isDirect
      ? 'typing…'
      : typingNow.length === 1
        ? `${firstName(typingNow[0]!)} is typing…`
        : `${typingNow.map(firstName).join(', ')} are typing…`;
  const subtitle = isDirect ? 'Private chat' : ['You', ...household.members.filter((m) => m.user_id !== userId).map((m) => firstName(m.user_id))].join(', ');

  const scrollToNewest = () => list.current?.scrollToOffset({ offset: 0, animated: true });

  const jumpTo = useCallback(
    (messageId: string) => {
      const index = data.findIndex((m) => m.id === messageId);
      if (index < 0) return;
      list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: true });
      setHighlight(messageId);
      setTimeout(() => setHighlight(null), 1400);
    },
    [data],
  );

  const onError = useCallback((m: string) => toast.error(m), [toast]);

  const loadOlder = () => {
    if (noMore || older.isPending || data.length < MESSAGE_PAGE) return;
    older.mutate(undefined, {
      onSuccess: (more) => setNoMore(!more),
      onError: (e) => toast.error(e),
    });
  };

  const failed = (m: ChatMessage) => !!m.local && (m.local.state === 'failed' || !isSending(m.id));

  const menu = (): { title: string; note?: string; actions: MenuAction[] } => {
    const m = menuFor;
    if (!m) return { title: '', actions: [] };
    const mine = m.sender_id === userId;
    const copy: MenuAction[] = m.body
      ? [{ label: 'Copy', icon: 'copy-outline', onPress: () => void Clipboard.setStringAsync(m.body!).then(() => toast.show('Copied', 'info')) }]
      : [];
    if (m.local) {
      return {
        title: messagePreview(m),
        note: m.local.error ?? 'This message hasn’t been sent.',
        actions: [
          ...(failed(m) ? [{ label: 'Try again', icon: 'refresh' as const, onPress: () => send.mutate({ ...m.local!.input, id: m.id }) }] : []),
          ...copy,
          { label: 'Delete', icon: 'trash-outline', destructive: true, onPress: () => discard(m.id) },
        ],
      };
    }
    const readers = mine ? readBy(m, members) : [];
    return {
      title: messagePreview(m),
      note: mine
        ? `Sent ${formatTime(new Date(m.created_at))} · ${readers.length ? `Read by ${readers.map(firstName).join(', ')}` : 'Not read yet'}`
        : `${nameOf(m.sender_id)} · ${formatTime(new Date(m.created_at))}`,
      actions: [
        { label: 'Reply', icon: 'arrow-undo-outline', onPress: () => setReplyTo(m) },
        ...copy,
        ...(mine
          ? [{ label: 'Delete for everyone', icon: 'trash-outline' as const, destructive: true, onPress: () => remove.mutate(m, { onError: (e) => toast.error(e) }) }]
          : []),
      ],
    };
  };

  const renderItem = ({ item, index }: { item: ChatMessage; index: number }) => {
    const before = data[index + 1];
    const mine = item.sender_id === userId;
    const created = new Date(item.created_at);
    const newDay = !before || !isSameDay(new Date(before.created_at), created);
    const first = newDay || before.sender_id !== item.sender_id;
    const sender = item.sender_id ? household.membersById.get(item.sender_id) : undefined;
    const quoted = item.reply_to ? data.find((m) => m.id === item.reply_to) : undefined;
    return (
      <View>
        {newDay ? (
          <View style={[styles.pill, { backgroundColor: chat.pill, marginTop: 12, marginBottom: 2 }]}>
            <Text variant="caption" tone="textSecondary" style={{ fontWeight: '600' }}>{dayLabel(created)}</Text>
          </View>
        ) : null}
        <MessageBubble
          message={item}
          mine={mine}
          first={first}
          sender={!isDirect && !mine ? { name: nameOf(item.sender_id), color: nameColor(sender?.profile?.avatar_color, scheme, chat.accent) } : undefined}
          quote={
            item.reply_to
              ? {
                  id: item.reply_to,
                  name: quoted ? (quoted.sender_id === userId ? 'You' : nameOf(quoted.sender_id)) : 'Message',
                  text: quoted ? messagePreview(quoted) : 'An earlier message',
                }
              : undefined
          }
          failed={failed(item)}
          read={mine && !item.local && readBy(item, members).length >= otherCount}
          highlighted={highlight === item.id}
          onReply={setReplyTo}
          onMenu={setMenuFor}
          onQuotePress={jumpTo}
          onError={onError}
        />
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: chat.bar }}>
      <View style={[styles.header, { paddingTop: insets.top + 6, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat'))} accessibilityRole="button" accessibilityLabel="Go back" testID="chat-back" hitSlop={8} style={styles.back}>
          <Icon name="chevron-back" size={27} color={chat.accent} />
        </Pressable>
        {isDirect ? (
          <Avatar name={nameOf(otherId)} color={otherId ? household.membersById.get(otherId)?.profile?.avatar_color : undefined} size={38} />
        ) : (
          <View style={[styles.family, { backgroundColor: chat.accent }]}>
            <Icon name="home" size={19} color={chat.onAccent} />
          </View>
        )}
        <Pressable disabled={isDirect} onPress={() => router.push('/household/members')} accessibilityRole={isDirect ? 'header' : 'button'} style={{ flex: 1 }}>
          <Text variant="heading" numberOfLines={1}>{title}</Text>
          <Text variant="caption" numberOfLines={1} style={{ color: typingText ? chat.accent : colors.textSecondary }} accessibilityLiveRegion="polite">
            {typingText ?? subtitle}
          </Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flex: 1, backgroundColor: chat.wallpaper }}>
          <DotField color={chat.wallpaperDot} pitch={18} dot={2.4} />
          {messages.isPending ? (
            <View style={{ padding: spacing.xl }}>
              <SkeletonList rows={5} />
            </View>
          ) : messages.error && !messages.data ? (
            <View style={{ padding: spacing.xl }}>
              <ErrorState message={toUserMessage(messages.error)} onRetry={() => messages.refetch()} />
            </View>
          ) : !data.length ? (
            <View style={{ flex: 1, justifyContent: 'center', padding: spacing.xl }}>
              <View style={[styles.pill, { backgroundColor: chat.pill, paddingVertical: 10, paddingHorizontal: 16 }]}>
                <Text variant="caption" tone="textSecondary" align="center">
                  Say hello 👋 {'\n'}Messages here are private to the people in this chat.
                </Text>
              </View>
            </View>
          ) : (
            <FlatList
              ref={list}
              inverted
              data={data}
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              contentContainerStyle={{ paddingVertical: spacing.sm }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              // Reading further up, a new message doesn't push the page along.
              maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 60 }}
              onScroll={(e) => setScrolledUp(e.nativeEvent.contentOffset.y > 300)}
              scrollEventThrottle={32}
              onEndReached={loadOlder}
              onEndReachedThreshold={0.4}
              onScrollToIndexFailed={(info) => {
                list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
                setTimeout(() => list.current?.scrollToIndex({ index: info.index, viewPosition: 0.5 }), 80);
              }}
              ListHeaderComponent={
                typingText ? (
                  <View style={{ marginTop: 8, marginHorizontal: 12, alignSelf: 'flex-start', backgroundColor: chat.theirs, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
                    <Icon name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
                  </View>
                ) : undefined
              }
              ListFooterComponent={older.isPending ? <ActivityIndicator style={{ margin: 12 }} color={chat.accent} /> : undefined}
            />
          )}
          {scrolledUp ? (
            <Pressable onPress={scrollToNewest} accessibilityRole="button" accessibilityLabel="Jump to the newest message" testID="chat-jump" style={[styles.jump, { backgroundColor: chat.pill }]}>
              <Icon name="chevron-down" size={22} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
        <Composer
          conversationId={id}
          onSend={(input) => {
            send.mutate(outgoing(input));
            setReplyTo(null);
            scrollToNewest();
          }}
          onTyping={sendTyping}
          replyTo={replyTo}
          replyName={replyTo ? (replyTo.sender_id === userId ? 'yourself' : nameOf(replyTo.sender_id)) : undefined}
          onCancelReply={() => setReplyTo(null)}
          onError={onError}
        />
      </KeyboardAvoidingView>
      <MessageMenu visible={!!menuFor} {...menu()} onClose={() => setMenuFor(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  family: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  pill: { alignSelf: 'center', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 3 },
  jump: { position: 'absolute', right: 12, bottom: 10, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' },
});
