import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { getKeyState, keysReady, openJson, openPersonal, openRows, sealFields, sealJson, sealPersonal } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { FoodProfile, MealPlanRow } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { combineRules, EMPTY_RULES, rulesFromProfile, shoppingFor, type FoodRules, type PlanEntry } from './planner';
import type { Slot } from './recipes';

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
  const { households } = getKeyState();
  for (const m of memberships) {
    if (!households.has(m.household_id)) continue;
    unwrap(
      await supabase.rpc('set_food_rules', {
        p_household: m.household_id,
        p_sealed: sealJson(RULES_CTX, rulesFromProfile(profile), m.household_id),
      }),
    );
  }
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
      const opened = unwrap(shares)
        .map((r) => openJson<Omit<FoodRules, 'members' | 'profiles'>>(RULES_CTX, r.sealed, householdId))
        .filter((r): r is Omit<FoodRules, 'members' | 'profiles'> => !!r);
      return { ...EMPTY_RULES, ...combineRules(opened, members.count ?? 0) };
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
