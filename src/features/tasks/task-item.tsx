import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Checkbox, Icon, Text, useToast } from '@/components/ui';
import { useHousehold } from '@/features/household/household-provider';
import { relativeDay, formatTime } from '@/lib/dates';
import type { Task } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

import { isOverdue, priorityMeta, useTaskMutations } from './api';

export function TaskItem({ task }: { task: Task }) {
  const { colors, radius, spacing } = useTheme();
  const { membersById, current } = useHousehold();
  const toast = useToast();
  const { toggle } = useTaskMutations(task.household_id);
  const assignee = task.assignee_id ? membersById.get(task.assignee_id) : undefined;
  const overdue = isOverdue(task);
  const done = task.status === 'done';
  const due = task.due_at ? new Date(task.due_at) : null;
  const priority = priorityMeta[task.priority];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${task.title}${assignee ? `, assigned to ${assignee.profile?.display_name}` : ''}${overdue ? ', overdue' : ''}`}
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, opacity: pressed ? 0.75 : 1, borderColor: colors.border },
      ]}>
      <Checkbox
        checked={done}
        label={done ? `Mark ${task.title} as not done` : `Complete ${task.title}`}
        onToggle={() =>
          toggle.mutate(task, {
            onSuccess: () => !done && toast.success(task.recurrence !== 'none' ? 'Done. Next one scheduled' : 'Nice work'),
            onError: (e) => toast.error(e),
          })
        }
      />
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="bodyStrong" numberOfLines={2} style={done ? { textDecorationLine: 'line-through', color: colors.textMuted } : undefined}>
          {task.title}
        </Text>
        <View style={styles.meta}>
          {task.priority !== 'normal' && !done ? (
            <View style={[styles.dot, { backgroundColor: priority.color }]} accessibilityLabel={`${priority.label} priority`} />
          ) : null}
          {due ? (
            <Text variant="caption" style={{ color: overdue ? colors.danger : colors.textSecondary, fontWeight: overdue ? '700' : '500' }}>
              {overdue ? 'Overdue · ' : ''}
              {relativeDay(due)}
              {due.getHours() || due.getMinutes() ? ` ${formatTime(due)}` : ''}
            </Text>
          ) : (
            <Text variant="caption" tone="textMuted">
              No due date
            </Text>
          )}
          {task.recurrence !== 'none' ? <Icon name="repeat" size={13} color={colors.textMuted} /> : null}
          {task.event_id ? <Icon name="calendar-outline" size={13} color={colors.textMuted} /> : null}
          {task.category ? (
            <Text variant="caption" tone="textMuted" numberOfLines={1}>
              · {task.category}
            </Text>
          ) : null}
        </View>
      </View>
      {assignee ? (
        <Avatar name={assignee.profile?.display_name} color={assignee.profile?.avatar_color} size={28} />
      ) : current ? (
        <Icon name="person-add-outline" size={18} color={colors.textMuted} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: StyleSheet.hairlineWidth },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
