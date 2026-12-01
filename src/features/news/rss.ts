/** A small, forgiving RSS 2.0 / Atom reader (feeds are often slightly broken). */

export interface NewsItem {
  id: string;
  sourceId: string;
  title: string;
  link: string;
  summary: string;
  image: string | null;
  publishedAt: string | null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };

export function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);
}

export function stripHtml(s: string): string {
  return decode(decode(s).replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1]! : null;
}

function attr(block: string, name: string, attribute: string): string | null {
  const m = block.match(new RegExp(`<${name}\\b[^>]*\\b${attribute}=["']([^"']+)["']`, 'i'));
  return m ? decode(m[1]!) : null;
}

const httpsOnly = (u: string | null) => (u && /^https:\/\//i.test(u.trim()) ? u.trim() : null);

export function parseFeed(xml: string, sourceId: string, limit = 25): NewsItem[] {
  const blocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? xml.match(/<entry\b[\s\S]*?<\/entry>/gi) ?? [];
  const items: NewsItem[] = [];
  for (const b of blocks.slice(0, limit)) {
    const title = stripHtml(tag(b, 'title') ?? '');
    const link = httpsOnly(decode(tag(b, 'link') ?? '').trim() || attr(b, 'link', 'href'));
    if (!title || !link) continue;
    const date = tag(b, 'pubDate') ?? tag(b, 'published') ?? tag(b, 'updated') ?? tag(b, 'dc:date');
    const parsed = date ? new Date(decode(date).trim()) : null;
    const image = httpsOnly(
      attr(b, 'media:thumbnail', 'url') ??
        attr(b, 'media:content', 'url') ??
        (/<enclosure\b[^>]*type=["']image/i.test(b) ? attr(b, 'enclosure', 'url') : null) ??
        (decode(tag(b, 'description') ?? '').match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ?? null),
    );
    items.push({
      id: `${sourceId}:${link}`,
      sourceId,
      title: title.slice(0, 200),
      link,
      summary: stripHtml(tag(b, 'description') ?? tag(b, 'summary') ?? '').slice(0, 280),
      image,
      publishedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null,
    });
  }
  return items;
}

/** Newest first, with near-identical headlines from different outlets merged. */
export function mergeFeeds(lists: NewsItem[][]): NewsItem[] {
  const seen = new Set<string>();
  const key = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ').filter((w) => w.length > 3).slice(0, 6).join(' ');
  return lists
    .flat()
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .filter((i) => {
      const k = key(i.title);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
}
