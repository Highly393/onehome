import { choreColumns, choreProgress, clockText, dayDots, familyBoard, hubLayout, hubScale, pointStandings, rowsThatFit, type HubMember } from '@/features/hub/hub-data';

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

describe('familyBoard', () => {
  it('puts busy people first, keeps the rest as all clear, and Anyone last', () => {
    const people: HubMember[] = [...members, { user_id: 'h', name: 'Nanny', role: 'helper' }];
    const cols = choreColumns(
      [
        { id: '1', title: 'Water plants', assignee_id: null, due_at: null },
        { id: '2', title: 'Dishes', assignee_id: 'c', due_at: null },
      ],
      people,
      now,
    );
    const rows = familyBoard(cols, pointStandings(people, [{ user_id: 'b', balance: 40, waiting: 0, earned: 60 }]), people);
    expect(rows.map((r) => [r.name, r.tasks.length, r.stars])).toEqual([
      ['Omar', 1, 0],
      ['Layla', 0, 40],
      ['Sara', 0, undefined],
      ['Anyone', 1, undefined],
    ]);
  });
});

describe('hub layout', () => {
  it.each([
    ['iPhone upright', 393, 852, 'phone'],
    ['iPhone SE upright', 375, 667, 'phone'],
    ['iPhone on its side', 852, 393, 'shelf'],
    ['iPhone SE on its side', 667, 375, 'shelf'],
    ['iPhone Pro Max on its side', 956, 440, 'shelf'],
    ['iPad upright', 820, 1180, 'tablet'],
    ['iPad on its side', 1180, 820, 'wall'],
    ['TV', 1920, 1080, 'wall'],
    ['4K TV', 3840, 2160, 'wall'],
    ['short desktop window', 1200, 560, 'phone'],
  ])('%s', (_name, w, h, layout) => {
    expect(hubLayout(w, h)).toBe(layout);
  });
  it('keeps body text readable everywhere', () => {
    for (const [w, h] of [[320, 568], [667, 375], [744, 1133], [1024, 768], [3840, 2160]] as const) {
      expect(hubScale(hubLayout(w, h), w, h)).toBeGreaterThanOrEqual(0.84);
    }
  });
  it('shows as many rows as fit, leaving room to say what is hidden', () => {
    expect(rowsThatFit(200, 40, 10, 4, 20)).toBe(4);
    expect(rowsThatFit(200, 40, 10, 9, 20)).toBe(3);
    expect(rowsThatFit(10, 40, 10, 9, 20)).toBe(1);
  });
});

describe('clock and day line', () => {
  it('follows the phone on 12 or 24 hours', () => {
    expect(clockText(new Date(2026, 11, 23, 0, 5), true)).toBe('12:05');
    expect(clockText(new Date(2026, 11, 23, 0, 5), false)).toBe('00:05');
    expect(clockText(new Date(2026, 11, 23, 23, 35), true)).toBe('11:35');
    expect(clockText(new Date(2026, 11, 23, 23, 35), false)).toBe('23:35');
  });
  it('colours the half hours an event covers and marks now', () => {
    const at = (h: number, m = 0) => new Date(2026, 11, 23, h, m);
    const dots = dayDots([{ color: 'red', start: at(9), end: at(10) }], at(12, 10));
    expect(dots).toHaveLength(48);
    expect(dots.flatMap((d, i) => (d.color ? [i] : []))).toEqual([18, 19]);
    expect(dots.findIndex((d) => d.now)).toBe(24);
    expect(dots[23]!.past).toBe(true);
    expect(dots[25]!.past).toBe(false);
  });
});
