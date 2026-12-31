import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { keysReady, openRow, openRows, sealFields } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { Recurrence, Task, TaskPriority } from '@/lib/models';
import { supabase } from '@/lib/supabase';

export type TaskFilter = 'open' | 'mine' | 'done';

export function useTasks(householdId: string, filter: TaskFilter, userId: string) {
  return useQuery({
    queryKey: ['tasks', householdId, filter],
    queryFn: async () => {
      let q = supabase.from('tasks').select('*').eq('household_id', householdId);
      if (filter === 'done') q = q.eq('status', 'done').order('completed_at', { ascending: false }).limit(50);
      else {
        q = q.eq('status', 'open').order('due_at', { ascending: true, nullsFirst: false }).order('created_at');
        if (filter === 'mine') q = q.eq('assignee_id', userId);
      }
      await keysReady(householdId);
      return openRows('tasks', unwrap(await q));
    },
  });
}

export function useTask(id: string | null) {
  return useQuery({
    queryKey: ['tasks', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      await keysReady();
      return openRow('tasks', unwrap(await supabase.from('tasks').select('*').eq('id', id!).single()));
    },
  });
}

export function useEventTasks(eventId: string | null) {
  return useQuery({
    queryKey: ['tasks', 'event', eventId],
    enabled: !!eventId,
    queryFn: async () => {
      await keysReady();
      return openRows('tasks', unwrap(await supabase.from('tasks').select('*').eq('event_id', eventId!).order('created_at')));
    },
  });
}

export interface TaskInput {
  title: string;
  description: string | null;
  category: string | null;
  priority: TaskPriority;
  assignee_id: string | null;
  due_at: string | null;
  recurrence: Recurrence;
  event_id: string | null;
  /** Only parents and adults may set points; leave it out otherwise. */
  points?: number;
}

export function useTaskMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['tasks'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['activity'] });
    qc.invalidateQueries({ queryKey: ['rewards'] });
  };
  return {
    create: useMutation({
      mutationFn: async (input: TaskInput) =>
        unwrap(
          await supabase
            .from('tasks')
            .insert(sealFields('tasks', { ...input, household_id: householdId }))
            .select('id')
            .single(),
        ).id,
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: async ({ id, input }: { id: string; input: Partial<TaskInput> }) => {
        if (!Object.keys(input).length) return;
        unwrap(await supabase.from('tasks').update(sealFields('tasks', input, householdId)).eq('id', id).select('id').single());
      },
      onSuccess: done,
    }),
    toggle: useMutation({
      mutationFn: async (task: Pick<Task, 'id' | 'status'>) =>
        unwrap(
          await supabase
            .from('tasks')
            .update({ status: task.status === 'done' ? 'open' : 'done' })
            .eq('id', task.id)
            .select('id')
            .single(),
        ),
      // Optimistic: flip status in every cached task list immediately.
      onMutate: async (task) => {
        await qc.cancelQueries({ queryKey: ['tasks', householdId] });
        const snapshots = qc.getQueriesData<Task[]>({ queryKey: ['tasks', householdId] });
        for (const [key, data] of snapshots) {
          if (Array.isArray(data)) {
            qc.setQueryData<Task[]>(key, data.map((t) => (t.id === task.id ? { ...t, status: task.status === 'done' ? 'open' : 'done' } : t)));
          }
        }
        return { snapshots };
      },
      onError: (_e, _v, ctx) => ctx?.snapshots.forEach(([key, data]) => qc.setQueryData(key, data)),
      onSettled: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('tasks').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'Only the creator or an admin can delete this task.' };
      },
      onSuccess: done,
    }),
  };
}

export const priorityMeta: Record<TaskPriority, { label: string; color: string; rank: number }> = {
  urgent: { label: 'Urgent', color: '#FF3B30', rank: 0 },
  high: { label: 'High', color: '#FF9500', rank: 1 },
  normal: { label: 'Normal', color: '#8E8E93', rank: 2 },
  low: { label: 'Low', color: '#C7C7CC', rank: 3 },
};

export function isOverdue(task: Pick<Task, 'status' | 'due_at'>, now: Date = new Date()): boolean {
  return task.status === 'open' && !!task.due_at && new Date(task.due_at) < now;
}
