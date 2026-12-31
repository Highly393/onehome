import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import * as Crypto from 'expo-crypto';

import { keysReady, openRow, openRows, sealFields } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { EventCategory, EventRow, Recurrence } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export interface EventWithMembers extends EventRow {
  event_members: { user_id: string }[];
}

const SELECT = '*, event_members(user_id)';

/**
 * Loads events that can produce occurrences in [from, to]: one-off events
 * overlapping the range plus every recurring series that started before `to`.
 */
export function useEvents(householdId: string, from: Date, to: Date) {
  return useQuery({
    queryKey: ['events', householdId, from.toISOString(), to.toISOString()],
    queryFn: async (): Promise<EventWithMembers[]> => {
      await keysReady(householdId);
      const [single, recurring] = await Promise.all([
        supabase
          .from('events')
          .select(SELECT)
          .eq('household_id', householdId)
          .eq('recurrence', 'none')
          .lte('starts_at', to.toISOString())
          .gte('ends_at', from.toISOString())
          .order('starts_at'),
        supabase
          .from('events')
          .select(SELECT)
          .eq('household_id', householdId)
          .neq('recurrence', 'none')
          .lte('starts_at', to.toISOString()),
      ]);
      return openRows('events', [...unwrap(single), ...unwrap(recurring)] as EventWithMembers[]);
    },
  });
}

export function useEvent(id: string | null) {
  return useQuery({
    queryKey: ['events', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      await keysReady();
      return openRow('events', unwrap(await supabase.from('events').select(SELECT).eq('id', id!).single()) as EventWithMembers);
    },
  });
}

export interface EventInput {
  title: string;
  description: string | null;
  location: string | null;
  category: EventCategory;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  recurrence: Recurrence;
  recurrence_until: string | null;
  memberIds: string[];
}

async function syncMembers(householdId: string, eventId: string, memberIds: string[], existing: string[]) {
  const toAdd = memberIds.filter((id) => !existing.includes(id));
  const toRemove = existing.filter((id) => !memberIds.includes(id));
  if (toRemove.length) {
    unwrap(await supabase.from('event_members').delete().eq('event_id', eventId).in('user_id', toRemove));
  }
  if (toAdd.length) {
    // household_id is re-derived from the event server-side; the client value is never trusted.
    unwrap(
      await supabase
        .from('event_members')
        .insert(toAdd.map((user_id) => ({ event_id: eventId, user_id, household_id: householdId }))),
    );
  }
}

export function useEventMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['events'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['activity'] });
  };
  return {
    create: useMutation({
      /** Pass the same `id` when trying again, so a half-finished save is completed rather than repeated. */
      mutationFn: async ({ memberIds, id = Crypto.randomUUID(), ...input }: EventInput & { id?: string }) => {
        const { error } = await supabase.from('events').insert(sealFields('events', { ...input, id, household_id: householdId }));
        let existing: string[] = [];
        if (error?.code === '23505') {
          // An earlier try got this far. Bring it up to date and add whoever is missing.
          const row = unwrap(await supabase.from('events').update(sealFields('events', input, householdId)).eq('id', id).select('event_members(user_id)').single());
          existing = row.event_members.map((m) => m.user_id);
        } else if (error) throw error;
        await syncMembers(householdId, id, memberIds, existing);
        return id;
      },
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: async ({ id, existingMemberIds, input }: { id: string; existingMemberIds: string[]; input: Partial<EventInput> & { memberIds: string[] } }) => {
        const { memberIds, ...fields } = input;
        // Nothing but the people may have changed.
        if (Object.keys(fields).length) unwrap(await supabase.from('events').update(sealFields('events', fields, householdId)).eq('id', id).select('id').single());
        await syncMembers(householdId, id, memberIds, existingMemberIds);
      },
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('events').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'You can only delete events you created.' };
      },
      onSuccess: done,
    }),
  };
}

export const categoryMeta: Record<EventCategory, { label: string; color: string; icon: 'calendar' | 'gift' | 'medkit' | 'school' | 'briefcase' | 'people' | 'airplane' | 'sunny' }> = {
  general: { label: 'General', color: '#E8613C', icon: 'calendar' },
  birthday: { label: 'Birthday', color: '#FF2D55', icon: 'gift' },
  appointment: { label: 'Appointment', color: '#007AFF', icon: 'medkit' },
  school: { label: 'School', color: '#FF9500', icon: 'school' },
  work: { label: 'Work', color: '#5856D6', icon: 'briefcase' },
  social: { label: 'Social', color: '#AF52DE', icon: 'people' },
  travel: { label: 'Travel', color: '#30B0C7', icon: 'airplane' },
  holiday: { label: 'Holiday', color: '#34C759', icon: 'sunny' },
};
