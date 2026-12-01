import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';

import { PressableScale, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import type { NewsItem } from './rss';
import { SOURCES_BY_ID } from './sources';

export function timeAgo(iso: string | null, now = new Date()): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (mins < 60) return mins <= 1 ? 'Just now' : `${mins}m`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

export function openArticle(link: string) {
  if (!/^https:\/\//i.test(link)) return;
  WebBrowser.openBrowserAsync(link, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => undefined);
}

/** One headline: source and time, title, optional thumbnail. */
export function NewsRow({ item, compact }: { item: NewsItem; compact?: boolean }) {
  const { colors, radius } = useTheme();
  const source = SOURCES_BY_ID.get(item.sourceId)?.name ?? '';
  return (
    <PressableScale scaleTo={0.98} onPress={() => openArticle(item.link)} accessibilityRole="link" accessibilityLabel={`${item.title}, ${source}`}>
      <View style={{ flexDirection: 'row', gap: 12, paddingVertical: compact ? 9 : 12, alignItems: 'center' }}>
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="caption" tone="textSecondary" style={{ fontWeight: '600' }}>
            {source}
            {item.publishedAt ? <Text variant="caption" tone="textMuted">{`  ·  ${timeAgo(item.publishedAt)}`}</Text> : null}
          </Text>
          <Text variant="bodyStrong" numberOfLines={compact ? 2 : 3} style={{ fontSize: compact ? 15 : 16, lineHeight: compact ? 20 : 21 }}>
            {item.title}
          </Text>
        </View>
        {item.image && !compact ? (
          <Image source={{ uri: item.image }} style={{ width: 78, height: 78, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }} contentFit="cover" transition={150} />
        ) : null}
      </View>
    </PressableScale>
  );
}
