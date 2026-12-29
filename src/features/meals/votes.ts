import type { Slot } from './recipes';

export type VoteValue = 1 | -1;

/** One dish someone suggested for a meal, with the family's votes. */
export interface MealOption {
  id: string;
  day: string; // YYYY-MM-DD
  slot: Slot;
  recipeId: string;
  suggestedBy: string | null;
  createdAt: string;
  votes: { userId: string; vote: VoteValue }[];
}

export interface OptionTally {
  option: MealOption;
  yes: string[];
  no: string[];
  /** Has the most yeses on its own (no tie). */
  leading: boolean;
}

export interface MealTally {
  /** Most yeses first, then fewest noes, then oldest. */
  options: OptionTally[];
  /** People in the family. */
  members: number;
  /** Family members who have voted on at least one idea. */
  voted: number;
  /** Yeses one dish needs: more than half the family. */
  needed: number;
  /** The dish the family agreed on, if any. Mirrors settle_meal_vote. */
  agreed: OptionTally | null;
}

export const majority = (members: number) => Math.floor(Math.max(members, 1) / 2) + 1;

/**
 * Counts the votes for one meal. Only current family members count, the same
 * as the database, so someone who left can't tip a vote.
 */
export function tallyMeal(options: MealOption[], memberIds: string[]): MealTally {
  const members = new Set(memberIds);
  const voters = new Set<string>();
  const rows = options.map((option) => {
    const yes: string[] = [];
    const no: string[] = [];
    for (const v of option.votes) {
      if (!members.has(v.userId)) continue;
      voters.add(v.userId);
      (v.vote === 1 ? yes : no).push(v.userId);
    }
    return { option, yes, no, leading: false };
  });
  rows.sort(
    (a, b) => b.yes.length - a.yes.length || a.no.length - b.no.length || a.option.createdAt.localeCompare(b.option.createdAt),
  );
  const top = rows[0];
  const second = rows[1];
  if (top && top.yes.length > 0 && top.yes.length > (second?.yes.length ?? 0)) top.leading = true;
  const needed = majority(members.size);
  const agreed = top && top.leading && top.yes.length >= needed ? top : null;
  return { options: rows, members: members.size, voted: voters.size, needed, agreed };
}

/** The caller's vote on an option, if any. */
export const myVote = (option: MealOption, userId: string): VoteValue | null =>
  option.votes.find((v) => v.userId === userId)?.vote ?? null;

/** The options with one person's vote changed, or taken back when `value` is null. */
export const withVote = (options: MealOption[], optionId: string, userId: string, value: VoteValue | null): MealOption[] =>
  options.map((o) => {
    if (o.id !== optionId) return o;
    const others = o.votes.filter((v) => v.userId !== userId);
    return { ...o, votes: value === null ? others : [...others, { userId, vote: value }] };
  });

/** Group a week's options by meal ("YYYY-MM-DD|slot"). */
export function byMeal(options: MealOption[]): Map<string, MealOption[]> {
  const m = new Map<string, MealOption[]>();
  for (const o of options) {
    const k = `${o.day}|${o.slot}`;
    m.set(k, [...(m.get(k) ?? []), o]);
  }
  return m;
}

/** A short status line, e.g. "2 of 4 have voted · 3 yeses settles it". */
export function voteStatus(t: MealTally): string {
  if (t.agreed) return 'The family agreed';
  if (!t.options.length) return 'No ideas yet';
  if (t.voted >= t.members) return 'Everyone has voted but there’s no clear winner. A parent can pick.';
  return `${t.voted} of ${t.members} have voted · ${t.needed} ${t.needed === 1 ? 'yes settles' : 'yeses settle'} it`;
}
