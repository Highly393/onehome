import { locationBody, parseLocation, parsePoll, pollBody, pollVotes, reactionSummary, shoppingNames, type Mark } from '@/features/chat/extras';

const mark = (user_id: string, kind: string, value: string): Mark => ({ message_id: 'm', user_id, kind, value, created_at: '2026-12-31T08:00:00Z' });

describe('polls', () => {
  it('reads back what was written', () => {
    const body = pollBody({ question: 'Dinner?\n', options: ['Pizza', ' ', 'Biryani'] });
    expect(parsePoll(body)).toEqual({ question: 'Dinner?', options: ['Pizza', 'Biryani'] });
  });
  it('leaves ordinary messages alone', () => {
    expect(parsePoll('📊 the numbers are in')).toBeNull();
    expect(parsePoll('📊 Q\n○ only one')).toBeNull();
    expect(parsePoll(null)).toBeNull();
  });
  it('counts votes and ignores options that do not exist', () => {
    expect(pollVotes([mark('a', 'vote', '1'), mark('b', 'vote', '7'), mark('c', 'reaction', '👍')], 2)).toEqual([[], ['a']]);
  });
});

describe('locations', () => {
  it('rounds and reads back', () => {
    expect(parseLocation(locationBody(25.204849, 55.270782))).toEqual({ url: 'https://www.google.com/maps?q=25.2048,55.2708' });
  });
  it('only trusts its own map links', () => {
    expect(parseLocation('📍 My location\nhttps://evil.example/maps?q=1,2')).toBeNull();
  });
});

it('splits a message into shopping items', () => {
  expect(shoppingNames('We need milk, eggs and bread.')).toEqual(['milk', 'eggs', 'bread']);
  expect(shoppingNames('can someone get some cereal?')).toEqual(['cereal']);
});

it('groups reactions, most used first', () => {
  const marks = [mark('a', 'reaction', '👍'), mark('b', 'reaction', '❤️'), mark('c', 'reaction', '❤️'), mark('a', 'pin', 'pin')];
  expect(reactionSummary(marks, 'a')).toEqual([
    { emoji: '❤️', users: ['b', 'c'], mine: false },
    { emoji: '👍', users: ['a'], mine: true },
  ]);
});
