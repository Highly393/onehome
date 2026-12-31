import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, ChipRow, EmptyState, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useListMutations, useLists } from '@/features/lists/api';
import { can } from '@/features/household/permissions';
import { useFoodRules, useMealMutations, useMealPlan } from '@/features/meals/api';
import { fits, shoppingFor } from '@/features/meals/planner';
import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { dayKey } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

/** Preview of everything the week's meals need, sent to a shopping list in one go. */
export default function MealShopping() {
  const { from, to } = useLocalSearchParams<{ from: string; to: string }>();
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const plan = useMealPlan(household.id, from, to);
  const lists = useLists(household.id);
  const { addToList } = useMealMutations(household.id);
  const { create } = useListMutations(household.id);
  const [listId, setListId] = useState<string | null>(null);

  const rules = useFoodRules(household.id);
  // No shopping for days already eaten, or for dishes someone can't have.
  const today = dayKey(new Date());
  const meals = (plan.data ?? []).filter((r) => {
    const recipe = RECIPES_BY_ID.get(r.recipe_id);
    return r.day >= today && !(recipe && rules.data && !fits(recipe, rules.data));
  });
  const recipeIds = meals.map((r) => r.recipe_id);
  const mayCreate = can.createList(household.role);
  const lines = shoppingFor(recipeIds.map((recipeId) => ({ recipeId })));
  const grouped = new Map<string, typeof lines>();
  for (const l of lines) grouped.set(l.category, [...(grouped.get(l.category) ?? []), l]);
  const groups = [...grouped.entries()];
  const target = listId ?? lists.data?.find((l) => l.kind === 'grocery')?.id ?? lists.data?.[0]?.id ?? null;

  const send = async () => {
    try {
      const id = target ?? (await create.mutateAsync({ name: 'Meal plan shopping', kind: 'grocery' }));
      const n = await addToList.mutateAsync({ listId: id, recipeIds });
      toast.success(`Added ${n} items`);
      router.dismiss();
      router.push({ pathname: '/list/[id]', params: { id } });
    } catch (e) {
      toast.error(e);
    }
  };

  if (plan.isPending || lists.isPending) return <Screen><SkeletonList rows={5} /></Screen>;
  if (!lines.length) return <Screen><EmptyState icon="cart-outline" scene="basket" title="Nothing planned yet" message="Plan some meals first, then come back here." /></Screen>;

  return (
    <Screen
      footer={
        !target && !mayCreate ? (
          <Text tone="textSecondary" align="center">Ask a grown-up to make a shopping list first.</Text>
        ) : (
        <Button
          label={target ? `Add ${lines.length} items` : `Create a list with ${lines.length} items`}
          icon="cart"
          onPress={send}
          loading={addToList.isPending || create.isPending}
          testID="meals-shop-send"
        />
        )
      }>
      <View style={{ gap: 6 }}>
        <Text variant="title">Shopping for {meals.length} meals</Text>
        <Text tone="textSecondary">Everyday spices, oil and salt are left out. Untick anything you already have once it’s on the list.</Text>
      </View>

      {lists.data?.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="overline" tone="textMuted">
            Add to
          </Text>
          <ChipRow>
            {lists.data.map((l) => (
              <Chip key={l.id} label={l.name} icon="cart-outline" selected={target === l.id} onPress={() => setListId(l.id)} />
            ))}
          </ChipRow>
        </View>
      ) : null}

      {groups.map(([category, items]) => (
        <View key={category} style={{ gap: spacing.sm }}>
          <Text variant="overline" tone="textMuted">
            {category} · {items.length}
          </Text>
          <Card padded={false}>
            {items.map((l, i) => (
              <View key={l.name} style={[styles.line, { borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.border }]}>
                <View style={{ flex: 1, gap: 1 }}>
                  <Text>{l.name}</Text>
                  <Text variant="caption" tone="textMuted" numberOfLines={1}>
                    {l.note}
                  </Text>
                </View>
                <Text tone="textSecondary" variant="caption" style={{ maxWidth: 130, textAlign: 'right' }}>
                  {l.quantity}
                </Text>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
});
