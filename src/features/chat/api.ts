import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { unwrap } from '@/lib/errors';
import type { Conversation, Message } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export const MESSAGE_PAGE = 100;
export const MAX_MESSAGE_LENGTH = 4000;

export interface ConversationSummary extends Conversation {
  memberIds: string[];
  lastReadAt: string | null;
  lastMessage: Pick<Message, 'body' | 'sender_id' | 'created_at'> | null;
  unread: boolean;
}

/** Household chat plus the direct chats the user is part of (RLS filters the rest). */
export function useConversations(householdId: string, userId: string) {
  return useQuery({
    queryKey: ['conversations', householdId],
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from('conversations')
          .select('*, conversation_members(user_id, last_read_at)')
          .eq('household_id', householdId)
          .order('last_message_at', { ascending: false, nullsFirst: false }),
      );
      const ids = rows.map((r) => r.id);
      const latest = new Map<string, ConversationSummary['lastMessage']>();
      if (ids.length) {
        // One small query per conversation keeps this simple; households have few chats.
        await Promise.all(
          ids.map(async (id) => {
            const m = unwrap(
              await supabase
                .from('messages')
                .select('body, sender_id, created_at')
                .eq('conversation_id', id)
                .order('created_at', { ascending: false })
                .limit(1),
            );
            latest.set(id, m[0] ?? null);
          }),
        );
      }
      return rows.map(({ conversation_members, ...c }): ConversationSummary => {
        const me = conversation_members.find((m) => m.user_id === userId);
        const lastMessage = latest.get(c.id) ?? null;
        const lastReadAt = me?.last_read_at ?? null;
        return {
          ...c,
          memberIds: conversation_members.map((m) => m.user_id),
          lastReadAt,
          lastMessage,
          unread:
            !!lastMessage &&
            lastMessage.sender_id !== userId &&
            (!lastReadAt || new Date(lastMessage.created_at) > new Date(lastReadAt)),
        };
      });
    },
  });
}

export function useConversation(id: string | null) {
  return useQuery({
    queryKey: ['conversations', 'one', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from('conversations').select('*, conversation_members(user_id)').eq('id', id!).single()),
  });
}

/** Newest-first page of messages, which suits an inverted list. */
export function useMessages(conversationId: string) {
  return useQuery({
    queryKey: ['messages', conversationId],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('messages')
          .select('*')
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: false })
          .limit(MESSAGE_PAGE),
      ),
  });
}

/** Live updates for one open conversation. RLS applies to realtime delivery. */
export function useMessagesRealtime(conversationId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const channel = supabase
      .channel(`messages:${conversationId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` },
        () => {
          qc.invalidateQueries({ queryKey: ['messages', conversationId] });
          qc.invalidateQueries({ queryKey: ['conversations'] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, qc]);
}

export function useChatMutations(householdId: string) {
  const qc = useQueryClient();
  return {
    openHousehold: useMutation({
      mutationFn: async () =>
        unwrap(await supabase.rpc('household_conversation', { p_household: householdId })) as string,
      onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
    }),
    openDirect: useMutation({
      mutationFn: async (otherUserId: string) =>
        unwrap(
          await supabase.rpc('start_direct_conversation', { p_household: householdId, p_other: otherUserId }),
        ) as string,
      onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
    }),
  };
}

export function useMessageMutations(conversationId: string, userId: string) {
  const qc = useQueryClient();
  const key = ['messages', conversationId];
  return {
    send: useMutation({
      mutationFn: async (body: string) =>
        unwrap(
          await supabase.from('messages').insert({ conversation_id: conversationId, body }).select('*').single(),
        ),
      // Optimistic: show the message immediately, roll back on failure.
      onMutate: async (body: string) => {
        await qc.cancelQueries({ queryKey: key });
        const previous = qc.getQueryData<Message[]>(key);
        const temp: Message = {
          id: `temp-${Date.now()}`,
          conversation_id: conversationId,
          sender_id: userId,
          body,
          created_at: new Date().toISOString(),
          edited_at: null,
        };
        qc.setQueryData<Message[]>(key, (old) => [temp, ...(old ?? [])]);
        return { previous };
      },
      onError: (_e, _v, ctx) => {
        if (ctx?.previous) qc.setQueryData(key, ctx.previous);
      },
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key });
        qc.invalidateQueries({ queryKey: ['conversations'] });
      },
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('messages').delete().eq('id', id).select('id'));
        if (!rows.length) throw new Error('You can only delete your own messages');
      },
      onSettled: () => qc.invalidateQueries({ queryKey: key }),
    }),
    markRead: useMutation({
      mutationFn: async () => {
        unwrap(await supabase.rpc('mark_conversation_read', { p_conversation: conversationId }));
      },
      onSuccess: () => qc.invalidateQueries({ queryKey: ['conversations'] }),
    }),
  };
}

/** Groups consecutive messages from the same sender within 5 minutes. */
export function isGroupedWithNext(messages: Pick<Message, 'sender_id' | 'created_at'>[], index: number): boolean {
  // `messages` is newest first, so the visually "previous" bubble is index + 1.
  const cur = messages[index];
  const older = messages[index + 1];
  if (!cur || !older) return false;
  return (
    cur.sender_id === older.sender_id &&
    new Date(cur.created_at).getTime() - new Date(older.created_at).getTime() < 5 * 60_000
  );
}
