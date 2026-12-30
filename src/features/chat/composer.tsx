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
import { useEffect, useState } from 'react';
import { ActionSheetIOS, Alert, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
import { useChatColors } from './theme';

/** Half-written messages, kept per chat while the app is open. */
const drafts = new Map<string, string>();

/** Room for the home indicator is only needed while the keyboard is away. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

interface Props {
  conversationId: string;
  onSend: (input: SendInput) => void;
  onTyping: () => void;
  replyTo: Message | null;
  replyName?: string;
  onCancelReply: () => void;
  onError: (message: string) => void;
}

export function Composer({ conversationId, onSend, onTyping, replyTo, replyName, onCancelReply, onError }: Props) {
  const { colors, spacing, radius } = useTheme();
  const chat = useChatColors();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const [draft, setText] = useState(() => drafts.get(conversationId) ?? '');
  const [height, setHeight] = useState(0);
  const setDraft = (text: string) => {
    drafts.set(conversationId, text);
    setText(text);
    if (!text) setHeight(0);
  };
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
    const opts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: false,
      exif: false,
      // JPEG rather than HEIC, so every phone in the family can open it.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
    };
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

  const iconButton = (name: Parameters<typeof Icon>[0]['name'], label: string, onPress: () => void, color = colors.textSecondary, testID?: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} hitSlop={4} style={styles.icon}>
      <Icon name={name} size={24} color={color} />
    </Pressable>
  );
  const roundButton = (name: Parameters<typeof Icon>[0]['name'], label: string, onPress: () => void, testID: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => [styles.round, { backgroundColor: chat.accent, opacity: pressed ? 0.8 : 1 }]}>
      <Icon name={name} size={22} color={chat.onAccent} />
    </Pressable>
  );
  const typed = !!draft.trim();

  return (
    <View style={{ paddingHorizontal: spacing.sm, paddingTop: 6, paddingBottom: keyboardOpen ? 6 : Math.max(insets.bottom, 6), backgroundColor: chat.bar, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: 6 }}>
      {replyTo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: chat.input, borderRadius: radius.md, borderLeftWidth: 4, borderLeftColor: chat.accent, padding: 8 }}>
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: chat.accent, fontWeight: '700' }}>Replying to {replyName ?? 'message'}</Text>
            <Text variant="caption" tone="textSecondary" numberOfLines={1}>{messagePreview(replyTo)}</Text>
          </View>
          <Pressable onPress={onCancelReply} accessibilityRole="button" accessibilityLabel="Cancel reply" hitSlop={10}>
            <Icon name="close" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}
      {recording ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {iconButton('trash-outline', 'Cancel recording', () => finishRecording(false), colors.danger)}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger }} />
            <Text>Recording {formatDuration(rec.durationMillis)}</Text>
          </View>
          {roundButton('send', 'Send voice message', () => finishRecording(true), 'chat-send-voice')}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
          {iconButton('add', 'Send a photo or document', chooseSource, chat.accent, 'chat-attach')}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: chat.input, borderRadius: 22 }}>
            <TextInput
              value={draft}
              onChangeText={(t) => {
                setDraft(t);
                if (t) onTyping();
              }}
              // In a browser Enter sends and Shift+Enter makes a new line, but not on touch keyboards.
              onKeyPress={
                Platform.OS === 'web'
                  ? (e) => {
                      const k = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
                      if (k.key !== 'Enter' || k.shiftKey || k.isComposing || globalThis.matchMedia?.('(pointer: coarse)').matches) return;
                      e.preventDefault();
                      sendText();
                    }
                  : undefined
              }
              onContentSizeChange={Platform.OS === 'web' ? (e) => setHeight(e.nativeEvent.contentSize.height) : undefined}
              placeholder="Message"
              placeholderTextColor={colors.textSecondary}
              multiline
              rows={1}
              maxLength={MAX_MESSAGE_LENGTH}
              accessibilityLabel="Message"
              testID="chat-input"
              style={[{ flex: 1, maxHeight: 130, minHeight: 42, color: colors.text, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, fontSize: 16, lineHeight: 22, fontFamily: fonts.regular }, Platform.OS === 'web' && draft ? { height: Math.max(42, height) } : null]}
            />
            {typed ? null : iconButton('camera-outline', 'Take a photo', () => pick('camera'), colors.textSecondary, 'chat-camera')}
          </View>
          {typed ? roundButton('send', 'Send', sendText, 'chat-send') : roundButton('mic', 'Record a voice message', startRecording, 'chat-mic')}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 38, height: 42, alignItems: 'center', justifyContent: 'center' },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
