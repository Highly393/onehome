/**
 * Free public RSS feeds. The phone reads them directly: no account, no key,
 * and nothing about the family is sent anywhere.
 */
export interface NewsSource {
  id: string;
  name: string;
  region: 'UAE & Gulf' | 'India' | 'World' | 'Topics';
  url: string;
}

export const NEWS_SOURCES: NewsSource[] = [
  { id: 'gulfnews', name: 'Gulf News', region: 'UAE & Gulf', url: 'https://gulfnews.com/feed' },
  { id: 'bbc-me', name: 'BBC Middle East', region: 'UAE & Gulf', url: 'https://feeds.bbci.co.uk/news/world/middle_east/rss.xml' },
  { id: 'ndtv', name: 'NDTV', region: 'India', url: 'https://feeds.feedburner.com/ndtvnews-top-stories' },
  { id: 'toi', name: 'Times of India', region: 'India', url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms' },
  { id: 'hindu', name: 'The Hindu', region: 'India', url: 'https://www.thehindu.com/news/national/feeder/default.rss' },
  { id: 'bbc-world', name: 'BBC World', region: 'World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'aljazeera', name: 'Al Jazeera', region: 'World', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { id: 'guardian', name: 'The Guardian', region: 'World', url: 'https://www.theguardian.com/world/rss' },
  { id: 'bbc-tech', name: 'Technology', region: 'Topics', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
  { id: 'bbc-business', name: 'Business', region: 'Topics', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { id: 'bbc-science', name: 'Science', region: 'Topics', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
  { id: 'bbc-health', name: 'Health', region: 'Topics', url: 'https://feeds.bbci.co.uk/news/health/rss.xml' },
  { id: 'bbc-sport', name: 'Sport', region: 'Topics', url: 'https://feeds.bbci.co.uk/sport/rss.xml' },
];

export const DEFAULT_SOURCES = ['gulfnews', 'bbc-me', 'ndtv', 'bbc-world'];

export const SOURCES_BY_ID = new Map(NEWS_SOURCES.map((s) => [s.id, s]));
