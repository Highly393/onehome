import { faithful, readRewording } from '@/features/assistant/apple-ai';
import { understandAll } from '@/features/assistant/split';
import { understand, type Context } from '@/features/assistant/understand';

// Thursday 3 December 2026, 10:00.
const ctx: Context = {
  now: new Date(2026, 11, 3, 10, 0),
  selfId: 'me',
  members: [{ id: 'me', name: 'Sara' }, { id: 'omar', name: 'Omar' }],
  lists: [{ id: 'g', name: 'Groceries', kind: 'grocery' }],
  dayFirst: true,
};
const types = (t: string) => understandAll(t, ctx).map((p) => p.intent.type);
const one = (t: string) => understand(t, ctx) as any;

describe('several requests in one message', () => {
  it.each([
    ['Dentist Friday 4pm and add milk to the shopping list', ['event', 'list']],
    ['add milk and eggs and remind me to call mum at 6pm', ['list', 'reminder']],
    ["Omar has football Saturday at 10 and we're out of eggs", ['event', 'list']],
    ['football on saturday at 10am, then swimming at 2pm', ['event', 'event']],
    ['gym every monday and wednesday at 7pm', ['event', 'event']],
  ])('%s', (text, expected) => expect(types(text)).toEqual(expected));

  it('gives the second timed thing the same day', () => {
    const [, lunch] = understandAll('meeting tomorrow at 9 and then lunch with Omar at 1pm', ctx);
    expect((lunch!.intent as any).draft.start).toEqual(new Date(2026, 11, 4, 13));
  });

  it.each([
    'add milk and eggs to the shopping list',
    'remind me to pack the bags and book a taxi',
    'movie night Friday with Omar and Sara',
    'remember that the gate code is 12 and the door code is 34',
    'we need bread and butter',
    'what is on today and tomorrow?',
  ])('keeps "%s" as one', (text) => expect(types(text)).toHaveLength(1));
});

describe('everyday wording', () => {
  it('reads casual requests', () => {
    expect(one('yo whats happening this weekend').type).toBe('ask');
    expect(one('we ran out of milk').draft.items[0].name).toBe('Milk');
    expect(one('how busy is my week').topic).toBe('calendar');
    expect(one("what's my day look like").topic).toBe('calendar');
    expect(one('dentist moved to monday').type).toBe('move');
    expect(one('in 2 hours remind me to leave').draft.at).toEqual(new Date(2026, 11, 3, 12));
    expect(one('set a timer for 10 minutes').draft.at).toEqual(new Date(2026, 11, 3, 10, 10));
    expect(one('tell everyone dinner is at 8').draft.title).toBe('Dinner');
    expect(one('buy milk tomorrow').type).toBe('task');
  });

  it.each(['good night', 'where is Omar', "what's the weather tomorrow", 'clear tomorrow', 'cancel everything on friday', 'clear the shopping list'])(
    'answers "%s" without saving or guessing',
    (text) => expect(one(text).type).toBe('chat'),
  );
});

describe('rewording from the on-device model', () => {
  it('rejects dates and numbers the person never said', () => {
    expect(faithful('could we do the dentist thing', ['dentist friday at 4pm'])).toBe(false);
    expect(faithful('dentist thing on friday', ['dentist friday'])).toBe(true);
  });

  it('is used only when the rules can read all of it', () => {
    expect(readRewording('the fridge has no milk left', ['add milk to the shopping list'], ctx)?.[0]?.intent.type).toBe('list');
    expect(readRewording('blah', ['blah blah'], ctx)).toBeNull();
    expect(readRewording('blah', [], ctx)).toBeNull();
  });
});
