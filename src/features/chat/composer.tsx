import { fonts } from '@/theme/fonts';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import type { Message } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

import {
  type Attachment,
  DOCUMENT_TYPES,
  documentMimeType,
  formatDuration,
  MAX_ATTACHMENT_BYTES,
  MAX_MESSAGE_LENGTH,
  messagePreview,
  safeFileName,
  type SendInput,
} from './api';

interface Props {
  onSend: (input: SendInput) => void;
  onTyping: () => void;
  replyTo: Message | null;
  replyName?: string;
  onCancelReply: () => void;
  onError: (message: string) => void;
}

export function Composer({ onSend, onTyping, replyTo, replyName, onCancelReply, onError }: Props) {
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);

  const sendText = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft('');
    onSend({ body, replyTo: replyTo?.id ?? null });
  };

  const pick = async (source: 'camera' | 'library') => {
    const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      onError(source === 'camera' ? 'Allow camera access in Settings to take photos.' : 'Allow photo access in Settings to share photos.');
      return;
    }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, allowsEditing: false, exif: false };
    const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    const mimeType = asset.mimeType && asset.mimeType !== 'image/heif' ? asset.mimeType : 'image/jpeg';
    const attachment: Attachment = { kind: 'image', uri: asset.uri, mimeType, meta: { width: asset.width, height: asset.height } };
    const caption = draft.trim();
    setDraft('');
    onSend({ body: caption || undefined, replyTo: replyTo?.id ?? null, attachment });
  };

  const pickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: Object.keys(DOCUMENT_TYPES), copyToCacheDirectory: true, multiple: false });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    const mimeType = documentMimeType(asset.name, asset.mimeType);
    if (!mimeType) {
      onError('You can send PDFs, Word, Excel, PowerPoint, text and CSV files.');
      return;
    }
    if (asset.size && asset.size > MAX_ATTACHMENT_BYTES) {
      onError('That file is too large to send (10 MB limit).');
      return;
    }
    const attachment: Attachment = { kind: 'file', uri: asset.uri, mimeType, meta: { name: safeFileName(asset.name), size: asset.size } };
    const caption = draft.trim();
    setDraft('');
    onSend({ body: caption || undefined, replyTo: replyTo?.id ?? null, attachment });
  };

  const chooseSource = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Take photo', 'Choose from library', 'Document', 'Cancel'], cancelButtonIndex: 3 },
        (i) => {
          if (i === 0) pick('camera');
          if (i === 1) pick('library');
          if (i === 2) pickDocument();
        },
      );
    } else {
      // Android dialogs hold at most three buttons; tapping outside cancels.
      Alert.alert(
        'Send an attachment',
        undefined,
        [
          { text: 'Take photo', onPress: () => pick('camera') },
          { text: 'Photo library', onPress: () => pick('library') },
          { text: 'Document', onPress: () => pickDocument() },
        ],
        { cancelable: true },
      );
    }
  };

  const startRecording = async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      onError('Allow microphone access in Settings to send voice messages.');
      return;
    }
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecording(true);
  };

  const finishRecording = async (send: boolean) => {
    const durationMs = rec.durationMillis;
    await recorder.stop();
    setRecording(false);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    if (!send || !recorder.uri) return;
    if (durationMs < 800) {
      onError('Hold on a little longer to record a voice message.');
      return;
    }
    onSend({ replyTo: replyTo?.id ?? null, attachment: { kind: 'audio', uri: recorder.uri, mimeType: 'audio/mp4', meta: { durationMs } } });
  };

  const iconButton = (name: Parameters<typeof Icon>[0]['name'], label: string, onPress: () => void, filled = false, testID?: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={6}
      style={{ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? colors.primary : 'transparent' }}>
      <Icon name={name} size={filled ? 20 : 24} color={filled ? colors.onPrimary : colors.textSecondary} />
    </Pressable>
  );

  return (
    <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: insets.bottom + spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.background, gap: spacing.sm }}>
      {replyTo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: colors.primary, padding: 8 }}>
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>Replying to {replyName ?? 'message'}</Text>
            <Text variant="caption" tone="textSecondary" numberOfLines={1}>{messagePreview(replyTo)}</Text>
          </View>
          <Pressable onPress={onCancelReply} accessibilityRole="button" accessibilityLabel="Cancel reply" hitSlop={10}>
            <Icon name="close" size={18} color={colors.textMuted} />
          </Pressable>
        </View>
      ) : null}
      {recording ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {iconButton('trash-outline', 'Cancel recording', () => finishRecording(false))}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger }} />
            <Text>Recording {formatDuration(rec.durationMillis)}</Text>
          </View>
          {iconButton('arrow-up', 'Send voice message', () => finishRecording(true), true, 'chat-send-voice')}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
          {iconButton('add-circle-outline', 'Send a photo or document', chooseSource, false, 'chat-attach')}
          <TextInput
            value={draft}
            onChangeText={(t) => {
              setDraft(t);
              if (t) onTyping();
            }}
            placeholder="Message"
            placeholderTextColor={colors.textMuted}
            multiline
            maxLength={MAX_MESSAGE_LENGTH}
            accessibilityLabel="Message"
            testID="chat-input"
            style={{ flex: 1, maxHeight: 120, minHeight: 42, color: colors.text, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, paddingHorizontal: 14, paddingTop: 11, paddingBottom: 11, fontSize: 16, fontFamily: fonts.regular }}
          />
          {draft.trim()
            ? iconButton('arrow-up', 'Send', sendText, true, 'chat-send')
            : iconButton('mic-outline', 'Record a voice message', startRecording, false, 'chat-mic')}
        </View>
      )}
    </View>
  );
}
