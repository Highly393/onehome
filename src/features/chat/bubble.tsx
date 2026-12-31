import { memo } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Avatar, Icon, Text } from '@/components/ui';
import { formatTime } from '@/lib/dates';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

import { messagePreview } from './api';
import type { ChatMessage } from './cache';
import { parseLocation, parsePoll, pollVotes, reactionSummary, type Mark } from './extras';
import { isBigEmoji, splitLinks } from './format';
import { ChatAudio, ChatDocument, ChatImage } from './media';
import { PollCard } from './poll-card';
import { useChatColors } from './theme';

/** How far right a message is dragged before letting go replies to it. */
const REPLY_AT = 56;

type Meta = { width?: number; height?: number; durationMs?: number } | null;

export interface BubbleProps {
  message: ChatMessage;
  mine: boolean;
  /** First and last of a run from the same person, minutes apart at most. */
  first: boolean;
  last: boolean;
  /** Set in the family chat for other people's messages. */
  sender?: { name: string; color: string; avatarColor?: string | null };
  quote?: { id: string; name: string; text: string };
  failed: boolean;
  /** Everyone else has read it. */
  read: boolean;
  highlighted: boolean;
  userId: string;
  nameOf: (id: string) => string;
  /** Reactions, votes and the pin on this message. */
  marks?: Mark[];
  onReact?: (m: ChatMessage, emoji: string | null) => void;
  onVote?: (m: ChatMessage, option: number | null) => void;
  onReply: (m: ChatMessage) => void;
  onMenu: (m: ChatMessage) => void;
  onQuotePress: (id: string) => void;
  onError: (message: string) => void;
}

const NO_MARKS: Mark[] = [];

export const MessageBubble = memo(function MessageBubble({ message: m, mine, first, last, sender, quote, failed, read, highlighted, userId, nameOf, marks = NO_MARKS, onReact, onVote, onReply, onMenu, onQuotePress, onError }: BubbleProps) {
  const { colors } = useTheme();
  const chat = useChatColors();
  const x = useSharedValue(0);
  const armed = useSharedValue(false);
  const sending = !!m.local && !failed;
  const created = new Date(m.created_at);
  const time = formatTime(created);
  const image = m.attachment_kind === 'image';
  const poll = m.attachment_kind ? null : parsePoll(m.body);
  const place = m.attachment_kind ? null : parseLocation(m.body);
  const big = !m.attachment_kind && !quote && isBigEmoji(m.body);
  // A poll is for everyone, so it sits on the neutral colour whoever asked.
  const own = mine && !poll;
  const fg = own ? chat.onMine : chat.onTheirs;
  const muted = own ? chat.onMineMuted : chat.onTheirsMuted;
  const bg = own ? chat.mine : chat.theirs;
  const reactions = reactionSummary(marks, userId);
  const pinned = marks.some((k) => k.kind === 'pin');
  // The time shows once, under the last message of a run.
  const meta = last || !!m.edited_at || pinned;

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

  const open = (url: string) => Linking.openURL(url).catch(() => onError('Couldn’t open that link.'));
  // Corners tighten where a run of messages joins up.
  const corner = mine
    ? { borderTopRightRadius: first ? R : JOIN, borderBottomRightRadius: last ? R : JOIN }
    : { borderTopLeftRadius: first ? R : JOIN, borderBottomLeftRadius: last ? R : JOIN };

  return (
    <View style={{ marginTop: first ? 12 : 2, paddingHorizontal: 12 }}>
      {highlighted ? <View style={[StyleSheet.absoluteFill, { backgroundColor: chat.accent, opacity: 0.14 }]} /> : null}
      <Animated.View style={[styles.arrow, { backgroundColor: chat.pill }, arrow]}>
        <Icon name="arrow-undo" size={17} color={colors.textSecondary} />
      </Animated.View>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={[{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 6 }, slide]}>
          {sender ? (
            <View style={{ width: 28, marginBottom: meta ? 18 : 0 }}>{last ? <Avatar name={sender.name} color={sender.avatarColor} size={28} /> : null}</View>
          ) : null}
          <View style={{ maxWidth: '80%', minWidth: 0, flexShrink: 1, alignItems: mine ? 'flex-end' : 'flex-start' }}>
            {sender && first ? (
              <Text style={{ color: sender.color, fontSize: 12.5, lineHeight: 18, fontWeight: '700', marginLeft: 12, marginBottom: 2 }} numberOfLines={1}>
                {sender.name}
              </Text>
            ) : null}
            <Pressable
              onPress={failed ? () => onMenu(m) : undefined}
              onLongPress={() => {
                haptics.medium();
                onMenu(m);
              }}
              delayLongPress={280}
              accessibilityLabel={`${mine ? 'You' : (sender?.name ?? 'Message')} at ${time}: ${messagePreview(m)}${failed ? '. Not sent, tap to try again' : ''}`}
              accessibilityHint="Long press to react, reply and more"
              testID="chat-bubble"
              style={[
                styles.bubble,
                !big && { backgroundColor: bg, ...corner },
                { paddingHorizontal: image ? 3 : big ? 0 : 13, paddingVertical: image ? 3 : big ? 0 : 8, opacity: sending ? 0.7 : 1 },
              ]}>
              {quote ? (
                <Pressable
                  onPress={() => onQuotePress(quote.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`In reply to ${quote.name}: ${quote.text}`}
                  style={[styles.quote, { backgroundColor: own ? 'rgba(255,255,255,0.16)' : chat.ground, borderLeftColor: own ? chat.onMine : chat.accent }]}>
                  <Text style={{ color: own ? chat.onMine : chat.accent, fontSize: 13, lineHeight: 18, fontWeight: '700' }} numberOfLines={1}>{quote.name}</Text>
                  <Text style={{ color: muted, fontSize: 13, lineHeight: 18 }} numberOfLines={2}>{quote.text}</Text>
                </Pressable>
              ) : null}
              {image && m.attachment_path ? <ChatImage path={m.attachment_path} meta={m.attachment_meta as Meta} /> : null}
              {m.attachment_kind === 'audio' && m.attachment_path ? <ChatAudio path={m.attachment_path} meta={m.attachment_meta as Meta} mine={mine} /> : null}
              {m.attachment_kind === 'file' && m.attachment_path ? <ChatDocument path={m.attachment_path} meta={m.attachment_meta} mine={mine} onError={onError} /> : null}
              {poll ? (
                <PollCard poll={poll} votes={pollVotes(marks, poll.options.length)} userId={userId} nameOf={nameOf} onVote={onVote && !m.local ? (i) => onVote(m, i) : undefined} />
              ) : place ? (
                <Pressable onPress={() => open(place.url)} accessibilityRole="link" accessibilityLabel="Open this location in Maps" testID="chat-location" style={styles.place}>
                  <View style={[styles.placeIcon, { backgroundColor: own ? 'rgba(255,255,255,0.18)' : chat.ground }]}>
                    <Icon name="location" size={22} color={own ? chat.onMine : chat.accent} />
                  </View>
                  <View>
                    <Text style={{ color: fg, fontWeight: '600' }}>My location</Text>
                    <Text style={{ color: muted, fontSize: 13, lineHeight: 18 }}>Open in Maps</Text>
                  </View>
                </Pressable>
              ) : m.body ? (
                <Text style={[{ color: fg, fontSize: 16, lineHeight: 22, paddingHorizontal: image ? 8 : 0, paddingBottom: image ? 4 : 0 }, big && styles.big, Platform.OS === 'web' && styles.wrap]} selectable={Platform.OS === 'web'}>
                  {splitLinks(m.body).map((p, i) =>
                    p.url ? (
                      <Text key={i} style={{ color: own ? chat.onMine : chat.link, fontSize: 16, lineHeight: 22, textDecorationLine: 'underline' }} accessibilityRole="link" onPress={() => open(p.url!)}>
                        {p.text}
                      </Text>
                    ) : (
                      p.text
                    ),
                  )}
                </Text>
              ) : null}
            </Pressable>
            {reactions.length ? (
              <View style={[styles.reactions, { justifyContent: mine ? 'flex-end' : 'flex-start' }]}>
                {reactions.map((r) => (
                  <Pressable
                    key={r.emoji}
                    onPress={onReact ? () => onReact(m, r.mine ? null : r.emoji) : undefined}
                    accessibilityRole="button"
                    accessibilityState={{ selected: r.mine }}
                    accessibilityLabel={`${r.emoji} from ${r.users.map((u) => (u === userId ? 'you' : nameOf(u))).join(', ')}`}
                    testID="chat-reaction"
                    hitSlop={4}
                    style={[styles.reaction, { backgroundColor: chat.pill, borderColor: r.mine ? chat.accent : colors.border }]}>
                    <Text style={{ fontSize: 14, lineHeight: 20 }}>{r.emoji}</Text>
                    {r.users.length > 1 ? <Text style={{ fontSize: 12, lineHeight: 18, fontWeight: '600', color: chat.onTheirs }}>{r.users.length}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
            {meta && !failed ? (
              <View style={styles.meta}>
                {pinned ? <Icon name="pin" size={11} color={colors.textSecondary} /> : null}
                <Text style={{ color: colors.textSecondary, fontSize: 11, lineHeight: 14 }}>
                  {m.edited_at ? `Edited ${time}` : time}
                </Text>
                {mine ? (
                  <Icon name={sending ? 'time-outline' : read ? 'checkmark-done' : 'checkmark'} size={sending ? 11 : 14} color={read ? chat.read : colors.textSecondary} />
                ) : null}
              </View>
            ) : null}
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

const R = 20;
const JOIN = 6;

const styles = StyleSheet.create({
  // A long link breaks inside the bubble instead of running off the screen.
  wrap: { overflowWrap: 'anywhere' } as object,
  arrow: { position: 'absolute', left: 14, top: '50%', marginTop: -16, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  bubble: { borderRadius: R, borderCurve: 'continuous', gap: 6, overflow: 'hidden' },
  quote: { borderLeftWidth: 3, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5, minWidth: 150 },
  big: { fontSize: 46, lineHeight: 58 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 180, paddingVertical: 2 },
  placeIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: -5, paddingHorizontal: 8, zIndex: 1 },
  reaction: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 13, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3, paddingHorizontal: 6 },
  failed: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
});
