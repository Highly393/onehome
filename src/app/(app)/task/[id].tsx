import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Button, Card, Divider, ErrorState, Icon, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useEvent } from '@/features/calendar/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { earnedMessage, pointsLabel } from '@/features/rewards/points';
import { isOverdue, priorityMeta, useTask, useTaskMutations } from '@/features/tasks/api';
import { formatDateTime, timeAgo } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

function Row({ icon, label, value, tone }: { icon: Parameters<typeof Icon>[0]['name']; label: string; value: string; tone?: 'danger' }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Icon name={icon} size={18} color={tone ? colors.danger : colors.primary} />
      <Text variant="caption" tone="textSecondary" style={{ width: 84 }}>{label}</Text>
      <Text style={{ flex: 1 }} tone={tone ?? 'text'}>{value}</Text>
    </View>
  );
}

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { spacing, colors } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const task = useTask(id);
  const linked = useEvent(task.data?.event_id ?? null);
  const { toggle } = useTaskMutations(household.id);

  if (task.isPending) return <Screen><SkeletonList rows={4} /></Screen>;
  if (task.error || !task.data) return <Screen><ErrorState message={toUserMessage(task.error)} onRetry={() => task.refetch()} /></Screen>;

  const t = task.data;
  const assignee = t.assignee_id ? household.membersById.get(t.assignee_id) : undefined;
  const creator = t.created_by ? household.membersById.get(t.created_by) : undefined;
  const completer = t.completed_by ? household.membersById.get(t.completed_by) : undefined;
  const done = t.status === 'done';
  const overdue = isOverdue(t);
  const canToggle = t.assignee_id === userId || t.created_by === userId || can.editTaskDetails(household.role);
  const canEdit = t.created_by === userId || can.editTaskDetails(household.role);

  return (
    <Screen>
      <Text variant="title" style={done ? { textDecorationLine: 'line-through' } : undefined}>{t.title}</Text>
      {done ? (
        <Text tone="primary" variant="bodyStrong">
          Completed {t.completed_at ? timeAgo(new Date(t.completed_at)) : ''}{completer ? ` by ${completer.profile?.display_name}` : ''}
        </Text>
      ) : null}
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="person-outline" size={18} color={colors.primary} />
          <Text variant="caption" tone="textSecondary" style={{ width: 84 }}>Assigned to</Text>
          {assignee ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Avatar name={assignee.profile?.display_name} color={assignee.profile?.avatar_color} size={24} />
              <Text>{assignee.profile?.display_name}</Text>
            </View>
          ) : (
            <Text tone="textMuted" style={{ flex: 1 }}>Anyone</Text>
          )}
        </View>
        <Divider />
        <Row icon="calendar-outline" label="Due" value={t.due_at ? formatDateTime(new Date(t.due_at)) : 'No due date'} tone={overdue ? 'danger' : undefined} />
        <Divider />
        <Row icon="flag-outline" label="Priority" value={priorityMeta[t.priority].label} />
        {t.recurrence !== 'none' ? (<><Divider /><Row icon="repeat" label="Repeats" value={t.recurrence[0]!.toUpperCase() + t.recurrence.slice(1)} /></>) : null}
        {t.category ? (<><Divider /><Row icon="pricetag-outline" label="Category" value={t.category} /></>) : null}
        {t.points > 0 ? (<><Divider /><Row icon="star-outline" label="Points" value={pointsLabel(t.points)} /></>) : null}
      </Card>
      {linked.data ? (
        <Card onPress={() => router.push({ pathname: '/event/[id]', params: { id: linked.data.id } })} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="calendar" size={18} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" tone="textSecondary">For event</Text>
            <Text variant="bodyStrong">{linked.data.title}</Text>
          </View>
        </Card>
      ) : null}
      {t.description ? <Card><Text tone="textSecondary" selectable>{t.description}</Text></Card> : null}
      <View style={{ gap: spacing.sm }}>
        {canToggle ? (
          <Button
            label={done ? 'Mark as not done' : 'Mark complete'}
            icon={done ? 'refresh' : 'checkmark'}
            variant={done ? 'secondary' : 'primary'}
            loading={toggle.isPending}
            onPress={() => toggle.mutate(t, { onSuccess: () => { task.refetch(); if (!done) toast.success(earnedMessage(t.points, can.editTaskDetails(household.role), (t.assignee_id ?? userId) === userId) ?? 'Nice work'); }, onError: (e) => toast.error(e) })}
            testID="task-toggle"
          />
        ) : null}
        {canEdit ? <Button label="Edit task" variant="secondary" icon="create-outline" onPress={() => router.push({ pathname: '/task/edit', params: { id: t.id } })} /> : null}
        {!done ? (
          <Button label="Remind me" variant="ghost" icon="alarm-outline" onPress={() => router.push({ pathname: '/reminder/edit', params: { taskId: t.id, title: t.title, at: t.due_at ?? undefined } })} />
        ) : null}
      </View>
      {creator ? <Text variant="caption" tone="textMuted" align="center">Created by {creator.profile?.display_name} · {timeAgo(new Date(t.created_at))}</Text> : null}
    </Screen>
  );
}
