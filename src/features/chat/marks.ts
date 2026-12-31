import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { keysReady, openRows, sealFields } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

import type { Mark } from './extras';

export const marksKey = (conversationId: string) => ['marks', conversationId];

/** The database doesn't have the table yet (the app can be updated before it). */
const missing = (error: { code?: string } | null) => error?.code === 'PGRST205' || error?.code === '42P01';

/** Reactions, poll votes and pins of one chat. `null` means this server has no room for them yet. */
export function useMarks(conversationId: string) {
  return useQuery({
    queryKey: marksKey(conversationId),
    refetchOnMount: 'always',
    queryFn: async (): Promise<Mark[] | null> => {
      await keysReady();
      const { data, error } = await supabase
        .from('message_marks')
        .select('message_id, user_id, kind, value, created_at')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (missing(error)) return null;
      return openRows('message_marks', unwrap({ data, error })!.reverse());
    },
  });
}

export interface SetMark {
  messageId: string;
  kind: 'reaction' | 'vote' | 'pin';
  /** Null takes the mark away. */
  value: string | null;
}

export function useSetMark(conversationId: string, userId: string, onChanged: () => void) {
  const qc = useQueryClient();
  const key = marksKey(conversationId);
  return useMutation({
    scope: { id: `marks:${conversationId}` },
    mutationFn: async ({ messageId, kind, value }: SetMark) => {
      let old = supabase.from('message_marks').delete().eq('message_id', messageId).eq('kind', kind);
      // A pin belongs to the chat; a reaction or vote to the person.
      if (kind !== 'pin') old = old.eq('user_id', userId);
      const { error } = await old;
      if (error) throw error;
      if (value === null) return;
      const added = await supabase
        .from('message_marks')
        .insert(sealFields('message_marks', { message_id: messageId, conversation_id: conversationId, user_id: userId, kind, value }));
      // Someone else pinned it in the same moment: it is pinned, which is what was asked.
      if (added.error && !(kind === 'pin' && added.error.code === '23505')) throw added.error;
    },
    // Show it under the finger straight away.
    onMutate: async ({ messageId, kind, value }) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<Mark[] | null>(key);
      qc.setQueryData<Mark[] | null>(key, (old) => {
        if (!old) return old;
        const rest = old.filter((m) => !(m.message_id === messageId && m.kind === kind && (kind === 'pin' || m.user_id === userId)));
        return value === null ? rest : [...rest, { message_id: messageId, user_id: userId, kind, value, created_at: new Date().toISOString() }];
      });
      return { before };
    },
    onError: (_e, _v, context) => qc.setQueryData(key, context?.before),
    onSuccess: onChanged,
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}
