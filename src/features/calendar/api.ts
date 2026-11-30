import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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
      return [...unwrap(single), ...unwrap(recurring)] as EventWithMembers[];
    },
  });
}

export function useEvent(id: string | null) {
  return useQuery({
    queryKey: ['events', 'one', id],
    enabled: !!id,
    queryFn: async () =>
      unwrap(await supabase.from('events').select(SELECT).eq('id', id!).single()) as EventWithMembers,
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
      mutationFn: async ({ memberIds, ...input }: EventInput) => {
        const row = unwrap(
          await supabase.from('events').insert({ ...input, household_id: householdId }).select('id').single(),
        );
        await syncMembers(householdId, row.id, memberIds, []);
        return row.id;
      },
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: async ({ id, existingMemberIds, input }: { id: string; existingMemberIds: string[]; input: EventInput }) => {
        const { memberIds, ...fields } = input;
        unwrap(await supabase.from('events').update(fields).eq('id', id).select('id').single());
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
  general: { label: 'General', color: '#10B981', icon: 'calendar' },
  birthday: { label: 'Birthday', color: '#EC4899', icon: 'gift' },
  appointment: { label: 'Appointment', color: '#0EA5E9', icon: 'medkit' },
  school: { label: 'School', color: '#F59E0B', icon: 'school' },
  work: { label: 'Work', color: '#6366F1', icon: 'briefcase' },
  social: { label: 'Social', color: '#8B5CF6', icon: 'people' },
  travel: { label: 'Travel', color: '#14B8A6', icon: 'airplane' },
  holiday: { label: 'Holiday', color: '#F43F5E', icon: 'sunny' },
};
