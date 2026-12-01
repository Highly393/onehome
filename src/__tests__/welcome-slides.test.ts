import { arrival, cover, SLIDES, wordSize } from '@/features/welcome/slides';

describe('welcome slider motion', () => {
  it('follows the measured coverage curve', () => {
    expect(cover(0)).toBe(0);
    expect(cover(1)).toBe(1);
    expect(cover(0.583)).toBeCloseTo(0.55);
    expect(cover(0.25)).toBeLessThan(0.05); // slow start
    expect(cover(0.62) - cover(0.546)).toBeGreaterThan(0.5); // rush through the middle
  });

  it('is monotonic', () => {
    let last = 0;
    for (let t = 0; t <= 1; t += 0.01) {
      const c = cover(t);
      expect(c).toBeGreaterThanOrEqual(last - 1e-9);
      last = c;
    }
  });

  it('brings the next slide in from halfway', () => {
    expect(arrival(0.4)).toBe(0);
    expect(arrival(0.92)).toBe(1);
    expect(arrival(0.71)).toBeCloseTo(0.75);
  });

  it('keeps every word on screen', () => {
    for (const s of SLIDES) expect(wordSize(s.word, 390) * s.word.length * 0.62).toBeLessThanOrEqual(390 * 0.92 + 0.01);
    expect(wordSize('Do', 390)).toBe(190);
  });

  it('is about the family, with four slides', () => {
    expect(SLIDES.map((s) => s.word)).toEqual(['Plan', 'Share', 'Do', 'Find']);
  });
});
