import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';

import { ChipRow, Chip, Icon, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { useChatHistory } from './api';
import type { ChatMessage } from './cache';
import { parseLocation, parsePoll } from './extras';
import { listTime, splitLinks } from './format';
import { ChatAudio, ChatDocument, ChatImage } from './media';
import { useChatColors } from './theme';

type Tab = 'photos' | 'files' | 'voice' | 'links';
const TABS: { key: Tab; label: string }[] = [
  { key: 'photos', label: 'Photos' },
  { key: 'files', label: 'Documents' },
  { key: 'voice', label: 'Voice' },
  { key: 'links', label: 'Links' },
];

/** Everything that was shared in a chat, without scrolling back for it. */
export function SharedItems({ conversationId, nameOf, onError }: { conversationId: string; nameOf: (id?: string | null) => string; onError: (message: string) => void }) {
  const { colors, spacing } = useTheme();
  const chat = useChatColors();
  const [tab, setTab] = useState<Tab>('photos');
  const history = useChatHistory(conversationId, true);
  const all = history.data ?? [];
  const of = (kind: string) => all.filter((m) => m.attachment_kind === kind && m.attachment_path);
  const links = all.flatMap((m: ChatMessage) =>
    parseLocation(m.body) || parsePoll(m.body) ? [] : splitLinks(m.body ?? '').flatMap((p, i) => (p.url ? [{ key: `${m.id}-${i}`, url: p.url, text: p.text, m }] : [])),
  );
  const items = tab === 'photos' ? of('image') : tab === 'files' ? of('file') : tab === 'voice' ? of('audio') : links;

  const from = (m: ChatMessage) => (
    <Text variant="caption" tone="textSecondary">{`${nameOf(m.sender_id)}, ${listTime(new Date(m.created_at))}`}</Text>
  );

  return (
    <View style={{ paddingHorizontal: spacing.xl, gap: spacing.md, flexShrink: 1 }}>
      <Text variant="title" accessibilityRole="header">Shared in this chat</Text>
      <ChipRow>
        {TABS.map((t) => (
          <Chip key={t.key} label={t.label} selected={tab === t.key} onPress={() => setTab(t.key)} />
        ))}
      </ChipRow>
      <ScrollView style={{ minHeight: 260 }}>
        {history.isPending ? (
          <ActivityIndicator style={{ margin: 32 }} color={chat.accent} />
        ) : !items.length ? (
          <Text tone="textSecondary" align="center" style={{ padding: 32 }}>
            {history.error ? 'Couldn’t load this. Check your connection.' : `No ${TABS.find((t) => t.key === tab)!.label.toLowerCase()} yet.`}
          </Text>
        ) : tab === 'photos' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {of('image').map((m) => (
              <ChatImage key={m.id} path={m.attachment_path!} meta={m.attachment_meta as object} />
            ))}
          </View>
        ) : tab === 'links' ? (
          links.map((l) => (
            <Pressable key={l.key} onPress={() => Linking.openURL(l.url).catch(() => onError('Couldn’t open that link.'))} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
              <Icon name="link" size={20} color={chat.accent} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: chat.link }}>{l.text}</Text>
                {from(l.m)}
              </View>
            </Pressable>
          ))
        ) : (
          (items as ChatMessage[]).map((m) => (
            <View key={m.id} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              {tab === 'files' ? (
                <ChatDocument path={m.attachment_path!} meta={m.attachment_meta} mine={false} onError={onError} />
              ) : (
                <ChatAudio path={m.attachment_path!} meta={m.attachment_meta as object} mine={false} />
              )}
              {from(m)}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}
