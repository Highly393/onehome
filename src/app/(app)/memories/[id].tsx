import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { close } from '@/lib/close';
import { AvatarStack, Button, Card, Icon, QueryState, Screen, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useMemory, useMemoryMutations } from '@/features/memories/api';
import { parseDay, photoCount, sortPhotos } from '@/features/memories/logic';
import { PhotoGrid, PhotoViewer } from '@/features/memories/photos';
import { formatDate } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

export default function MemoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const memory = useMemory(id);
  const { remove, heart } = useMemoryMutations(household.id);
  const [viewing, setViewing] = useState<number | null>(null);

  return (
    <Screen onRefresh={() => memory.refetch()} refreshing={memory.isRefetching}>
      <QueryState query={memory}>
        {(data) => {
          const photos = sortPhotos(data.photos);
          const mine = data.created_by === userId;
          const canDelete = mine || can.manageHousehold(household.role);
          const author = household.membersById.get(data.created_by)?.profile?.display_name;
          const hearted = data.hearts.includes(userId ?? '');
          const heartNames = data.hearts.map((u) => household.membersById.get(u)?.profile).filter((p) => !!p);
          const toggleHeart = () => {
            haptics.light();
            heart.mutate({ memoryId: data.id, userId, on: !hearted }, { onError: (e) => toast.error(e) });
          };
          const confirmDelete = () =>
            Alert.alert('Delete this memory?', `Its ${photoCount(photos.length)} will be removed for everyone in the family.`, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () =>
                  remove.mutate(data, {
                    onSuccess: () => {
                      toast.success('Memory deleted');
                      close();
                    },
                    onError: (e) => toast.error(e),
                  }),
              },
            ]);
          return (
            <View style={{ gap: spacing.lg }}>
              <Stack.Screen
                options={{
                  title: 'Memory',
                  headerRight: mine
                    ? () => (
                        <Pressable accessibilityRole="button" accessibilityLabel="Edit memory" hitSlop={10} onPress={() => router.push({ pathname: '/memories/edit', params: { id: data.id } })}>
                          <Icon name="create-outline" size={24} color={colors.primary} />
                        </Pressable>
                      )
                    : undefined,
                }}
              />
              <View style={{ gap: 6 }}>
                <Text variant="title">{data.title}</Text>
                <Text variant="caption" tone="textSecondary">
                  {[data.place, formatDate(parseDay(data.happened_on), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ')}
                </Text>
                <Text variant="caption" tone="textMuted">
                  Shared by {author ?? 'a family member'} · {photoCount(photos.length)}
                </Text>
              </View>

              {data.note ? (
                <Card>
                  <Text selectable>{data.note}</Text>
                </Card>
              ) : null}

              <PhotoGrid photos={photos} onOpen={setViewing} />

              <Card onPress={toggleHeart} accessibilityLabel={hearted ? 'Remove your heart' : 'Heart this memory'} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Icon name={hearted ? 'heart' : 'heart-outline'} size={26} color={hearted ? colors.danger : colors.textSecondary} />
                <Text style={{ flex: 1 }} tone={hearted ? 'text' : 'textSecondary'}>
                  {data.hearts.length === 0 ? 'Be the first to love this' : hearted && data.hearts.length === 1 ? 'You love this' : `${data.hearts.length} love this`}
                </Text>
                {heartNames.length ? <AvatarStack people={heartNames.map((p) => ({ id: p!.id, name: p!.display_name, color: p!.avatar_color }))} size={26} ringColor={colors.surface} /> : null}
              </Card>

              <Text variant="caption" tone="textMuted" align="center">
                Only {household.name} family members can see this memory. Photos are encrypted on the phone that shared them.
              </Text>

              {canDelete ? <Button label="Delete memory" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}

              <PhotoViewer photos={photos} index={viewing} onClose={() => setViewing(null)} />
            </View>
          );
        }}
      </QueryState>
    </Screen>
  );
}
