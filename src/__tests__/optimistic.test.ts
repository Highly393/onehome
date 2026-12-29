import { QueryClient } from '@tanstack/react-query';

import type { MealOption } from '@/features/meals/votes';
import { myVote, withVote } from '@/features/meals/votes';
import type { Memory } from '@/features/memories/logic';
import { withHeart } from '@/features/memories/logic';
import { optimistic, rollBack } from '@/lib/optimistic';

type Row = { id: string; done: boolean };
const tick = (rows: Row[], id: string) => rows.map((r) => (r.id === id ? { ...r, done: true } : r));

describe('changes that show before the server answers', () => {
  const setup = () => {
    const qc = new QueryClient();
    qc.setQueryData<Row[]>(['reminders', 'home'], [{ id: 'a', done: false }, { id: 'b', done: false }]);
    qc.setQueryData<Row[]>(['reminders', 'other'], [{ id: 'a', done: false }]);
    return qc;
  };

  it('updates the cached list straight away, for that household only', async () => {
    const qc = setup();
    await optimistic<string, Row[]>(qc, ['reminders', 'home'], tick)('a');
    expect(qc.getQueryData<Row[]>(['reminders', 'home'])).toEqual([{ id: 'a', done: true }, { id: 'b', done: false }]);
    expect(qc.getQueryData<Row[]>(['reminders', 'other'])).toEqual([{ id: 'a', done: false }]);
    qc.clear();
  });

  it('puts everything back when the server says no', async () => {
    const qc = setup();
    const before = qc.getQueryData(['reminders', 'home']);
    const context = await optimistic<string, Row[]>(qc, ['reminders', 'home'], tick)('a');
    rollBack(new Error('offline'), 'a', context);
    expect(qc.getQueryData(['reminders', 'home'])).toEqual(before);
    qc.clear();
  });

  it('is not overwritten by a reply that was already on its way', async () => {
    const qc = setup();
    let answer: (rows: Row[]) => void = () => undefined;
    const slow = qc.fetchQuery({ queryKey: ['reminders', 'home'], queryFn: () => new Promise<Row[]>((r) => (answer = r)) }).catch(() => undefined);
    await optimistic<string, Row[]>(qc, ['reminders', 'home'], tick)('a');
    answer([{ id: 'a', done: false }, { id: 'b', done: false }]);
    await slow;
    expect(qc.getQueryData<Row[]>(['reminders', 'home'])?.[0]?.done).toBe(true);
    qc.clear();
  });
});

describe('hearts and votes', () => {
  const memory = { id: 'm1', hearts: ['mum'] } as Memory;

  it('adds a heart once and takes it back', () => {
    const on = withHeart(memory, { memoryId: 'm1', userId: 'dad', on: true });
    expect(on.hearts).toEqual(['mum', 'dad']);
    expect(withHeart(on, { memoryId: 'm1', userId: 'dad', on: true }).hearts).toEqual(['mum', 'dad']);
    expect(withHeart(on, { memoryId: 'm1', userId: 'dad', on: false }).hearts).toEqual(['mum']);
    expect(withHeart(memory, { memoryId: 'other', userId: 'dad', on: true })).toBe(memory);
  });

  it('changes and takes back only your own vote', () => {
    const options: MealOption[] = [
      { id: 'o1', day: '2026-12-29', slot: 'dinner', recipeId: 'dal', suggestedBy: null, createdAt: '', votes: [{ userId: 'mum', vote: 1 }] },
    ];
    const yes = withVote(options, 'o1', 'dad', 1);
    expect(yes[0]!.votes).toHaveLength(2);
    const no = withVote(yes, 'o1', 'dad', -1);
    expect(no[0]!.votes).toHaveLength(2);
    expect(myVote(no[0]!, 'dad')).toBe(-1);
    expect(withVote(no, 'o1', 'dad', null)[0]!.votes).toEqual([{ userId: 'mum', vote: 1 }]);
  });
});
