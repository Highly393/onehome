import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { close } from '@/lib/close';
import { Button, ErrorState, Screen, SkeletonList, SwitchRow, TextField, useToast } from '@/components/ui';
import { useAnnouncement, useAnnouncementMutations } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { toUserMessage } from '@/lib/errors';
import type { Announcement } from '@/lib/models';
import { titleSchema } from '@/lib/validation';

export default function EditAnnouncement() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useAnnouncement(id ?? null);
  if (id && existing.isPending) return <Screen><SkeletonList rows={3} /></Screen>;
  if (id && (existing.error || !existing.data)) {
    return <Screen><ErrorState message={toUserMessage(existing.error)} onRetry={() => existing.refetch()} /></Screen>;
  }
  return <AnnouncementForm id={id} existing={existing.data ?? null} />;
}

function AnnouncementForm({ id, existing }: { id?: string; existing: Announcement | null }) {
  const household = useCurrentHousehold();
  const toast = useToast();
  const { create, update } = useAnnouncementMutations(household.id);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [important, setImportant] = useState(existing?.is_important ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});


  const save = () => {
    const t = titleSchema.safeParse(title);
    const errs: Record<string, string> = {};
    if (!t.success) errs.title = t.error.issues[0]?.message ?? 'Add a title';
    if (!body.trim()) errs.body = 'Write a message';
    setErrors(errs);
    if (Object.keys(errs).length || !t.success) return;
    const v = { title: t.data, body: body.trim(), is_important: important };
    const onError = (e: unknown) => toast.error(e);
    if (id) update.mutate({ id, ...v }, { onSuccess: () => { toast.success('Announcement updated'); close(); }, onError });
    else create.mutate(v, { onSuccess: () => { toast.success('Posted to the household'); close(); }, onError });
  };

  return (
    <Screen footer={<Button label={id ? 'Save changes' : 'Post announcement'} onPress={save} loading={create.isPending || update.isPending} testID="announcement-save" />}>
      <Stack.Screen options={{ title: id ? 'Edit announcement' : 'New announcement' }} />
      <TextField label="Headline" placeholder="e.g. Grandma visits on Friday" value={title} onChangeText={setTitle} error={errors.title} maxLength={120} testID="announcement-title" />
      <TextField label="Message" placeholder="Share the details…" value={body} onChangeText={setBody} error={errors.body} multiline maxLength={4000} style={{ minHeight: 160 }} testID="announcement-body" />
      <SwitchRow title="Mark as important" subtitle="Highlighted on everyone’s dashboard" value={important} onChange={setImportant} />
    </Screen>
  );
}
