import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Chip, ChipRow, EmptyState, Icon, QueryState, Screen, Text, TextField } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { filterLibrary, libraryKindMeta, libraryKinds, useLibrary } from '@/features/library/api';
import { timeAgo } from '@/lib/dates';
import type { LibraryKind } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

export default function Library() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const library = useLibrary(household.id);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<LibraryKind | 'all'>('all');
  const canAdd = can.addLibraryItem(household.role);

  return (
    <Screen onRefresh={() => library.refetch()} refreshing={library.isRefetching}>
      <Stack.Screen
        options={{
          headerRight: canAdd
            ? () => (
                <Pressable accessibilityRole="button" accessibilityLabel="Add to library" onPress={() => router.push('/library/edit')} hitSlop={10} testID="library-add">
                  <Icon name="add-circle" size={26} color={colors.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <QueryState
        query={library}
        isEmpty={(d) => d.length === 0}
        empty={
          <EmptyState
            icon="library-outline"
            scene="books"
            title="Your family library is empty"
            message="Keep useful things in one place: the Wi-Fi password, the doctor's number, school links, or where the spare key is."
            actionLabel={canAdd ? 'Add the first item' : undefined}
            onAction={() => router.push('/library/edit')}
          />
        }>
        {(data) => {
          const items = filterLibrary(data, query, kind);
          return (
            <View style={{ gap: spacing.md }}>
              <TextField label="Search" placeholder="Search titles and notes" value={query} onChangeText={setQuery} autoCapitalize="none" returnKeyType="search" />
              <ChipRow>
                <Chip label="All" selected={kind === 'all'} onPress={() => setKind('all')} />
                {libraryKinds.map((k) => (
                  <Chip key={k} label={libraryKindMeta[k].label} icon={libraryKindMeta[k].icon} selected={kind === k} onPress={() => setKind(k)} />
                ))}
              </ChipRow>
              {items.length === 0 ? (
                <Text tone="textSecondary" align="center">Nothing matches that search.</Text>
              ) : (
                items.map((item) => (
                  <Card key={item.id} onPress={() => router.push({ pathname: '/library/[id]', params: { id: item.id } })} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={libraryKindMeta[item.kind].icon} size={20} color={colors.primary} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text variant="heading" numberOfLines={1} style={{ flexShrink: 1 }}>{item.title}</Text>
                        {item.adults_only ? <Icon name="lock-closed" size={14} color={colors.textMuted} /> : null}
                      </View>
                      <Text variant="caption" tone="textSecondary" numberOfLines={1}>
                        {item.kind === 'link' && item.url ? item.url.replace(/^https:\/\//, '') : item.body || libraryKindMeta[item.kind].label}
                      </Text>
                    </View>
                    <Text variant="caption" tone="textMuted">{timeAgo(new Date(item.updated_at))}</Text>
                  </Card>
                ))
              )}
            </View>
          );
        }}
      </QueryState>
    </Screen>
  );
}
