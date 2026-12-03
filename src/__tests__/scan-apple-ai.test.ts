import { aiReadingSchema, appleAIReady, buildPrompt, mergeReading, readWithAppleAI } from '@/features/scan/apple-ai';
import { understand } from '@/features/scan/understand';

const REF = new Date(2026, 11, 3, 10, 0, 0);

const letter = understand(
  [
    'Greenfield Primary School',
    'Re: Year 4 Science Museum Trip',
    'Year 4 will visit the Science Museum on Thursday 17 December 2026 at 9am.',
    'Please sign and return the consent slip with AED 50 by Monday 14 December.',
  ],
  REF,
);

describe('Apple Intelligence reading', () => {
  it('puts the document and the found dates in the prompt', () => {
    const p = buildPrompt('Year 4 trip text', letter);
    expect(p).toContain('<document>\nYear 4 trip text\n</document>');
    for (const s of letter.suggestions) expect(p).toContain(`id ${s.id}`);
  });

  it('trims very long documents to fit the on-device model', () => {
    expect(buildPrompt('x'.repeat(20000), letter).length).toBeLessThan(7000);
  });

  it('takes the model’s words but keeps every date from the rules', () => {
    const event = letter.suggestions.find((s) => s.type === 'event')!;
    const reading = aiReadingSchema.parse({
      kind: 'school',
      title: 'Year 4 museum trip',
      summary: 'Year 4 are visiting the Science Museum. Sign the slip and pay AED 50 by Monday.',
      keyPoints: ['Bring a packed lunch', '  Wear school uniform  ', 'c', 'd', 'e'],
      suggestionTitles: [{ id: event.id, title: 'Science Museum trip' }, { id: 'made-up', title: 'Invented' }],
    });
    const m = mergeReading(letter, reading);
    expect(m.byAppleAI).toBe(true);
    expect(m.title).toBe('Year 4 museum trip');
    expect(m.keyPoints).toEqual(['Bring a packed lunch', 'Wear school uniform', 'c', 'd']);
    expect(m.suggestions).toHaveLength(letter.suggestions.length);
    const merged = m.suggestions.find((s) => s.id === event.id)!;
    expect(merged.title).toBe('Science Museum trip');
    expect(merged.start).toEqual(event.start);
  });

  it('keeps the amount in a bill’s payment title', () => {
    const bill = understand(['Electricity bill', 'Amount due AED 450', 'Please pay by 20/12/2026'], REF);
    const task = bill.suggestions[0]!;
    const m = mergeReading(bill, { kind: 'bill', title: 'DEWA bill', summary: 'Pay it.', keyPoints: [], suggestionTitles: [{ id: task.id, title: 'Pay bill' }] });
    expect(m.suggestions[0]!.title).toBe('Pay Electricity bill: AED 450');
  });

  it('falls back to the rules where Apple Intelligence is not available', async () => {
    // The native module isn't present in tests, just as in Expo Go, on Android or on an older iPhone.
    await expect(appleAIReady()).resolves.toBe(false);
    const r = await readWithAppleAI('text', letter);
    expect(r.byAppleAI).toBe(false);
    expect(r.title).toBe(letter.title);
    expect(r.keyPoints).toEqual([]);
  });
});
