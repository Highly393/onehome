import { Image } from 'expo-image';
import { Redirect, Stack } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { Card, Chip, ChipRow, Divider, PressableScale, Screen, SkeletonList, Text } from '@/components/ui';
import { useNews, useNewsSources, useSetNewsSources } from '@/features/news/api';
import { NewsRow, openArticle, timeAgo } from '@/features/news/news-row';
import { NEWS_SOURCES, SOURCES_BY_ID } from '@/features/news/sources';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

const REGIONS = ['UAE & Gulf', 'India', 'World', 'Topics'] as const;

/** Headlines from free news sources you pick. Read on the phone, never tracked. */
export default function NewsScreen() {
  const { colors, spacing, radius } = useTheme();
  const news = useNews();
  const sources = useNewsSources();
  const setSources = useSetNewsSources();
  const [editing, setEditing] = useState(false);
  const { role } = useCurrentHousehold();
  const chosen = sources.data ?? [];

  const toggle = (id: string) => {
    haptics.select();
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    if (next.length) setSources.mutate(next);
  };

  const [lead, ...rest] = news.items;
  if (!can.readNews(role)) return <Redirect href="/" />;

  return (
    <Screen onRefresh={() => news.refetch()} refreshing={news.refreshing}>
      <Stack.Screen options={{ title: 'News' }} />

      <PressableScale onPress={() => setEditing((e) => !e)} accessibilityLabel="Choose news sources">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="caption" tone="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
            {chosen.map((id) => SOURCES_BY_ID.get(id)?.name).join(' · ')}
          </Text>
          <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
            {editing ? 'Done' : 'Sources'}
          </Text>
        </View>
      </PressableScale>

      {editing ? (
        <Card style={{ gap: spacing.md }}>
          {REGIONS.map((region) => (
            <View key={region} style={{ gap: 8 }}>
              <Text variant="overline" tone="textSecondary">
                {region}
              </Text>
              <ChipRow>
                {NEWS_SOURCES.filter((s) => s.region === region).map((s) => (
                  <Chip key={s.id} label={s.name} selected={chosen.includes(s.id)} onPress={() => toggle(s.id)} />
                ))}
              </ChipRow>
            </View>
          ))}
          <Text variant="caption" tone="textMuted">
            Your choices stay on this phone. OneHome reads each outlet’s public feed directly; nobody sees what you read.
          </Text>
        </Card>
      ) : null}

      {news.loading ? (
        <SkeletonList rows={5} />
      ) : !lead ? (
        <Card style={{ gap: 6 }}>
          <Text variant="heading">No headlines right now</Text>
          <Text tone="textSecondary">Check your connection and pull down to refresh.</Text>
        </Card>
      ) : (
        <>
          <PressableScale scaleTo={0.98} onPress={() => openArticle(lead.link)} accessibilityRole="link" accessibilityLabel={lead.title}>
            <Card style={{ padding: 0, overflow: 'hidden' }}>
              {lead.image ? <Image source={{ uri: lead.image }} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: colors.surfaceAlt }} contentFit="cover" transition={200} /> : null}
              <View style={{ padding: spacing.lg, gap: 6 }}>
                <Text variant="overline" tone="primary">
                  {SOURCES_BY_ID.get(lead.sourceId)?.name}
                  {lead.publishedAt ? ` · ${timeAgo(lead.publishedAt)}` : ''}
                </Text>
                <Text variant="title" style={{ fontSize: 21, lineHeight: 26 }}>
                  {lead.title}
                </Text>
                {lead.summary && !lead.summary.startsWith(lead.title) ? (
                  <Text tone="textSecondary" numberOfLines={3}>
                    {lead.summary}
                  </Text>
                ) : null}
              </View>
            </Card>
          </PressableScale>
          <Card style={{ paddingVertical: 4, borderRadius: radius.lg }}>
            {rest.slice(0, 40).map((item, i) => (
              <View key={item.id}>
                {i > 0 ? <Divider /> : null}
                <NewsRow item={item} />
              </View>
            ))}
          </Card>
        </>
      )}

      {news.failed.length ? (
        <Text variant="caption" tone="textMuted" style={{ textAlign: 'center' }}>
          Couldn’t reach {news.failed.map((id) => SOURCES_BY_ID.get(id)?.name).join(', ')}.
        </Text>
      ) : null}
    </Screen>
  );
}
