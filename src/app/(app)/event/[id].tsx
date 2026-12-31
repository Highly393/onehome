import { router, Stack, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Button, Card, Divider, ErrorState, Icon, Screen, SectionHeader, SkeletonList, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { categoryMeta, useEvent } from '@/features/calendar/api';
import { expandOccurrences } from '@/features/calendar/recurrence';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { useEventTasks } from '@/features/tasks/api';
import { TaskItem } from '@/features/tasks/task-item';
import { formatDate, formatTime } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

const REPEAT_LABEL = { none: '', daily: 'Repeats daily', weekly: 'Repeats weekly', monthly: 'Repeats monthly', yearly: 'Repeats every year' } as const;

export default function EventDetail() {
  const { id, at } = useLocalSearchParams<{ id: string; at?: string }>();
  const { colors, spacing, radius } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const event = useEvent(id);
  const tasks = useEventTasks(id);

  if (event.isPending) return <Screen><SkeletonList rows={4} /></Screen>;
  if (event.error || !event.data) return <Screen><ErrorState message={toUserMessage(event.error)} onRetry={() => event.refetch()} /></Screen>;

  const e = event.data;
  const meta = categoryMeta[e.category];
  // Show the tapped occurrence's date for recurring events.
  const duration = new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime();
  // `at` can be out of date once the event has been edited, so it only counts
  // while the series still has an occurrence exactly then.
  const tapped = at ? new Date(at) : null;
  const stillThere = !!tapped && e.recurrence !== 'none' && expandOccurrences([e], tapped, tapped).some((o) => o.start.getTime() === tapped.getTime());
  const start = stillThere ? tapped : new Date(e.starts_at);
  const end = new Date(start.getTime() + duration);
  const canEdit = e.created_by === userId || can.editAnything(household.role);
  const creator = e.created_by ? household.membersById.get(e.created_by) : undefined;
  const sameDay = start.toDateString() === end.toDateString();

  return (
    <Screen>
      <Stack.Screen options={{ title: meta.label }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ backgroundColor: meta.color, borderRadius: radius.md, padding: 12 }}>
          <Icon name={meta.icon} size={24} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="title">{e.title}</Text>
          {REPEAT_LABEL[e.recurrence] ? (
            <Text variant="caption" tone="textSecondary">
              {REPEAT_LABEL[e.recurrence]}
              {e.recurrence_until ? ` until ${formatDate(new Date(`${e.recurrence_until}T00:00:00`))}` : ''}
            </Text>
          ) : null}
        </View>
      </View>

      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="time-outline" size={18} color={colors.primary} />
          <Text style={{ flex: 1 }}>
            {e.all_day
              ? sameDay ? `${formatDate(start, { weekday: 'long', day: 'numeric', month: 'long' })} · All day` : `${formatDate(start)} – ${formatDate(end)} · All day`
              : sameDay
                ? `${formatDate(start, { weekday: 'long', day: 'numeric', month: 'long' })}\n${formatTime(start)} – ${formatTime(end)}`
                : `${formatDate(start)} ${formatTime(start)} – ${formatDate(end)} ${formatTime(end)}`}
          </Text>
        </View>
        {e.location ? (
          <>
            <Divider />
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Icon name="location-outline" size={18} color={colors.primary} />
              <Text style={{ flex: 1 }} selectable>{e.location}</Text>
            </View>
          </>
        ) : null}
        {e.description ? (
          <>
            <Divider />
            <Text tone="textSecondary" selectable>{e.description}</Text>
          </>
        ) : null}
      </Card>

      <SectionHeader title="Who’s involved" />
      {e.event_members.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          {e.event_members.map((m) => {
            const member = household.membersById.get(m.user_id);
            return (
              <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: radius.pill, paddingRight: 12, padding: 3 }}>
                <Avatar name={member?.profile?.display_name} color={member?.profile?.avatar_color} size={28} />
                <Text variant="caption">{member?.profile?.display_name ?? 'Former member'}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text tone="textMuted">The whole household.</Text>
      )}

      <SectionHeader
        title="Related tasks"
        action={can.createTask(household.role) ? 'Add task' : undefined}
        onAction={() => router.push({ pathname: '/task/edit', params: { eventId: e.id, due: start.toISOString() } })}
      />
      {tasks.data?.length ? (
        <View style={{ gap: spacing.sm }}>
          {tasks.data.map((t) => <TaskItem key={t.id} task={t} />)}
        </View>
      ) : (
        <Text tone="textMuted">No tasks linked yet, such as packing a bag or booking a taxi.</Text>
      )}

      <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
        <Button
          label="Remind me"
          icon="alarm-outline"
          variant="secondary"
          onPress={() => router.push({ pathname: '/reminder/edit', params: { eventId: e.id, title: e.title, at: new Date(start.getTime() - 60 * 60_000).toISOString() } })}
        />
        {canEdit ? <Button label="Edit event" icon="create-outline" onPress={() => router.push({ pathname: '/event/edit', params: { id: e.id } })} testID="event-edit" /> : null}
      </View>
      {creator ? (
        <Text variant="caption" tone="textMuted" align="center">
          Added by {creator.profile?.display_name}
        </Text>
      ) : null}
    </Screen>
  );
}
