import { dotColumns, dotGrid, glyphFor, GLYPH_ROWS } from '@/components/ui/dot-font';

describe('dot matrix font', () => {
  it('draws every glyph as 7 rows', () => {
    for (const ch of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ :.-–/%+°') {
      const g = glyphFor(ch);
      expect(g.lit).toHaveLength(GLYPH_ROWS);
      g.lit.forEach((row) => expect(row).toHaveLength(g.cols));
    }
  });

  it('is case-insensitive and falls back to a blank for unknown characters', () => {
    expect(glyphFor('a')).toEqual(glyphFor('A'));
    expect(glyphFor('€').lit.flat().some(Boolean)).toBe(false);
  });

  it('separates glyphs with one blank column and keeps narrow glyphs narrow', () => {
    expect(dotColumns('12')).toBe(11);
    expect(dotColumns('1:2')).toBe(15);
    const grid = dotGrid('11');
    grid.forEach((row) => {
      expect(row).toHaveLength(11);
      expect(row[5]).toBe(false);
    });
  });
});
