import { z } from 'zod';

import { docKindMeta, type DocKind, type Understanding } from './understand';

/**
 * Apple Intelligence's on-device model (iOS 26+, Apple Intelligence turned on)
 * reads the document and writes a better title, a plain summary and the key
 * points. It runs on the iPhone itself, never Private Cloud Compute, so the
 * text still never leaves the phone.
 *
 * Dates and to-dos stay with the tested rules in understand.ts: a language
 * model can misread a date, and a wrong date in the family calendar is worse
 * than a plain title. The model may only rename what the rules found.
 *
 * Everywhere else (Android, older iPhones, Expo Go, web) this returns null and
 * the rules' result is shown unchanged.
 */

const KINDS = Object.keys(docKindMeta) as [DocKind, ...DocKind[]];

export const aiReadingSchema = z.object({
  kind: z.enum(KINDS).describe('What sort of document this is. Use "letter" if none fit.'),
  title: z.string().describe('A short name for the document, at most 8 words, e.g. "Year 4 Science Museum trip".'),
  summary: z.string().describe('One or two plain sentences saying what the document is about and what the family needs to do.'),
  keyPoints: z
    .array(z.string())
    .describe('Up to 4 short practical points a parent should know, e.g. "Bring a packed lunch". Empty if none.'),
  suggestionTitles: z
    .array(z.object({ id: z.string(), title: z.string() }))
    .describe('A clearer calendar title (at most 8 words) for each numbered date found, using its id.'),
});

export type AiReading = z.infer<typeof aiReadingSchema>;

export interface SmartUnderstanding extends Understanding {
  keyPoints: string[];
  /** True when Apple Intelligence wrote the title, summary and key points. */
  byAppleAI: boolean;
}

type AppleModule = typeof import('@react-native-ai/apple');
type AiModule = typeof import('ai');

let mods: { apple: AppleModule; ai: AiModule } | null | undefined;

function load() {
  if (mods !== undefined) return mods;
  mods = null;
  if (process.env.EXPO_OS !== 'ios') return mods;
  try {
    // Loaded lazily: the native module is absent in Expo Go and older builds.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const apple = require('@react-native-ai/apple') as AppleModule;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ai = require('ai') as AiModule;
    mods = { apple, ai };
  } catch {
    mods = null;
  }
  return mods;
}

let availability: Promise<boolean> | null = null;

/** Whether this iPhone can run Apple's on-device model right now. Cached. */
export function appleAIReady(): Promise<boolean> {
  availability ??= (async () => {
    const m = load();
    if (!m) return false;
    try {
      const info = await m.apple.apple.getModelInfo({ model: 'system' });
      return info.availability === 'available';
    } catch {
      return false;
    }
  })();
  return availability;
}

/** The on-device model has a small context window; long letters are trimmed. */
const MAX_CHARS = 6000;

export function buildPrompt(text: string, rules: Understanding): string {
  const dates = rules.suggestions
    .map((s) => `- id ${s.id}: ${s.type === 'task' ? 'deadline' : 'date'} found in the line “${s.source}”`)
    .join('\n');
  return [
    'Here is the text of a document a parent photographed. It may contain mistakes from text recognition.',
    '',
    '<document>',
    text.slice(0, MAX_CHARS),
    '</document>',
    '',
    dates ? `These dates were found in it:\n${dates}` : 'No dates were found in it.',
    '',
    'Say what the document is, summarise it for a busy parent and list the key points. Only use facts that are in the document.',
  ].join('\n');
}

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max);

/** Merges the model's reading into the rules' result, keeping every date from the rules. */
export function mergeReading(rules: Understanding, reading: AiReading): SmartUnderstanding {
  const titles = new Map(reading.suggestionTitles.map((t) => [t.id, clean(t.title, 120)]));
  const title = clean(reading.title, 120) || rules.title;
  const summary = clean(reading.summary, 400) || rules.summary;
  return {
    ...rules,
    kind: reading.kind,
    title,
    summary,
    keyPoints: reading.keyPoints.map((p) => clean(p, 140)).filter(Boolean).slice(0, 4),
    suggestions: rules.suggestions.map((s) => {
      const better = titles.get(s.id);
      // Bills keep the rules' "Pay …: AED 450" title, which carries the amount.
      return better && !(rules.kind === 'bill' && s.type === 'task') ? { ...s, title: better } : s;
    }),
    byAppleAI: true,
  };
}

export function plain(rules: Understanding): SmartUnderstanding {
  return { ...rules, keyPoints: [], byAppleAI: false };
}

/** Improves the rules' reading with Apple Intelligence when it can; otherwise returns it as it was. */
export async function readWithAppleAI(text: string, rules: Understanding): Promise<SmartUnderstanding> {
  if (!(await appleAIReady())) return plain(rules);
  const m = load()!;
  try {
    const { object } = await m.ai.generateObject({
      model: m.apple.apple({ model: 'system' }),
      schema: aiReadingSchema,
      system: 'You help a family organise their home. You read letters, bills and invitations and explain them simply and accurately.',
      prompt: buildPrompt(text, rules),
    });
    return mergeReading(rules, object);
  } catch {
    // Guardrails, an unsupported language or a busy model: the rules still stand.
    return plain(rules);
  }
}
