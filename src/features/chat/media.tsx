import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import { PrivateModal } from '@/components/ui/private-modal';
import { useTheme } from '@/theme/theme-provider';

import {
  attachmentBytes,
  attachmentKeyVersion,
  documentFile,
  documentInfo,
  formatDuration,
  formatFileSize,
  useAttachmentUrl,
} from './api';
import { useChatColors } from './theme';

interface Meta {
  width?: number;
  height?: number;
  durationMs?: number;
}

/** Photo bubble content. Tapping opens a full-screen viewer. */
export function ChatImage({ path, meta }: { path: string; meta: Meta | null }) {
  const { colors, radius } = useTheme();
  const local = path.startsWith('local:') ? path.slice(6) : null;
  const signed = useAttachmentUrl(local ? null : path, attachmentKeyVersion(meta));
  const uri = local ?? signed.data;
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const ratio = meta?.width && meta?.height ? Math.min(Math.max(meta.width / meta.height, 0.6), 1.8) : 4 / 3;

  return (
    <>
      <Pressable onPress={() => uri && setOpen(true)} accessibilityRole="imagebutton" accessibilityLabel="Photo, tap to view">
        <View style={{ width: 220, aspectRatio: ratio, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          {uri ? (
            <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} cachePolicy="memory-disk" />
          ) : signed.error ? (
            <Icon name="image-outline" size={28} color={colors.textMuted} />
          ) : (
            <ActivityIndicator color={colors.primary} />
          )}
        </View>
      </Pressable>
      <PrivateModal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: 'black' }}>
          {uri ? <Image source={{ uri }} style={{ flex: 1 }} contentFit="contain" /> : null}
          <Pressable
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            hitSlop={12}
            style={{ position: 'absolute', top: insets.top + 12, right: 16, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 20, padding: 8 }}>
            <Icon name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </PrivateModal>
    </>
  );
}

/** Voice note bubble content with play/pause and progress. */
export function ChatAudio({ path, meta, mine }: { path: string; meta: Meta | null; mine: boolean }) {
  const chat = useChatColors();
  const local = path.startsWith('local:') ? path.slice(6) : null;
  const signed = useAttachmentUrl(local ? null : path, attachmentKeyVersion(meta));
  const uri = local ?? signed.data ?? null;
  return uri ? <AudioPlayerRow uri={uri} meta={meta} mine={mine} /> : (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 180, paddingVertical: 4 }}>
      <ActivityIndicator color={mine ? chat.onMine : chat.accent} />
      <Text style={{ color: mine ? chat.onMineMuted : chat.onTheirsMuted }}>Voice message</Text>
    </View>
  );
}

function AudioPlayerRow({ uri, meta, mine }: { uri: string; meta: Meta | null; mine: boolean }) {
  const chat = useChatColors();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);
  const total = status.duration ? status.duration * 1000 : (meta?.durationMs ?? 0);
  const progress = total ? Math.min(1, (status.currentTime * 1000) / total) : 0;
  const fg = mine ? chat.onMine : chat.accent;
  const [speed, setSpeed] = useState(1);
  const faster = () => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    player.setPlaybackRate(next, 'medium');
  };

  const toggle = () => {
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish || (total && status.currentTime * 1000 >= total - 100)) player.seekTo(0);
      player.play();
      player.setPlaybackRate(speed, 'medium');
    }
  };

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 190, paddingVertical: 2 }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={status.playing ? 'Pause voice message' : 'Play voice message'} hitSlop={8}>
        <Icon name={status.playing ? 'pause-circle' : 'play-circle'} size={34} color={fg} />
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: mine ? 'rgba(255,255,255,0.35)' : 'rgba(127,127,127,0.3)' }}>
          <View style={{ width: `${progress * 100}%`, height: 4, borderRadius: 2, backgroundColor: fg }} />
        </View>
        <Text variant="caption" style={{ color: mine ? chat.onMineMuted : chat.onTheirsMuted }}>
          {formatDuration(status.playing || status.currentTime > 0 ? status.currentTime * 1000 : total)}
        </Text>
      </View>
      <Pressable onPress={faster} accessibilityRole="button" accessibilityLabel={`Playback speed ${speed} times`} testID="chat-speed" hitSlop={8}>
        <Text style={{ color: fg, fontSize: 13, fontWeight: '700', minWidth: 30, textAlign: 'right' }}>{speed}×</Text>
      </Pressable>
    </View>
  );
}

/** Document bubble content. Tapping decrypts it and opens the share sheet to view or save it. */
export function ChatDocument({ path, meta, mine, onError }: { path: string; meta: unknown; mine: boolean; onError: (message: string) => void }) {
  const { radius } = useTheme();
  const chat = useChatColors();
  const info = documentInfo(meta);
  const pending = path.startsWith('local:');
  const [busy, setBusy] = useState(false);
  const fg = mine ? chat.onMine : chat.onTheirs;
  const sub = mine ? chat.onMineMuted : chat.onTheirsMuted;

  const open = async () => {
    if (pending || busy) return;
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        const bytes = await attachmentBytes(path, attachmentKeyVersion(meta));
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: info.mimeType }));
        const a = document.createElement('a');
        a.href = url;
        a.download = info.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
        return;
      }
      const file = await documentFile(path, attachmentKeyVersion(meta), info.name);
      if (!(await Sharing.isAvailableAsync())) {
        onError('Opening files isn’t available on this device.');
        return;
      }
      await Sharing.shareAsync(file.uri, { mimeType: info.mimeType, dialogTitle: info.name });
    } catch {
      onError('Couldn’t open that document. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const details = [info.label, formatFileSize(info.size)].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={open}
      disabled={pending}
      accessibilityRole="button"
      accessibilityLabel={`${info.name}, ${details}. Tap to open`}
      testID="chat-document"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200, maxWidth: 260, paddingVertical: 4 }}>
      <View style={{ width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? 'rgba(255,255,255,0.18)' : chat.ground }}>
        {busy ? <ActivityIndicator color={mine ? chat.onMine : chat.accent} /> : <Icon name="document-text-outline" size={22} color={mine ? chat.onMine : chat.accent} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: fg, fontWeight: '600' }} numberOfLines={2}>{info.name}</Text>
        {details ? <Text variant="caption" style={{ color: sub, opacity: 0.85 }}>{details}</Text> : null}
      </View>
    </Pressable>
  );
}
