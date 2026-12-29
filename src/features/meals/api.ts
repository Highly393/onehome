import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { openJson, openRows } from '@/lib/old-encryption';
import { unwrap } from '@/lib/errors';
import type { FoodProfile, MealPlanRow } from '@/lib/models';
import { optimistic, rollBack } from '@/lib/optimistic';
import { supabase } from '@/lib/supabase';

import { combineRules, EMPTY_RULES, rulesFromProfile, shoppingFor, type FoodRules, type PlanEntry } from './planner';
import type { Slot } from './recipes';
import { type MealOption, type VoteValue, withVote } from './votes';

export type FoodProfileInput = Pick<FoodProfile, 'cuisines' | 'diet' | 'halal' | 'allergies' | 'health' | 'weight_kg' | 'goal'>;

const profileFrom = (p: Partial<FoodProfileInput>): FoodProfileInput => ({
  cuisines: p.cuisines ?? [],
  diet: p.diet ?? 'any',
  halal: p.halal ?? false,
  allergies: p.allergies ?? [],
  health: p.health ?? [],
  weight_kg: p.weight_kg ?? null,
  goal: p.goal ?? null,
});

async function myHouseholds(userId: string) {
  return unwrap(await supabase.from('household_members').select('household_id, role').eq('user_id', userId));
}

/** Save the profile (only its owner can read the row) and share anonymous rules with each family. */
async function saveProfile(userId: string, input: FoodProfileInput) {
  const memberships = await myHouseholds(userId);
  // Data minimisation: no weight for children and teens.
  const minor = memberships.some((m) => m.role === 'teen' || m.role === 'child');
  const profile = { ...input, weight_kg: minor ? null : input.weight_kg };
  unwrap(
    await supabase
      .from('food_profiles')
      .upsert({ user_id: userId, ...profile, sealed: null })
      .select('user_id')
      .single(),
  );
  for (const m of memberships) {
    unwrap(
      await supabase.rpc('set_food_rules', {
        p_household: m.household_id,
        p_sealed: JSON.stringify(rulesFromProfile(profile)),
      }),
    );
  }
}

/** Your own food profile. The database only ever shows it to you. */
export function useFoodProfile(userId: string) {
  return useQuery({
    queryKey: ['food-profile', userId],
    queryFn: async (): Promise<FoodProfileInput | null> => {
      const row = (await supabase.from('food_profiles').select('*').eq('user_id', userId).maybeSingle()).data;
      if (!row) return null;
      if (!row.sealed) return profileFrom(row);
      // Saved while profiles were encrypted. If this phone can't open it, it needs filling in again.
      const old = await openJson<FoodProfileInput>('food_profiles.sealed', row.sealed);
      return old && profileFrom(old);
    },
  });
}

export function useSaveFoodProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: FoodProfileInput) => saveProfile(userId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['food-profile', userId] });
      qc.invalidateQueries({ queryKey: ['food-rules'] });
    },
  });
}

export function useDeleteFoodProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      for (const m of await myHouseholds(userId)) {
        unwrap(await supabase.rpc('set_food_rules', { p_household: m.household_id, p_sealed: null as unknown as string }));
      }
      return unwrap(await supabase.from('food_profiles').delete().eq('user_id', userId).select('user_id'));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['food-profile', userId] });
      qc.invalidateQueries({ queryKey: ['food-rules'] });
    },
  });
}

/** The household's combined, anonymous needs. */
export function useFoodRules(householdId: string) {
  return useQuery({
    queryKey: ['food-rules', householdId],
    queryFn: async (): Promise<FoodRules> => {
      const [shares, members] = await Promise.all([
        supabase.from('food_rule_shares').select('sealed').eq('household_id', householdId),
        supabase.from('household_members').select('user_id', { count: 'exact', head: true }).eq('household_id', householdId),
      ]);
      const all = await Promise.all(
        unwrap(shares).map((r) => openJson<Omit<FoodRules, 'members' | 'profiles'>>('food_rule_shares.sealed', r.sealed)),
      );
      const opened = all.filter((r) => r !== null);
      return { ...EMPTY_RULES, ...combineRules(opened, members.count ?? 0), unreadable: all.length - opened.length };
    },
  });
}

export function useMealPlan(householdId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['meal-plan', householdId, from, to],
    queryFn: async () => {
      return openRows(
        'meal_plans',
        unwrap(
          await supabase.from('meal_plans').select('*').eq('household_id', householdId).gte('day', from).lte('day', to).order('day'),
        ) as MealPlanRow[],
      );
    },
  });
}

export function useMealMutations(householdId: string) {
  const qc = useQueryClient();
  const done = () => {
    qc.invalidateQueries({ queryKey: ['meal-plan', householdId] });
    qc.invalidateQueries({ queryKey: ['meal-today', householdId] });
  };
  return {
    saveMany: useMutation({
      mutationFn: async ({ entries, servings }: { entries: PlanEntry[]; servings: number }) =>
        unwrap(
          await supabase
            .from('meal_plans')
            .upsert(
              entries.map((e) => ({ household_id: householdId, day: e.day, slot: e.slot, recipe_id: e.recipeId, locked: !!e.locked, servings })),
              { onConflict: 'household_id,day,slot' },
            )
            .select('id'),
        ),
      onSuccess: done,
    }),
    setLocked: useMutation({
      mutationFn: async ({ id, locked }: { id: string; locked: boolean }) =>
        unwrap(await supabase.from('meal_plans').update({ locked }).eq('id', id).select('id').single()),
      onSuccess: done,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => unwrap(await supabase.from('meal_plans').delete().eq('id', id).select('id')),
      onSuccess: done,
    }),
    addToList: useMutation({
      mutationFn: async ({ listId, recipeIds }: { listId: string; recipeIds: string[] }) => {
        const lines = shoppingFor(recipeIds.map((recipeId) => ({ recipeId })));
        unwrap(
          await supabase
            .from('shopping_items')
            .insert(
              lines.map((l) => ({
                list_id: listId,
                household_id: householdId,
                name: l.name,
                quantity: l.quantity.slice(0, 30),
                category: l.category,
                note: l.note.slice(0, 200),
              })),
            )
            .select('id'),
        );
        return lines.length;
      },
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['items'] });
        qc.invalidateQueries({ queryKey: ['lists'] });
        qc.invalidateQueries({ queryKey: ['dashboard'] });
      },
    }),
  };
}

/** Today's planned meals, for the Home screen. */
export function useMealsToday(householdId: string, day: string) {
  return useQuery({
    queryKey: ['meal-today', householdId, day],
    queryFn: async () => {
      return openRows(
        'meal_plans',
        unwrap(await supabase.from('meal_plans').select('*').eq('household_id', householdId).eq('day', day)) as MealPlanRow[],
      );
    },
  });
}

export const slotLabels: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

// ---------------------------------------------------------------------------
// Family vote
// ---------------------------------------------------------------------------

export type SettleResult = 'agreed' | 'picked' | 'open';

/** Every open idea and vote for the meals between `from` and `to`. */
export function useMealVotes(householdId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['meal-votes', householdId, from, to],
    queryFn: async (): Promise<MealOption[]> => {
      const rows = unwrap(
        await supabase
          .from('meal_options')
          .select('id, day, slot, recipe_id, suggested_by, created_at, meal_votes(user_id, vote)')
          .eq('household_id', householdId)
          .gte('day', from)
          .lte('day', to)
          .order('created_at'),
      );
      const opened = await openRows('meal_plans', rows);
      return opened.map((r) => ({
        id: r.id,
        day: r.day,
        slot: r.slot as Slot,
        recipeId: r.recipe_id,
        suggestedBy: r.suggested_by,
        createdAt: r.created_at,
        votes: (r.meal_votes ?? []).map((v) => ({ userId: v.user_id, vote: (v.vote === 1 ? 1 : -1) as VoteValue })),
      }));
    },
  });
}

export function useMealVoteMutations(householdId: string, userId: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['meal-votes', householdId] });
  const settled = (result: SettleResult) => {
    done();
    if (result !== 'open') {
      qc.invalidateQueries({ queryKey: ['meal-plan', householdId] });
      qc.invalidateQueries({ queryKey: ['meal-today', householdId] });
    }
  };

  const settle = async (optionId: string, pick = false) =>
    unwrap(await supabase.rpc('settle_meal_vote', { p_option: optionId, p_pick: pick })) as SettleResult;

  const castVote = async (optionId: string, value: VoteValue | null): Promise<SettleResult> => {
    if (value === null) {
      unwrap(await supabase.from('meal_votes').delete().eq('option_id', optionId).eq('user_id', userId).select('option_id'));
      return 'open';
    }
    unwrap(
      await supabase
        .from('meal_votes')
        .upsert({ option_id: optionId, household_id: householdId, user_id: userId, vote: value }, { onConflict: 'option_id,user_id' })
        .select('option_id'),
    );
    // The server counts the votes and only settles on a real majority.
    return value === 1 ? settle(optionId) : 'open';
  };

  return {
    /** Add ideas for one meal. With `vote`, you also vote yes for them. */
    suggest: useMutation({
      mutationFn: async ({ day, slot, recipeIds, vote }: { day: string; slot: Slot; recipeIds: string[]; vote?: boolean }) => {
        const rows = unwrap(
          await supabase
            .from('meal_options')
            .insert(recipeIds.map((id) => ({ household_id: householdId, day, slot, recipe_id: id })))
            .select('id'),
        );
        let result: SettleResult = 'open';
        if (vote) for (const r of rows) result = await castVote(r.id, 1);
        return result;
      },
      onSuccess: settled,
    }),
    /** Yes, no, or take your vote back (null). */
    vote: useMutation({
      mutationFn: ({ optionId, value }: { optionId: string; value: VoteValue | null }) => castVote(optionId, value),
      // Your vote counts on screen straight away. Whether it settles the meal is still the server's call.
      onMutate: optimistic<{ optionId: string; value: VoteValue | null }, MealOption[]>(qc, ['meal-votes', householdId], (cached, v) =>
        withVote(cached, v.optionId, userId, v.value),
      ),
      onError: (error, input, context) => {
        rollBack(error, input, context);
        done();
      },
      onSuccess: settled,
    }),
    /** A parent picks an idea when the family can't agree. */
    pick: useMutation({
      mutationFn: (optionId: string) => settle(optionId, true),
      onSuccess: settled,
    }),
    remove: useMutation({
      mutationFn: async (optionId: string) => unwrap(await supabase.from('meal_options').delete().eq('id', optionId).select('id')),
      onSuccess: done,
    }),
  };
}
