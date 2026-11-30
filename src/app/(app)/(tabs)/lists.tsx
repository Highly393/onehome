import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { RoundAction, TabHeader } from '@/components/tab-header';
import { Button, Card, Chip, EmptyState, Icon, QueryState, Screen, Text, TextField, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useListMutations, useLists } from '@/features/lists/api';
import { listKindMeta } from '@/features/lists/kinds';
import { timeAgo } from '@/lib/dates';
import type { ListKind } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

export default function ListsScreen() {
  const { colors, spacing, radius } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const lists = useLists(household.id);
  const { create } = useListMutations(household.id);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ListKind>('grocery');

  const submit = () => {
    if (!name.trim()) return;
    create.mutate(
      { name: name.trim(), kind },
      {
        onSuccess: (id) => {
          setAdding(false);
          setName('');
          router.push({ pathname: '/list/[id]', params: { id } });
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <Screen edgeTop onRefresh={() => lists.refetch()} refreshing={lists.isRefetching}>
      <TabHeader
        title="Lists"
        subtitle={household.name}
        action={can.createList(household.role) ? <RoundAction icon="add" label="New list" onPress={() => setAdding((a) => !a)} testID="lists-add" /> : undefined}
      />
      {adding ? (
        <Card style={{ gap: spacing.md }}>
          <TextField label="List name" placeholder="e.g. Weekly shop" value={name} onChangeText={setName} autoFocus maxLength={60} returnKeyType="done" onSubmitEditing={submit} testID="list-name" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(Object.keys(listKindMeta) as ListKind[]).map((k) => (
              <Chip key={k} label={listKindMeta[k].label} icon={listKindMeta[k].icon} selected={kind === k} onPress={() => setKind(k)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Button label="Cancel" variant="secondary" onPress={() => setAdding(false)} style={{ flex: 1 }} size="sm" />
            <Button label="Create list" onPress={submit} loading={create.isPending} disabled={!name.trim()} style={{ flex: 1 }} size="sm" testID="list-create" />
          </View>
        </Card>
      ) : null}
      <QueryState
        query={lists}
        isEmpty={(d) => d.length === 0}
        empty={
          !adding ? (
            <EmptyState
              icon="cart-outline"
              title="No lists yet"
              message="Create a grocery list and everyone can add to it and tick things off."
              actionLabel={can.createList(household.role) ? 'New list' : undefined}
              onAction={() => setAdding(true)}
            />
          ) : null
        }>
        {(data) => (
          <View style={{ gap: spacing.md }}>
            {data.map((l) => {
              const meta = listKindMeta[l.kind];
              const progress = l.total ? (l.total - l.open) / l.total : 0;
              return (
                <Card key={l.id} onPress={() => router.push({ pathname: '/list/[id]', params: { id: l.id } })} accessibilityLabel={`${l.name}, ${l.open} items to get`} style={{ gap: spacing.md }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 10 }}>
                      <Icon name={meta.icon} size={20} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="heading" numberOfLines={1}>
                        {l.name}
                      </Text>
                      <Text variant="caption" tone="textSecondary">
                        {l.open ? `${l.open} to get` : l.total ? 'All done' : 'Empty'} · updated {timeAgo(new Date(l.updated_at))}
                      </Text>
                    </View>
                    <Icon name="chevron-forward" size={18} color={colors.textMuted} />
                  </View>
                  {l.total ? (
                    <View style={{ height: 4, backgroundColor: colors.surfaceAlt, borderRadius: 2, overflow: 'hidden' }}>
                      <View style={{ width: `${Math.round(progress * 100)}%`, height: 4, backgroundColor: colors.primary }} />
                    </View>
                  ) : null}
                </Card>
              );
            })}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
