import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import { File, Paths } from 'expo-file-system';

import { getKeyState, keysReady, openFile, openJson, openRow, openRows, sealFields, sealFile, sealJson } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { Json } from '@/lib/database.types';
import type { Conversation, Message } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export const MESSAGE_PAGE = 100;
export const MEDIA_BUCKET = 'chat-media';
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export interface Attachment {
  kind: 'image' | 'audio' | 'file';
  uri: string;
  mimeType: string;
  /** For documents: the file's name and size. The name is encrypted before it leaves the phone. */
  meta?: { width?: number; height?: number; durationMs?: number; name?: string; size?: number };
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

/**
 * Documents people can share in chat, by MIME type. The picker filters to
 * these, and anything else is refused before it is read.
 */
export const DOCUMENT_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/msword': 'Word',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word',
  'application/vnd.ms-excel': 'Excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel',
  'application/vnd.ms-powerpoint': 'PowerPoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint',
  'application/vnd.oasis.opendocument.text': 'Document',
  'application/vnd.oasis.opendocument.spreadsheet': 'Spreadsheet',
  'application/vnd.oasis.opendocument.presentation': 'Presentation',
  'application/rtf': 'Document',
  'text/rtf': 'Document',
  'text/plain': 'Text',
  'text/csv': 'CSV',
};

const DOC_EXT: Record<string, string> = {
  pdf: 'application/pdf', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation', rtf: 'application/rtf', txt: 'text/plain', csv: 'text/csv',
};

/**
 * The supported MIME type for a picked document, or null. Some pickers report
 * a generic type, so the file's extension is used as a fallback.
 */
export function documentMimeType(name: string, reported?: string | null): string | null {
  if (reported && DOCUMENT_TYPES[reported]) return reported;
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return DOC_EXT[ext] ?? null;
}

/** A file name that is safe to show and to write to the cache folder. */
export function safeFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  if (!cleaned) return 'Document';
  if (cleaned.length <= 120) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 && cleaned.length - dot <= 8 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, 120 - ext.length) + ext;
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface DocumentInfo {
  name: string;
  mimeType: string;
  size: number | null;
  label: string;
}

/**
 * Name, type and size of a document message. The name and type are sealed
 * with the family key (the server only sees the size), so they are opened here.
 */
export function documentInfo(meta: unknown): DocumentInfo {
  const m = (meta ?? {}) as { doc?: unknown; name?: unknown; mimeType?: unknown; size?: unknown };
  let name: string | null = null;
  let mimeType: string | null = null;
  if (typeof m.doc === 'string') {
    const d = openJson<{ name?: unknown; mimeType?: unknown }>('messages.attachment_doc', m.doc);
    if (d && typeof d.name === 'string') name = d.name;
    if (d && typeof d.mimeType === 'string') mimeType = d.mimeType;
  } else if (typeof m.name === 'string') {
    // A message still being sent keeps its readable name on this phone only.
    name = m.name;
    mimeType = typeof m.mimeType === 'string' ? m.mimeType : null;
  }
  const type = mimeType ?? (name ? documentMimeType(name) : null) ?? 'application/octet-stream';
  return {
    name: safeFileName(name ?? 'Document'),
    mimeType: type,
    size: typeof m.size === 'number' ? m.size : null,
    label: DOCUMENT_TYPES[type] ?? 'File',
  };
}

/** Storage path for a new attachment: always inside the conversation's folder. */
export function attachmentPath(conversationId: string, mimeType: string, id: string, kind?: Attachment['kind']): string {
  // Documents get a neutral extension so the stored name doesn't reveal what they are.
  if (kind === 'file') {
    if (!DOCUMENT_TYPES[mimeType]) throw new Error('That file type isn’t supported.');
    return `${conversationId}/${id}.bin`;
  }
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
  const path = attachmentPath(conversationId, a.mimeType, id, a.kind);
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

/** Downloads an attachment and decrypts it on this device. */
export async function attachmentBytes(path: string, keyVersion: number | null): Promise<Uint8Array> {
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(path);
  if (error) throw error;
  const bytes = await blobBytes(data);
  if (!keyVersion) return bytes;
  await keysReady();
  return openFile(bytes, keyVersion);
}

/**
 * A decrypted copy of a document in the app's cache folder, named as it was
 * sent, ready to open or save. Downloaded only the first time.
 */
export async function documentFile(path: string, keyVersion: number | null, name: string): Promise<File> {
  const file = new File(Paths.cache, 'chat-docs', path.replace(/[^A-Za-z0-9.-]/g, '_'), safeFileName(name));
  if (file.exists && file.size > 0) return file;
  const bytes = await attachmentBytes(path, keyVersion);
  file.create({ intermediates: true, overwrite: true });
  await file.write(bytes);
  return file;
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
  if (m.attachment_kind === 'file') return m.body ? `📎 ${m.body}` : '📎 Document';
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

/**
 * What is stored next to an attachment. For documents the name and type are
 * sealed together; only the size (which the ciphertext shows anyway) is plain.
 */
export function attachmentMeta(a: Attachment, keyVersion: number | null): Record<string, unknown> {
  if (a.kind !== 'file') return { ...a.meta, e2ee: keyVersion };
  return {
    e2ee: keyVersion,
    size: a.meta?.size ?? null,
    doc: sealJson('messages.attachment_doc', { name: safeFileName(a.meta?.name ?? 'Document'), mimeType: a.mimeType }),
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
                  attachment_meta: (input.attachment ? attachmentMeta(input.attachment, keyVersion) : null) as Json,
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
          attachment_meta: (input.attachment
            ? input.attachment.kind === 'file'
              ? { ...input.attachment.meta, mimeType: input.attachment.mimeType }
              : input.attachment.meta ?? null
            : null) as Json,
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
