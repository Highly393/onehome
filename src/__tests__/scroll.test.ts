import { pullDistance } from '@/lib/scroll';

describe('pullDistance', () => {
  it('is zero at rest, where iOS reports minus the status bar inset', () => {
    expect(pullDistance(-59, 59)).toBe(0);
  });
  it('is zero before the first scroll event and while scrolled', () => {
    expect(pullDistance(0, 59)).toBe(0);
    expect(pullDistance(300, 59)).toBe(0);
  });
  it('measures a real pull', () => {
    expect(pullDistance(-139, 59)).toBe(80);
    expect(pullDistance(-80, 0)).toBe(80);
  });
});
