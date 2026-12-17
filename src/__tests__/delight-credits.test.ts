import { buildCredits } from '@/features/delight/credits';

describe('end credits', () => {
  const members = [
    { name: 'Sara', title: 'Mum', role: 'owner' },
    { name: 'Omar', title: 'Dad', role: 'admin' },
    { name: 'Layla', title: null, role: 'child' },
    { name: 'Maria', role: 'helper' },
  ];

  it('credits everyone in the house', () => {
    const blocks = buildCredits({ household: 'The Rahman Family', createdAt: '2025-05-04T10:00:00Z', members, tasksDone: 50, lists: 1 });
    const by = (h: string) => blocks.find((b) => b.heading.startsWith(h))?.lines;
    expect(blocks[0]).toEqual({ heading: 'A OneHome production', lines: ['The Rahman Family'] });
    expect(by('Starring')).toEqual(['Sara as Mum', 'Omar as Dad', 'Layla', 'Maria']);
    expect(by('Executive producers')).toEqual(['Sara', 'Omar']);
    expect(by('Chief chaos')).toEqual(['Layla']);
    expect(by('With special thanks')).toEqual(['Maria']);
    expect(by('Featuring')).toEqual(['50+ tasks finished together', '1 shopping list kept', 'Every word encrypted on your own phones']);
    expect(by('Filmed on location')![0]).toMatch(/^At home, since .*2025/);
  });

  it('keeps a one-person home tidy', () => {
    const blocks = buildCredits({ household: 'Flat 4', members: [{ name: 'Sam', role: 'owner' }] });
    expect(blocks.map((b) => b.heading)).toEqual(['A OneHome production', 'Starring', 'Executive producer', 'Featuring', 'Filmed on location', 'No chores were harmed']);
    expect(blocks.find((b) => b.heading === 'Filmed on location')?.lines).toEqual(['At home']);
  });
});
