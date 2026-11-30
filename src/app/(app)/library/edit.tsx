import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, Chip, ChipRow, ErrorState, Screen, SkeletonList, SwitchRow, Text, TextField, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { libraryKindMeta, libraryKinds, normaliseUrl, useLibraryItem, useLibraryMutations } from '@/features/library/api';
import { toUserMessage } from '@/lib/errors';
import type { LibraryItem, LibraryKind } from '@/lib/models';

export default function EditLibraryItem() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useLibraryItem(id ?? null);
  if (id && existing.isPending) return <Screen><SkeletonList rows={3} /></Screen>;
  if (id && (existing.error || !existing.data)) {
    return <Screen><ErrorState message={toUserMessage(existing.error)} onRetry={() => existing.refetch()} /></Screen>;
  }
  return <LibraryForm id={id} existing={existing.data ?? null} />;
}

const placeholders: Record<LibraryKind, string> = {
  note: 'e.g. Wi-Fi password is on the router label; bins go out Tuesday night',
  link: 'Optional note about the link',
  contact: 'e.g. Dr Amina, 04 123 4567, clinic opens 8am',
  document: 'Where it is kept and when it expires. Avoid storing full ID numbers.',
};

function LibraryForm({ id, existing }: { id?: string; existing: LibraryItem | null }) {
  const household = useCurrentHousehold();
  const toast = useToast();
  const { create, update } = useLibraryMutations(household.id);
  const [kind, setKind] = useState<LibraryKind>(existing?.kind ?? 'note');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [url, setUrl] = useState(existing?.url ?? '');
  const [adultsOnly, setAdultsOnly] = useState(existing?.adults_only ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = () => {
    const errs: Record<string, string> = {};
    const t = title.trim();
    if (!t) errs.title = 'Add a title';
    else if (t.length > 120) errs.title = 'Keep the title under 120 characters';
    const link = url.trim() ? normaliseUrl(url) : null;
    if (url.trim() && !link) errs.url = 'Enter a web address like example.com';
    if (kind === 'link' && !link && !errs.url) errs.url = 'Add the link';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const v = { kind, title: t, body: body.trim() || null, url: link, adults_only: adultsOnly };
    const onError = (e: unknown) => toast.error(e);
    if (id) update.mutate({ id, ...v }, { onSuccess: () => { toast.success('Saved'); router.back(); }, onError });
    else create.mutate(v, { onSuccess: () => { toast.success('Added to the library'); router.back(); }, onError });
  };

  return (
    <Screen footer={<Button label={id ? 'Save changes' : 'Add to library'} onPress={save} loading={create.isPending || update.isPending} testID="library-save" />}>
      <Stack.Screen options={{ title: id ? 'Edit item' : 'New library item' }} />
      <ChipRow>
        {libraryKinds.map((k) => (
          <Chip key={k} label={libraryKindMeta[k].label} icon={libraryKindMeta[k].icon} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </ChipRow>
      <TextField label="Title" placeholder="e.g. School portal" value={title} onChangeText={setTitle} error={errors.title} maxLength={120} testID="library-title" />
      {kind === 'link' || url ? (
        <TextField label="Link" placeholder="https://" value={url} onChangeText={setUrl} error={errors.url} autoCapitalize="none" autoCorrect={false} keyboardType="url" testID="library-url" />
      ) : null}
      <TextField label="Details" placeholder={placeholders[kind]} value={body} onChangeText={setBody} multiline maxLength={10000} style={{ minHeight: 140 }} testID="library-body" />
      {can.seeAdultsOnly(household.role) ? (
        <SwitchRow title="Adults only" subtitle="Hide from teens, children and helpers" value={adultsOnly} onChange={setAdultsOnly} />
      ) : null}
      <Text variant="caption" tone="textMuted">
        Only people in {household.name} can see the library. Don’t store passwords for bank accounts or full ID numbers here.
      </Text>
    </Screen>
  );
}
