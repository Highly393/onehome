import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { HeroButton, TabScreen } from '@/components/tab-screen';
import { EmptyState, QueryState, Segmented, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { isOverdue, useTasks, type TaskFilter } from '@/features/tasks/api';
import { TaskItem } from '@/features/tasks/task-item';
import { endOfDay } from '@/lib/dates';
import type { Task } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';
import { pastel, pastelInk } from '@/theme/tokens';

function groupOpen(tasks: Task[]) {
  const now = new Date();
  const todayEnd = endOfDay(now);
  const weekEnd = endOfDay(new Date(now.getTime() + 6 * 86_400_000));
  const groups: { title: string; data: Task[] }[] = [
    { title: 'Overdue', data: [] },
    { title: 'Today', data: [] },
    { title: 'This week', data: [] },
    { title: 'Later', data: [] },
    { title: 'No due date', data: [] },
  ];
  for (const t of tasks) {
    const due = t.due_at ? new Date(t.due_at) : null;
    if (!due) groups[4]!.data.push(t);
    else if (isOverdue(t, now)) groups[0]!.data.push(t);
    else if (due <= todayEnd) groups[1]!.data.push(t);
    else if (due <= weekEnd) groups[2]!.data.push(t);
    else groups[3]!.data.push(t);
  }
  return groups.filter((g) => g.data.length);
}

export default function TasksScreen() {
  const { spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const [filter, setFilter] = useState<TaskFilter>('open');
  const tasks = useTasks(household.id, filter, userId);
  const groups = useMemo(() => (filter === 'done' ? null : groupOpen(tasks.data ?? [])), [tasks.data, filter]);

  return (
    <TabScreen
      sock="tasks"
      onRefresh={() => tasks.refetch()}
      refreshing={tasks.isRefetching}
      hero={{
        word: 'Tasks',
        color: pastel.butter,
        icon: 'checkmark-done',
        scene: 'tasks',
        sub: filter === 'done' ? 'Done and dusted' : household.name,
        stat: filter !== 'done' && tasks.data ? { value: tasks.data.length, label: 'to do' } : undefined,
        actions: can.createTask(household.role) ? (
          <HeroButton icon="add" label="New task" onPress={() => router.push('/task/edit')} testID="tasks-add" color={pastelInk.butter} />
        ) : null,
      }}>
      <Segmented
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'open', label: 'Everyone' },
          { value: 'mine', label: 'Mine' },
          { value: 'done', label: 'Done' },
        ]}
      />
      <QueryState
        query={tasks}
        isEmpty={(d) => d.length === 0}
        empty={
          <EmptyState
            icon={filter === 'done' ? 'trophy-outline' : 'checkmark-done-outline'}
            scene={filter === 'done' ? 'gift' : 'tasks'}
            title={filter === 'done' ? 'Nothing completed yet' : filter === 'mine' ? 'Nothing on your plate' : 'No open tasks'}
            message={filter === 'done' ? 'Completed tasks will show up here.' : 'Add chores and to-dos, and assign them to whoever’s on it.'}
            actionLabel={filter !== 'done' && can.createTask(household.role) ? 'New task' : undefined}
            onAction={() => router.push('/task/edit')}
          />
        }>
        {(data) =>
          groups ? (
            <View style={{ gap: spacing.xl }}>
              {groups.map((g) => (
                <View key={g.title} style={{ gap: spacing.sm }}>
                  <Text variant="overline" tone={g.title === 'Overdue' ? 'danger' : 'textMuted'}>
                    {g.title} · {g.data.length}
                  </Text>
                  {g.data.map((t) => (
                    <TaskItem key={t.id} task={t} />
                  ))}
                </View>
              ))}
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {data.map((t) => (
                <TaskItem key={t.id} task={t} />
              ))}
            </View>
          )
        }
      </QueryState>
    </TabScreen>
  );
}
