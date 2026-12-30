import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card, Chip, EmptyState, Icon, Screen, Text } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useFoodRules } from '@/features/meals/api';
import { reasons } from '@/features/meals/planner';
import { cuisineLabels, RECIPES_BY_ID } from '@/features/meals/recipes';
import { useTheme } from '@/theme/theme-provider';

export default function RecipeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const rules = useFoodRules(household.id);
  const recipe = RECIPES_BY_ID.get(id);

  if (!recipe) return <EmptyState icon="restaurant-outline" scene="pot" title="Recipe not found" />;
  const why = rules.data ? reasons(recipe, rules.data) : [];
  const serves = Math.max(household.members.length, 1);

  return (
    <Screen>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ gap: 6 }}>
        <Text variant="overline" tone="primary">
          {cuisineLabels[recipe.cuisine]}
        </Text>
        <Text variant="display" accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36 }}>
          {recipe.name}
        </Text>
      </View>

      <View style={styles.stats}>
        <Stat icon="time-outline" value={`${recipe.minutes} min`} />
        <Stat icon="flame-outline" value={`~${recipe.kcal} kcal`} />
        <Stat icon="people-outline" value={`Serves 4`} />
      </View>

      {why.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">Why it suits your family</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {why.map((w) => (
              <Chip key={w} label={w} icon="checkmark" color="#34C759" selected />
            ))}
          </View>
        </View>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Text variant="heading">Ingredients</Text>
        {serves !== 4 ? (
          <Text variant="caption" tone="textMuted">
            Quantities are for 4. You’re cooking for {serves}, so scale by about {Math.round((serves / 4) * 10) / 10}×.
          </Text>
        ) : null}
        <Card padded={false}>
          {recipe.ingredients.map((ing, i) => (
            <View key={ing.name} style={[styles.ing, { borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.border }]}>
              <Text style={{ flex: 1 }}>{ing.name}</Text>
              <Text tone="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
                {ing.qty}
              </Text>
            </View>
          ))}
        </Card>
        <Text variant="caption" tone="textMuted">
          Plus everyday spices, oil and salt.
        </Text>
      </View>

      <View style={{ gap: spacing.md }}>
        <Text variant="heading">Method</Text>
        {recipe.steps.map((step, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={[styles.num, { backgroundColor: colors.primarySoft }]}>
              <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
                {i + 1}
              </Text>
            </View>
            <Text style={{ flex: 1, lineHeight: 23 }}>{step}</Text>
          </View>
        ))}
      </View>

      <Text variant="caption" tone="textMuted" align="center">
        Calories are rough guides per serving, not medical advice.
      </Text>
    </Screen>
  );
}

function Stat({ icon, value }: { icon: 'time-outline' | 'flame-outline' | 'people-outline'; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.surface }]}>
      <Icon name={icon} size={18} color={colors.primary} />
      <Text variant="caption" style={{ fontWeight: '600' }}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: 14, borderCurve: 'continuous' },
  ing: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  num: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});
