import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { close } from '@/lib/close';
import { AvatarStack, Button, Card, DotMeter, Icon, PressableScale, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { slotLabels, useFoodRules, useMealPlan, useMealVoteMutations, useMealVotes, type SettleResult } from '@/features/meals/api';
import { candidates, ideasFor, unfitReason } from '@/features/meals/planner';
import { cuisineLabels, RECIPES_BY_ID, type Slot } from '@/features/meals/recipes';
import { myVote, tallyMeal, voteStatus, type OptionTally, type VoteValue } from '@/features/meals/votes';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner'];

export default function MealVote() {
  const params = useLocalSearchParams<{ day: string; slot: string }>();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(params.day ?? '') ? params.day! : '';
  const slot = (SLOTS.includes(params.slot as Slot) ? params.slot : 'dinner') as Slot;
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const reduced = useReducedMotion();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const [suggesting, setSuggesting] = useState(false);

  const rules = useFoodRules(household.id);
  const votes = useMealVotes(household.id, day, day);
  const plan = useMealPlan(household.id, day, day);
  const { suggest, vote, pick, remove } = useMealVoteMutations(household.id, userId);

  const options = useMemo(() => (votes.data ?? []).filter((o) => o.slot === slot), [votes.data, slot]);
  const memberIds = useMemo(() => household.members.map((m) => m.user_id), [household.members]);
  const tally = useMemo(() => tallyMeal(options, memberIds), [options, memberIds]);
  const planned = (plan.data ?? []).find((r) => r.slot === slot);
  const plannedRecipe = planned ? RECIPES_BY_ID.get(planned.recipe_id) : undefined;
  const isParent = can.pickMeal(household.role);
  const date = new Date(`${day}T12:00:00`);
  const when = day ? date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }) : '';

  const people = (ids: string[]) =>
    ids.map((id) => {
      const m = household.membersById.get(id);
      return { id, name: m?.profile?.display_name ?? 'Member', color: m?.profile?.avatar_color ?? null };
    });
  const nameOf = (id: string | null) => (id === userId ? 'you' : (household.membersById.get(id ?? '')?.profile?.display_name ?? 'someone'));

  const announce = (result: SettleResult, recipeId: string) => {
    if (result === 'open') return;
    haptics.success();
    const dish = RECIPES_BY_ID.get(recipeId)?.name ?? 'That dish';
    toast.success(result === 'agreed' ? `Agreed! ${dish} is on the menu.` : `${dish} is on the menu.`);
    close();
  };

  const onVote = (t: OptionTally, value: VoteValue) => {
    haptics.select();
    const next = myVote(t.option, userId) === value ? null : value;
    vote.mutate({ optionId: t.option.id, value: next }, { onSuccess: (r) => announce(r, t.option.recipeId), onError: (e) => toast.error(e) });
  };

  const startWithIdeas = () => {
    if (!rules.data) return;
    haptics.medium();
    const avoid = [...options.map((o) => o.recipeId), ...(planned ? [planned.recipe_id] : [])];
    const ids = ideasFor(slot, rules.data, avoid, `${day}${slot}${household.id}${options.length}`, 3);
    if (!ids.length) return toast.show('Nothing fits everyone for this meal yet.');
    suggest.mutate({ day, slot, recipeIds: ids }, { onSuccess: () => toast.success('Ideas added. Now everyone votes.'), onError: (e) => toast.error(e) });
  };

  const suggestOne = (recipeId: string) => {
    haptics.light();
    setSuggesting(false);
    suggest.mutate({ day, slot, recipeIds: [recipeId], vote: true }, { onSuccess: (r) => announce(r, recipeId), onError: (e) => toast.error(e) });
  };

  const taken = new Set(options.map((o) => o.recipeId));
  const unreadable = rules.data?.unreadable ?? 0;
  const menu = rules.data ? candidates(rules.data, slot).filter((r) => !taken.has(r.id)) : [];

  if (!day) return <Screen><Text>That meal couldn’t be found.</Text></Screen>;

  return (
    <Screen onRefresh={() => (votes.refetch(), plan.refetch())} refreshing={votes.isRefetching}>
      <Stack.Screen options={{ title: 'Family vote' }} />

      <View style={{ gap: 4 }}>
        <Text variant="overline" tone="primary">
          {when}
        </Text>
        <Text variant="display" accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36 }}>
          What’s for {slotLabels[slot].toLowerCase()}?
        </Text>
        <Text tone="textSecondary">
          {plannedRecipe ? `Planned now: ${plannedRecipe.name}${planned?.locked ? ' (kept)' : ''}. Vote to change it.` : 'Suggest dishes and vote. More than half the family saying yes settles it.'}
        </Text>
      </View>

      {unreadable ? (
        <Text variant="caption" tone="danger">
          Some family food needs can’t be opened on this phone yet, so new ideas are paused.
        </Text>
      ) : null}

      {options.length ? (
        <Card style={{ gap: spacing.sm }}>
          <Text variant="bodyStrong">{voteStatus(tally)}</Text>
          <DotMeter value={tally.members ? tally.voted / tally.members : 0} color={colors.primary} />
        </Card>
      ) : null}

      {votes.isPending ? (
        <SkeletonList rows={3} />
      ) : options.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl }}>
          <Icon name="hand-left-outline" size={30} color={colors.primary} />
          <Text variant="heading" align="center">
            No ideas yet
          </Text>
          <Text tone="textSecondary" align="center">
            Start with three dishes that suit everyone, or suggest your favourite.
          </Text>
          <Button label="Start with 3 ideas" icon="sparkles" onPress={startWithIdeas} loading={suggest.isPending} disabled={!rules.data || !!unreadable} testID="vote-start" />
        </Card>
      ) : (
        tally.options.map((t) => (
          <Animated.View key={t.option.id} entering={reduced ? undefined : FadeIn.duration(200)} layout={LinearTransition.duration(220)}>
            <OptionCard
              tally={t}
              unfit={rules.data && RECIPES_BY_ID.has(t.option.recipeId) ? unfitReason(RECIPES_BY_ID.get(t.option.recipeId)!, rules.data) : null}
              mine={myVote(t.option, userId)}
              needed={tally.needed}
              suggestedBy={nameOf(t.option.suggestedBy)}
              yesPeople={people(t.yes)}
              busy={vote.isPending || pick.isPending}
              canPick={isParent}
              canRemove={t.option.suggestedBy === userId || can.planMeals(household.role)}
              onVote={(v) => onVote(t, v)}
              onPick={() => {
                haptics.medium();
                pick.mutate(t.option.id, { onSuccess: (r) => announce(r, t.option.recipeId), onError: (e) => toast.error(e) });
              }}
              onRemove={() => remove.mutate(t.option.id, { onError: (e) => toast.error(e) })}
            />
          </Animated.View>
        ))
      )}

      {suggesting ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="heading">Pick a dish to suggest</Text>
          <Text variant="caption" tone="textMuted">
            Only dishes that suit everyone’s diet and allergies are shown.
          </Text>
          <Card padded={false}>
            {menu.length ? (
              menu.map((r, i) => (
                <PressableScale
                  key={r.id}
                  onPress={() => suggestOne(r.id)}
                  scaleTo={0.98}
                  accessibilityLabel={`Suggest ${r.name}`}
                  style={[styles.menuRow, { paddingHorizontal: spacing.lg, borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.border }]}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {r.name}
                    </Text>
                    <Text variant="caption" tone="textSecondary">
                      {cuisineLabels[r.cuisine]} · {r.kcal} kcal · {r.minutes} min
                    </Text>
                  </View>
                  <Icon name="add-circle" size={22} color={colors.primary} />
                </PressableScale>
              ))
            ) : (
              <Text tone="textMuted" style={{ padding: spacing.lg }}>
                Every dish that fits is already up for a vote.
              </Text>
            )}
          </Card>
          <Button label="Cancel" variant="ghost" onPress={() => setSuggesting(false)} />
        </View>
      ) : options.length < 8 ? (
        <Button label="Suggest a dish" icon="add" variant="secondary" onPress={() => setSuggesting(true)} disabled={!rules.data || !!unreadable} testID="vote-suggest" />
      ) : null}

      <Text variant="caption" tone="textMuted" align="center" style={{ paddingHorizontal: spacing.lg }}>
        Everyone in the family gets a vote, kids included. If it’s a tie, a parent can pick. What you suggest is end-to-end encrypted.
      </Text>
    </Screen>
  );
}

function OptionCard({
  tally,
  unfit,
  mine,
  needed,
  suggestedBy,
  yesPeople,
  busy,
  canPick,
  canRemove,
  onVote,
  onPick,
  onRemove,
}: {
  unfit: string | null;
  tally: OptionTally;
  mine: VoteValue | null;
  needed: number;
  suggestedBy: string;
  yesPeople: { id: string; name: string; color: string | null }[];
  busy: boolean;
  canPick: boolean;
  canRemove: boolean;
  onVote: (v: VoteValue) => void;
  onPick: () => void;
  onRemove: () => void;
}) {
  const { colors, spacing } = useTheme();
  const recipe = RECIPES_BY_ID.get(tally.option.recipeId);
  const name = recipe?.name ?? 'A dish this phone can’t read yet';
  return (
    <Card style={{ gap: spacing.sm, borderWidth: tally.leading ? 2 : 0, borderColor: colors.primary }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
        <PressableScale
          containerStyle={{ flex: 1 }}
          style={{ gap: 2 }}
          scaleTo={0.98}
          disabled={!recipe}
          accessibilityLabel={`${name}, open recipe`}
          onPress={() => recipe && router.push({ pathname: '/meals/recipe/[id]', params: { id: recipe.id } })}>
          {tally.leading ? (
            <Text variant="overline" tone="primary" style={{ fontSize: 11 }}>
              Leading
            </Text>
          ) : null}
          <Text variant="heading" numberOfLines={2}>
            {name}
          </Text>
          {unfit ? (
            <Text variant="caption" tone="danger" style={{ fontWeight: '700' }}>
              ⚠ {unfit}
            </Text>
          ) : null}
          <Text variant="caption" tone="textSecondary">
            {recipe ? `${cuisineLabels[recipe.cuisine]} · ${recipe.kcal} kcal · ${recipe.minutes} min · ` : ''}Suggested by {suggestedBy}
          </Text>
        </PressableScale>
        {canRemove ? (
          <PressableScale onPress={onRemove} hitSlop={6} scaleTo={0.85} accessibilityLabel={`Remove ${name}`} style={styles.iconBtn}>
            <Icon name="close" size={18} color={colors.textMuted} />
          </PressableScale>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <VoteButton icon="thumbs-up" label="Yes" count={tally.yes.length} active={mine === 1} color="#34C759" disabled={busy} onPress={() => onVote(1)} />
        <VoteButton icon="thumbs-down" label="No" count={tally.no.length} active={mine === -1} color="#FF3B30" disabled={busy} onPress={() => onVote(-1)} />
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          {yesPeople.length ? <AvatarStack people={yesPeople} size={24} max={4} ringColor={colors.surface} /> : null}
        </View>
      </View>
      <Text variant="caption" tone="textMuted">
        {tally.yes.length >= needed ? 'Enough yeses, but it’s tied with another idea.' : `${needed - tally.yes.length} more ${needed - tally.yes.length === 1 ? 'yes' : 'yeses'} to agree`}
      </Text>
      {canPick && recipe && !unfit ? <Button label="Choose this for the family" size="sm" variant="ghost" icon="checkmark-circle-outline" onPress={onPick} disabled={busy} /> : null}
    </Card>
  );
}

function VoteButton({
  icon,
  label,
  count,
  active,
  color,
  disabled,
  onPress,
}: {
  icon: 'thumbs-up' | 'thumbs-down';
  label: string;
  count: number;
  active: boolean;
  color: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.9}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${count} so far`}
      accessibilityState={{ selected: active, disabled }}
      style={[styles.vote, { backgroundColor: active ? color : colors.surfaceAlt }]}>
      <Icon name={active ? icon : `${icon}-outline`} size={17} color={active ? '#FFFFFF' : color} />
      <Text variant="bodyStrong" style={{ color: active ? '#FFFFFF' : colors.text, fontVariant: ['tabular-nums'] }}>
        {count}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  vote: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
});
