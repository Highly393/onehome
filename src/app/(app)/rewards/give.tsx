import { Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { close } from '@/lib/close';
import { Button, Chip, Screen, Segmented, Text, TextField, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { MemberPicker } from '@/features/household/member-picker';
import { useRewardMutations } from '@/features/rewards/api';
import { pointsLabel } from '@/features/rewards/points';

const AMOUNTS = [1, 5, 10, 20, 50];

/** A parent gives bonus points, or takes some away, with an optional note. */
export default function GivePoints() {
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const { give } = useRewardMutations(household.id);
  const others = household.members.filter((m) => m.user_id !== userId && m.role !== 'helper').map((m) => m.user_id);
  const [who, setWho] = useState<string[]>(() => {
    const kids = household.members.filter((m) => m.role === 'child' || m.role === 'teen');
    return kids.length === 1 ? [kids[0]!.user_id] : [];
  });
  const [mode, setMode] = useState<'give' | 'take'>('give');
  const [amount, setAmount] = useState(5);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();

  const submit = () => {
    if (!who[0]) return setError('Choose who gets the points');
    setError(undefined);
    const name = household.membersById.get(who[0])?.profile?.display_name ?? 'them';
    give.mutate(
      { userId: who[0], amount: mode === 'give' ? amount : -amount, note: note.trim() || null },
      {
        onSuccess: () => {
          toast.success(mode === 'give' ? `${pointsLabel(amount)} for ${name}` : `${pointsLabel(amount)} taken from ${name}`);
          close();
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <Screen footer={<Button label={mode === 'give' ? 'Give points' : 'Take points away'} onPress={submit} loading={give.isPending} testID="give-save" />}>
      <Stack.Screen options={{ title: 'Give points' }} />
      <MemberPicker label="Who for?" value={who} onChange={setWho} allowed={others} />
      {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'give', label: 'Bonus' },
          { value: 'take', label: 'Take away' },
        ]}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {AMOUNTS.map((a) => <Chip key={a} label={`★ ${a}`} selected={amount === a} onPress={() => setAmount(a)} />)}
      </View>
      <TextField label="Note (optional)" placeholder={mode === 'give' ? 'e.g. Helped Grandma without being asked' : 'e.g. Left bikes in the rain'} value={note} onChangeText={setNote} maxLength={200} />
    </Screen>
  );
}
