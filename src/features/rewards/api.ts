import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { keysReady, openRow, openRows, openValue, sealFields, sealValue } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { PointEntry, Reward, RewardClaim } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import type { Balance } from './points';

export type EntryWithTask = PointEntry & { task: { id: string; title: string } | null };

/** Claims carry a copy of the reward's ciphertext, so they open with its context. */
const openClaim = (c: RewardClaim): RewardClaim => ({ ...c, title: openValue('rewards.title', c.title, c.household_id) });

const openEntry = (e: EntryWithTask): EntryWithTask => {
  const opened = openRow('point_entries', e);
  return opened.task
    ? { ...opened, task: { ...opened.task, title: openValue('tasks.title', opened.task.title, e.household_id) } }
    : opened;
};

export function usePointBalances(householdId: string) {
  return useQuery({
    queryKey: ['rewards', householdId, 'balances'],
    queryFn: async (): Promise<Balance[]> => unwrap(await supabase.rpc('point_balances', { p_household: householdId })),
  });
}

export function useRewards(householdId: string) {
  return useQuery({
    queryKey: ['rewards', householdId, 'list'],
    queryFn: async () => {
      const rows = unwrap(
        await supabase.from('rewards').select('*').eq('household_id', householdId).is('archived_at', null).order('cost'),
      );
      await keysReady(householdId);
      return openRows('rewards', rows);
    },
  });
}

export function useReward(id: string | null) {
  return useQuery({
    queryKey: ['rewards', 'one', id],
    enabled: !!id,
    queryFn: async () => {
      await keysReady();
      return openRow('rewards', unwrap(await supabase.from('rewards').select('*').eq('id', id!).single()));
    },
  });
}

/** Chores finished by children that still need a parent's OK. */
export function useWaitingChores(householdId: string) {
  return useQuery({
    queryKey: ['rewards', householdId, 'waiting'],
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from('point_entries')
          .select('*, task:tasks(id, title)')
          .eq('household_id', householdId)
          .eq('approved', false)
          .order('created_at'),
      ) as EntryWithTask[];
      await keysReady(householdId);
      return rows.map(openEntry);
    },
  });
}

export function useClaims(householdId: string) {
  return useQuery({
    queryKey: ['rewards', householdId, 'claims'],
    queryFn: async () => {
      const rows = unwrap(
        await supabase.from('reward_claims').select('*').eq('household_id', householdId).order('created_at', { ascending: false }).limit(50),
      );
      await keysReady(householdId);
      return rows.map(openClaim);
    },
  });
}

/** One person's recent points: chores, bonuses and rewards. */
export function usePointHistory(householdId: string, userId: string) {
  return useQuery({
    queryKey: ['rewards', householdId, 'history', userId],
    queryFn: async () => {
      const rows = unwrap(
        await supabase
          .from('point_entries')
          .select('*, task:tasks(id, title)')
          .eq('household_id', householdId)
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(30),
      ) as EntryWithTask[];
      await keysReady(householdId);
      return rows.map(openEntry);
    },
  });
}

export interface RewardInput {
  title: string;
  cost: number;
}

export function useRewardMutations(householdId: string) {
  const qc = useQueryClient();
  // Returned, so the buttons stay busy until the list shows the decision.
  const done = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ['rewards'] }), qc.invalidateQueries({ queryKey: ['notifications'] })]);
  return {
    save: useMutation({
      mutationFn: async ({ id, input }: { id?: string; input: RewardInput }) => {
        const values = sealFields('rewards', { title: input.title, cost: input.cost }, householdId);
        if (id) unwrap(await supabase.from('rewards').update(values).eq('id', id).select('id').single());
        else unwrap(await supabase.from('rewards').insert({ ...values, household_id: householdId }).select('id').single());
      },
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        const rows = unwrap(await supabase.from('rewards').delete().eq('id', id).select('id'));
        if (rows.length === 0) throw { code: '42501', message: 'Only a parent or adult can remove rewards.' };
      },
      onSuccess: done,
    }),
    claim: useMutation({
      mutationFn: async (rewardId: string) => unwrap(await supabase.rpc('claim_reward', { p_reward: rewardId })),
      onSuccess: done,
    }),
    settle: useMutation({
      mutationFn: async ({ id, action }: { id: string; action: 'give' | 'decline' | 'cancel' }) => {
        unwrap(await supabase.rpc('settle_claim', { p_claim: id, p_action: action }));
      },
      onSettled: done,
    }),
    review: useMutation({
      mutationFn: async ({ id, approve }: { id: number; approve: boolean }) => {
        unwrap(await supabase.rpc('review_chore', { p_entry: id, p_approve: approve }));
      },
      onSettled: () => {
        done();
        qc.invalidateQueries({ queryKey: ['tasks'] });
        qc.invalidateQueries({ queryKey: ['dashboard'] });
      },
    }),
    give: useMutation({
      mutationFn: async ({ userId, amount, note }: { userId: string; amount: number; note: string | null }) => {
        unwrap(
          await supabase.rpc('give_points', {
            p_household: householdId,
            p_user: userId,
            p_amount: amount,
            p_note: note ? sealValue('point_entries.note', note, householdId) : undefined,
          }),
        );
      },
      onSuccess: done,
    }),
  };
}

export type { Reward, RewardClaim };
