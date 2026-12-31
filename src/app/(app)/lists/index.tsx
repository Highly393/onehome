import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { HeroButton, TabScreen } from '@/components/tab-screen';
import { Button, Card, Chip, DotMeter, EmptyState, Icon, QueryState, Text, TextField, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useListMutations, useLists } from '@/features/lists/api';
import { listKindMeta } from '@/features/lists/kinds';
import { timeAgo } from '@/lib/dates';
import type { ListKind } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';
import { pastel, pastelInk } from '@/theme/tokens';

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
    if (!name.trim() || create.isPending) return;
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
    <TabScreen
      sock="lists"
      tabBar={false}
      onRefresh={() => lists.refetch()}
      refreshing={lists.isRefetching}
      hero={{
        word: 'Lists',
        left: router.canGoBack() ? <HeroButton icon="chevron-back" label="Go back" onPress={() => router.back()} color={pastelInk.mint} /> : undefined,
        color: pastel.mint,
        icon: 'cart',
        scene: 'basket',
        sub: 'Shared with the family',
        stat: lists.data ? { value: lists.data.length, label: lists.data.length === 1 ? 'list' : 'lists' } : undefined,
        actions: can.createList(household.role) ? (
          <HeroButton icon={adding ? 'close' : 'add'} label="New list" onPress={() => setAdding((a) => !a)} testID="lists-add" color={pastelInk.mint} />
        ) : null,
      }}>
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
              scene="basket"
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
                    <View style={{ backgroundColor: meta.tile, borderRadius: radius.sm + 2, borderCurve: 'continuous', width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={meta.filled} size={20} color="#FFFFFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="heading" numberOfLines={1}>
                        {l.name}
                      </Text>
                      <Text variant="caption" tone="textSecondary">
                        {l.open ? `${l.open} to get` : l.total ? 'All done' : 'Nothing on it yet'} · {timeAgo(new Date(l.updated_at))}
                      </Text>
                    </View>
                    {l.total && !l.open ? (
                      <Icon name="checkmark-circle" size={22} color="#34C759" />
                    ) : (
                      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
                    )}
                  </View>
                  {l.total ? (
                    <DotMeter value={progress} color={progress === 1 ? '#34C759' : meta.tile} dot={5} />
                  ) : null}
                </Card>
              );
            })}
          </View>
        )}
      </QueryState>
    </TabScreen>
  );
}
