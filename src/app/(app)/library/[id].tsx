import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, View } from 'react-native';

import { close } from '@/lib/close';
import { Button, Card, Icon, QueryState, Screen, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { libraryKindMeta, useLibraryItem, useLibraryMutations } from '@/features/library/api';
import { fileLabel, isPhoto, libraryFileBytes, parseFileMeta, useLibraryFile } from '@/features/library/files';
import type { LibraryItem } from '@/lib/models';
import { formatDateTime } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

export default function LibraryItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Only web pages: a link here should never start a call, a text or another app.
  const openLink = (url: string) => {
    if (/^https?:\/\//i.test(url)) Linking.openURL(url).catch(() => toast.error('Couldn’t open that link.'));
    else toast.error('That isn’t a web address.');
  };
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const toast = useToast();
  const item = useLibraryItem(id);
  const { remove } = useLibraryMutations(household.id);

  return (
    <Screen>
      <QueryState query={item}>
        {(data) => {
          const mine = data.created_by === userId;
          const canEdit = mine || can.manageHousehold(household.role);
          const author = data.created_by ? household.membersById.get(data.created_by)?.profile?.display_name : undefined;
          const confirmDelete = () =>
            Alert.alert('Delete this item?', 'It will be removed for everyone in the household.', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete',
                style: 'destructive',
                onPress: () =>
                  remove.mutate(data.id, {
                    onSuccess: () => {
                      toast.success('Deleted');
                      close();
                    },
                    onError: (e) => toast.error(e),
                  }),
              },
            ]);
          return (
            <View style={{ gap: spacing.lg }}>
              <Stack.Screen
                options={{
                  title: libraryKindMeta[data.kind].label,
                  headerRight: canEdit
                    ? () => (
                        <Pressable accessibilityRole="button" accessibilityLabel="Edit" hitSlop={10} onPress={() => router.push({ pathname: '/library/edit', params: { id: data.id } })}>
                          <Icon name="create-outline" size={24} color={colors.primary} />
                        </Pressable>
                      )
                    : undefined,
                }}
              />
              <View style={{ gap: 6 }}>
                <Text variant="title">{data.title}</Text>
                <Text variant="caption" tone="textMuted">
                  Added by {author ?? 'a former member'} · updated {formatDateTime(new Date(data.updated_at))}
                  {data.adults_only ? ' · Adults only' : ''}
                </Text>
              </View>
              {data.file_path ? <LibraryFile item={data} /> : null}
              {data.url ? (
                <Card onPress={() => openLink(data.url!)} accessibilityLabel={`Open ${data.url}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Icon name="open-outline" size={20} color={colors.primary} />
                  <Text style={{ flex: 1, color: colors.primary }} numberOfLines={2}>{data.url}</Text>
                </Card>
              ) : null}
              {data.body ? (
                <Card>
                  <Text selectable>{data.body}</Text>
                </Card>
              ) : null}
              {canEdit ? <Button label="Delete" variant="danger" onPress={confirmDelete} loading={remove.isPending} /> : null}
            </View>
          );
        }}
      </QueryState>
    </Screen>
  );
}

/** The item's photo or PDF, decrypted on this phone. Tap to open, share or save it. */
function LibraryFile({ item }: { item: LibraryItem }) {
  const { colors, radius } = useTheme();
  const toast = useToast();
  const meta = parseFileMeta(item.file_meta);
  const file = useLibraryFile(item);
  const [busy, setBusy] = useState(false);
  if (!meta) return <Text tone="textSecondary">This file can’t be opened on this phone yet.</Text>;

  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        const bytes = await libraryFileBytes(item);
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: meta.mimeType }));
        const a = document.createElement('a');
        a.href = url;
        a.download = meta.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        return;
      }
      const uri = file.data ?? (await file.refetch()).data;
      if (!uri) throw new Error('missing');
      if (!(await Sharing.isAvailableAsync())) {
        toast.error('Opening files isn’t available on this device.');
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: meta.mimeType, dialogTitle: meta.name, UTI: meta.mimeType === 'application/pdf' ? 'com.adobe.pdf' : 'public.image' });
    } catch {
      toast.error('Couldn’t open that file. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card onPress={open} accessibilityLabel={`${meta.name}, ${fileLabel(meta)}. Tap to open`} style={{ gap: 10 }}>
      {isPhoto(meta.mimeType) ? (
        file.data ? (
          <Image source={{ uri: file.data }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }} contentFit="contain" accessibilityIgnoresInvertColors />
        ) : (
          <View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
            {file.error ? <Text tone="textSecondary">Couldn’t load the photo</Text> : <ActivityIndicator color={colors.primary} />}
          </View>
        )
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {busy ? <ActivityIndicator color={colors.primary} /> : <Icon name={isPhoto(meta.mimeType) ? 'image-outline' : 'document-attach-outline'} size={22} color={colors.primary} />}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={2} style={{ fontWeight: '600' }}>{meta.name}</Text>
          <Text variant="caption" tone="textSecondary">{fileLabel(meta)} · Tap to open or save</Text>
        </View>
        <Icon name="open-outline" size={20} color={colors.primary} />
      </View>
    </Card>
  );
}
