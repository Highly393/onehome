import { chartOrder, earnedMessage, pointsLabel, progressToward, rewardStatus, signed } from '@/features/rewards/points';

describe('reward points helpers', () => {
  it('labels points with the right plural and sign', () => {
    expect(pointsLabel(1)).toBe('1 point');
    expect(pointsLabel(-1)).toBe('-1 point');
    expect(pointsLabel(10)).toBe('10 points');
    expect(signed(5)).toBe('+5');
    expect(signed(-8)).toBe('−8');
    expect(signed(0)).toBe('0');
  });

  it('measures progress toward a reward between 0 and 1', () => {
    expect(progressToward(0, 10)).toBe(0);
    expect(progressToward(5, 10)).toBe(0.5);
    expect(progressToward(20, 10)).toBe(1);
    expect(progressToward(-3, 10)).toBe(0);
    expect(rewardStatus(7, 8)).toBe('1 point to go');
    expect(rewardStatus(8, 8)).toBe('Ready to claim');
  });

  it('puts children and teens on the chart, and adults only once they have points', () => {
    const members = [
      { user_id: 'mum', role: 'owner' as const, name: 'Mum' },
      { user_id: 'dad', role: 'adult' as const, name: 'Dad' },
      { user_id: 'zara', role: 'child' as const, name: 'Zara' },
      { user_id: 'adam', role: 'teen' as const, name: 'Adam' },
    ];
    const chart = chartOrder(members, [
      { user_id: 'zara', balance: 12, waiting: 3, earned: 20 },
      { user_id: 'dad', balance: 30, waiting: 0, earned: 30 },
    ]);
    expect(chart.map((m) => m.user_id)).toEqual(['dad', 'zara', 'adam']);
    expect(chart[2]).toMatchObject({ balance: 0, waiting: 0, earned: 0 });
  });

  it('tells a child their chore points are waiting for a parent', () => {
    expect(earnedMessage(0, false, true)).toBeNull();
    expect(earnedMessage(10, false, true)).toBe('10 points waiting for a parent’s OK');
    expect(earnedMessage(10, true, true)).toBe('+10 points');
    expect(earnedMessage(10, true, false)).toBe('+10 points given');
  });
});
