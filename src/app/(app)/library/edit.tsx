import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { close } from '@/lib/close';
import { EmptyState, Button, Card, Chip, ChipRow, ErrorState, Icon, Screen, SkeletonList, SwitchRow, Text, TextField, useToast } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { fileKinds, libraryKindMeta, libraryKinds, normaliseUrl, useLibraryItem, useLibraryMutations } from '@/features/library/api';
import { fileLabel, isPhoto, libraryFileType, MAX_LIBRARY_FILE_BYTES, parseFileMeta, useLibraryFile, type PickedFile } from '@/features/library/files';
import { toUserMessage } from '@/lib/errors';
import type { LibraryItem, LibraryKind } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

export default function EditLibraryItem() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useLibraryItem(id ?? null);
  const { role } = useCurrentHousehold();
  if (!can.addLibraryItem(role)) {
    return <Screen><EmptyState icon="lock-closed-outline" title="Not for your account" message="Ask a grown-up in your family to add to the library." /></Screen>;
  }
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
  photo: 'Optional: what it is, e.g. Zain’s vaccination card',
  pdf: 'Optional: what it is, e.g. school term dates 2027',
};

/** A title from a file name: "Term-dates_2027.pdf" → "Term dates 2027". */
const titleFromName = (name: string) => name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);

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
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [dropFile, setDropFile] = useState(false);
  const wantsFile = fileKinds[kind];
  // Switching between Photo and PDF must not keep the other kind of file.
  const savedMeta = dropFile ? null : parseFileMeta(existing?.file_meta);
  const existingMeta = savedMeta && (wantsFile === 'pdf') === (savedMeta.mimeType === 'application/pdf') ? savedMeta : null;

  const accept = (f: PickedFile) => {
    if (f.size && f.size > MAX_LIBRARY_FILE_BYTES) {
      toast.error('That file is too large (15 MB limit).');
      return;
    }
    setPicked(f);
    setDropFile(false);
    setErrors((e) => ({ ...e, file: '' }));
    if (!title.trim()) setTitle(titleFromName(f.name) || (isPhoto(f.mimeType) ? 'Photo' : 'Document'));
  };

  const pickPhoto = async (source: 'camera' | 'library') => {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error(source === 'camera' ? 'Allow camera access in Settings to take a photo.' : 'Allow photo access in Settings to add a photo.');
      return;
    }
    // quality below 1 makes iOS hand back a JPEG, even for HEIC photos.
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, allowsEditing: false, exif: false };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    const name = asset.fileName ?? `Photo ${new Date().toLocaleDateString()}.jpg`;
    const type = libraryFileType(name, asset.mimeType) ?? 'image/jpeg';
    accept({ uri: asset.uri, name, mimeType: type, size: asset.fileSize ?? null });
  };

  const pickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: wantsFile === 'pdf' ? ['application/pdf'] : ['image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple: false });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    const type = libraryFileType(asset.name, asset.mimeType);
    if (!type || (wantsFile === 'pdf') !== (type === 'application/pdf')) {
      toast.error(wantsFile === 'pdf' ? 'Pick a PDF file.' : 'Pick a JPEG or PNG photo.');
      return;
    }
    accept({ uri: asset.uri, name: asset.name, mimeType: type, size: asset.size ?? null });
  };

  const save = () => {
    const errs: Record<string, string> = {};
    if (wantsFile && !picked && !existingMeta) errs.file = wantsFile === 'pdf' ? 'Choose a PDF' : 'Choose a photo';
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
    // A file only belongs to Photo and PDF items; switching kind away removes it.
    const keepFile = !!wantsFile;
    if (id) {
      update.mutate(
        { id, ...v, file: keepFile ? picked : null, removeFile: !keepFile || dropFile, oldPath: existing?.file_path ?? null },
        { onSuccess: () => { toast.success('Saved'); close(); }, onError },
      );
    } else {
      create.mutate({ ...v, file: keepFile ? picked : null }, { onSuccess: () => { toast.success('Added to the library'); close(); }, onError });
    }
  };
  const saving = create.isPending || update.isPending;

  return (
    <Screen footer={<Button label={saving && picked ? 'Encrypting and uploading…' : id ? 'Save changes' : 'Add to library'} onPress={save} loading={saving} testID="library-save" />}>
      <Stack.Screen options={{ title: id ? 'Edit item' : 'New library item' }} />
      <ChipRow>
        {libraryKinds.map((k) => (
          <Chip key={k} label={libraryKindMeta[k].label} icon={libraryKindMeta[k].icon} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </ChipRow>
      {wantsFile ? (
        <FilePicker
          kind={wantsFile}
          picked={picked}
          existing={!picked && existing && existingMeta ? existing : null}
          error={errors.file}
          onPhoto={pickPhoto}
          onDocument={pickDocument}
          onClear={() => {
            setPicked(null);
            if (existingMeta) setDropFile(true);
          }}
        />
      ) : null}
      <TextField label="Title" placeholder="e.g. School portal" value={title} onChangeText={setTitle} error={errors.title} maxLength={120} testID="library-title" />
      {kind === 'link' || url ? (
        <TextField label="Link" placeholder="https://" value={url} onChangeText={setUrl} error={errors.url} autoCapitalize="none" autoCorrect={false} keyboardType="url" testID="library-url" />
      ) : null}
      <TextField label="Details" placeholder={placeholders[kind]} value={body} onChangeText={setBody} multiline maxLength={10000} style={{ minHeight: 140 }} testID="library-body" />
      {can.seeAdultsOnly(household.role) ? (
        <SwitchRow title="Adults only" subtitle="Hide from teens, children and helpers" value={adultsOnly} onChange={setAdultsOnly} />
      ) : null}
      <Text variant="caption" tone="textMuted">
        Only people in {household.name} can see the library. {wantsFile ? 'Files are encrypted on this phone before upload, like chat photos. ' : ''}Don’t store passwords for bank accounts or full ID numbers here.
      </Text>
    </Screen>
  );
}

function FilePicker({
  kind,
  picked,
  existing,
  error,
  onPhoto,
  onDocument,
  onClear,
}: {
  kind: 'photo' | 'pdf';
  picked: PickedFile | null;
  existing: LibraryItem | null;
  error?: string;
  onPhoto: (source: 'camera' | 'library') => void;
  onDocument: () => void;
  onClear: () => void;
}) {
  const { colors, radius } = useTheme();
  const saved = useLibraryFile(existing);
  const meta = picked ? { name: picked.name, mimeType: picked.mimeType, size: picked.size } : parseFileMeta(existing?.file_meta);
  const uri = picked?.uri ?? saved.data ?? null;
  if (meta) {
    return (
      <Card style={{ gap: 10 }}>
        {isPhoto(meta.mimeType) && uri ? (
          <Image source={{ uri }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }} contentFit="cover" accessibilityLabel="Chosen photo" />
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name={isPhoto(meta.mimeType) ? 'image-outline' : 'document-attach-outline'} size={22} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ fontWeight: '600' }}>{meta.name}</Text>
            <Text variant="caption" tone="textSecondary">{fileLabel(meta)}</Text>
          </View>
          <Button label="Remove" variant="ghost" size="sm" onPress={onClear} testID="library-file-clear" />
        </View>
      </Card>
    );
  }
  return (
    <View style={{ gap: 6 }}>
      {kind === 'photo' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Take photo" variant="secondary" icon="camera-outline" onPress={() => onPhoto('camera')} style={{ flex: 1 }} />
          <Button label="Choose photo" variant="secondary" icon="images-outline" onPress={() => onPhoto('library')} style={{ flex: 1 }} testID="library-pick-photo" />
        </View>
      ) : null}
      <Button
        label={kind === 'pdf' ? 'Choose a PDF' : 'Choose a JPEG or PNG file'}
        variant={kind === 'pdf' ? 'secondary' : 'ghost'}
        icon={kind === 'pdf' ? 'document-attach-outline' : 'folder-open-outline'}
        onPress={onDocument}
        testID="library-pick-file"
      />
      {error ? <Text variant="caption" style={{ color: colors.danger }}>{error}</Text> : <Text variant="caption" tone="textMuted">Up to 15 MB.</Text>}
    </View>
  );
}
