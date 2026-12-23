import { z } from 'zod';

import { appleAIReady } from '@/features/scan/apple-ai';

import { understandAll, type Part } from './split';
import type { Context } from './understand';

/**
 * When the rules can't read a request, Apple Intelligence's model on the iPhone
 * rewords it into requests they can. It runs on the phone itself (never Private
 * Cloud Compute), so nothing is sent anywhere. The rules still read every date,
 * and nothing is saved until the person taps the button on the card.
 *
 * Returns null everywhere else (Android, older iPhones, Expo Go, web).
 */

const schema = z.object({
  requests: z.array(z.string()).describe('Each thing the person asked for, as one short plain request. Empty if it is not a request about the family plan.'),
});

export function rewordPrompt(text: string, ctx: Context): string {
  return [
    'Reword this message from a family member into short plain requests, one for each thing they want.',
    'Use only these shapes:',
    '"<event name> <day> at <time>"',
    '"add <items> to the shopping list"',
    '"add a task to <job>"  or  "<name> needs to <job>"',
    '"remind me to <job> <day> at <time>"',
    '"remember that <fact>"',
    '"what\'s on <day>"',
    '"move <event> to <day> at <time>"  or  "cancel <event>"',
    'Copy days, times and numbers exactly as written. Never add one that is not in the message.',
    `Family members: ${ctx.members.map((m) => m.name).join(', ')}.`,
    '',
    `Message: ${text}`,
  ].join('\n');
}

const DATEY = /\d+|\b(?:today|tomorrow|tonight|noon|midnight|morning|afternoon|evening|night|next|every|daily|weekly|monthly|weekend|am|pm|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|june|july|august|september|october|november|december)\b/gi;

/** A rewording that brings in a date, time or number the person didn't say is thrown away. */
export function faithful(original: string, requests: string[]): boolean {
  const said = new Set((original.toLowerCase().match(DATEY) ?? []));
  return requests.every((r) => (r.toLowerCase().match(DATEY) ?? []).every((w) => said.has(w)));
}

/** The rules' reading of the model's rewording, or null when it isn't any better. */
export function readRewording(original: string, requests: string[], ctx: Context): Part[] | null {
  const clean = requests.map((r) => r.replace(/\s+/g, ' ').trim().slice(0, 200)).filter(Boolean).slice(0, 5);
  if (!clean.length || !faithful(original, clean)) return null;
  const parts = clean.flatMap((r) => understandAll(r, ctx));
  return parts.every((p) => p.intent.type !== 'unclear' && p.intent.type !== 'undo' && p.intent.type !== 'chat') ? parts : null;
}

export async function rewordWithAppleAI(text: string, ctx: Context): Promise<Part[] | null> {
  if (!(await appleAIReady())) return null;
  // Hermes has no AbortSignal.timeout, so the eight second limit is set by hand.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    // Loaded lazily: the native module is absent in Expo Go and older builds.
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { apple } = require('@react-native-ai/apple') as typeof import('@react-native-ai/apple');
    const { generateObject } = require('ai') as typeof import('ai');
    /* eslint-enable @typescript-eslint/no-require-imports */
    const { object } = await generateObject({ model: apple({ model: 'system' }), schema, prompt: rewordPrompt(text, ctx), abortSignal: controller.signal });
    return readRewording(text, object.requests, ctx);
  } catch {
    // Guardrails, an unsupported language or a slow model: the rules' answer stands.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
