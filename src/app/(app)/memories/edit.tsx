import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { close } from '@/lib/close';
import { EmptyState, Button, DateTimeField, ErrorState, Icon, Screen, SkeletonList, Text, TextField, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { type PickedPhoto, useMemory, useMemoryMutations } from '@/features/memories/api';
import { type Memory, MAX_PHOTOS, NOTE_MAX, parseDay, PLACE_MAX, sortPhotos, TITLE_MAX, toDay, unreadableMessage, validateMemory } from '@/features/memories/logic';
import { MemoryImage } from '@/features/memories/photos';
import { toUserMessage } from '@/lib/errors';
import { keepReadable } from '@/lib/local-file';
import type { MemoryPhoto } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

export default function EditMemory() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useMemory(id ?? null);
  const { role } = useCurrentHousehold();
  if (!can.shareMemories(role)) {
    return <Screen><EmptyState icon="lock-closed-outline" title="Not for your account" message="Ask a grown-up in your family to add memories." /></Screen>;
  }
  if (id && existing.isPending) return <Screen><SkeletonList rows={3} /></Screen>;
  if (id && (existing.error || !existing.data)) {
    return <Screen><ErrorState message={toUserMessage(existing.error)} onRetry={() => existing.refetch()} /></Screen>;
  }
  return <MemoryForm id={id} existing={existing.data ?? null} />;
}

type Slot = { kind: 'saved'; photo: MemoryPhoto } | { kind: 'new'; photo: PickedPhoto };

function MemoryForm({ id, existing }: { id?: string; existing: Memory | null }) {
  const { colors, radius, spacing } = useTheme();
  const household = useCurrentHousehold();
  const toast = useToast();
  const { create, update } = useMemoryMutations(household.id);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [place, setPlace] = useState(existing?.place ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [day, setDay] = useState(existing ? parseDay(existing.happened_on) : new Date());
  const [slots, setSlots] = useState<Slot[]>(() => sortPhotos(existing?.photos ?? []).map((photo) => ({ kind: 'saved', photo })));
  const [removed, setRemoved] = useState<MemoryPhoto[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const saving = create.isPending || update.isPending;

  const pick = async (source: 'library' | 'camera') => {
    const room = MAX_PHOTOS - slots.length;
    if (room <= 0) {
      toast.error(`A memory can hold up to ${MAX_PHOTOS} photos.`);
      return;
    }
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error(source === 'camera' ? 'Allow camera access in Settings to take a photo.' : 'Allow photo access in Settings to add photos.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      exif: false,
      allowsMultipleSelection: source === 'library',
      selectionLimit: room,
      orderedSelection: true,
      // JPEG rather than HEIC, so every phone in the family can open it.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled) return;
    const { kept, unreadable } = await keepReadable(res.assets.slice(0, room));
    if (unreadable) toast.error(unreadableMessage(unreadable));
    if (!kept.length) return;
    const picked: Slot[] = kept.map((a) => ({ kind: 'new', photo: { uri: a.uri, width: a.width, height: a.height } }));
    setSlots((s) => [...s, ...picked]);
    setErrors(({ photos: _, ...rest }) => rest);
  };

  const removeAt = (i: number) => {
    const slot = slots[i];
    if (!slot) return;
    if (slot.kind === 'saved') setRemoved((r) => [...r, slot.photo]);
    setSlots((s) => s.filter((_, k) => k !== i));
  };

  const save = () => {
    const errs = validateMemory({ title, note, place, happenedOn: day, photoCount: slots.length });
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const fields = { title: title.trim(), place: place.trim() || null, note: note.trim() || null, happened_on: toDay(day) };
    const added = slots.flatMap((s) => (s.kind === 'new' ? [s.photo] : []));
    const onProgress = (done: number, total: number) => setProgress({ done, total });
    const onError = (e: unknown) => {
      setProgress(null);
      toast.error(e);
    };
    if (id) {
      const nextPosition = Math.max(-1, ...(existing?.photos ?? []).map((p) => p.position)) + 1;
      update.mutate(
        { id, fields, add: added, remove: removed, nextPosition, onProgress },
        { onSuccess: () => { toast.success('Memory saved'); close(); }, onError },
      );
    } else {
      create.mutate(
        { fields, photos: added, onProgress },
        {
          onSuccess: (newId) => {
            toast.success('Shared with your family');
            router.replace({ pathname: '/memories/[id]', params: { id: newId } });
          },
          onError,
        },
      );
    }
  };

  const cancel = () => {
    const dirty = slots.some((s) => s.kind === 'new') || removed.length > 0 || title !== (existing?.title ?? '');
    if (!dirty || saving) return close();
    Alert.alert('Discard this memory?', 'The photos you picked won’t be shared.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => close() },
    ]);
  };

  const label = progress && saving ? `Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…` : id ? 'Save changes' : 'Share with family';

  return (
    <Screen footer={<Button label={label} onPress={save} loading={saving} testID="memory-save" />}>
      <Stack.Screen
        options={{
          title: id ? 'Edit memory' : 'New memory',
          headerLeft: () => (
            <Pressable onPress={cancel} accessibilityRole="button" hitSlop={10}>
              <Text tone="primary">Cancel</Text>
            </Pressable>
          ),
        }}
      />

      <View style={{ gap: spacing.sm }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {slots.map((s, i) => (
            <View key={s.kind === 'saved' ? s.photo.id : s.photo.uri} style={{ width: 96, height: 96 }}>
              {s.kind === 'saved' ? (
                <MemoryImage photo={s.photo} style={{ flex: 1, borderRadius: radius.md }} />
              ) : (
                <Image source={{ uri: s.photo.uri }} style={{ flex: 1, borderRadius: radius.md }} contentFit="cover" />
              )}
              {!saving ? (
                <Pressable
                  onPress={() => removeAt(i)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove photo ${i + 1}`}
                  hitSlop={8}
                  style={{ position: 'absolute', top: 4, right: 4, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 12, padding: 2 }}>
                  <Icon name="close" size={18} color="#FFFFFF" />
                </Pressable>
              ) : null}
            </View>
          ))}
          {slots.length < MAX_PHOTOS && !saving ? (
            <Pressable
              onPress={() => pick('library')}
              accessibilityRole="button"
              accessibilityLabel="Add photos"
              testID="memory-add-photos"
              style={{ width: 96, height: 96, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: errors.photos ? colors.danger : colors.border, alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <Icon name="images-outline" size={24} color={colors.primary} />
              <Text variant="caption" tone="primary">Add photos</Text>
            </Pressable>
          ) : null}
        </ScrollView>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="caption" tone={errors.photos ? 'danger' : 'textMuted'}>
            {errors.photos ?? `${slots.length} of ${MAX_PHOTOS} photos`}
          </Text>
          {!saving ? <Button label="Take a photo" icon="camera-outline" variant="ghost" size="sm" onPress={() => pick('camera')} /> : null}
        </View>
      </View>

      <TextField label="Name" placeholder="e.g. Weekend in Hatta" value={title} onChangeText={setTitle} error={errors.title} maxLength={TITLE_MAX} testID="memory-title" />
      <DateTimeField label="When" mode="date" value={day} onChange={setDay} />
      {errors.date ? <Text variant="caption" tone="danger">{errors.date}</Text> : null}
      <TextField label="Where (optional)" placeholder="e.g. Hatta Dam" value={place} onChangeText={setPlace} error={errors.place} maxLength={PLACE_MAX} />
      <TextField
        label="The story (optional)"
        placeholder="What made it special? Who was there, what was funny"
        value={note}
        onChangeText={setNote}
        error={errors.note}
        multiline
        maxLength={NOTE_MAX}
        style={{ minHeight: 110 }}
      />
      <Text variant="caption" tone="textMuted">
        Only family in {household.name} can see memories. Photos and words are encrypted on this phone before they’re uploaded.
      </Text>
    </Screen>
  );
}
