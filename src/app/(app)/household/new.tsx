import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Screen, TextField, useToast } from '@/components/ui';
import { useHouseholdMutations } from '@/features/household/api';
import { useHousehold } from '@/features/household/household-provider';
import { householdKinds } from '@/features/household/kinds';
import { deviceTimeZone } from '@/lib/dates';
import type { HouseholdKind } from '@/lib/models';
import { householdNameSchema } from '@/lib/validation';

export default function NewHousehold() {
  const toast = useToast();
  const { create } = useHouseholdMutations();
  const { select, refetch } = useHousehold();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<HouseholdKind>('family');
  const [error, setError] = useState<string>();

  const submit = () => {
    const r = householdNameSchema.safeParse(name);
    if (!r.success) return setError(r.error.issues[0]?.message);
    create.mutate(
      { name: r.data, kind, timezone: deviceTimeZone() },
      {
        onSuccess: async (id) => {
          select(id);
          await refetch();
          toast.success(`${r.data} created`);
          if (router.canDismiss()) router.dismissAll();
          else router.replace('/');
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <Screen footer={<Button label="Create household" onPress={submit} loading={create.isPending} />}>
      <TextField label="Household name" value={name} onChangeText={setName} error={error} maxLength={60} autoFocus />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {householdKinds.map((k) => <Chip key={k.value} label={k.label} icon={k.icon} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
      </View>
    </Screen>
  );
}
