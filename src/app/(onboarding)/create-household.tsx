import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { BackButton } from '@/components/back-button';
import { ScreenTitle } from '@/components/brand';
import { Button, Chip, Screen, Text, TextField, useToast } from '@/components/ui';
import { useHouseholdMutations } from '@/features/household/api';
import { useHousehold } from '@/features/household/household-provider';
import { householdKinds } from '@/features/household/kinds';
import { deviceTimeZone } from '@/lib/dates';
import type { HouseholdKind } from '@/lib/models';
import { householdNameSchema, validate } from '@/lib/validation';

const TITLES = ['Mum', 'Dad', 'Parent', 'Partner', 'Grandparent', 'Guardian'];

export default function CreateHousehold() {
  const toast = useToast();
  const { create } = useHouseholdMutations();
  const { select, refetch } = useHousehold();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<HouseholdKind>('family');
  const [title, setTitle] = useState<string>('');
  const [error, setError] = useState<string>();

  const submit = () => {
    const result = validate(householdNameSchema, name);
    if (!result.ok) return setError(Object.values(result.errors)[0]);
    setError(undefined);
    create.mutate(
      { name: result.data, kind, timezone: deviceTimeZone(), title },
      {
        onSuccess: async (id) => {
          select(id);
          await refetch();
          router.replace('/invite-family');
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <Screen edgeTop footer={<Button label="Create household" onPress={submit} loading={create.isPending} testID="create-household-submit" />}>
      <BackButton />
      <ScreenTitle step="Step 1 of 3" title="Name your household" subtitle="This is how it appears to everyone you invite." />
      <TextField
        label="Household name"
        placeholder="e.g. The Rahman Family"
        value={name}
        onChangeText={setName}
        error={error}
        maxLength={60}
        autoCapitalize="words"
        testID="create-household-name"
      />
      <View style={{ gap: 10 }}>
        <Text variant="caption" tone="textSecondary">
          What kind of home is it?
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {householdKinds.map((k) => (
            <Chip key={k.value} label={k.label} icon={k.icon} selected={kind === k.value} onPress={() => setKind(k.value)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 10 }}>
        <Text variant="caption" tone="textSecondary">
          Your role in the family (optional)
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TITLES.map((t) => (
            <Chip key={t} label={t} selected={title === t} onPress={() => setTitle(title === t ? '' : t)} />
          ))}
        </View>
        <Text variant="caption" tone="textMuted">
          You’ll be the household owner, with full control over members and settings.
        </Text>
      </View>
    </Screen>
  );
}
