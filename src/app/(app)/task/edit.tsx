import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Button, Chip, DateTimeField, ErrorState, Screen, SkeletonList, Text, TextField, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { MemberPicker } from '@/features/household/member-picker';
import { can } from '@/features/household/permissions';
import { POINT_PRESETS, pointsLabel } from '@/features/rewards/points';
import { priorityMeta, useTask, useTaskMutations, type TaskInput } from '@/features/tasks/api';
import { changedFields } from '@/lib/changed-fields';
import { toUserMessage } from '@/lib/errors';
import { close } from '@/lib/close';
import type { Recurrence, Task, TaskPriority } from '@/lib/models';
import { titleSchema } from '@/lib/validation';

const CATEGORIES = ['Chores', 'Kitchen', 'Laundry', 'School', 'Errands', 'Pets', 'Garden', 'Admin'];
const REPEAT: { value: Recurrence; label: string }[] = [
  { value: 'none', label: 'Once' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
];

type Params = { id?: string; eventId?: string; due?: string };

export default function EditTask() {
  const params = useLocalSearchParams<Params>();
  const existing = useTask(params.id ?? null);
  if (params.id && existing.isPending) return <Screen><SkeletonList rows={5} /></Screen>;
  if (params.id && (existing.error || !existing.data)) {
    return <Screen><ErrorState message={toUserMessage(existing.error)} onRetry={() => existing.refetch()} /></Screen>;
  }
  return <TaskForm params={params} existing={existing.data ?? null} />;
}

function TaskForm({ params, existing }: { params: Params; existing: Task | null }) {
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const { create, update, remove } = useTaskMutations(household.id);

  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [category, setCategory] = useState<string | null>(existing?.category ?? null);
  const [priority, setPriority] = useState<TaskPriority>(existing?.priority ?? 'normal');
  const [assignee, setAssignee] = useState<string[]>(() =>
    existing ? (existing.assignee_id ? [existing.assignee_id] : []) : can.assignOthers(household.role) ? [] : [userId],
  );
  const [due, setDue] = useState<Date | null>(() =>
    existing ? (existing.due_at ? new Date(existing.due_at) : null) : params.due ? new Date(params.due) : null,
  );
  const [recurrence, setRecurrence] = useState<Recurrence>(existing?.recurrence ?? 'none');
  const [points, setPoints] = useState<number>(existing?.points ?? 0);
  const [error, setError] = useState<string>();
  const setsPoints = can.editTaskDetails(household.role);
  const pointChoices = POINT_PRESETS.includes(points as (typeof POINT_PRESETS)[number]) ? [...POINT_PRESETS] : [...POINT_PRESETS, points].sort((a, b) => a - b);


  // The values this form opened with.
  const [before] = useState<Partial<TaskInput>>(() =>
    existing
      ? {
          title: existing.title,
          description: existing.description,
          category: existing.category,
          priority: existing.priority,
          assignee_id: existing.assignee_id,
          due_at: existing.due_at ? new Date(existing.due_at).toISOString() : null,
          recurrence: existing.recurrence,
          event_id: existing.event_id,
          points: existing.points,
        }
      : {},
  );

  const save = () => {
    const t = titleSchema.safeParse(title);
    if (!t.success) return setError(t.error.issues[0]?.message);
    setError(undefined);
    const input: TaskInput = {
      title: t.data,
      description: description.trim() || null,
      category,
      priority,
      assignee_id: assignee[0] ?? null,
      due_at: due ? due.toISOString() : null,
      recurrence: due ? recurrence : 'none',
      event_id: existing?.event_id ?? params.eventId ?? null,
      ...(setsPoints ? { points } : {}),
    };
    const onError = (e: unknown) => toast.error(e);
    if (params.id) {
      // Only what was changed here, so someone else's newer edit isn't undone.
      update.mutate({ id: params.id, input: changedFields(input, before) }, { onSuccess: () => { toast.success('Task updated'); close(); }, onError });
    } else {
      create.mutate(input, { onSuccess: () => { toast.success(input.assignee_id && input.assignee_id !== userId ? 'Task assigned' : 'Task added'); close(); }, onError });
    }
  };

  const confirmDelete = () =>
    Alert.alert('Delete task?', 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          remove.mutate(params.id!, {
            onSuccess: () => { toast.success('Task deleted'); router.dismissAll(); },
            onError: (e) => toast.error(e),
          }),
      },
    ]);

  const canDelete = params.id && (existing?.created_by === userId || can.editAnything(household.role));

  return (
    <Screen
      footer={
        <View style={{ gap: 8 }}>
          <Button label={params.id ? 'Save changes' : 'Add task'} onPress={save} loading={create.isPending || update.isPending} testID="task-save" />
          {canDelete ? <Button label="Delete task" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
        </View>
      }>
      <Stack.Screen options={{ title: params.id ? 'Edit task' : 'New task' }} />
      {params.eventId || existing?.event_id ? (
        <Text variant="caption" tone="primary">Linked to a calendar event</Text>
      ) : null}
      <TextField label="What needs doing?" placeholder="e.g. Take out the bins" value={title} onChangeText={setTitle} error={error} maxLength={120} testID="task-title" />
      <MemberPicker
        label={can.assignOthers(household.role) ? 'Assign to' : 'Assign to (you can assign yourself)'}
        value={assignee}
        onChange={setAssignee}
        allowed={can.assignOthers(household.role) ? undefined : [userId]}
      />
      {setsPoints ? (
        <View style={{ gap: 8 }}>
          <Text variant="caption" tone="textSecondary">Reward points</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {pointChoices.map((p) => (
              <Chip key={p} label={p === 0 ? 'None' : `★ ${p}`} selected={points === p} onPress={() => setPoints(p)} />
            ))}
          </View>
          {points > 0 ? (
            <Text variant="caption" tone="textMuted">
              {pointsLabel(points)} when it’s done. A child’s chore counts once a parent says OK in Rewards.
            </Text>
          ) : null}
        </View>
      ) : null}
      <View style={{ gap: 8 }}>
        <Text variant="caption" tone="textSecondary">Priority</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(['low', 'normal', 'high', 'urgent'] as TaskPriority[]).map((p) => (
            <Chip key={p} label={priorityMeta[p].label} color={priorityMeta[p].color} selected={priority === p} onPress={() => setPriority(p)} />
          ))}
        </View>
      </View>
      {due ? (
        <View style={{ gap: 6 }}>
          <DateTimeField label="Due" value={due} onChange={setDue} />
          <View style={{ gap: 8 }}>
            <Text variant="caption" tone="textSecondary">Repeat</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {REPEAT.map((r) => (
                <Chip key={r.value} label={r.label} selected={recurrence === r.value} onPress={() => setRecurrence(r.value)} />
              ))}
            </View>
            {recurrence !== 'none' ? (
              <Text variant="caption" tone="textMuted">When it’s completed, the next one is created automatically.</Text>
            ) : null}
          </View>
          <Button label="Remove due date" variant="ghost" size="sm" onPress={() => setDue(null)} />
        </View>
      ) : (
        <Button
          label="Add a due date"
          variant="secondary"
          icon="calendar-outline"
          size="sm"
          onPress={() => {
            const d = new Date();
            d.setHours(18, 0, 0, 0);
            if (d < new Date()) d.setDate(d.getDate() + 1);
            setDue(d);
          }}
        />
      )}
      <View style={{ gap: 8 }}>
        <Text variant="caption" tone="textSecondary">Category</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(category === c ? null : c)} />
          ))}
        </View>
      </View>
      <TextField label="Notes" placeholder="Optional details" value={description} onChangeText={setDescription} multiline maxLength={2000} />
    </Screen>
  );
}
