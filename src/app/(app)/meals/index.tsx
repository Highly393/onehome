import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { HeaderButton } from '@/components/tab-screen';
import { Button, Card, Icon, PressableScale, Screen, Segmented, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { slotLabels, useFoodProfile, useFoodRules, useMealMutations, useMealPlan, useMealVotes } from '@/features/meals/api';
import { fits, planWeek, rulesSummary, SLOTS, swapFor, unfitReason, type FoodRules } from '@/features/meals/planner';
import { cuisineLabels, RECIPES_BY_ID, type Slot } from '@/features/meals/recipes';
import { byMeal, myVote, type MealOption } from '@/features/meals/votes';
import { addDays, dayKey, isSameDay, startOfWeek } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import type { MealPlanRow } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

const SLOT_ICONS = { breakfast: 'cafe', lunch: 'sunny', dinner: 'moon' } as const;

export default function MealPlanner() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const reduced = useReducedMotion();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const [week, setWeek] = useState<'this' | 'next'>('this');
  // Each tap needs a new seed so "refresh" and "swap" give new ideas.
  const [spins, setSpins] = useState(0);
  const start = useMemo(() => addDays(startOfWeek(new Date()), week === 'next' ? 7 : 0), [week]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const keys = days.map(dayKey);
  const from = keys[0]!;
  const to = keys[6]!;

  const rules = useFoodRules(household.id);
  const mine = useFoodProfile(userId);
  const plan = useMealPlan(household.id, from, to);
  const votes = useMealVotes(household.id, from, to);
  const { saveMany, setLocked, remove } = useMealMutations(household.id);
  const editable = can.planMeals(household.role);
  const servings = Math.max(household.members.length, 1);

  const byKey = useMemo(() => {
    const m = new Map<string, MealPlanRow>();
    for (const row of plan.data ?? []) m.set(`${row.day}|${row.slot}`, row);
    return m;
  }, [plan.data]);
  const planned = plan.data?.length ?? 0;
  const ideas = useMemo(() => byMeal(votes.data ?? []), [votes.data]);
  // Open votes this week, in day and meal order.
  const openVotes = useMemo(
    () =>
      [...ideas.entries()]
        .map(([k, opts]) => ({ k, day: opts[0]!.day, slot: opts[0]!.slot, opts }))
        .sort((a, b) => a.day.localeCompare(b.day) || SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot)),
    [ideas],
  );
  const openVote = (day: string, slot: Slot) => {
    haptics.light();
    router.push({ pathname: '/meals/vote', params: { day, slot } });
  };
  // "Ask the family" opens tonight's dinner, or the first dinner of next week.
  const askDay = week === 'this' ? dayKey(new Date()) : from;

  const unreadable = rules.data?.unreadable ?? 0;
  const canPlan = !!rules.data && !!plan.data && !unreadable;

  const generate = () => {
    // Without the loaded week, kept meals would be written over.
    if (!rules.data || !plan.data || unreadable) return;
    haptics.medium();
    const existing = plan.data.map((r) => ({ day: r.day, slot: r.slot as Slot, recipeId: r.recipe_id, locked: r.locked }));
    const entries = planWeek(keys, rules.data, existing, `${from}-${household.id}-${Date.now()}`).filter((e) => !e.locked);
    // A dish that no longer suits the family goes, even when nothing replaces it.
    for (const row of plan.data) {
      const recipe = RECIPES_BY_ID.get(row.recipe_id);
      if (recipe && !row.locked && !fits(recipe, rules.data) && !entries.some((e) => e.day === row.day && e.slot === row.slot)) remove.mutate(row.id);
    }
    saveMany.mutate(
      { entries, servings },
      {
        onSuccess: () => {
          haptics.success();
          toast.success(planned ? 'Fresh ideas for the unlocked meals' : 'Your week is planned');
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  const swap = (day: string, slot: Slot) => {
    if (!rules.data || !plan.data || unreadable) return;
    haptics.select();
    const current = byKey.get(`${day}|${slot}`)?.recipe_id ?? '';
    const nearby = (plan.data ?? []).map((r) => r.recipe_id);
    setSpins((n) => n + 1);
    const next = swapFor(current, slot, rules.data, nearby, `${day}${slot}${current}${spins}`);
    if (!next) return toast.show('Nothing else fits everyone for this meal yet.');
    saveMany.mutate({ entries: [{ day, slot, recipeId: next }], servings }, { onError: (e) => toast.error(e) });
  };

  return (
    <Screen onRefresh={() => (plan.refetch(), rules.refetch(), votes.refetch())} refreshing={plan.isRefetching}>
      <Stack.Screen
        options={{
          title: 'Meal plan',
          headerRight: () => <HeaderButton icon="person-circle-outline" label="Your food profile" onPress={() => router.push('/meals/profile')} />,
        }}
      />

      <Segmented
        value={week}
        onChange={setWeek}
        options={[
          { value: 'this', label: 'This week' },
          { value: 'next', label: 'Next week' },
        ]}
      />

      {/* Who we're cooking for */}
      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={[styles.tile, { backgroundColor: '#34C759' }]}>
            <Icon name="leaf" size={17} color="#FFFFFF" />
          </View>
          <Text variant="heading" style={{ flex: 1 }}>
            Cooking for {household.members.length}
          </Text>
        </View>
        <Text tone="textSecondary">
          {rules.data && rulesSummary(rules.data) ? rulesSummary(rules.data) : 'No dietary needs set yet, so everything is on the menu.'}
        </Text>
        <Text variant="caption" tone="textMuted">
          {rules.data?.profiles ?? 0} of {rules.data?.members ?? household.members.length} people have a food profile. Nobody sees who needs what.
        </Text>
        {unreadable ? (
          <Text variant="caption" tone="danger">
            Some family food needs can’t be opened on this phone yet, so planning is paused to keep everyone safe. Type your family’s secret words, or ask them to open OneHome.
          </Text>
        ) : null}
        {!mine.isPending && !mine.data ? (
          <Button label="Set your food profile" size="sm" variant="secondary" icon="person-circle-outline" onPress={() => router.push('/meals/profile')} />
        ) : null}
      </Card>

      {openVotes.length ? (
        <Card padded={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.lg, paddingTop: spacing.md }}>
            <View style={[styles.tile, { backgroundColor: colors.primary }]}>
              <Icon name="hand-left" size={16} color="#FFFFFF" />
            </View>
            <Text variant="heading" style={{ flex: 1 }}>
              Family votes
            </Text>
          </View>
          {openVotes.map(({ k, day, slot, opts }) => (
            <VoteRow key={k} day={day} slot={slot} options={opts} userId={userId} onPress={() => openVote(day, slot)} />
          ))}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {editable ? (
          <Button
            label={planned ? 'Refresh unlocked' : 'Plan my week'}
            icon="sparkles"
            onPress={generate}
            loading={saveMany.isPending}
            disabled={!canPlan}
            style={{ flex: 1, minWidth: 0, paddingHorizontal: 10 }}
            testID="meals-generate"
          />
        ) : null}
        <Button
          label="Ask the family"
          icon="hand-left-outline"
          variant="secondary"
          onPress={() => openVote(askDay, 'dinner')}
          style={{ flex: 1, minWidth: 0, paddingHorizontal: 10 }}
          testID="meals-ask-family"
        />
      </View>

      {plan.isPending ? (
        <SkeletonList rows={4} />
      ) : (
        days.map((d, di) => {
          const k = keys[di]!;
          const today = isSameDay(d, new Date());
          return (
            <Animated.View key={k} entering={reduced ? undefined : FadeIn.duration(200)} layout={LinearTransition.duration(220)} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                <Text variant="heading" style={{ color: today ? colors.primary : colors.text }}>
                  {today ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'long' })}
                </Text>
                <Text variant="caption" tone="textMuted">
                  {d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                </Text>
              </View>
              <Card padded={false}>
                {SLOTS.map((slot, si) => (
                  <MealRow
                    key={slot}
                    slot={slot}
                    row={byKey.get(`${k}|${slot}`)}
                    ideas={ideas.get(`${k}|${slot}`)?.length ?? 0}
                    onVote={() => openVote(k, slot)}
                    first={si === 0}
                    editable={editable}
                    rules={rules.data}
                    onSwap={() => swap(k, slot)}
                    onLock={(row) => {
                      haptics.light();
                      setLocked.mutate({ id: row.id, locked: !row.locked }, { onError: (e) => toast.error(e) });
                    }}
                  />
                ))}
              </Card>
            </Animated.View>
          );
        })
      )}

      {planned ? (
        <Button
          label="Add ingredients to a list"
          icon="cart"
          variant="secondary"
          onPress={() => router.push({ pathname: '/meals/shop', params: { from, to } })}
          testID="meals-shop"
        />
      ) : null}

      <Text variant="caption" tone="textMuted" align="center" style={{ paddingHorizontal: spacing.lg }}>
        Suggestions follow the needs your family entered. They aren’t medical advice; check with a doctor or dietitian for a health condition.
      </Text>
    </Screen>
  );
}

function VoteRow({ day, slot, options, userId, onPress }: { day: string; slot: Slot; options: MealOption[]; userId: string; onPress: () => void }) {
  const { colors, spacing } = useTheme();
  const date = new Date(`${day}T12:00:00`);
  const voted = options.some((o) => myVote(o, userId) !== null);
  const label = `${isSameDay(date, new Date()) ? 'Today' : date.toLocaleDateString(undefined, { weekday: 'long' })} ${slotLabels[slot].toLowerCase()}`;
  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.98}
      accessibilityLabel={`${label}, ${options.length} ideas, ${voted ? 'you voted' : 'your turn to vote'}`}
      style={[styles.row, { paddingHorizontal: spacing.lg }]}>
      <Icon name={SLOT_ICONS[slot]} size={16} color={colors.textMuted} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="caption" tone="textSecondary">
          {options.length} {options.length === 1 ? 'idea' : 'ideas'}
        </Text>
      </View>
      <View style={[styles.pill, { backgroundColor: voted ? colors.surfaceAlt : colors.primary }]}>
        <Text variant="caption" style={{ fontWeight: '700', color: voted ? colors.textSecondary : colors.onPrimary }}>
          {voted ? 'Voted' : 'Your turn'}
        </Text>
      </View>
      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </PressableScale>
  );
}

function MealRow({
  slot,
  row,
  ideas,
  onVote,
  first,
  editable,
  rules,
  onSwap,
  onLock,
}: {
  rules?: FoodRules;
  slot: Slot;
  row?: MealPlanRow;
  ideas: number;
  onVote: () => void;
  first: boolean;
  editable: boolean;
  onSwap: () => void;
  onLock: (row: MealPlanRow) => void;
}) {
  const { colors, spacing } = useTheme();
  const recipe = row ? RECIPES_BY_ID.get(row.recipe_id) : undefined;
  const unfit = recipe && rules ? unfitReason(recipe, rules) : null;
  return (
    <View style={[styles.row, { paddingHorizontal: spacing.lg, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
      <PressableScale
        containerStyle={{ flex: 1 }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
        scaleTo={0.98}
        disabled={!recipe}
        accessibilityLabel={recipe ? `${slotLabels[slot]}: ${recipe.name}` : `${slotLabels[slot]}: not planned`}
        onPress={() => recipe && router.push({ pathname: '/meals/recipe/[id]', params: { id: recipe.id } })}>
        <Icon name={SLOT_ICONS[slot]} size={16} color={colors.textMuted} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text variant="overline" tone="textMuted" style={{ fontSize: 11 }}>
            {slotLabels[slot]}
          </Text>
          <Text variant="bodyStrong" numberOfLines={1} tone={recipe ? 'text' : 'textMuted'}>
            {recipe?.name ?? 'Not planned'}
          </Text>
          {unfit ? (
            <Text variant="caption" tone="danger" style={{ fontWeight: '700' }}>
              ⚠ {unfit}
            </Text>
          ) : null}
          {recipe ? (
            <Text variant="caption" tone="textSecondary" numberOfLines={1}>
              {cuisineLabels[recipe.cuisine]} · {recipe.kcal} kcal · {recipe.minutes} min
            </Text>
          ) : null}
        </View>
      </PressableScale>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        <PressableScale onPress={onVote} hitSlop={6} scaleTo={0.85} accessibilityLabel={ideas ? `Family vote, ${ideas} ideas` : 'Ask the family to vote'} style={styles.iconBtn}>
          <Icon name={ideas ? 'hand-left' : 'hand-left-outline'} size={18} color={ideas ? colors.primary : colors.textMuted} />
          {ideas ? (
            <View style={[styles.badge, { backgroundColor: colors.primary }]}>
              <Text style={{ color: colors.onPrimary, fontSize: 10, fontWeight: '700' }}>{ideas}</Text>
            </View>
          ) : null}
        </PressableScale>
      {editable ? (
        <>
          {row ? (
            <PressableScale onPress={() => onLock(row)} hitSlop={6} scaleTo={0.85} accessibilityLabel={row.locked ? 'Unlock this meal' : 'Keep this meal'} style={styles.iconBtn}>
              <Icon name={row.locked ? 'lock-closed' : 'lock-open-outline'} size={17} color={row.locked ? colors.primary : colors.textMuted} />
            </PressableScale>
          ) : null}
          {!row?.locked ? (
            <PressableScale onPress={onSwap} hitSlop={6} scaleTo={0.85} accessibilityLabel={row ? 'Swap for another dish' : 'Suggest a dish'} style={styles.iconBtn}>
              <Icon name={row ? 'shuffle' : 'add-circle-outline'} size={19} color={colors.primary} />
            </PressableScale>
          ) : null}
        </>
      ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  tile: { width: 30, height: 30, borderRadius: 8, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badge: { position: 'absolute', top: 2, right: 2, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center' },
});
