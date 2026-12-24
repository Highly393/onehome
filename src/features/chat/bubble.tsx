import { memo } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, Text } from '@/components/ui';
import { formatTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

import { messagePreview } from './api';
import type { ChatMessage } from './cache';
import { isBigEmoji, isRightToLeft, splitLinks } from './format';
import { ChatAudio, ChatDocument, ChatImage } from './media';
import { useChatColors } from './theme';

/** How far right a message is dragged before letting go replies to it. */
const REPLY_AT = 56;

type Meta = { width?: number; height?: number; durationMs?: number } | null;

export interface BubbleProps {
  message: ChatMessage;
  mine: boolean;
  /** First of a run from the same person: it gets the tail and, in the family chat, their name. */
  first: boolean;
  sender?: { name: string; color: string };
  quote?: { id: string; name: string; text: string };
  failed: boolean;
  /** Everyone else has read it. */
  read: boolean;
  highlighted: boolean;
  onReply: (m: ChatMessage) => void;
  onMenu: (m: ChatMessage) => void;
  onQuotePress: (id: string) => void;
  onError: (message: string) => void;
}

export const MessageBubble = memo(function MessageBubble({ message: m, mine, first, sender, quote, failed, read, highlighted, onReply, onMenu, onQuotePress, onError }: BubbleProps) {
  const { colors } = useTheme();
  const chat = useChatColors();
  const x = useSharedValue(0);
  const armed = useSharedValue(false);
  const sending = !!m.local && !failed;
  const created = new Date(m.created_at);
  const time = formatTime(created);
  const image = m.attachment_kind === 'image';
  const big = !m.attachment_kind && !quote && isBigEmoji(m.body);
  const fg = mine ? chat.onMine : chat.onTheirs;
  const muted = mine ? chat.onMineMuted : chat.onTheirsMuted;
  const bg = mine ? chat.mine : chat.theirs;
  // The time tucks into the end of the last line of text, as long as that line ends on the right.
  const tuck = !!m.body && !big && !isRightToLeft(m.body);

  const reply = () => {
    haptics.light();
    onReply(m);
  };
  const pan = usePanGesture({
    enabled: !m.local,
    activeOffsetX: 14,
    failOffsetX: -14,
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      x.set(Math.max(0, Math.min(e.translationX * 0.8, REPLY_AT + 16)));
      armed.set(x.get() >= REPLY_AT);
    },
    onDeactivate: () => {
      if (armed.get()) scheduleOnRN(reply);
      armed.set(false);
      x.set(withSpring(0, { damping: 20, stiffness: 220 }));
    },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const arrow = useAnimatedStyle(() => ({
    opacity: interpolate(x.get(), [8, REPLY_AT], [0, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(x.get(), [8, REPLY_AT], [0.5, 1], Extrapolation.CLAMP) }],
  }));

  const stamp = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
      <Text style={{ color: big || image ? chat.onTheirsMuted : muted, fontSize: 11, lineHeight: 14 }}>{time}</Text>
      {mine && !failed ? (
        <Icon
          name={sending ? 'time-outline' : read ? 'checkmark-done' : 'checkmark'}
          size={sending ? 12 : 15}
          color={read ? chat.read : big || image ? chat.onTheirsMuted : muted}
        />
      ) : null}
    </View>
  );
  // Over a photo with no caption, or under a big emoji, the time sits on its own small chip.
  const chip = big || (image && !m.body);

  return (
    <View style={{ marginTop: first ? 8 : 2, paddingHorizontal: 12 }}>
      {highlighted ? <View style={[StyleSheet.absoluteFill, { backgroundColor: chat.accent, opacity: 0.16 }]} /> : null}
      <Animated.View style={[styles.arrow, { backgroundColor: chat.pill }, arrow]}>
        <Icon name="arrow-undo" size={17} color={colors.textSecondary} />
      </Animated.View>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={[{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start' }, slide]}>
          <View style={{ maxWidth: '84%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
            {first && !big ? <View style={[styles.tail, mine ? { right: -7, borderLeftColor: bg, borderLeftWidth: 9 } : { left: -7, borderRightColor: bg, borderRightWidth: 9 }]} /> : null}
            <Pressable
              onPress={failed ? () => onMenu(m) : undefined}
              onLongPress={() => {
                haptics.medium();
                onMenu(m);
              }}
              delayLongPress={280}
              accessibilityLabel={`${mine ? 'You' : (sender?.name ?? 'Message')} at ${time}: ${messagePreview(m)}${failed ? '. Not sent, tap to try again' : ''}`}
              accessibilityHint="Long press to reply, copy or delete"
              testID="chat-bubble"
              style={[
                styles.bubble,
                !big && { backgroundColor: bg, boxShadow: '0 1px 1px rgba(0,0,0,0.10)' },
                first && !big && (mine ? { borderTopRightRadius: 0 } : { borderTopLeftRadius: 0 }),
                { paddingHorizontal: image ? 3 : big ? 0 : 9, paddingVertical: image ? 3 : big ? 0 : 6 },
              ]}>
              {sender && first && !mine && !big ? (
                <Text style={{ color: sender.color, fontSize: 13, lineHeight: 18, fontWeight: '700', paddingHorizontal: image ? 6 : 0 }} numberOfLines={1}>
                  {sender.name}
                </Text>
              ) : null}
              {quote ? (
                <Pressable
                  onPress={() => onQuotePress(quote.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`In reply to ${quote.name}: ${quote.text}`}
                  style={[styles.quote, { backgroundColor: mine ? 'rgba(0,0,0,0.07)' : chat.input, borderLeftColor: chat.accent }]}>
                  <Text style={{ color: chat.accent, fontSize: 13, lineHeight: 18, fontWeight: '700' }} numberOfLines={1}>{quote.name}</Text>
                  <Text style={{ color: muted, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>{quote.text}</Text>
                </Pressable>
              ) : null}
              {image && m.attachment_path ? <ChatImage path={m.attachment_path} meta={m.attachment_meta as Meta} /> : null}
              {m.attachment_kind === 'audio' && m.attachment_path ? <ChatAudio path={m.attachment_path} meta={m.attachment_meta as Meta} mine={mine} /> : null}
              {m.attachment_kind === 'file' && m.attachment_path ? <ChatDocument path={m.attachment_path} meta={m.attachment_meta} mine={mine} onError={onError} /> : null}
              {m.body ? (
                <Text style={[{ color: fg, fontSize: 16, lineHeight: 22, paddingHorizontal: image ? 6 : 0 }, big && styles.big]} selectable={Platform.OS === 'web'}>
                  {splitLinks(m.body).map((p, i) =>
                    p.url ? (
                      <Text key={i} style={{ color: chat.link, fontSize: 16, lineHeight: 22, textDecorationLine: 'underline' }} accessibilityRole="link" onPress={() => Linking.openURL(p.url!).catch(() => onError('Couldn’t open that link.'))}>
                        {p.text}
                      </Text>
                    ) : (
                      p.text
                    ),
                  )}
                  {/* Invisible, and as wide as the time and tick, so the last line leaves room for them. */}
                  {tuck ? <Text style={{ color: 'transparent', fontSize: 11, lineHeight: 22 }} selectable={false}>{`\u2003${time}${mine ? '\u2003\u2002' : ''}`}</Text> : null}
                </Text>
              ) : null}
              <View
                style={[
                  tuck ? styles.stampTucked : chip ? null : styles.stampBelow,
                  chip && [styles.chip, { backgroundColor: chat.pill }],
                  chip && image && styles.chipOnImage,
                  tuck && image && { right: 9, bottom: 6 },
                ]}>
                {stamp}
              </View>
            </Pressable>
            {failed ? (
              <Pressable onPress={() => onMenu(m)} accessibilityRole="button" testID="chat-failed" hitSlop={6} style={styles.failed}>
                <Icon name="alert-circle" size={15} color={colors.danger} />
                <Text variant="caption" tone="danger">Not sent. Tap to try again</Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
});

const styles = StyleSheet.create({
  arrow: { position: 'absolute', left: 14, top: '50%', marginTop: -16, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  tail: { position: 'absolute', top: 0, width: 0, height: 0, borderBottomWidth: 10, borderBottomColor: 'transparent' },
  bubble: { borderRadius: 12, borderCurve: 'continuous', gap: 3, minWidth: 80 },
  quote: { borderLeftWidth: 4, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4, minWidth: 150 },
  big: { fontSize: 46, lineHeight: 58 },
  stampTucked: { position: 'absolute', right: 8, bottom: 4 },
  stampBelow: { alignSelf: 'flex-end' },
  chip: { alignSelf: 'flex-end', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 2 },
  chipOnImage: { position: 'absolute', right: 8, bottom: 8 },
  failed: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
});
