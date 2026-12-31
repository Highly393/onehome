import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, AvatarStack, ErrorState, Icon, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import {
  isSending,
  MESSAGE_PAGE,
  messagePreview,
  outgoing,
  readBy,
  useChatChannel,
  useChatHistory,
  useChatMutations,
  useConversation,
  useConversations,
  useMessageMutations,
  useMessages,
  useMessagesById,
  useOlderMessages,
  isGroupedWithNext,
  sendTo,
} from '@/features/chat/api';
import { MessageBubble } from '@/features/chat/bubble';
import type { ChatMessage } from '@/features/chat/cache';
import { Composer } from '@/features/chat/composer';
import { parseLocation, parsePoll, pollBody } from '@/features/chat/extras';
import { dayLabel } from '@/features/chat/format';
import { useMarks, useSetMark } from '@/features/chat/marks';
import { SharedItems } from '@/features/chat/shared';
import { type MakeKind, MakeForm, type MenuAction, MessageActions, PollForm, Sheet } from '@/features/chat/sheets';
import { nameColor, useChatColors } from '@/features/chat/theme';
import { can } from '@/features/household/permissions';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { setActiveConversation } from '@/features/reminders/local-notifications';
import { formatTime, isSameDay } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { fonts } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';

const NONE: ChatMessage[] = [];

/** What the bottom sheet is showing. */
type SheetState =
  | { view: 'message'; message: ChatMessage }
  | { view: 'make'; kind: MakeKind; text: string }
  | { view: 'forward'; message: ChatMessage }
  | { view: 'poll' }
  | { view: 'shared' }
  | null;

export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, scheme, spacing } = useTheme();
  const chat = useChatColors();
  const insets = useSafeAreaInsets();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const conversation = useConversation(id);
  // A link or a push can open a chat of another household. Switch to it, so the
  // names are right and nothing is locked with the wrong family's key.
  const { select } = useHousehold();
  const chatHousehold = conversation.data?.household_id;
  useEffect(() => {
    if (chatHousehold && chatHousehold !== household.id) select(chatHousehold);
  }, [chatHousehold, household.id, select]);
  const messages = useMessages(id);
  const older = useOlderMessages(id);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  const [typing, setTyping] = useState<Record<string, number>>({});
  const [highlight, setHighlight] = useState<string | null>(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const [focused, setFocused] = useState(true);
  const list = useRef<FlatList<ChatMessage>>(null);

  const { sendTyping, sendRemoved, sendMarks } = useChatChannel(id, userId, (from) => setTyping((t) => ({ ...t, [from]: Date.now() + 4000 })));
  const { send, edit, discard, remove, markRead } = useMessageMutations(id, userId, sendRemoved);
  const marks = useMarks(id);
  const setMark = useSetMark(id, userId, sendMarks);
  /** False on a server that can't hold reactions, votes and pins yet. */
  const canMark = Array.isArray(marks.data);
  const marksFor = useMemo(() => {
    const by = new Map<string, NonNullable<typeof marks.data>>();
    for (const m of marks.data ?? []) by.set(m.message_id, [...(by.get(m.message_id) ?? []), m]);
    return by;
  }, [marks]);
  const history = useChatHistory(id, search !== null);
  const conversations = useConversations(household.id, userId);
  const { openHousehold, openDirect } = useChatMutations(household.id);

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

  const data = messages.data ?? NONE;

  // Mark read whenever someone else's newest message is on screen.
  const newestTheirs = data.find((m) => m.sender_id !== userId)?.id;
  useEffect(() => {
    if (focused && newestTheirs) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestTheirs, focused]);

  // Whoever just sent something has stopped typing.
  const newest = data[0];
  const typingNow = Object.keys(typing).filter((u) => !(newest?.sender_id === u && typing[u]! - 4000 < new Date(newest.created_at).getTime()));

  const pins = useMemo(() => (marks.data ?? []).filter((m) => m.kind === 'pin'), [marks.data]);
  const pinId = pins.at(-1)?.message_id;
  const loadedPin = pinId ? data.find((m) => m.id === pinId) : undefined;
  const farPin = useMessagesById(pinId && !loadedPin && messages.data ? [pinId] : []);
  const pinned = loadedPin ?? (pinId ? farPin.data?.find((m) => m.id === pinId) : undefined);

  const nameOf = useCallback(
    (uid?: string | null) => (uid ? household.membersById.get(uid)?.profile?.display_name : undefined) ?? 'Former member',
    [household.membersById],
  );
  const firstName = (uid: string) => nameOf(uid).split(' ')[0]!;
  const isDirect = conversation.data?.kind === 'direct';
  const members = useMemo(() => conversation.data?.conversation_members ?? [], [conversation.data]);
  const otherId = isDirect ? members.find((m) => m.user_id !== userId)?.user_id : undefined;
  const otherCount = isDirect ? 1 : Math.max(1, household.members.length - 1);
  const title = !conversation.data ? 'Chat' : isDirect ? nameOf(otherId) : household.name;
  const typingText = !typingNow.length
    ? null
    : isDirect
      ? 'typing…'
      : typingNow.length === 1
        ? `${firstName(typingNow[0]!)} is typing…`
        : `${typingNow.map(firstName).join(', ')} are typing…`;
  const others = household.members.filter((m) => m.user_id !== userId);
  const subtitle = isDirect ? 'Private chat' : ['You', ...others.map((m) => firstName(m.user_id))].join(', ');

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

  const mark = useCallback(
    (messageId: string, kind: 'reaction' | 'vote' | 'pin', value: string | null) =>
      setMark.mutate({ messageId, kind, value }, { onError: (e) => toast.error(e) }),
    [setMark, toast],
  );
  const react = useCallback((m: ChatMessage, emoji: string | null) => mark(m.id, 'reaction', emoji), [mark]);
  const vote = useCallback((m: ChatMessage, option: number | null) => mark(m.id, 'vote', option === null ? null : String(option)), [mark]);
  const openMenu = useCallback((message: ChatMessage) => setSheet({ view: 'message', message }), []);
  const startReply = useCallback((m: ChatMessage) => {
    setEditing(null);
    setReplyTo(m);
  }, []);
  const close = () => setSheet(null);

  const forward = async (message: ChatMessage, target: string | Promise<string>) => {
    close();
    try {
      const to = await target;
      if (to === id) {
        send.mutate(outgoing({ body: message.body! }));
        scrollToNewest();
        return;
      }
      await sendTo(to, message.body!);
      toast.success('Forwarded');
    } catch (e) {
      toast.error(e);
    }
  };

  const menu = (m: ChatMessage): { title: string; note?: string; actions: MenuAction[] } => {
    const mine = m.sender_id === userId;
    const poll = parsePoll(m.body);
    const text = m.body && !parseLocation(m.body) ? m.body : null;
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
    const make = (kind: MakeKind, label: string, icon: MenuAction['icon']): MenuAction => ({ label, icon, stays: true, onPress: () => setSheet({ view: 'make', kind, text: text! }) });
    const isPinned = pins.some((p) => p.message_id === m.id);
    return {
      title: messagePreview(m),
      note: mine
        ? `Sent ${formatTime(new Date(m.created_at))} · ${readers.length ? `Read by ${readers.map(firstName).join(', ')}` : 'Not read yet'}`
        : `${nameOf(m.sender_id)} · ${formatTime(new Date(m.created_at))}`,
      actions: [
        { label: 'Reply', icon: 'arrow-undo-outline', onPress: () => startReply(m) },
        ...copy,
        ...(canMark ? [{ label: isPinned ? 'Unpin' : 'Pin to the top', icon: 'pin-outline' as const, onPress: () => mark(m.id, 'pin', isPinned ? null : 'pin') }] : []),
        ...(text && !poll && can.createTask(household.role) ? [make('task', 'Make a task', 'checkbox-outline')] : []),
        ...(text && !poll && can.createEvent(household.role) ? [make('event', 'Add to calendar', 'calendar-outline')] : []),
        ...(text && !poll ? [make('shopping', 'Add to shopping list', 'cart-outline')] : []),
        ...(m.body && !m.attachment_kind && !poll
          ? [{ label: 'Forward', icon: 'arrow-redo-outline' as const, stays: true, onPress: () => setSheet({ view: 'forward', message: m }) }]
          : []),
        ...(mine && text && !poll
          ? [{ label: 'Edit', icon: 'create-outline' as const, onPress: () => { setReplyTo(null); setEditing(m); } }]
          : []),
        ...(mine
          ? [{ label: 'Delete for everyone', icon: 'trash-outline' as const, destructive: true, onPress: () => remove.mutate(m, { onError: (e) => toast.error(e) }) }]
          : []),
      ],
    };
  };

  const sheetContent = () => {
    if (!sheet) return null;
    if (sheet.view === 'message') {
      const m = sheet.message;
      return (
        <MessageActions
          {...menu(m)}
          reaction={marksFor.get(m.id)?.find((k) => k.kind === 'reaction' && k.user_id === userId)?.value}
          onReact={canMark && !m.local ? (emoji) => react(m, emoji) : undefined}
          onClose={close}
        />
      );
    }
    if (sheet.view === 'make') {
      return <MakeForm kind={sheet.kind} text={sheet.text} householdId={household.id} userId={userId} onDone={(message) => { close(); toast.success(message); }} />;
    }
    if (sheet.view === 'poll') {
      return (
        <PollForm
          onSend={(poll) => {
            close();
            send.mutate(outgoing({ body: pollBody(poll) }));
            scrollToNewest();
          }}
        />
      );
    }
    if (sheet.view === 'shared') return <SharedItems conversationId={id} nameOf={nameOf} onError={onError} />;
    const family = conversations.data?.find((c) => c.kind === 'household');
    const to = [
      { key: 'family', name: `${household.name} chat`, open: () => family?.id ?? openHousehold.mutateAsync() },
      ...others.map((p) => ({
        key: p.user_id,
        name: nameOf(p.user_id),
        open: () => conversations.data?.find((c) => c.kind === 'direct' && c.memberIds.includes(p.user_id))?.id ?? openDirect.mutateAsync(p.user_id),
      })),
    ];
    return (
      <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl }}>
        <Text variant="title" accessibilityRole="header">Forward to</Text>
        {to.map((t) => (
          <Pressable key={t.key} onPress={() => void forward(sheet.message, Promise.resolve(t.open()))} accessibilityRole="button" testID="chat-forward-to" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
            <Icon name={t.key === 'family' ? 'home' : 'person'} size={22} color={chat.accent} />
            <Text>{t.name}</Text>
          </Pressable>
        ))}
      </ScrollView>
    );
  };

  const renderItem = ({ item, index }: { item: ChatMessage; index: number }) => {
    const before = data[index + 1];
    const mine = item.sender_id === userId;
    const created = new Date(item.created_at);
    const newDay = !before || !isSameDay(new Date(before.created_at), created);
    const after = data[index - 1];
    const first = newDay || !isGroupedWithNext(data, index);
    const last = !after || !isGroupedWithNext(data, index - 1) || !isSameDay(new Date(after.created_at), created);
    const sender = item.sender_id ? household.membersById.get(item.sender_id) : undefined;
    const quoted = item.reply_to ? data.find((m) => m.id === item.reply_to) : undefined;
    return (
      <View>
        {newDay ? (
          <Text variant="caption" tone="textSecondary" align="center" style={{ fontWeight: '600', marginTop: 18 }}>{dayLabel(created)}</Text>
        ) : null}
        <MessageBubble
          message={item}
          mine={mine}
          first={first}
          last={last}
          sender={!isDirect && !mine ? { name: nameOf(item.sender_id), color: nameColor(sender?.profile?.avatar_color, scheme, chat.accent), avatarColor: sender?.profile?.avatar_color } : undefined}
          userId={userId}
          nameOf={nameOf}
          marks={marksFor.get(item.id)}
          onReact={canMark ? react : undefined}
          onVote={canMark ? vote : undefined}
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
          onReply={startReply}
          onMenu={openMenu}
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
          <AvatarStack size={30} max={3} ringColor={chat.bar} people={others.map((m) => ({ id: m.user_id, name: m.profile?.display_name, color: m.profile?.avatar_color }))} />
        )}
        <Pressable disabled={isDirect} onPress={() => router.push('/household/members')} accessibilityRole={isDirect ? 'header' : 'button'} style={{ flex: 1 }}>
          <Text variant="heading" numberOfLines={1}>{title}</Text>
          <Text variant="caption" numberOfLines={1} style={{ color: typingText ? chat.accent : colors.textSecondary }} accessibilityLiveRegion="polite">
            {typingText ?? subtitle}
          </Text>
        </Pressable>
        <Pressable onPress={() => setSearch((q) => (q === null ? '' : null))} accessibilityRole="button" accessibilityLabel="Search this chat" testID="chat-find" style={styles.headerButton}>
          <Icon name={search === null ? 'search' : 'close'} size={22} color={colors.text} />
        </Pressable>
        <Pressable onPress={() => setSheet({ view: 'shared' })} accessibilityRole="button" accessibilityLabel="Photos, documents and links shared here" testID="chat-shared" style={styles.headerButton}>
          <Icon name="images-outline" size={21} color={colors.text} />
        </Pressable>
      </View>

      {search !== null ? (
        <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            autoFocus
            autoCorrect={false}
            placeholder="Search messages"
            placeholderTextColor={colors.textSecondary}
            accessibilityLabel="Search messages"
            testID="chat-find-input"
            style={{ height: 42, borderRadius: 21, backgroundColor: chat.input, paddingHorizontal: 16, fontSize: 16, fontFamily: fonts.regular, color: colors.text }}
          />
        </View>
      ) : pinned ? (
        <Pressable
          onPress={() => (loadedPin ? jumpTo(pinned.id) : openMenu(pinned))}
          accessibilityRole="button"
          accessibilityLabel={`Pinned: ${messagePreview(pinned)}`}
          testID="chat-pinned"
          style={[styles.pinned, { backgroundColor: chat.input }]}>
          <Icon name="pin" size={17} color={chat.accent} />
          <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: colors.text }}>{messagePreview(pinned)}</Text>
          {pins.length > 1 ? <Text variant="caption" tone="textSecondary">{pins.length} pinned</Text> : null}
          <Pressable onPress={() => mark(pinned.id, 'pin', null)} accessibilityRole="button" accessibilityLabel="Unpin" testID="chat-unpin" hitSlop={10}>
            <Icon name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </Pressable>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <View style={{ flex: 1, backgroundColor: chat.ground }}>
          {search !== null ? (
            <SearchResults query={search} loading={history.isPending} messages={history.data ?? []} nameOf={(uid) => (uid === userId ? 'You' : nameOf(uid))} onPick={(m) => {
              setSearch(null);
              if (data.some((d) => d.id === m.id)) setTimeout(() => jumpTo(m.id), 120);
              else openMenu(m);
            }} />
          ) : messages.isPending ? (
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
          editing={editing}
          onCancelEdit={() => setEditing(null)}
          onSaveEdit={(body) => {
            const target = editing!;
            setEditing(null);
            if (body !== target.body) edit.mutate({ id: target.id, body }, { onError: (e) => toast.error(e) });
          }}
          onPoll={canMark ? () => setSheet({ view: 'poll' }) : undefined}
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
      <Sheet visible={!!sheet} onClose={close}>{sheetContent()}</Sheet>
    </View>
  );
}

/** Messages that contain the words typed, newest first. */
function SearchResults({ query, loading, messages, nameOf, onPick }: { query: string; loading: boolean; messages: ChatMessage[]; nameOf: (id?: string | null) => string; onPick: (m: ChatMessage) => void }) {
  const { colors } = useTheme();
  const chat = useChatColors();
  const wanted = query.trim().toLowerCase();
  const found = wanted ? messages.filter((m) => m.body?.toLowerCase().includes(wanted)).slice(0, 100) : [];
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      {loading ? (
        <ActivityIndicator style={{ margin: 24 }} color={chat.accent} />
      ) : !found.length ? (
        <Text tone="textSecondary" align="center" style={{ padding: 32 }}>{wanted ? 'No messages found.' : 'Type a word to find it in this chat.'}</Text>
      ) : (
        found.map((m) => (
          <Pressable key={m.id} onPress={() => onPick(m)} accessibilityRole="button" testID="chat-found" style={{ paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
            <Text variant="caption" tone="textSecondary">{`${nameOf(m.sender_id)}, ${dayLabel(new Date(m.created_at))} ${formatTime(new Date(m.created_at))}`}</Text>
            <Text numberOfLines={2}>{messagePreview(m)}</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  back: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerButton: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 10, marginVertical: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 14 },
  pill: { alignSelf: 'center', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 3 },
  jump: { position: 'absolute', right: 12, bottom: 10, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.2)' },
});
