import { mergeFetched, nextCreatedAt, upsertMessage, type ChatMessage } from '@/features/chat/cache';
import { dayLabel, isBigEmoji, isRightToLeft, listTime, splitLinks } from '@/features/chat/format';

const msg = (id: string, at: string, state?: 'sending' | 'failed'): ChatMessage =>
  ({ id, created_at: at, body: id, local: state ? { state, input: { body: id } } : undefined }) as ChatMessage;
const ids = (list: ChatMessage[]) => list.map((m) => m.id);

describe('messages on the phone', () => {
  it('replaces the sending copy with the delivered one instead of doubling it', () => {
    const list = upsertMessage([msg('a', '2026-12-23T10:00:00Z', 'sending')], msg('a', '2026-12-23T10:00:01Z'));
    expect(ids(list)).toEqual(['a']);
    expect(list[0]!.local).toBeUndefined();
  });

  it('keeps newest first', () => {
    const list = upsertMessage([msg('b', '2026-12-23T10:02:00Z')], msg('a', '2026-12-23T10:00:00Z'));
    expect(ids(list)).toEqual(['b', 'a']);
  });

  it('keeps unsent and just-arrived messages through a refresh, and drops deleted ones', () => {
    const cached = [msg('live', '2026-12-23T10:05:00Z'), msg('unsent', '2026-12-23T10:04:00Z', 'failed'), msg('deleted', '2026-12-23T10:01:00Z'), msg('old', '2026-12-23T10:00:00Z')];
    const merged = mergeFetched([msg('old', '2026-12-23T10:00:00Z')], cached, new Set(['deleted', 'old']), () => false);
    expect(ids(merged)).toEqual(['live', 'unsent', 'old']);
  });

  it('offers to retry a message that was still sending when the app closed', () => {
    const cached = [msg('a', '2026-12-23T10:00:00Z', 'sending')];
    expect(mergeFetched([], cached, new Set(), () => false)[0]!.local!.state).toBe('failed');
    expect(mergeFetched([], cached, new Set(), () => true)[0]!.local!.state).toBe('sending');
  });

  it('puts a new message below the newest one even if the phone clock is slow', () => {
    const newest = [{ created_at: '2026-12-23T10:00:00.000Z' }];
    expect(nextCreatedAt(newest, Date.parse('2026-12-23T09:00:00Z'))).toBe('2026-12-23T10:00:00.001Z');
  });
});

describe('how chat text is shown', () => {
  const now = new Date(2026, 11, 23, 18, 0);

  it('labels chats and days like a messenger', () => {
    expect(listTime(new Date(2026, 11, 22, 9, 0), now)).toBe('Yesterday');
    expect(listTime(new Date(2026, 11, 19, 9, 0), now)).toMatch(/Saturday/);
    expect(dayLabel(new Date(2026, 11, 23, 1, 0), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 11, 19, 1, 0), now)).toMatch(/Saturday/);
  });

  it('shows a few emoji big, and nothing else', () => {
    for (const s of ['👍', '🍕🍕🍕', '👨‍👩‍👧', '👍🏽', '🇦🇪']) expect(isBigEmoji(s)).toBe(true);
    for (const s of ['ok 👍', '🍕🍕🍕🍕', '123', '', null]) expect(isBigEmoji(s)).toBe(false);
  });

  it('spots right-to-left writing', () => {
    expect(isRightToLeft('مرحبا')).toBe(true);
    expect(isRightToLeft('hello')).toBe(false);
  });

  it('links web addresses only, without the trailing full stop', () => {
    expect(splitLinks('See www.school.example/a. Thanks')).toEqual([
      { text: 'See ' },
      { text: 'www.school.example/a', url: 'https://www.school.example/a' },
      { text: '. Thanks' },
    ]);
    expect(splitLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
  });
});
