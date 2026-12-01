import { decode, mergeFeeds, parseFeed, stripHtml } from '@/features/news/rss';

const rss = `<?xml version="1.0"?><rss xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Feed</title>
<item><title><![CDATA[UAE marks Eid Al Etihad with fireworks]]></title><link>https://example.com/a</link>
<pubDate>Tue, 01 Dec 2026 10:52:59 +0400</pubDate><description>&lt;p&gt;Celebrations &amp;amp; more&lt;/p&gt;</description>
<media:thumbnail url="https://img.example.com/a.jpg" width="280"/></item>
<item><title>Rain expected this weekend</title><link>https://example.com/b</link><pubDate>Tue, 01 Dec 2026 12:00:00 +0400</pubDate>
<media:content url="https://img.example.com/b.jpg" type="image/jpeg"/></item>
<item><title>Bad link</title><link>javascript:alert(1)</link></item>
<item><title>Plain http</title><link>http://example.com/c</link></item>
</channel>`; // no closing </rss>, like some real feeds

describe('news reader', () => {
  it('reads RSS items, even from a slightly broken feed', () => {
    const items = parseFeed(rss, 'gn');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: 'UAE marks Eid Al Etihad with fireworks', link: 'https://example.com/a', image: 'https://img.example.com/a.jpg', summary: 'Celebrations & more' });
    expect(items[0]!.publishedAt).toBe('2026-12-01T06:52:59.000Z');
    expect(items[1]!.image).toBe('https://img.example.com/b.jpg');
  });

  it('only accepts https links', () => {
    expect(parseFeed(rss, 'gn').map((i) => i.link)).not.toContain('http://example.com/c');
  });

  it('reads Atom entries', () => {
    const atom = '<feed><entry><title>Hello</title><link href="https://x.dev/1"/><published>2026-12-01T08:00:00Z</published><summary>Hi</summary></entry></feed>';
    expect(parseFeed(atom, 'x')[0]).toMatchObject({ title: 'Hello', link: 'https://x.dev/1', summary: 'Hi' });
  });

  it('decodes entities and strips html', () => {
    expect(decode('Tom &amp; Jerry &#8217;s &#x2014;')).toBe('Tom & Jerry ’s —');
    expect(stripHtml('<b>Bold</b>   <i>text</i>')).toBe('Bold text');
  });

  it('merges feeds newest first and drops duplicate headlines', () => {
    const a = parseFeed(rss, 'a');
    const b = parseFeed(rss.replace(/example\.com/g, 'other.org'), 'b');
    const merged = mergeFeeds([a, b]);
    expect(merged).toHaveLength(2);
    expect(merged[0]!.title).toBe('Rain expected this weekend');
  });
});
