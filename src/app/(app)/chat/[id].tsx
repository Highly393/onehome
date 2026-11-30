import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, EmptyState, ErrorState, Icon, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import {
  isGroupedWithNext,
  MAX_MESSAGE_LENGTH,
  useConversation,
  useMessageMutations,
  useMessages,
  useMessagesRealtime,
} from '@/features/chat/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { formatTime, relativeDay } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import type { Message } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

export default function ChatThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const { send, remove, markRead } = useMessageMutations(id, userId);
  const [draft, setDraft] = useState('');
  useMessagesRealtime(id);

  // Mark read whenever the newest message changes while the chat is open.
  const newestId = messages.data?.[0]?.id;
  useEffect(() => {
    if (newestId && !newestId.startsWith('temp-')) markRead.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestId]);

  const nameOf = (uid?: string | null) => (uid ? household.membersById.get(uid)?.profile?.display_name : undefined) ?? 'Former member';
  const title =
    conversation.data?.kind === 'direct'
      ? nameOf(conversation.data.conversation_members.find((m) => m.user_id !== userId)?.user_id)
      : `${household.name} chat`;

  const submit = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    send.mutate(body, {
      onError: (e) => {
        setDraft(body);
        toast.error(e);
      },
    });
  };

  const confirmDelete = (m: Message) =>
    Alert.alert('Delete message?', 'It will be removed for everyone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(m.id, { onError: (e) => toast.error(e) }) },
    ]);

  const renderItem = ({ item, index }: { item: Message; index: number }) => {
    const data = messages.data ?? [];
    const mine = item.sender_id === userId;
    const grouped = isGroupedWithNext(data, index);
    const older = data[index + 1];
    const created = new Date(item.created_at);
    const newDay = !older || relativeDay(new Date(older.created_at)) !== relativeDay(created);
    const sender = item.sender_id ? household.membersById.get(item.sender_id) : undefined;
    const pending = item.id.startsWith('temp-');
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
            onLongPress={mine && !pending ? () => confirmDelete(item) : undefined}
            accessibilityLabel={`${mine ? 'You' : nameOf(item.sender_id)} at ${formatTime(created)}: ${item.body}`}
            style={{
              maxWidth: '78%',
              backgroundColor: mine ? colors.primary : colors.surface,
              borderRadius: radius.lg,
              borderWidth: mine ? 0 : StyleSheet.hairlineWidth,
              borderColor: colors.border,
              paddingHorizontal: 12,
              paddingVertical: 8,
              opacity: pending ? 0.6 : 1,
            }}>
            {!mine && !grouped && conversation.data?.kind === 'household' ? (
              <Text variant="caption" style={{ color: colors.primary, fontWeight: '700', marginBottom: 2 }}>
                {nameOf(item.sender_id)}
              </Text>
            ) : null}
            <Text style={{ color: mine ? colors.onPrimary : colors.text }} selectable>
              {item.body}
            </Text>
            <Text variant="caption" style={{ color: mine ? colors.onPrimary : colors.textMuted, opacity: 0.75, alignSelf: 'flex-end', marginTop: 2 }}>
              {pending ? 'Sending…' : formatTime(created)}
            </Text>
          </Pressable>
        </View>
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
          ListEmptyComponent={
            // Inverted lists render the empty component upside down without this flip.
            <View style={{ flex: 1, justifyContent: 'center', transform: [{ scaleY: -1 }] }}>
              <EmptyState icon="chatbubbles-outline" title="Say hello" message="Messages here are private to the people in this chat." />
            </View>
          }
        />
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: insets.bottom + spacing.sm,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: colors.border,
          backgroundColor: colors.background,
        }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Message"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={MAX_MESSAGE_LENGTH}
          accessibilityLabel="Message"
          testID="chat-input"
          style={{
            flex: 1,
            maxHeight: 120,
            minHeight: 42,
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: radius.lg,
            paddingHorizontal: 14,
            paddingTop: 11,
            paddingBottom: 11,
            fontSize: 16,
          }}
        />
        <Pressable
          onPress={submit}
          disabled={!draft.trim()}
          accessibilityRole="button"
          accessibilityLabel="Send"
          testID="chat-send"
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: draft.trim() ? colors.primary : colors.surfaceAlt,
          }}>
          <Icon name="arrow-up" size={20} color={draft.trim() ? colors.onPrimary : colors.textMuted} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
