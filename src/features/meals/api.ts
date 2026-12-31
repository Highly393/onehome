import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getKeyState, keysReady, openJson, openPersonal, openRows, openValue, sealFields, sealJson, sealPersonal, sealValue } from '@/lib/e2ee/keyring';
import { isSealed } from '@/lib/e2ee/crypto';
import { syncHousehold } from '@/lib/e2ee/keeper';
import { unwrap } from '@/lib/errors';
import type { FoodProfile, MealPlanRow } from '@/lib/models';
import { optimistic, rollBack } from '@/lib/optimistic';
import { supabase } from '@/lib/supabase';

import { combineRules, EMPTY_RULES, rulesFromProfile, shoppingFor, type FoodRules, type PlanEntry } from './planner';
import type { Slot } from './recipes';
import { type MealOption, type VoteValue, withVote } from './votes';

export type FoodProfileInput = Pick<FoodProfile, 'cuisines' | 'diet' | 'halal' | 'allergies' | 'health' | 'weight_kg' | 'goal'>;

const PROFILE_CTX = 'food_profiles.sealed';
const RULES_CTX = 'food_rule_shares.sealed';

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

/** Seal the profile with my personal key and share anonymous rules with each family. */
async function saveProfile(userId: string, input: FoodProfileInput) {
  const memberships = await myHouseholds(userId);
  // Data minimisation: no weight for children and teens.
  const minor = memberships.some((m) => m.role === 'teen' || m.role === 'child');
  const profile = { ...input, weight_kg: minor ? null : input.weight_kg };
  unwrap(
    await supabase
      .from('food_profiles')
      .upsert({ user_id: userId, sealed: sealPersonal(PROFILE_CTX, profile) })
      .select('user_id')
      .single(),
  );
  for (const m of memberships) {
    // Only the open household's key is loaded to begin with.
    if (!getKeyState().households.has(m.household_id)) await syncHousehold(m.household_id).catch(() => undefined);
    if (!getKeyState().households.has(m.household_id)) continue;
    unwrap(
      await supabase.rpc('set_food_rules', {
        p_household: m.household_id,
        p_sealed: sealJson(RULES_CTX, rulesFromProfile(profile), m.household_id),
      }),
    );
  }
}

/**
 * Shares my rules with a household again: after joining or rejoining it, and
 * after its key changes, so every phone there can still read them.
 */
export async function reshareFoodRules(userId: string, householdId: string) {
  const row = (await supabase.from('food_profiles').select('sealed').eq('user_id', userId).maybeSingle()).data;
  const profile = row?.sealed ? openPersonal<FoodProfileInput>(PROFILE_CTX, row.sealed) : null;
  if (!profile) return;
  unwrap(
    await supabase.rpc('set_food_rules', {
      p_household: householdId,
      p_sealed: sealJson(RULES_CTX, rulesFromProfile(profileFrom(profile)), householdId),
    }),
  );
}

/** Your own food profile. Sealed with your personal key: only your phones can read it. */
export function useFoodProfile(userId: string) {
  return useQuery({
    queryKey: ['food-profile', userId],
    queryFn: async (): Promise<FoodProfileInput | null> => {
      await keysReady();
      const row = (await supabase.from('food_profiles').select('*').eq('user_id', userId).maybeSingle()).data;
      if (!row) return null;
      if (row.sealed) return profileFrom(openPersonal<FoodProfileInput>(PROFILE_CTX, row.sealed) ?? {});
      // Saved before encryption: lock it now.
      const legacy = profileFrom(row);
      if (getKeyState().self) await saveProfile(userId, legacy).catch(() => undefined);
      return legacy;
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

type Share = Omit<FoodRules, 'members' | 'profiles' | 'unreadable'>;

function openShare(value: string, householdId: string): Share | null {
  if (isSealed(value)) return openJson<Share>(RULES_CTX, value, householdId);
  // Saved while the app briefly had no family key.
  try {
    return JSON.parse(value) as Share;
  } catch {
    return null;
  }
}

/** The household's combined, anonymous needs, decrypted on the phone. */
export function useFoodRules(householdId: string) {
  return useQuery({
    queryKey: ['food-rules', householdId],
    queryFn: async (): Promise<FoodRules> => {
      await keysReady(householdId);
      const [shares, members] = await Promise.all([
        supabase.from('food_rule_shares').select('sealed').eq('household_id', householdId),
        supabase.from('household_members').select('user_id', { count: 'exact', head: true }).eq('household_id', householdId),
      ]);
      const rows = unwrap(shares).filter((r) => !!r.sealed);
      const opened = rows.map((r) => openShare(r.sealed, householdId)).filter((r): r is Share => !!r);
      return { ...EMPTY_RULES, ...combineRules(opened, members.count ?? 0), unreadable: rows.length - opened.length };
    },
  });
}

export function useMealPlan(householdId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['meal-plan', householdId, from, to],
    queryFn: async () => {
      await keysReady(householdId);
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
              entries.map((e) =>
                sealFields('meal_plans', { household_id: householdId, day: e.day, slot: e.slot, recipe_id: e.recipeId, locked: !!e.locked, servings }),
              ),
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
              lines.map((l) =>
                sealFields('shopping_items', {
                  list_id: listId,
                  household_id: householdId,
                  name: l.name,
                  quantity: l.quantity.slice(0, 30),
                  category: l.category,
                  note: l.note.slice(0, 200),
                }),
              ),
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
      await keysReady(householdId);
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

/**
 * Suggested dishes are sealed with the same key and context as the plan
 * itself, so when the family agrees the server can copy the sealed value into
 * meal_plans without ever reading it.
 */
const DISH_CTX = 'meal_plans.recipe_id';

export type SettleResult = 'agreed' | 'picked' | 'open';

/** Every open idea and vote for the meals between `from` and `to`. */
export function useMealVotes(householdId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['meal-votes', householdId, from, to],
    queryFn: async (): Promise<MealOption[]> => {
      await keysReady(householdId);
      const rows = unwrap(
        await supabase
          .from('meal_options')
          .select('id, day, slot, recipe_id, suggested_by, created_at, meal_votes(user_id, vote)')
          .eq('household_id', householdId)
          .gte('day', from)
          .lte('day', to)
          .order('created_at'),
      );
      return rows.map((r) => ({
        id: r.id,
        day: r.day,
        slot: r.slot as Slot,
        recipeId: openValue(DISH_CTX, r.recipe_id, householdId),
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
            .insert(recipeIds.map((id) => ({ household_id: householdId, day, slot, recipe_id: sealValue(DISH_CTX, id, householdId) })))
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
