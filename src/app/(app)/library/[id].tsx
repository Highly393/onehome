import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Linking, Pressable, View } from 'react-native';

import { Button, Card, Icon, QueryState, Screen, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { libraryKindMeta, useLibraryItem, useLibraryMutations } from '@/features/library/api';
import { formatDateTime } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

export default function LibraryItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const item = useLibraryItem(id);
  const { remove } = useLibraryMutations(household.id);

  return (
    <Screen>
      <QueryState query={item}>
        {(data) => {
          const mine = data.created_by === userId;
          const canEdit = mine || can.manageHousehold(household.role);
          const author = data.created_by ? household.membersById.get(data.created_by)?.profile?.display_name : undefined;
          const confirmDelete = () =>
            Alert.alert('Delete this item?', 'It will be removed for everyone in the household.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () =>
                  remove.mutate(data.id, {
                    onSuccess: () => {
                      toast.success('Deleted');
                      router.back();
                    },
                    onError: (e) => toast.error(e),
                  }),
              },
            ]);
          return (
            <View style={{ gap: spacing.lg }}>
              <Stack.Screen
                options={{
                  title: libraryKindMeta[data.kind].label,
                  headerRight: canEdit
                    ? () => (
                        <Pressable accessibilityRole="button" accessibilityLabel="Edit" hitSlop={10} onPress={() => router.push({ pathname: '/library/edit', params: { id: data.id } })}>
                          <Icon name="create-outline" size={24} color={colors.primary} />
                        </Pressable>
                      )
                    : undefined,
                }}
              />
              <View style={{ gap: 6 }}>
                <Text variant="title">{data.title}</Text>
                <Text variant="caption" tone="textMuted">
                  Added by {author ?? 'a former member'} · updated {formatDateTime(new Date(data.updated_at))}
                  {data.adults_only ? ' · Adults only' : ''}
                </Text>
              </View>
              {data.url ? (
                <Card onPress={() => Linking.openURL(data.url!)} accessibilityLabel={`Open ${data.url}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Icon name="open-outline" size={20} color={colors.primary} />
                  <Text style={{ flex: 1, color: colors.primary }} numberOfLines={2}>{data.url}</Text>
                </Card>
              ) : null}
              {data.body ? (
                <Card>
                  <Text selectable>{data.body}</Text>
                </Card>
              ) : null}
              {canEdit ? <Button label="Delete" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
            </View>
          );
        }}
      </QueryState>
    </Screen>
  );
}
