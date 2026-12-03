import { EMPTY_RULES, fits, ideasFor } from '@/features/meals/planner';
import { RECIPES_BY_ID } from '@/features/meals/recipes';
import { byMeal, majority, myVote, tallyMeal, voteStatus, type MealOption, type VoteValue } from '@/features/meals/votes';

const family = ['mum', 'dad', 'aisha', 'zayn'];
let n = 0;
const option = (recipeId: string, votes: [string, VoteValue][] = [], day = '2026-12-08', slot: MealOption['slot'] = 'dinner'): MealOption => ({
  id: `o${++n}`,
  day,
  slot,
  recipeId,
  suggestedBy: 'aisha',
  createdAt: `2026-12-03T09:00:${String(n).padStart(2, '0')}Z`,
  votes: votes.map(([userId, vote]) => ({ userId, vote })),
});

describe('family meal vote', () => {
  it('needs more than half the family', () => {
    expect(majority(1)).toBe(1);
    expect(majority(2)).toBe(2);
    expect(majority(3)).toBe(2);
    expect(majority(4)).toBe(3);
    expect(majority(5)).toBe(3);
  });

  it('agrees when one dish has a majority of yeses and leads on its own', () => {
    const biryani = option('chicken_biryani', [['mum', 1], ['aisha', 1], ['zayn', 1], ['dad', -1]]);
    const dal = option('dal_tadka', [['dad', 1]]);
    const t = tallyMeal([dal, biryani], family);
    expect(t.options[0]!.option).toBe(biryani);
    expect(t.agreed?.option).toBe(biryani);
    expect(t.voted).toBe(4);
    expect(voteStatus(t)).toBe('The family agreed');
  });

  it('does not agree on a tie, even when both have a majority', () => {
    const a = option('a', [['mum', 1], ['dad', 1], ['aisha', 1]]);
    const b = option('b', [['mum', 1], ['dad', 1], ['zayn', 1]]);
    const t = tallyMeal([a, b], family);
    expect(t.agreed).toBeNull();
    expect(t.options.some((o) => o.leading)).toBe(false);
    expect(voteStatus(t)).toMatch(/parent can pick/);
  });

  it('shows the leader before there is a majority', () => {
    const a = option('a', [['zayn', 1]]);
    const b = option('b');
    const t = tallyMeal([b, a], family);
    expect(t.options[0]!.leading).toBe(true);
    expect(t.agreed).toBeNull();
    expect(voteStatus(t)).toBe('1 of 4 have voted · 3 yeses settle it');
  });

  it('ignores votes from people who have left the family', () => {
    const a = option('a', [['mum', 1], ['ex_lodger', 1], ['old_helper', 1]]);
    const t = tallyMeal([a], family);
    expect(t.options[0]!.yes).toEqual(['mum']);
    expect(t.agreed).toBeNull();
  });

  it('a family of one settles with their own yes', () => {
    expect(tallyMeal([option('a', [['mum', 1]])], ['mum']).agreed).not.toBeNull();
  });

  it('reads your own vote and groups ideas by meal', () => {
    const a = option('a', [['zayn', -1]], '2026-12-08', 'dinner');
    const b = option('b', [], '2026-12-08', 'lunch');
    const c = option('c', [], '2026-12-08', 'dinner');
    expect(myVote(a, 'zayn')).toBe(-1);
    expect(myVote(a, 'mum')).toBeNull();
    const m = byMeal([a, b, c]);
    expect(m.get('2026-12-08|dinner')).toEqual([a, c]);
    expect(m.get('2026-12-08|lunch')).toEqual([b]);
  });
});

describe('ideas to start a vote', () => {
  it('gives distinct dishes that suit everyone and skips ones already up', () => {
    const rules = { ...EMPTY_RULES, diets: ['vegetarian' as const], allergies: ['nuts' as const] };
    const first = ideasFor('dinner', rules, [], 'seed', 3);
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
    for (const id of first) expect(fits(RECIPES_BY_ID.get(id)!, rules)).toBe(true);
    const more = ideasFor('dinner', rules, first, 'seed', 3);
    for (const id of more) expect(first).not.toContain(id);
  });
});
