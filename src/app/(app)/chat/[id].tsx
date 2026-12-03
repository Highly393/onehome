import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Avatar, EmptyState, ErrorState, Icon, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import {
  isGroupedWithNext,
  messagePreview,
  readBy,
  useChatChannel,
  useConversation,
  useMessageMutations,
  useMessages,
} from '@/features/chat/api';
import { Composer } from '@/features/chat/composer';
import { ChatAudio, ChatDocument, ChatImage } from '@/features/chat/media';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { setActiveConversation } from '@/features/reminders/local-notifications';
import { formatTime, relativeDay } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import type { Message } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

type Meta = { width?: number; height?: number; durationMs?: number } | null;

export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const { send, remove, markRead } = useMessageMutations(id, userId);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [typing, setTyping] = useState<Record<string, number>>({});

  const { sendTyping } = useChatChannel(id, userId, (from) => setTyping((t) => ({ ...t, [from]: Date.now() + 4000 })));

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
      setActiveConversation(id);
      return () => setActiveConversation(null);
    }, [id]),
  );

  // Mark read whenever the newest message changes while the chat is open.
  const newestId = messages.data?.[0]?.id;
  useEffect(() => {
    if (newestId && !newestId.startsWith('temp-')) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId]);

  const nameOf = (uid?: string | null) => (uid ? household.membersById.get(uid)?.profile?.display_name : undefined) ?? 'Former member';
  const isDirect = conversation.data?.kind === 'direct';
  const members = conversation.data?.conversation_members ?? [];
  const otherCount = isDirect ? 1 : Math.max(1, household.members.length - 1);
  const title = isDirect ? nameOf(members.find((m) => m.user_id !== userId)?.user_id) : `${household.name} chat`;
  const typers = Object.keys(typing).map((u) => nameOf(u).split(' ')[0]);
  const lastMineId = messages.data?.find((m) => m.sender_id === userId && !m.id.startsWith('temp-'))?.id;

  const actions = (m: Message) => {
    const mine = m.sender_id === userId;
    const buttons: Parameters<typeof Alert.alert>[2] = [{ text: 'Reply', onPress: () => setReplyTo(m) }];
    if (mine) {
      buttons.push({
        text: 'Delete for everyone',
        style: 'destructive',
        onPress: () => remove.mutate(m, { onError: (e) => toast.error(e) }),
      });
    }
    buttons.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert(mine ? 'Your message' : nameOf(m.sender_id), messagePreview(m).slice(0, 120), buttons);
  };

  const renderItem = ({ item, index }: { item: Message; index: number }) => {
    const data = messages.data ?? [];
    const mine = item.sender_id === userId;
    const grouped = isGroupedWithNext(data, index);
    const older = data[index + 1];
    const created = new Date(item.created_at);
    const newDay = !older || relativeDay(new Date(older.created_at)) !== relativeDay(created);
    const sender = item.sender_id ? household.membersById.get(item.sender_id) : undefined;
    const pending = item.id.startsWith('temp-');
    const quoted = item.reply_to ? data.find((m) => m.id === item.reply_to) : undefined;
    const readers = mine && !pending ? readBy(item, members) : [];
    const allRead = readers.length >= otherCount;
    const fg = mine ? colors.onPrimary : colors.text;
    const meta = item.attachment_meta as Meta;

    return (
      <View>
        {newDay ? (
          <Text variant="caption" tone="textMuted" align="center" style={{ marginVertical: spacing.md }}>
            {relativeDay(created)}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', alignItems: 'flex-end', gap: 8, marginTop: grouped ? 2 : spacing.sm }}>
          {!mine ? (
            <View style={{ width: 28 }}>
              {!grouped ? <Avatar name={sender?.profile?.display_name} color={sender?.profile?.avatar_color} size={28} /> : null}
            </View>
          ) : null}
          <Pressable
            onLongPress={pending ? undefined : () => actions(item)}
            delayLongPress={300}
            accessibilityLabel={`${mine ? 'You' : nameOf(item.sender_id)} at ${formatTime(created)}: ${messagePreview(item)}`}
            accessibilityHint="Long press to reply or delete"
            style={{
              maxWidth: '80%',
              backgroundColor: mine ? colors.primary : colors.surface,
              borderRadius: radius.lg,
              borderWidth: mine ? 0 : StyleSheet.hairlineWidth,
              borderColor: colors.border,
              padding: item.attachment_kind === 'image' ? 4 : 0,
              paddingHorizontal: item.attachment_kind === 'image' ? 4 : 12,
              paddingVertical: item.attachment_kind === 'image' ? 4 : 8,
              opacity: pending ? 0.6 : 1,
              gap: 4,
            }}>
            {!mine && !grouped && !isDirect ? (
              <Text variant="caption" style={{ color: colors.primary, fontWeight: '700', paddingHorizontal: item.attachment_kind === 'image' ? 6 : 0 }}>
                {nameOf(item.sender_id)}
              </Text>
            ) : null}
            {item.reply_to ? (
              <View style={{ borderLeftWidth: 3, borderLeftColor: mine ? colors.onPrimary : colors.primary, backgroundColor: mine ? 'rgba(255,255,255,0.18)' : colors.surfaceAlt, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 }}>
                <Text variant="caption" style={{ color: fg, fontWeight: '700' }}>{quoted ? (quoted.sender_id === userId ? 'You' : nameOf(quoted.sender_id)) : 'Message'}</Text>
                <Text variant="caption" style={{ color: fg, opacity: 0.85 }} numberOfLines={2}>{quoted ? messagePreview(quoted) : 'Original message not loaded'}</Text>
              </View>
            ) : null}
            {item.attachment_kind === 'image' && item.attachment_path ? <ChatImage path={item.attachment_path} meta={meta} /> : null}
            {item.attachment_kind === 'audio' && item.attachment_path ? <ChatAudio path={item.attachment_path} meta={meta} mine={mine} /> : null}
            {item.attachment_kind === 'file' && item.attachment_path ? (
              <ChatDocument path={item.attachment_path} meta={item.attachment_meta} mine={mine} onError={(m) => toast.error(m)} />
            ) : null}
            {item.body ? (
              <Text style={{ color: fg, paddingHorizontal: item.attachment_kind === 'image' ? 6 : 0 }} selectable>
                {item.body}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 3, paddingHorizontal: item.attachment_kind === 'image' ? 6 : 0 }}>
              <Text variant="caption" style={{ color: mine ? colors.onPrimary : colors.textMuted, opacity: 0.8 }}>
                {pending ? 'Sending…' : formatTime(created)}
              </Text>
              {mine && !pending ? (
                <Icon
                  name={readers.length ? 'checkmark-done' : 'checkmark'}
                  size={15}
                  color={allRead ? colors.onPrimary : 'rgba(255,255,255,0.65)'}
                />
              ) : null}
            </View>
          </Pressable>
        </View>
        {item.id === lastMineId && readers.length && !isDirect ? (
          <Text variant="caption" tone="textMuted" style={{ alignSelf: 'flex-end', marginTop: 2 }}>
            Seen by {readers.length === otherCount ? 'everyone' : readers.map((r) => nameOf(r).split(' ')[0]).join(', ')}
          </Text>
        ) : null}
        {item.id === lastMineId && isDirect && allRead ? (
          <Text variant="caption" tone="textMuted" style={{ alignSelf: 'flex-end', marginTop: 2 }}>Seen</Text>
        ) : null}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}>
      <Stack.Screen options={{ title }} />
      {messages.isPending ? (
        <View style={{ padding: spacing.xl }}>
          <SkeletonList rows={5} />
        </View>
      ) : messages.error ? (
        <View style={{ padding: spacing.xl }}>
          <ErrorState message={toUserMessage(messages.error)} onRetry={() => messages.refetch()} />
        </View>
      ) : (
        <FlatList
          inverted
          data={messages.data}
          keyExtractor={(m) => m.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.md, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            typers.length ? (
              <Text variant="caption" tone="textSecondary" style={{ marginTop: spacing.sm, fontStyle: 'italic' }} accessibilityLiveRegion="polite">
                {typers.length === 1 ? `${typers[0]} is typing…` : `${typers.join(', ')} are typing…`}
              </Text>
            ) : undefined
          }
          ListEmptyComponent={
            // Inverted lists render the empty component upside down without this flip.
            <View style={{ flex: 1, justifyContent: 'center', transform: [{ scaleY: -1 }] }}>
              <EmptyState icon="chatbubbles-outline" title="Say hello" message="Messages here are private to the people in this chat." />
            </View>
          }
        />
      )}
      <Composer
        onSend={(input) => {
          send.mutate(input, { onError: (e) => toast.error(e) });
          setReplyTo(null);
        }}
        onTyping={sendTyping}
        replyTo={replyTo}
        replyName={replyTo ? (replyTo.sender_id === userId ? 'yourself' : nameOf(replyTo.sender_id)) : undefined}
        onCancelReply={() => setReplyTo(null)}
        onError={(m) => toast.error(m)}
      />
    </KeyboardAvoidingView>
  );
}
