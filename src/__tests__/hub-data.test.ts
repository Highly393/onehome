import { choreColumns, choreProgress, hubColumns, pointStandings, wallScale, type HubMember } from '@/features/hub/hub-data';

const members: HubMember[] = [
  { user_id: 'a', name: 'Sara', role: 'owner' },
  { user_id: 'b', name: 'Layla', role: 'child' },
  { user_id: 'c', name: 'Omar', role: 'teen' },
];
const now = new Date('2026-12-12T12:00:00Z');

describe('choreColumns', () => {
  it('groups by person, busiest first, with Anyone last and overdue chores on top', () => {
    const cols = choreColumns(
      [
        { id: '1', title: 'Water plants', assignee_id: null, due_at: null },
        { id: '2', title: 'Dishes', assignee_id: 'b', due_at: '2026-12-12T18:00:00Z' },
        { id: '3', title: 'Homework', assignee_id: 'b', due_at: '2026-12-11T18:00:00Z' },
        { id: '4', title: 'Uniform', assignee_id: 'a', due_at: null },
        { id: '5', title: 'Ghost', assignee_id: 'zzz', due_at: null },
      ],
      members,
      now,
    );
    expect(cols.map((c) => c.name)).toEqual(['Layla', 'Sara', 'Anyone']);
    expect(cols[0]!.tasks.map((t) => t.id)).toEqual(['3', '2']);
    expect(cols[0]!.overdue).toBe(1);
    expect(cols[2]!.tasks).toHaveLength(2);
  });
});

describe('pointStandings', () => {
  it('lists kids always and adults only with points, ranked with shares', () => {
    const rows = pointStandings(members, [
      { user_id: 'b', balance: 40, waiting: 0, earned: 60 },
      { user_id: 'c', balance: 20, waiting: 0, earned: 20 },
    ]);
    expect(rows.map((r) => r.name)).toEqual(['Layla', 'Omar']);
    expect(rows[0]!.share).toBe(1);
    expect(rows[1]!.share).toBe(0.5);
  });
  it('does not divide by zero', () => {
    expect(pointStandings(members, [])[0]!.share).toBe(0);
  });
});

describe('choreProgress', () => {
  it('describes the day', () => {
    expect(choreProgress(0, 0).label).toBe('Nothing to do today');
    expect(choreProgress(3, 0).label).toBe('All done today');
    expect(choreProgress(6, 7)).toEqual({ label: '6 of 13 done', fraction: 6 / 13 });
  });
});

describe('wall layout', () => {
  it('scales within limits and fits wide screens to their height', () => {
    expect(wallScale(300)).toBe(0.6);
    expect(wallScale(9000)).toBe(2.2);
    expect(wallScale(1600, 900)).toBeCloseTo(900 / 940);
    expect(wallScale(1600)).toBeCloseTo(1600 / 1500);
  });
  it('picks columns by width', () => {
    expect(hubColumns(1920)).toBe(3);
    expect(hubColumns(900)).toBe(2);
    expect(hubColumns(390)).toBe(1);
  });
});
