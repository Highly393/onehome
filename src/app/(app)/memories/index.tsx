import { router, Stack } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Card, EmptyState, Icon, QueryState, Screen, SectionHeader, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useMemories } from '@/features/memories/api';
import { groupByMonth, type Memory, onThisDay, parseDay, photoCount, sortPhotos } from '@/features/memories/logic';
import { MemoryCover } from '@/features/memories/photos';
import { formatDate } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';
import { pastel } from '@/theme/tokens';

export default function Memories() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const memories = useMemories(household.id);
  const canShare = can.shareMemories(household.role);

  if (!canShare) {
    return (
      <Screen>
        <EmptyState icon="images-outline" scene="photos" title="Family memories" message="Memories are shared between family members only." />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={() => memories.refetch()} refreshing={memories.isRefetching}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Add a memory" onPress={() => router.push('/memories/edit')} hitSlop={10} testID="memories-add">
              <Icon name="add-circle" size={26} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      <QueryState
        query={memories}
        isEmpty={(d) => d.length === 0}
        empty={
          <EmptyState
            icon="images-outline"
            scene="photos"
            title="Keep your family’s best moments"
            message="Add photos from a trip, a day out or a birthday. Only your family can see them, and they’re encrypted on your phone before they’re uploaded."
            actionLabel="Add the first memory"
            onAction={() => router.push('/memories/edit')}
          />
        }>
        {(data) => {
          const today = onThisDay(data);
          return (
            <View style={{ gap: spacing.lg }}>
              {today.length ? (
                <View style={{ gap: spacing.sm }}>
                  <SectionHeader title="On this day" />
                  {today.map((m) => (
                    <MemoryCard key={m.id} memory={m} tint={pastel.butter} eyebrow={m.yearsAgo === 1 ? 'A year ago today' : `${m.yearsAgo} years ago today`} />
                  ))}
                </View>
              ) : null}
              {groupByMonth(data).map((g) => (
                <View key={g.key} style={{ gap: spacing.sm }}>
                  <SectionHeader title={g.label} />
                  {g.items.map((m) => (
                    <MemoryCard key={m.id} memory={m} />
                  ))}
                </View>
              ))}
            </View>
          );
        }}
      </QueryState>
    </Screen>
  );
}

function MemoryCard({ memory, eyebrow, tint }: { memory: Memory; eyebrow?: string; tint?: string }) {
  const { colors } = useTheme();
  const userId = useUserId();
  const household = useCurrentHousehold();
  const photos = sortPhotos(memory.photos);
  const hearted = memory.hearts.includes(userId ?? '');
  const author = household.membersById.get(memory.created_by)?.profile?.display_name;
  return (
    <Card
      onPress={() => router.push({ pathname: '/memories/[id]', params: { id: memory.id } })}
      accessibilityLabel={`${memory.title}, ${photoCount(photos.length)}`}
      style={{ gap: 10, ...(tint ? { borderWidth: 2, borderColor: tint } : null) }}>
      {eyebrow ? <Text variant="caption" style={{ color: colors.textSecondary, fontWeight: '600' }}>{eyebrow}</Text> : null}
      <MemoryCover photos={photos} />
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading" numberOfLines={2}>{memory.title}</Text>
          <Text variant="caption" tone="textSecondary" numberOfLines={1}>
            {[memory.place, formatDate(parseDay(memory.happened_on), { day: 'numeric', month: 'short', year: 'numeric' }), author].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {memory.hearts.length ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name={hearted ? 'heart' : 'heart-outline'} size={16} color={hearted ? colors.danger : colors.textMuted} />
            <Text variant="caption" tone="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>{memory.hearts.length}</Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}
