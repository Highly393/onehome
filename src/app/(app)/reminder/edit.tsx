import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { close } from '@/lib/close';
import { Button, Chip, DateTimeField, Screen, SkeletonList, Text, TextField, useToast } from '@/components/ui';
import { useReminderMutations, useReminders } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { ensurePermission } from '@/features/reminders/local-notifications';
import type { Reminder, ReminderScope } from '@/lib/models';
import { titleSchema } from '@/lib/validation';

type Params = { id?: string; eventId?: string; taskId?: string; title?: string; at?: string };

export default function EditReminder() {
  const params = useLocalSearchParams<Params>();
  const household = useCurrentHousehold();
  const reminders = useReminders(household.id);
  if (params.id && reminders.isPending) return <Screen><SkeletonList rows={3} /></Screen>;
  const existing = params.id ? (reminders.data?.find((r) => r.id === params.id) ?? null) : null;
  return <ReminderForm params={params} existing={existing} />;
}

function ReminderForm({ params, existing }: { params: Params; existing: Reminder | null }) {
  const household = useCurrentHousehold();
  const toast = useToast();
  const { create, update } = useReminderMutations(household.id);

  const defaultAt = () => {
    const fromParam = params.at ? new Date(params.at) : null;
    if (fromParam && fromParam > new Date()) return fromParam;
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return d;
  };

  const [title, setTitle] = useState(existing?.title ?? params.title ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [at, setAt] = useState(() => (existing ? new Date(existing.remind_at) : defaultAt()));
  const [scope, setScope] = useState<ReminderScope>(existing?.scope ?? 'personal');
  const [error, setError] = useState<string>();


  const save = async () => {
    const t = titleSchema.safeParse(title);
    if (!t.success) return setError(t.error.issues[0]?.message);
    if (at <= new Date()) return setError('Pick a time in the future');
    setError(undefined);
    await ensurePermission().catch(() => false);
    const input = {
      title: t.data,
      notes: notes.trim() || null,
      remind_at: at.toISOString(),
      scope,
      event_id: params.eventId ?? existing?.event_id ?? null,
      task_id: params.taskId ?? existing?.task_id ?? null,
    };
    const onError = (e: unknown) => toast.error(e);
    if (params.id) update.mutate({ id: params.id, input: { ...input, is_done: false } }, { onSuccess: () => { toast.success('Reminder updated'); close(); }, onError });
    else create.mutate(input, { onSuccess: () => { toast.success('Reminder set'); close(); }, onError });
  };

  return (
    <Screen footer={<Button label={params.id ? 'Save changes' : 'Set reminder'} onPress={save} loading={create.isPending || update.isPending} testID="reminder-save" />}>
      <Stack.Screen options={{ title: params.id ? 'Edit reminder' : 'New reminder' }} />
      <TextField label="Remind me to…" placeholder="e.g. Pay the school fees" value={title} onChangeText={setTitle} error={error} maxLength={120} testID="reminder-title" />
      <DateTimeField label="When" value={at} onChange={setAt} minimumDate={new Date()} />
      {can.householdReminder(household.role) ? (
        <View style={{ gap: 8 }}>
          <Text variant="caption" tone="textSecondary">Who sees it</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Only me" icon="lock-closed-outline" selected={scope === 'personal'} onPress={() => setScope('personal')} />
            <Chip label="Whole household" icon="people-outline" selected={scope === 'household'} onPress={() => setScope('household')} />
          </View>
        </View>
      ) : null}
      <TextField label="Notes" placeholder="Optional" value={notes} onChangeText={setNotes} multiline maxLength={1000} />
      <Text variant="caption" tone="textMuted">
        Alerts are delivered on each device where OneHome is installed and notifications are allowed.
      </Text>
    </Screen>
  );
}
