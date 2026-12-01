import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { unwrap } from '@/lib/errors';
import type { FoodProfile, MealPlanRow } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { EMPTY_RULES, shoppingFor, type FoodRules, type PlanEntry } from './planner';
import type { Slot } from './recipes';

export type FoodProfileInput = Pick<FoodProfile, 'cuisines' | 'diet' | 'halal' | 'allergies' | 'health' | 'weight_kg' | 'goal'>;

/** Your own food profile. RLS means nobody else can ever read it. */
export function useFoodProfile(userId: string) {
  return useQuery({
    queryKey: ['food-profile', userId],
    queryFn: async () => (await supabase.from('food_profiles').select('*').eq('user_id', userId).maybeSingle()).data,
  });
}

export function useSaveFoodProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: FoodProfileInput) =>
      unwrap(await supabase.from('food_profiles').upsert({ ...input, user_id: userId }).select('user_id').single()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['food-profile', userId] });
      qc.invalidateQueries({ queryKey: ['food-rules'] });
    },
  });
}

export function useDeleteFoodProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.from('food_profiles').delete().eq('user_id', userId).select('user_id')),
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
    queryFn: async () => {
      const data = unwrap(await supabase.rpc('household_food_rules', { p_household: householdId })) as unknown as Partial<FoodRules>;
      return { ...EMPTY_RULES, ...data } as FoodRules;
    },
  });
}

export function useMealPlan(householdId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['meal-plan', householdId, from, to],
    queryFn: async () =>
      unwrap(
        await supabase.from('meal_plans').select('*').eq('household_id', householdId).gte('day', from).lte('day', to).order('day'),
      ) as MealPlanRow[],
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
            .insert(lines.map((l) => ({ list_id: listId, household_id: householdId, name: l.name, quantity: l.quantity.slice(0, 30), category: l.category, note: l.note.slice(0, 200) })))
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
    queryFn: async () =>
      unwrap(await supabase.from('meal_plans').select('*').eq('household_id', householdId).eq('day', day)) as MealPlanRow[],
  });
}

export const slotLabels: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
