import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { join } from 'path';

import { OVERPASS_URL } from '@/features/neighbourhood/geo';
import { NEWS_SOURCES } from '@/features/news/sources';
import { forecastUrl } from '@/features/weather/weather';

const root = join(__dirname, '../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

/** The content security policy a vercel.json sends, by directive. */
function policy(file: string): Record<string, string[]> {
  const rules = JSON.parse(read(file)).headers.flatMap((h: { headers: { key: string; value: string }[] }) => h.headers);
  const value: string = rules.find((h: { key: string }) => h.key === 'Content-Security-Policy').value;
  return Object.fromEntries(value.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));
}

describe('what the web app may load', () => {
  const csp = policy('vercel.json');

  it('covers every service the app talks to', () => {
    const supabase = new URL(JSON.parse(read('app.json')).expo.extra.supabaseUrl);
    const needed = [supabase.origin, `wss://${supabase.host}`, new URL(forecastUrl({ latitude: 25, longitude: 55 } as never)).origin, new URL(OVERPASS_URL).origin, ...NEWS_SOURCES.map((s) => new URL(s.url).origin)];
    expect(needed.filter((o) => !csp['connect-src']!.includes(o))).toEqual([]);
  });

  it('runs only the app’s own scripts', () => {
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(read('public/index.html')).not.toMatch(/<script/);
  });
});

it('the website’s inline scripts match the ones its policy allows', () => {
  const allowed = policy('website/vercel.json')['script-src'];
  for (const page of ['website/index.html', 'website/404.html']) {
    for (const [, attributes, body] of read(page).matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/src=|ld\+json/.test(attributes!)) continue;
      expect(allowed).toContain(`'sha256-${createHash('sha256').update(body!).digest('base64')}'`);
    }
  }
});
