import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getKeyState, keysReady, LOCKED, openRow, openRows, sealFields } from '@/lib/e2ee/keyring';
import { syncHousehold } from '@/lib/e2ee/keeper';
import { unwrap } from '@/lib/errors';
import type { AppNotification, Reminder, ReminderScope } from '@/lib/models';
import { optimistic, rollBack } from '@/lib/optimistic';
import { supabase } from '@/lib/supabase';

// ---------------------------------------------------------------- dashboard
export interface DashboardCounts {
  open_tasks: number;
  my_open_tasks: number;
  overdue_tasks: number;
  open_items: number;
  unread_notifications: number;
  unread_announcements: number;
}

export function useDashboardCounts(householdId: string) {
  return useQuery({
    queryKey: ['dashboard', householdId],
    queryFn: async () =>
      unwrap(await supabase.rpc('household_dashboard', { p_household: householdId })) as unknown as DashboardCounts,
  });
}

export function useActivity(householdId: string, limit = 8) {
  return useQuery({
    queryKey: ['activity', householdId, limit],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('activity')
          .select('*')
          .eq('household_id', householdId)
          .order('created_at', { ascending: false })
          .limit(limit),
      ),
  });
}

// ------------------------------------------------------------ announcements
export function useAnnouncements(householdId: string, userId: string, limit = 50) {
  return useQuery({
    queryKey: ['announcements', householdId, limit],
    queryFn: async () => {
      await keysReady(householdId);
      const rows = unwrap(
        await supabase
          .from('announcements')
          .select('*, announcement_reads(user_id)')
          .eq('household_id', householdId)
          .order('created_at', { ascending: false })
          .limit(limit),
      );
      return rows.map(({ announcement_reads, ...a }) => ({
        ...openRow('announcements', a),
        readCount: announcement_reads.length,
        isRead: announcement_reads.some((r) => r.user_id === userId),
      }));
    },
  });
}

export function useAnnouncement(id: string | null) {
  return useQuery({
    queryKey: ['announcements', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      await keysReady();
      return openRow('announcements', unwrap(await supabase.from('announcements').select('*').eq('id', id!).single()));
    },
  });
}

export function useAnnouncementMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['announcements'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['activity'] });
  };
  return {
    create: useMutation({
      mutationFn: async (v: { title: string; body: string; is_important: boolean }) =>
        unwrap(await supabase.from('announcements').insert(sealFields('announcements', { ...v, household_id: householdId })).select('id').single()).id,
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: async ({ id, ...v }: { id: string; title: string; body: string; is_important: boolean }) =>
        unwrap(await supabase.from('announcements').update(sealFields('announcements', v, householdId)).eq('id', id).select('id').single()),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('announcements').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'Only the author or an admin can delete this.' };
      },
      onSuccess: done,
    }),
    markRead: useMutation({
      mutationFn: async (ids: string[]) => {
        if (!ids.length) return;
        unwrap(
          await supabase
            .from('announcement_reads')
            .upsert(ids.map((announcement_id) => ({ announcement_id })), { ignoreDuplicates: true }),
        );
      },
      onSuccess: done,
    }),
  };
}

// ------------------------------------------------------------ notifications
export function useNotifications(householdId: string) {
  return useQuery({
    queryKey: ['notifications', householdId],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('notifications')
          .select('*')
          .eq('household_id', householdId)
          .order('created_at', { ascending: false })
          .limit(100),
      ),
  });
}

const markSeen = (rows: AppNotification[], id?: string) => {
  const now = new Date().toISOString();
  return rows.map((n) => (n.read_at || (id && n.id !== id) ? n : { ...n, read_at: now }));
};

export function useNotificationMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  return {
    markRead: useMutation({
      mutationFn: async (id: string) =>
        unwrap(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id)),
      onMutate: optimistic<string, AppNotification[]>(qc, ['notifications', householdId], (cached, id) => markSeen(cached, id)),
      onError: rollBack,
      onSettled: done,
    }),
    markAllRead: useMutation({
      mutationFn: async () =>
        unwrap(
          await supabase
            .from('notifications')
            .update({ read_at: new Date().toISOString() })
            .eq('household_id', householdId)
            .is('read_at', null),
        ),
      onMutate: optimistic<void, AppNotification[]>(qc, ['notifications', householdId], (cached) => markSeen(cached)),
      onError: rollBack,
      onSettled: done,
    }),
    clear: useMutation({
      mutationFn: async () =>
        unwrap(await supabase.from('notifications').delete().eq('household_id', householdId).not('read_at', 'is', null)),
      onSuccess: done,
    }),
  };
}

export function usePreferences(userId: string) {
  return useQuery({
    queryKey: ['preferences', userId],
    queryFn: async () => {
      const row = unwrap(await supabase.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle());
      return row ?? { user_id: userId, tasks: true, events: true, announcements: true, reminders: true, updated_at: '' };
    },
  });
}

export function usePreferencesMutation(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Record<'tasks' | 'events' | 'announcements' | 'reminders' | 'memories', boolean>>) =>
      unwrap(await supabase.from('notification_preferences').upsert({ user_id: userId, ...patch })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['preferences', userId] }),
  });
}

// ---------------------------------------------------------------- reminders
export function useReminders(householdId: string) {
  return useQuery({
    queryKey: ['reminders', householdId],
    queryFn: async () => {
      await keysReady(householdId);
      return openRows(
        'reminders',
        unwrap(await supabase.from('reminders').select('*').eq('household_id', householdId).order('is_done').order('remind_at')),
      );
    },
  });
}

/**
 * Reminders still to come in every household the person belongs to. Alerts are
 * set on the phone from these, so switching household never drops one.
 */
export function useUpcomingReminders(userId: string) {
  return useQuery({
    queryKey: ['reminders', 'upcoming', userId],
    queryFn: async () => {
      await keysReady();
      const rows = unwrap(
        await supabase.from('reminders').select('*').eq('is_done', false).gt('remind_at', new Date().toISOString()).order('remind_at').limit(60),
      );
      // Reminders from the person's other households need those keys too.
      for (const id of new Set(rows.map((r) => r.household_id))) {
        if (!getKeyState().households.has(id)) await syncHousehold(id).catch(() => undefined);
      }
      // An alert must never read "Locked" on the lock screen.
      return openRows('reminders', rows).map((r) => ({
        ...r,
        title: r.title === LOCKED ? 'Reminder' : r.title,
        notes: r.notes === LOCKED ? null : r.notes,
      }));
    },
  });
}

export interface ReminderInput {
  title: string;
  notes: string | null;
  remind_at: string;
  scope: ReminderScope;
  event_id?: string | null;
  task_id?: string | null;
}

export function useReminderMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['reminders'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  return {
    create: useMutation({
      mutationFn: async (v: ReminderInput) =>
        openRow('reminders', unwrap(await supabase.from('reminders').insert(sealFields('reminders', { ...v, household_id: householdId })).select('*').single())),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: async ({ id, input }: { id: string; input: Partial<ReminderInput> & { is_done?: boolean } }) =>
        openRow('reminders', unwrap(await supabase.from('reminders').update(sealFields('reminders', input, householdId)).eq('id', id).select('*').single())),
      onMutate: optimistic<{ id: string; input: Partial<ReminderInput> & { is_done?: boolean } }, Reminder[]>(qc, ['reminders', householdId], (cached, v) =>
        cached.map((r) => (r.id === v.id ? { ...r, ...v.input } : r)),
      ),
      onError: rollBack,
      onSettled: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('reminders').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'You can only delete reminders you created.' };
      },
      onSuccess: done,
    }),
  };
}
