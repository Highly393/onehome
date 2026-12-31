import * as Crypto from 'expo-crypto';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { Button, Chip, DateTimeField, ErrorState, Screen, SkeletonList, SwitchRow, Text, TextField, useToast } from '@/components/ui';
import { categoryMeta, useEvent, useEventMutations, type EventInput, type EventWithMembers } from '@/features/calendar/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { MemberPicker } from '@/features/household/member-picker';
import { dayKey, endOfDay, startOfDay } from '@/lib/dates';
import { changedFields } from '@/lib/changed-fields';
import { close } from '@/lib/close';
import { toUserMessage } from '@/lib/errors';
import type { EventCategory, Recurrence } from '@/lib/models';
import { titleSchema } from '@/lib/validation';

const RECURRENCE: { value: Recurrence; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

type Params = { id?: string; start?: string };

export default function EditEvent() {
  const params = useLocalSearchParams<Params>();
  const existing = useEvent(params.id ?? null);
  if (params.id && existing.isPending) return <Screen><SkeletonList rows={5} /></Screen>;
  if (params.id && (existing.error || !existing.data)) {
    return <Screen><ErrorState message={toUserMessage(existing.error)} onRetry={() => existing.refetch()} /></Screen>;
  }
  return <EventForm params={params} existing={existing.data ?? null} />;
}

function EventForm({ params, existing }: { params: Params; existing: EventWithMembers | null }) {
  const household = useCurrentHousehold();
  const toast = useToast();
  const { create, update, remove } = useEventMutations(household.id);

  const initialStart = params.start ? new Date(params.start) : (() => {
    const d = new Date();
    d.setHours(d.getHours() + 1, 0, 0, 0);
    return d;
  })();

  const [newId] = useState(() => Crypto.randomUUID());
  const [title, setTitle] = useState(existing?.title ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [location, setLocation] = useState(existing?.location ?? '');
  const [category, setCategory] = useState<EventCategory>(existing?.category ?? 'general');
  const [allDay, setAllDay] = useState(existing?.all_day ?? false);
  const [start, setStart] = useState(() => (existing ? new Date(existing.starts_at) : initialStart));
  const [end, setEnd] = useState(() => (existing ? new Date(existing.ends_at) : new Date(initialStart.getTime() + 60 * 60_000)));
  const [recurrence, setRecurrence] = useState<Recurrence>(existing?.recurrence ?? 'none');
  const [until, setUntil] = useState<Date | null>(existing?.recurrence_until ? new Date(`${existing.recurrence_until}T00:00:00`) : null);
  const [memberIds, setMemberIds] = useState<string[]>(existing?.event_members.map((m) => m.user_id) ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});


  // Birthdays default to yearly, all-day.
  const pickCategory = (c: EventCategory) => {
    setCategory(c);
    if (c === 'birthday' && !params.id) {
      setAllDay(true);
      setRecurrence('yearly');
    }
  };

  // The values this form opened with.
  const [opened] = useState(existing);

  const save = () => {
    const t = titleSchema.safeParse(title);
    const errs: Record<string, string> = {};
    if (!t.success) errs.title = t.error.issues[0]?.message ?? 'Add a title';
    const s = allDay ? startOfDay(start) : start;
    const e = allDay ? endOfDay(end < start ? start : end) : end;
    if (e < s) errs.end = 'End must be after the start';
    else if (e.getTime() - s.getTime() > 31 * 86_400_000) errs.end = 'An event can last up to 31 days';
    if (until && until < startOfDay(s)) errs.until = 'Repeat end must be after the first event';
    setErrors(errs);
    if (Object.keys(errs).length || !t.success) return;

    const input: EventInput = {
      title: t.data,
      description: description.trim() || null,
      location: location.trim() || null,
      category,
      all_day: allDay,
      starts_at: s.toISOString(),
      ends_at: e.toISOString(),
      recurrence,
      recurrence_until: recurrence !== 'none' && until ? dayKey(until) : null,
      memberIds,
    };
    const onError = (err: unknown) => toast.error(err);
    if (params.id && opened) {
      // Only what was changed here, so someone else's newer edit isn't undone.
      const { memberIds: chosen, ...fields } = input;
      const before = {
        title: opened.title,
        description: opened.description,
        location: opened.location,
        category: opened.category,
        all_day: opened.all_day,
        starts_at: new Date(opened.starts_at).toISOString(),
        ends_at: new Date(opened.ends_at).toISOString(),
        recurrence: opened.recurrence,
        recurrence_until: opened.recurrence_until,
      };
      const changed = changedFields(fields, before);
      // Untouched times stay exactly as saved: an all-day event made in another
      // time zone would otherwise stretch by a day each time it is edited.
      if (allDay === opened.all_day && start.getTime() === new Date(opened.starts_at).getTime() && end.getTime() === new Date(opened.ends_at).getTime()) {
        delete changed.starts_at;
        delete changed.ends_at;
      }
      update.mutate(
        { id: params.id, existingMemberIds: opened.event_members.map((m) => m.user_id), input: { ...changed, memberIds: chosen } },
        { onSuccess: () => { toast.success('Event updated'); close(); }, onError },
      );
    } else {
      create.mutate({ ...input, id: newId }, { onSuccess: () => { toast.success('Added to the calendar'); close(); }, onError });
    }
  };

  const confirmDelete = () =>
    Alert.alert('Delete event?', recurrence !== 'none' ? 'This deletes every occurrence in the series.' : 'This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          remove.mutate(params.id!, {
            onSuccess: () => {
              toast.success('Event deleted');
              router.dismissAll();
            },
            onError: (err) => toast.error(err),
          }),
      },
    ]);


  return (
    <Screen
      footer={
        <View style={{ gap: 8 }}>
          <Button label={params.id ? 'Save changes' : 'Add event'} onPress={save} loading={create.isPending || update.isPending} testID="event-save" />
          {params.id ? <Button label="Delete event" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
        </View>
      }>
      <Stack.Screen options={{ title: params.id ? 'Edit event' : 'New event' }} />
      <TextField label="Title" placeholder="e.g. Dentist for Sara" value={title} onChangeText={setTitle} error={errors.title} maxLength={120} testID="event-title" />
      <View style={{ gap: 8 }}>
        <Text variant="caption" tone="textSecondary">
          Category
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {(Object.keys(categoryMeta) as EventCategory[]).map((c) => (
            <Chip key={c} label={categoryMeta[c].label} selected={category === c} color={categoryMeta[c].color} onPress={() => pickCategory(c)} />
          ))}
        </View>
      </View>
      <SwitchRow title="All day" value={allDay} onChange={setAllDay} />
      <DateTimeField
        label="Starts"
        mode={allDay ? 'date' : 'datetime'}
        value={start}
        onChange={(d) => {
          const delta = end.getTime() - start.getTime();
          setStart(d);
          setEnd(new Date(d.getTime() + Math.max(delta, 0)));
        }}
      />
      <DateTimeField label="Ends" mode={allDay ? 'date' : 'datetime'} value={end} onChange={setEnd} minimumDate={startOfDay(start)} />
      {errors.end ? <Text tone="danger" variant="caption">{errors.end}</Text> : null}
      <View style={{ gap: 8 }}>
        <Text variant="caption" tone="textSecondary">
          Repeat
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {RECURRENCE.map((r) => (
            <Chip key={r.value} label={r.label} selected={recurrence === r.value} onPress={() => setRecurrence(r.value)} />
          ))}
        </View>
      </View>
      {params.id && opened && opened.recurrence !== 'none' ? (
        <Text variant="caption" tone="textSecondary">This repeats. Changes apply to every occurrence.</Text>
      ) : null}
      {recurrence !== 'none' ? (
        until ? (
          <View style={{ gap: 6 }}>
            <DateTimeField label="Repeat until" mode="date" value={until} onChange={setUntil} minimumDate={startOfDay(start)} />
            <Button label="Repeat forever" variant="ghost" size="sm" onPress={() => setUntil(null)} />
            {errors.until ? <Text tone="danger" variant="caption">{errors.until}</Text> : null}
          </View>
        ) : (
          <Button label="Set an end date" variant="ghost" size="sm" icon="flag-outline" onPress={() => setUntil(new Date(start.getTime() + 90 * 86_400_000))} />
        )
      ) : null}
      <MemberPicker label="Who’s involved?" value={memberIds} onChange={setMemberIds} multiple />
      <TextField label="Location" placeholder="Optional" value={location} onChangeText={setLocation} maxLength={200} />
      <TextField label="Notes" placeholder="Optional details" value={description} onChangeText={setDescription} multiline maxLength={2000} />
      <Text variant="caption" tone="textMuted">
        Times are saved in your time zone and shown in each member’s local time.
      </Text>
    </Screen>
  );
}
