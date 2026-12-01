import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { mergeFeeds, parseFeed, type NewsItem } from './rss';
import { DEFAULT_SOURCES, SOURCES_BY_ID } from './sources';

const PREF_KEY = 'onehome.newsSources';

/** Your chosen sources, kept on this phone only. */
export function useNewsSources() {
  return useQuery({
    queryKey: ['news-sources'],
    staleTime: Infinity,
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(PREF_KEY);
      const ids = raw ? (JSON.parse(raw) as unknown) : null;
      return Array.isArray(ids) ? ids.filter((i): i is string => typeof i === 'string' && SOURCES_BY_ID.has(i)) : DEFAULT_SOURCES;
    },
  });
}

export function useSetNewsSources() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await AsyncStorage.setItem(PREF_KEY, JSON.stringify(ids));
      return ids;
    },
    onSuccess: (ids) => qc.setQueryData(['news-sources'], ids),
  });
}

async function fetchFeed(id: string): Promise<NewsItem[]> {
  const source = SOURCES_BY_ID.get(id);
  if (!source) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(source.url, { signal: controller.signal, headers: { Accept: 'application/rss+xml, application/xml, text/xml' } });
    if (!res.ok) throw new Error(`${source.name} is unavailable right now.`);
    return parseFeed(await res.text(), id);
  } finally {
    clearTimeout(timer);
  }
}

/** Headlines from the chosen sources, merged newest first. */
export function useNews(limit?: number) {
  const sources = useNewsSources();
  const ids = sources.data ?? [];
  const feeds = useQueries({
    queries: ids.map((id) => ({ queryKey: ['news', id], queryFn: () => fetchFeed(id), staleTime: 15 * 60_000, retry: 1 })),
  });
  const items = mergeFeeds(feeds.map((f) => f.data ?? []));
  return {
    sourceIds: ids,
    items: limit ? items.slice(0, limit) : items,
    loading: sources.isPending || (feeds.length > 0 && feeds.every((f) => f.isPending)),
    failed: ids.filter((_, i) => feeds[i]?.isError),
    refreshing: feeds.some((f) => f.isRefetching),
    refetch: () => Promise.all(feeds.map((f) => f.refetch())),
  };
}
