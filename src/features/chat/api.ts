import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';

import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';

import { getKeyState, keysReady, openFile, openJson, openRow, openRows, sealFields, sealFile, sealJson } from '@/lib/e2ee/keyring';
import { toUserMessage, unwrap } from '@/lib/errors';
import { blobBytes, cachedFileUri, readPickedBytes, readPickedPhoto } from '@/lib/local-file';
import type { Json } from '@/lib/database.types';
import type { Conversation, Message } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { type ChatMessage, mergeFetched, nextCreatedAt, upsertMessage } from './cache';
import { parseLocation, parsePoll } from './extras';
import { marksKey } from './marks';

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

/** MIME type for a stored attachment, from its extension (the web needs it to show the file). */
function mediaMime(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase();
  return Object.keys(EXT).find((m) => EXT[m] === ext) ?? 'application/octet-stream';
}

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
    // Anything that isn't a document the app sends is handled as plain bytes, whatever it claims to be.
    mimeType: DOCUMENT_TYPES[type] ? type : 'application/octet-stream',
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

export { blobBytes };

/** Encrypts the file on the phone and uploads only ciphertext. Returns the path and key version. */
async function uploadAttachment(conversationId: string, a: Attachment): Promise<{ path: string; version: number }> {
  const bytes = await (a.kind === 'image' ? readPickedPhoto(a.uri) : readPickedBytes(a.uri));
  if (bytes.byteLength > MAX_ATTACHMENT_BYTES) throw new Error('That file is too large to send (10 MB limit).');
  const sealed = sealFile(bytes);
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
      return cachedFileUri([`m-${path!.replace(/[^A-Za-z0-9.-]/g, '_')}`], async () => {
        await keysReady();
        const { data, error } = await supabase.storage.from(MEDIA_BUCKET).download(path!);
        if (error) throw error;
        return openFile(await blobBytes(data), keyVersion);
      }, mediaMime(path!));
    },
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
  const poll = parsePoll(m.body);
  if (poll) return `📊 ${poll.question}`;
  if (parseLocation(m.body)) return '📍 Location';
  return m.body ?? '';
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const MAX_MESSAGE_LENGTH = 4000;

export interface ConversationSummary extends Conversation {
  memberIds: string[];
  members: { user_id: string; last_read_at: string | null }[];
  lastReadAt: string | null;
  lastMessage: Pick<Message, 'id' | 'body' | 'sender_id' | 'created_at' | 'attachment_kind'> | null;
  unread: boolean;
  unreadCount: number;
}

const listKey = (householdId: string) => ['conversations', 'list', householdId];
const messagesKey = (conversationId: string) => ['messages', conversationId];

/**
 * Household chat plus the direct chats the user is part of (RLS filters the
 * rest). The chats and the newest message of each come in one request; only
 * chats with something new need another, to count it.
 */
export function useConversations(householdId: string, userId: string) {
  return useQuery({
    queryKey: listKey(householdId),
    queryFn: async () => {
      await keysReady(householdId);
      const rows = unwrap(
        await supabase
          .from('conversations')
          .select('*, conversation_members(user_id, last_read_at), messages(id, body, sender_id, created_at, attachment_kind)')
          .eq('household_id', householdId)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .order('created_at', { referencedTable: 'messages', ascending: false })
          .limit(1, { referencedTable: 'messages' }),
      );
      return Promise.all(
        rows.map(async ({ conversation_members: members, messages, ...c }): Promise<ConversationSummary> => {
          const lastMessage = messages[0] ? await openRow('messages', messages[0]) : null;
          const lastReadAt = members.find((m) => m.user_id === userId)?.last_read_at ?? null;
          // My own newest message (a forward, say) doesn't mean I've read theirs.
          let unreadCount = 0;
          if (lastMessage && (!lastReadAt || new Date(lastMessage.created_at) > new Date(lastReadAt))) {
            let q = supabase.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', c.id).neq('sender_id', userId);
            if (lastReadAt) q = q.gt('created_at', lastReadAt);
            const { count } = await q;
            unreadCount = lastMessage.sender_id === userId ? (count ?? 0) : Math.max(1, count ?? 1);
          }
          const unread = unreadCount > 0;
          return { ...c, memberIds: members.map((m) => m.user_id), members, lastReadAt, lastMessage, unread, unreadCount };
        }),
      );
    },
  });
}

/**
 * Keeps every chat fresh wherever the person is in the app: new messages go
 * straight into the open chat, the chat list and the count on the Chats tab.
 * The database only sends each person the messages they are allowed to read.
 */
export function useChatRealtime(userId: string) {
  const qc = useQueryClient();

  useEffect(() => {
    const refreshList = () => qc.invalidateQueries({ queryKey: ['conversations'] });
    let joined = false;
    const channel = supabase
      .channel(`chats:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async ({ new: row }) => {
        const key = messagesKey((row as Message).conversation_id);
        refreshList();
        if (!qc.getQueryData(key)) return;
        const [message] = await openMessages([row as Message]);
        // Only if the chat is still on the phone: opening it later loads everything.
        qc.setQueryData<ChatMessage[]>(key, (old) => (old && message ? upsertMessage(old, message) : old));
      })
      // A message someone corrected.
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, async ({ new: row }) => {
        const key = messagesKey((row as Message).conversation_id);
        refreshList();
        if (!qc.getQueryData(key)) return;
        const [message] = await openMessages([row as Message]);
        qc.setQueryData<ChatMessage[]>(key, (old) => old?.map((m) => (message && m.id === message.id ? message : m)));
      })
      // Deletes carry only the id, so they can't be filtered; refresh the previews.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, refreshList)
      // Someone started a private chat with me, or I read a chat on another device.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${userId}` }, refreshList)
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        // Back after losing signal: fetch whatever was missed.
        if (joined) {
          refreshList();
          qc.invalidateQueries({ queryKey: ['messages'] });
        }
        joined = true;
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, qc]);
}

export function useConversation(id: string | null) {
  return useQuery({
    queryKey: ['conversations', 'one', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from('conversations').select('*, conversation_members(user_id, last_read_at)').eq('id', id!).single()),
  });
}

/** Opens messages: their text, and the names of their documents. */
export async function openMessages(rows: Message[]): Promise<Message[]> {
  return Promise.all(
    openRows('messages', rows).map(async (m) => {
      const meta = m.attachment_meta as { doc?: unknown } | null;
      if (typeof meta?.doc !== 'string') return m;
      const { doc, ...rest } = meta;
      const info = openJson<{ name?: string; mimeType?: string }>('messages.attachment_doc', doc as string);
      return { ...m, attachment_meta: { ...rest, ...info } as Json };
    }),
  );
}

/** Messages being sent right now, by id. */
const sending = new Set<string>();
/** False for a message that was still sending when the app was closed. */
export const isSending = (id: string) => sending.has(id);

/** The newest `count` messages before a moment, newest first. */
async function fetchMessages(conversationId: string, count: number, before?: string): Promise<Message[]> {
  await keysReady();
  const rows: Message[] = [];
  let cursor = before;
  while (rows.length < count) {
    // The server hands out at most 1,000 rows at a time.
    const size = Math.min(1000, count - rows.length);
    let q = supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(size);
    if (cursor) q = q.lt('created_at', cursor);
    const page = unwrap(await q);
    rows.push(...page);
    if (page.length < size) break;
    cursor = page[page.length - 1]!.created_at;
  }
  return openMessages(rows);
}

/** Newest-first messages, which suits an inverted list. Shows what is on the phone at once, then catches up. */
export function useMessages(conversationId: string) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: messagesKey(conversationId),
    refetchOnMount: 'always',
    queryFn: async () => {
      const before = (qc.getQueryData<ChatMessage[]>(messagesKey(conversationId)) ?? []).filter((m) => !m.local);
      // Someone who scrolled back keeps the messages they loaded.
      const rows = await fetchMessages(conversationId, Math.max(MESSAGE_PAGE, before.length));
      const cached = qc.getQueryData<ChatMessage[]>(messagesKey(conversationId)) ?? [];
      return mergeFetched(rows, cached, new Set(before.map((m) => m.id)), isSending);
    },
  });
}

/** Everything said in a chat (up to 2,000 messages), for searching and for what was shared. */
export function useChatHistory(conversationId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['history', conversationId],
    enabled,
    // Searching has to include what was said a moment ago.
    staleTime: 0,
    gcTime: 0,
    queryFn: () => fetchMessages(conversationId, 2000),
  });
}

/** Particular messages, for pins that are further up than what is loaded. */
export function useMessagesById(ids: string[]) {
  return useQuery({
    queryKey: ['history', 'byId', ...ids],
    enabled: ids.length > 0,
    gcTime: 0,
    queryFn: async () => {
      await keysReady();
      return openMessages(unwrap(await supabase.from('messages').select('*').in('id', ids)));
    },
  });
}

/** Loads the page before the oldest message on screen. Resolves to false once the start of the chat is reached. */
export function useOlderMessages(conversationId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const key = messagesKey(conversationId);
      const oldest = [...(qc.getQueryData<ChatMessage[]>(key) ?? [])].reverse().find((m) => !m.local);
      if (!oldest) return false;
      const older = await fetchMessages(conversationId, MESSAGE_PAGE, oldest.created_at);
      qc.setQueryData<ChatMessage[]>(key, (old) => {
        const have = new Set((old ?? []).map((m) => m.id));
        return [...(old ?? []), ...older.filter((m) => !have.has(m.id))];
      });
      return older.length === MESSAGE_PAGE;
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

/** A message with the id it had on the phone. `id` is set when trying again. */
export interface OutgoingMessage extends SendInput {
  id: string;
}

export function outgoing(input: SendInput): OutgoingMessage {
  return { ...input, id: Crypto.randomUUID() };
}

async function insertMessage(conversationId: string, input: OutgoingMessage): Promise<Message> {
  if (!getKeyState().activeHousehold) throw new Error('No household selected');
  const uploaded = input.attachment ? await uploadAttachment(conversationId, input.attachment) : null;
  const attachment_path = uploaded?.path ?? null;
  const discard = async () => {
    if (attachment_path) await supabase.storage.from(MEDIA_BUCKET).remove([attachment_path]);
  };
  const { data, error } = await supabase
    .from('messages')
    .insert(sealFields('messages', {
      id: input.id,
      conversation_id: conversationId,
      body: input.body?.trim() || null,
      reply_to: input.replyTo ?? null,
      attachment_path,
      attachment_kind: input.attachment?.kind ?? null,
      attachment_meta: (input.attachment ? attachmentMeta(input.attachment, uploaded!.version) : null) as Json,
    }))
    .select('*')
    .single();
  if (!error) return (await openMessages([data]))[0]!;
  if (error.code === '23505') {
    // An earlier try did arrive and only its answer got lost. Use that one.
    await discard();
    return (await openMessages([unwrap(await supabase.from('messages').select('*').eq('id', input.id).single())]))[0]!;
  }
  // Refused by the server: don't leave the upload behind. Without an answer
  // (no signal) the message may have arrived, so its photo has to stay.
  if (error.code) await discard();
  throw error;
}

/** Sends text into another chat, for forwarding. */
export async function sendTo(conversationId: string, body: string): Promise<void> {
  await insertMessage(conversationId, outgoing({ body }));
}

export function useMessageMutations(conversationId: string, userId: string, onRemoved?: () => void) {
  const qc = useQueryClient();
  const key = messagesKey(conversationId);
  return {
    send: useMutation({
      // One at a time, so messages arrive in the order they were written.
      scope: { id: `send:${conversationId}` },
      mutationFn: (input: OutgoingMessage) => insertMessage(conversationId, input),
      // Show the message immediately. If it can't be sent it stays, with a way to try again.
      onMutate: ({ id, ...input }: OutgoingMessage) => {
        sending.add(id);
        const a = input.attachment;
        qc.setQueryData<ChatMessage[]>(key, (old) =>
          upsertMessage(old, {
            id,
            conversation_id: conversationId,
            sender_id: userId,
            body: input.body?.trim() || null,
            created_at: nextCreatedAt(old?.filter((m) => m.id !== id)),
            edited_at: null,
            reply_to: input.replyTo ?? null,
            attachment_path: a ? `local:${a.uri}` : null,
            attachment_kind: a?.kind ?? null,
            attachment_meta: (a ? (a.kind === 'file' ? { ...a.meta, mimeType: a.mimeType } : (a.meta ?? null)) : null) as Json,
            local: { state: 'sending', input },
          }),
        );
      },
      onSuccess: (row, input) => {
        sending.delete(input.id);
        // Keep showing the copy on the phone rather than downloading it back.
        if (row.attachment_path && input.attachment) qc.setQueryData(['attachment', row.attachment_path, null], input.attachment.uri);
        qc.setQueryData<ChatMessage[]>(key, (old) => upsertMessage(old, row));
        qc.invalidateQueries({ queryKey: ['conversations'] });
      },
      onError: (e, input) => {
        sending.delete(input.id);
        qc.setQueryData<ChatMessage[]>(key, (old) =>
          old?.map((m) => (m.id === input.id && m.local ? { ...m, local: { ...m.local, state: 'failed', error: toUserMessage(e) } } : m)),
        );
      },
    }),
    edit: useMutation({
      mutationFn: async ({ id, body }: { id: string; body: string }) => {
        const rows = unwrap(
          await supabase
            .from('messages')
            .update(sealFields('messages', { body: body.trim(), edited_at: new Date().toISOString() }))
            .eq('id', id)
            .select('*'),
        );
        if (!rows.length) throw new Error('You can only edit your own messages');
        return (await openMessages(rows))[0]!;
      },
      onSuccess: (row) => {
        qc.setQueryData<ChatMessage[]>(key, (old) => old?.map((m) => (m.id === row.id ? row : m)));
        qc.invalidateQueries({ queryKey: ['conversations'] });
        // Tells the others to read the chat again.
        onRemoved?.();
      },
    }),
    /** Throws away a message that never left this phone. */
    discard: (id: string) => qc.setQueryData<ChatMessage[]>(key, (old) => old?.filter((m) => m.id !== id)),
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
      onSuccess: (_d, message) => {
        qc.setQueryData<ChatMessage[]>(key, (old) => old?.filter((m) => m.id !== message.id));
        onRemoved?.();
      },
      onSettled: () => {
        qc.invalidateQueries({ queryKey: key });
        qc.invalidateQueries({ queryKey: ['conversations'] });
        // A deleted pinned message leaves the older pin showing.
        qc.invalidateQueries({ queryKey: ['marks', conversationId] });
      },
    }),
    markRead: useMutation({
      mutationFn: async () => {
        unwrap(await supabase.rpc('mark_conversation_read', { p_conversation: conversationId }));
      },
      // The count on the tab goes the moment the chat opens.
      onMutate: () => {
        qc.setQueriesData<ConversationSummary[]>({ queryKey: ['conversations', 'list'] }, (old) =>
          old?.map((c) => (c.id === conversationId ? { ...c, unread: false, unreadCount: 0 } : c)),
        );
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
 * Live signals for one open chat: read receipts, deleted messages, and a
 * "typing…" signal sent over Realtime broadcast (never stored). New messages
 * arrive through useChatRealtime.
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
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversation_members', filter: `conversation_id=eq.${conversationId}` }, () => {
        qc.invalidateQueries({ queryKey: ['conversations', 'one', conversationId] });
      })
      // A reaction, vote or pin changed; read them again.
      .on('broadcast', { event: 'marks' }, () => {
        qc.invalidateQueries({ queryKey: marksKey(conversationId) });
      })
      // Says only that something went; the messages are then read again from the server.
      .on('broadcast', { event: 'removed' }, () => {
        qc.invalidateQueries({ queryKey: messagesKey(conversationId) });
        qc.invalidateQueries({ queryKey: ['conversations'] });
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

  const sendRemoved = useCallback(() => {
    channelRef.current?.send({ type: 'broadcast', event: 'removed', payload: {} }).catch(() => undefined);
  }, []);

  const sendMarks = useCallback(() => {
    channelRef.current?.send({ type: 'broadcast', event: 'marks', payload: {} }).catch(() => undefined);
  }, []);

  return { sendTyping, sendRemoved, sendMarks };
}
