import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, Icon, Screen, Segmented, SkeletonList, SwitchRow, Text, TextField, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useDeleteFoodProfile, useFoodProfile, useSaveFoodProfile } from '@/features/meals/api';
import type { FoodProfile } from '@/lib/models';
import type { Diet } from '@/features/meals/planner';
import { cuisineLabels, type Allergen, type Cuisine, type HealthTag } from '@/features/meals/recipes';
import { useTheme } from '@/theme/theme-provider';

const DIETS: { value: Diet | 'any'; label: string }[] = [
  { value: 'any', label: 'Eats everything' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'jain', label: 'Jain' },
  { value: 'pescatarian', label: 'Pescatarian' },
];

const ALLERGIES: { value: Allergen; label: string }[] = [
  { value: 'nuts', label: 'Tree nuts' },
  { value: 'peanuts', label: 'Peanuts' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'eggs', label: 'Eggs' },
  { value: 'fish', label: 'Fish' },
  { value: 'shellfish', label: 'Shellfish' },
  { value: 'soy', label: 'Soy' },
  { value: 'sesame', label: 'Sesame' },
];

const HEALTH: { value: HealthTag; label: string; hint: string }[] = [
  { value: 'low_sugar', label: 'Low sugar', hint: 'Diabetes or pre-diabetes' },
  { value: 'low_salt', label: 'Low salt', hint: 'Blood pressure' },
  { value: 'heart_healthy', label: 'Heart-friendly', hint: 'Cholesterol' },
  { value: 'pcos', label: 'PCOS-friendly', hint: 'Low GI' },
  { value: 'high_protein', label: 'High protein', hint: 'Fitness, growing kids' },
  { value: 'low_carb', label: 'Low carb', hint: '' },
  { value: 'light_meals', label: 'Lighter meals', hint: '' },
];

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export default function FoodProfileScreen() {
  const userId = useUserId();
  const existing = useFoodProfile(userId);
  if (existing.isPending) {
    return (
      <Screen>
        <SkeletonList rows={5} />
      </Screen>
    );
  }
  return <FoodProfileForm userId={userId} initial={existing.data ?? null} />;
}

function FoodProfileForm({ userId, initial: p }: { userId: string; initial: FoodProfile | null }) {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const save = useSaveFoodProfile(userId);
  const remove = useDeleteFoodProfile(userId);
  const weightAllowed = can.recordWeight(household.role);

  const [cuisines, setCuisines] = useState<Cuisine[]>((p?.cuisines as Cuisine[]) ?? []);
  const [diet, setDiet] = useState<Diet | 'any'>((p?.diet as Diet | 'any') ?? 'any');
  const [halal, setHalal] = useState(p?.halal ?? false);
  const [allergies, setAllergies] = useState<Allergen[]>((p?.allergies as Allergen[]) ?? []);
  const [health, setHealth] = useState<HealthTag[]>((p?.health as HealthTag[]) ?? []);
  const [weight, setWeight] = useState(p?.weight_kg ? String(p.weight_kg) : '');
  const [goal, setGoal] = useState<'lose' | 'maintain' | 'gain'>((p?.goal as 'lose' | 'maintain' | 'gain' | null) ?? 'maintain');

  const kg = weight.trim() ? Number(weight.replace(',', '.')) : null;
  const weightError = kg !== null && (!Number.isFinite(kg) || kg < 20 || kg > 300) ? 'Enter a weight between 20 and 300 kg' : undefined;

  const submit = () => {
    if (weightError) return;
    save.mutate(
      { cuisines, diet, halal, allergies, health, weight_kg: weightAllowed ? kg : null, goal: weightAllowed ? goal : null },
      {
        onSuccess: () => {
          toast.success('Food profile saved');
          router.back();
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <Screen footer={<Button label="Save" onPress={submit} loading={save.isPending} disabled={!!weightError} testID="food-save" />}>
      <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <Icon name="lock-closed" size={18} color={colors.primary} />
        <Text variant="caption" tone="textSecondary" style={{ flex: 1, fontSize: 14, lineHeight: 19 }}>
          Only you can see this. Your family’s planner only learns combined needs, like “someone avoids nuts”, never who.
        </Text>
      </Card>

      <Group title="Cuisines you love">
        {(Object.keys(cuisineLabels) as Cuisine[]).map((c) => (
          <Chip key={c} label={cuisineLabels[c]} selected={cuisines.includes(c)} onPress={() => setCuisines((l) => toggle(l, c))} />
        ))}
      </Group>

      <Group title="How you eat">
        {DIETS.map((d) => (
          <Chip key={d.value} label={d.label} selected={diet === d.value} onPress={() => setDiet(d.value)} />
        ))}
      </Group>
      <Card style={{ paddingVertical: 0 }}>
        <SwitchRow title="Halal only" subtitle="All meat in OneHome recipes assumes halal; this keeps it that way" value={halal} onChange={setHalal} />
      </Card>

      <Group title="Allergies and intolerances">
        {ALLERGIES.map((a) => (
          <Chip key={a.value} label={a.label} selected={allergies.includes(a.value)} onPress={() => setAllergies((l) => toggle(l, a.value))} color={colors.danger} />
        ))}
      </Group>

      <Group title="Health needs" note="Low sugar is always respected. The rest steer the planner towards suitable dishes.">
        {HEALTH.map((h) => (
          <Chip key={h.value} label={h.hint ? `${h.label} · ${h.hint}` : h.label} selected={health.includes(h.value)} onPress={() => setHealth((l) => toggle(l, h.value))} />
        ))}
      </Group>

      {weightAllowed ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">Weight and goal (optional)</Text>
          <TextField label="Weight in kg" value={weight} onChangeText={setWeight} keyboardType="decimal-pad" maxLength={5} error={weightError} placeholder="e.g. 72" />
          <Segmented
            value={goal}
            onChange={setGoal}
            options={[
              { value: 'lose', label: 'Lose' },
              { value: 'maintain', label: 'Maintain' },
              { value: 'gain', label: 'Gain' },
            ]}
          />
          <Text variant="caption" tone="textMuted">
            Your weight is never shared. A “lose” goal simply asks the planner for lighter meals.
          </Text>
        </View>
      ) : null}

      {p ? (
        <Button
          label="Delete my food profile"
          variant="ghost"
          onPress={() =>
            remove.mutate(undefined, {
              onSuccess: () => {
                toast.success('Food profile deleted');
                router.back();
              },
              onError: (e) => toast.error(e),
            })
          }
          loading={remove.isPending}
        />
      ) : null}
      <Text variant="caption" tone="textMuted" align="center">
        OneHome isn’t a medical service. For a health condition, follow your doctor or dietitian.
      </Text>
    </Screen>
  );
}

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text variant="heading">{title}</Text>
      {note ? (
        <Text variant="caption" tone="textMuted">
          {note}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
    </View>
  );
}
