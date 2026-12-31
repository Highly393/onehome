import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Alert, View } from 'react-native';

import { close } from '@/lib/close';
import { Avatar, Button, ErrorState, Icon, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useAnnouncement, useAnnouncementMutations } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { formatDateTime } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

export default function AnnouncementDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const announcement = useAnnouncement(id);
  const { markRead, remove } = useAnnouncementMutations(household.id);

  useEffect(() => {
    if (announcement.data) markRead.mutate([announcement.data.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announcement.data?.id]);

  if (announcement.isPending) return <Screen><SkeletonList rows={3} /></Screen>;
  if (announcement.error || !announcement.data) return <Screen><ErrorState message={toUserMessage(announcement.error)} onRetry={() => announcement.refetch()} /></Screen>;

  const a = announcement.data;
  const author = a.author_id ? household.membersById.get(a.author_id) : undefined;
  const canEdit = a.author_id === userId || can.editAnything(household.role);

  return (
    <Screen>
      {a.is_important ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Icon name="alert-circle" size={16} color={colors.warning} />
          <Text variant="overline" tone="warning">Important</Text>
        </View>
      ) : null}
      <Text variant="title">{a.title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Avatar name={author?.profile?.display_name} color={author?.profile?.avatar_color} size={28} />
        <Text variant="caption" tone="textSecondary">
          {author?.profile?.display_name ?? 'Former member'} · {formatDateTime(new Date(a.created_at))}
          {a.updated_at !== a.created_at ? ' · edited' : ''}
        </Text>
      </View>
      <Text selectable style={{ fontSize: 16, lineHeight: 24 }}>{a.body}</Text>
      {canEdit ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          <Button label="Edit" variant="secondary" icon="create-outline" onPress={() => router.push({ pathname: '/announcement/edit', params: { id: a.id } })} />
          <Button
            label="Delete"
            variant="danger"
            icon="trash-outline"
            loading={remove.isPending}
            onPress={() =>
              Alert.alert('Delete announcement?', 'It will be removed for everyone.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(a.id, { onSuccess: () => { toast.success('Deleted'); close(); }, onError: (e) => toast.error(e) }) },
              ])
            }
          />
        </View>
      ) : null}
    </Screen>
  );
}
