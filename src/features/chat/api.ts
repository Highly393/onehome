import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { File, Paths } from 'expo-file-system';

import { getKeyState, keysReady, openFile, openRow, openRows, sealFields, sealFile } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { Json } from '@/lib/database.types';
import type { Conversation, Message } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export const MESSAGE_PAGE = 100;
export const MEDIA_BUCKET = 'chat-media';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface Attachment {
  kind: 'image' | 'audio';
  uri: string;
  mimeType: string;
  meta?: { width?: number; height?: number; durationMs?: number };
}
export interface SendInput {
  body?: string;
  replyTo?: string | null;
  attachment?: Attachment;
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic',
  'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/webm': 'webm',
};

/** Storage path for a new attachment: always inside the conversation's folder. */
export function attachmentPath(conversationId: string, mimeType: string, id: string): string {
  const ext = EXT[mimeType];
  if (!ext) throw new Error('That file type isn’t supported.');
  return `${conversationId}/${id}.${ext}`;
}

/** Encrypts the file on the phone and uploads only ciphertext. Returns the path and key version. */
async function uploadAttachment(conversationId: string, a: Attachment): Promise<{ path: string; version: number }> {
  // Read the picked or recorded file straight from disk; fetch(file://) is unreliable on Android.
  const plain = await new File(a.uri).bytes();
  if (plain.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('That file is too large to send (10 MB limit).');
  const sealed = sealFile(plain);
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const path = attachmentPath(conversationId, a.mimeType, id);
  const { error } = await supabase.storage
    .from(MEDIA_BUCKET)
    .upload(path, sealed.bytes, { contentType: 'application/octet-stream', upsert: false });
  if (error) throw error;
  return { path, version: sealed.version };
}

/**
 * Local file URI for an attachment. Encrypted attachments are downloaded,
 * decrypted on the phone and kept in the app's cache folder; older ones
 * (sent before encryption) use a short-lived signed URL.
 */
export function useAttachmentUrl(path: string | null, keyVersion?: number | null) {
  return useQuery({
    queryKey: ['attachment', path, keyVersion ?? null],
    enabled: !!path && !path.startsWith('local:'),
    staleTime: 50 * 60_000,
    queryFn: async () => {
      if (!keyVersion) {
        const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path!, 60 * 60);
        if (error) throw error;
        return data.signedUrl;
      }
      const file = new File(Paths.cache, `m-${path!.replace(/[^A-Za-z0-9.-]/g, '_')}`);
      // An empty file is left over from an earlier failed save: fetch it again.
      if (file.exists && file.size > 0) return file.uri;
      await keysReady();
      const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(path!);
      if (error) throw error;
      const plain = openFile(await blobBytes(data), keyVersion);
      file.create({ overwrite: true });
      // write() is async: the image must not load until the bytes are on disk.
      await file.write(plain);
      return file.uri;
    },
  });
}

/**
 * Bytes of a Blob. React Native's Blob has no arrayBuffer() (that call threw,
 * so every encrypted photo and voice note failed to open), so this falls
 * back to FileReader, which React Native does support.
 */
export function blobBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof (blob as { arrayBuffer?: unknown }).arrayBuffer === 'function') {
    return blob.arrayBuffer().then((b) => new Uint8Array(b));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Couldn’t read the download.'));
    reader.readAsArrayBuffer(blob);
  });
}

/** Key version an attachment was encrypted with (stored with its metadata), if any. */
export function attachmentKeyVersion(meta: unknown): number | null {
  const v = (meta as { e2ee?: unknown } | null)?.e2ee;
  return typeof v === 'number' ? v : null;
}

/** Read state for one of my messages: who else has read up to it. */
export function readBy(
  message: Pick<Message, 'created_at' | 'sender_id'>,
  members: { user_id: string; last_read_at: string | null }[],
): string[] {
  const at = new Date(message.created_at).getTime();
  return members
    .filter((m) => m.user_id !== message.sender_id && m.last_read_at && new Date(m.last_read_at).getTime() >= at)
    .map((m) => m.user_id);
}

/** Text shown for a message in previews and reply quotes. */
export function messagePreview(m: Pick<Message, 'body' | 'attachment_kind'>): string {
  if (m.attachment_kind === 'image') return m.body ? `📷 ${m.body}` : '📷 Photo';
  if (m.attachment_kind === 'audio') return '🎤 Voice message';
  return m.body ?? '';
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const MAX_MESSAGE_LENGTH = 4000;

export interface ConversationSummary extends Conversation {
  memberIds: string[];
  lastReadAt: string | null;
  lastMessage: Pick<Message, 'body' | 'sender_id' | 'created_at' | 'attachment_kind'> | null;
  unread: boolean;
}

/** Household chat plus the direct chats the user is part of (RLS filters the rest). */
export function useConversations(householdId: string, userId: string) {
  return useQuery({
    queryKey: ['conversations', householdId],
    queryFn: async () => {
      await keysReady(householdId);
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
                .select('body, sender_id, created_at, attachment_kind')
                .eq('conversation_id', id)
                .order('created_at', { ascending: false })
                .limit(1),
            );
            latest.set(id, m[0] ? openRow('messages', m[0], householdId) : null);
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
      unwrap(await supabase.from('conversations').select('*, conversation_members(user_id, last_read_at)').eq('id', id!).single()),
  });
}

/** Newest-first page of messages, which suits an inverted list. */
export function useMessages(conversationId: string) {
  return useQuery({
    queryKey: ['messages', conversationId],
    queryFn: async () => {
      await keysReady();
      return openRows(
        'messages',
        unwrap(
          await supabase
            .from('messages')
            .select('*')
            .eq('conversation_id', conversationId)
            .order('created_at', { ascending: false })
            .limit(MESSAGE_PAGE),
        ),
      );
    },
  });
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
      mutationFn: async (input: SendInput) => {
        if (!getKeyState().activeHousehold) throw new Error('No household selected');
        let attachment_path: string | null = null;
        let keyVersion: number | null = null;
        if (input.attachment) {
          ({ path: attachment_path, version: keyVersion } = await uploadAttachment(conversationId, input.attachment));
        }
        try {
          const row = unwrap(
            await supabase
              .from('messages')
              .insert(
                sealFields('messages', {
                  conversation_id: conversationId,
                  body: input.body?.trim() || null,
                  reply_to: input.replyTo ?? null,
                  attachment_path,
                  attachment_kind: input.attachment?.kind ?? null,
                  attachment_meta: (input.attachment ? { ...input.attachment.meta, e2ee: keyVersion } : null) as Json,
                }),
              )
              .select('*')
              .single(),
          );
          return openRow('messages', row);
        } catch (e) {
          // Don't leave an orphaned upload behind if the message failed.
          if (attachment_path) await supabase.storage.from(MEDIA_BUCKET).remove([attachment_path]);
          throw e;
        }
      },
      // Optimistic: show the message immediately, roll back on failure.
      onMutate: async (input: SendInput) => {
        await qc.cancelQueries({ queryKey: key });
        const previous = qc.getQueryData<Message[]>(key);
        const temp: Message = {
          id: `temp-${Date.now()}`,
          conversation_id: conversationId,
          sender_id: userId,
          body: input.body?.trim() || null,
          created_at: new Date().toISOString(),
          edited_at: null,
          reply_to: input.replyTo ?? null,
          attachment_path: input.attachment ? `local:${input.attachment.uri}` : null,
          attachment_kind: input.attachment?.kind ?? null,
          attachment_meta: (input.attachment?.meta ?? null) as Json,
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
      mutationFn: async (message: Pick<Message, 'id' | 'attachment_path'>) => {
        const id = message.id;
        if (message.attachment_path) {
          const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([message.attachment_path]);
          if (error) throw error;
        }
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

/**
 * Live updates for one open chat: new messages, read receipts, and a
 * "typing…" signal sent over Realtime broadcast (never stored).
 */
export function useChatChannel(conversationId: string, userId: string, onTyping: (userId: string) => void) {
  const qc = useQueryClient();
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastSent = useRef(0);
  const typingCb = useRef(onTyping);
  useEffect(() => {
    typingCb.current = onTyping;
  });

  useEffect(() => {
    const channel = supabase
      .channel(`chat:${conversationId}`, { config: { broadcast: { self: false } } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, () => {
        qc.invalidateQueries({ queryKey: ['messages', conversationId] });
        qc.invalidateQueries({ queryKey: ['conversations'] });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${conversationId}` }, () => {
        qc.invalidateQueries({ queryKey: ['conversations', 'one', conversationId] });
      })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const from = (payload as { userId?: string })?.userId;
        if (from && from !== userId) typingCb.current(from);
      })
      .subscribe();
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [conversationId, userId, qc]);

  /** Call on every keystroke; sends at most one signal every 2 seconds. */
  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastSent.current < 2000) return;
    lastSent.current = now;
    channelRef.current?.send({ type: 'broadcast', event: 'typing', payload: { userId } }).catch(() => undefined);
  }, [userId]);

  return { sendTyping };
}
