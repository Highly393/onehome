import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { close } from '@/lib/close';
import { Button, Chip, ErrorState, Screen, SkeletonList, Text, TextField, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useReward, useRewardMutations, type Reward } from '@/features/rewards/api';
import { toUserMessage } from '@/lib/errors';
import { titleSchema } from '@/lib/validation';

const COST_PRESETS = [10, 25, 50, 100, 200];
const IDEAS = ['30 min extra screen time', 'Pick tonight’s dinner', 'Ice cream trip', 'Stay up 30 min later', 'Movie night pick'];

export default function EditReward() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useReward(id ?? null);
  if (id && existing.isPending) return <Screen><SkeletonList rows={3} /></Screen>;
  if (id && (existing.error || !existing.data)) {
    return <Screen><ErrorState message={toUserMessage(existing.error)} onRetry={() => existing.refetch()} /></Screen>;
  }
  return <RewardForm id={id} existing={existing.data ?? null} />;
}

function RewardForm({ id, existing }: { id?: string; existing: Reward | null }) {
  const household = useCurrentHousehold();
  const toast = useToast();
  const { save, remove } = useRewardMutations(household.id);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [cost, setCost] = useState(String(existing?.cost ?? 25));
  const [error, setError] = useState<string>();
  const [costError, setCostError] = useState<string>();

  const submit = () => {
    const t = titleSchema.safeParse(title);
    if (!t.success) return setError(t.error.issues[0]?.message);
    setError(undefined);
    const n = Number.parseInt(cost, 10);
    if (!Number.isFinite(n) || n < 1 || n > 100000) return setCostError('Choose between 1 and 100,000 points');
    setCostError(undefined);
    save.mutate(
      { id, input: { title: t.data, cost: n } },
      { onSuccess: () => { toast.success(id ? 'Reward updated' : 'Reward added'); close(); }, onError: (e) => toast.error(e) },
    );
  };

  const confirmDelete = () =>
    Alert.alert('Remove this reward?', 'Claims already made keep their history.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => remove.mutate(id!, { onSuccess: () => { toast.success('Reward removed'); close(); }, onError: (e) => toast.error(e) }),
      },
    ]);

  return (
    <Screen
      footer={
        <View style={{ gap: 8 }}>
          <Button label={id ? 'Save changes' : 'Add reward'} onPress={submit} loading={save.isPending} testID="reward-save" />
          {id ? <Button label="Remove reward" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
        </View>
      }>
      <Stack.Screen options={{ title: id ? 'Edit reward' : 'New reward' }} />
      <TextField label="Reward" placeholder="e.g. Extra screen time" value={title} onChangeText={setTitle} error={error} maxLength={120} testID="reward-title" />
      {!id && !title ? (
        <View style={{ gap: 8 }}>
          <Text variant="caption" tone="textSecondary">Ideas</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {IDEAS.map((i) => <Chip key={i} label={i} onPress={() => setTitle(i)} />)}
          </View>
        </View>
      ) : null}
      <TextField label="Cost in points" value={cost} onChangeText={(v) => setCost(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" error={costError} maxLength={6} testID="reward-cost" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {COST_PRESETS.map((c) => <Chip key={c} label={`★ ${c}`} selected={cost === String(c)} onPress={() => setCost(String(c))} />)}
      </View>
      <Text variant="caption" tone="textMuted">The reward’s name is encrypted on this phone; only your family can read it.</Text>
    </Screen>
  );
}
