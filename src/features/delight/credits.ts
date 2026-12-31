/** The end credits for a household: who's in it and what they've done together. Pure, unit tested. */

export interface CreditMember {
  name: string;
  /** "Mum", "Dad", "Grandma": what the family calls them, if set. */
  title?: string | null;
  role: string;
}

export interface CreditBlock {
  heading: string;
  lines: string[];
}

/** "May 2025" style month and year, in the phone's language. */
function monthYear(d: Date) {
  return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

export function buildCredits(input: {
  household: string;
  createdAt?: string | null;
  members: CreditMember[];
  tasksDone?: number;
  lists?: number;
}): CreditBlock[] {
  const blocks: CreditBlock[] = [{ heading: 'A OneHome production', lines: [input.household] }];

  const starring = input.members.map((m) => (m.title ? `${m.name} as ${m.title}` : m.name));
  if (starring.length) blocks.push({ heading: starring.length === 1 ? 'Starring' : 'Starring, in order of appearance', lines: starring });

  const grownUps = input.members.filter((m) => m.role === 'owner' || m.role === 'admin').map((m) => m.name);
  if (grownUps.length) blocks.push({ heading: grownUps.length === 1 ? 'Executive producer' : 'Executive producers', lines: grownUps });

  const kids = input.members.filter((m) => m.role === 'child' || m.role === 'teen').map((m) => m.name);
  if (kids.length) blocks.push({ heading: 'Chief chaos officers', lines: kids });

  const helpers = input.members.filter((m) => m.role === 'helper').map((m) => m.name);
  if (helpers.length) blocks.push({ heading: 'With special thanks to', lines: helpers });

  const facts: string[] = [];
  if (input.tasksDone) facts.push(`${input.tasksDone}${input.tasksDone >= 50 ? '+' : ''} ${input.tasksDone === 1 ? 'task' : 'tasks'} finished together`);
  if (input.lists) facts.push(`${input.lists} shopping ${input.lists === 1 ? 'list' : 'lists'} kept`);
  facts.push('Every word encrypted on your own phones');
  blocks.push({ heading: 'Featuring', lines: facts });

  const since = input.createdAt ? new Date(input.createdAt) : null;
  blocks.push({
    heading: 'Filmed on location',
    lines: [since && !Number.isNaN(since.getTime()) ? `At home, since ${monthYear(since)}` : 'At home'],
  });

  blocks.push({ heading: 'No chores were harmed', lines: ['in the making of this family.'] });
  return blocks;
}
