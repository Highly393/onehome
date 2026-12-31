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
import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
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
import { locationBody } from './extras';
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
  /** A sent message being corrected; sending saves it instead. */
  editing: Message | null;
  onSaveEdit: (body: string) => void;
  onCancelEdit: () => void;
  /** Left out when polls can't be voted on yet. */
  onPoll?: () => void;
  onError: (message: string) => void;
}

export function Composer({ conversationId, onSend, onTyping, replyTo, replyName, onCancelReply, editing, onSaveEdit, onCancelEdit, onPoll, onError }: Props) {
  const { colors, spacing, radius } = useTheme();
  const chat = useChatColors();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  // Per person too: the next account to sign in must not find this one's words.
  const draftKey = `${useUserId()}:${conversationId}`;
  const [draft, setText] = useState(() => drafts.get(draftKey) ?? '');
  const [height, setHeight] = useState(0);
  const setDraft = (text: string) => {
    // A correction in progress never overwrites the half-written message.
    if (!editing) drafts.set(draftKey, text);
    setText(text);
    if (!text) setHeight(0);
  };
  // Starting or leaving an edit swaps what is in the box.
  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    setText(editing ? (editing.body ?? '') : (drafts.get(draftKey) ?? ''));
    setHeight(0);
  }
  const [tray, setTray] = useState(false);
  const [locating, setLocating] = useState(false);
  // Browsers record WebM unless asked, which iPhones may not play.
  const webMime = Platform.OS === 'web' && globalThis.MediaRecorder?.isTypeSupported?.('audio/mp4') ? 'audio/mp4' : 'audio/webm';
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, web: { ...RecordingPresets.HIGH_QUALITY.web, mimeType: webMime } });
  const rec = useAudioRecorderState(recorder, 200);
  const [recording, setRecording] = useState(false);

  // Leaving mid-recording must not leave the phone in record mode.
  useEffect(() => () => void setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => undefined), []);

  const sendText = () => {
    const body = draft.trim();
    if (!body) return;
    if (editing) {
      onSaveEdit(body);
      return;
    }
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

  const sendLocation = async () => {
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        onError('Allow location access in Settings to share where you are.');
        return;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      onSend({ body: locationBody(coords.latitude, coords.longitude), replyTo: replyTo?.id ?? null });
      setTray(false);
    } catch {
      onError('Couldn’t find where you are. Check that location is turned on.');
    } finally {
      setLocating(false);
    }
  };

  // Closing the tray first means a picker never opens on top of it.
  const from = (action: () => void) => () => {
    setTray(false);
    action();
  };
  const choices: { label: string; icon: Parameters<typeof Icon>[0]['name']; onPress: () => void }[] = [
    { label: 'Photos', icon: 'images-outline', onPress: from(() => void pick('library')) },
    { label: 'Camera', icon: 'camera-outline', onPress: from(() => void pick('camera')) },
    { label: 'Document', icon: 'document-text-outline', onPress: from(() => void pickDocument()) },
    ...(onPoll ? [{ label: 'Poll', icon: 'stats-chart-outline' as const, onPress: from(onPoll) }] : []),
    { label: 'Location', icon: 'location-outline', onPress: () => void sendLocation() },
  ];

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
    onSend({ replyTo: replyTo?.id ?? null, attachment: { kind: 'audio', uri: recorder.uri, mimeType: Platform.OS === 'web' ? webMime : 'audio/mp4', meta: { durationMs } } });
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
    <View style={{ paddingHorizontal: spacing.sm, paddingTop: 6, paddingBottom: keyboardOpen ? 6 : Math.max(insets.bottom, 6), backgroundColor: chat.bar, gap: 6 }}>
      {editing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: chat.input, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: chat.accent, padding: 8 }}>
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: chat.accent, fontWeight: '700' }}>Editing your message</Text>
            <Text variant="caption" tone="textSecondary" numberOfLines={1}>{messagePreview(editing)}</Text>
          </View>
          <Pressable onPress={onCancelEdit} accessibilityRole="button" accessibilityLabel="Cancel editing" hitSlop={10}>
            <Icon name="close" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>
      ) : null}
      {replyTo && !editing ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: chat.input, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: chat.accent, padding: 8 }}>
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
          {editing ? null : iconButton(tray ? 'close' : 'add', 'Send a photo, document, poll or location', () => {
            Keyboard.dismiss();
            setTray((t) => !t);
          }, chat.accent, 'chat-attach')}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: chat.input, borderRadius: 22 }}>
            <TextInput
              onFocus={() => setTray(false)}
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
            {typed || editing ? null : iconButton('camera-outline', 'Take a photo', () => pick('camera'), colors.textSecondary, 'chat-camera')}
          </View>
          {editing
            ? roundButton('checkmark', 'Save the change', sendText, 'chat-save')
            : typed
              ? roundButton('send', 'Send', sendText, 'chat-send')
              : roundButton('mic', 'Record a voice message', startRecording, 'chat-mic')}
        </View>
      )}
      {tray && !recording && !editing ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10 }}>
          {choices.map((c) => (
            <Pressable key={c.label} onPress={c.onPress} accessibilityRole="button" accessibilityLabel={c.label} testID={`chat-tray-${c.label.toLowerCase()}`} style={({ pressed }) => ({ alignItems: 'center', gap: 6, minWidth: 62, opacity: pressed ? 0.6 : 1 })}>
              <View style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: chat.input }}>
                {c.label === 'Location' && locating ? <ActivityIndicator color={chat.accent} /> : <Icon name={c.icon} size={24} color={chat.accent} />}
              </View>
              <Text variant="caption" tone="textSecondary">{c.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 38, height: 42, alignItems: 'center', justifyContent: 'center' },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
});
