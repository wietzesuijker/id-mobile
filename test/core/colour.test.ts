import { contrast, palette, rich } from '../../src/core/colour';

const COLOURS = ['#000000', '#ffffff', '#f4a3b8', '#ff0000', '#00ff00', '#0000ff', '#808080', '#3b5d2a', '#c9b27c', '#101418', '#ffff00', '#777a40'];

describe.each(COLOURS)('a screen on %s', (colour) => {
  it.each([false, true])('has text that reads, night %s', (night) => {
    const p = palette(colour, night);
    expect(contrast(p.ink, p.page)).toBeGreaterThanOrEqual(6);
    for (const on of [p.page, p.tint, p.press, p.card]) {
      expect(contrast(p.ink, on)).toBeGreaterThanOrEqual(4.5);
    }
    for (const on of [p.page, p.tint, p.card]) expect(contrast(p.quiet, on)).toBeGreaterThanOrEqual(3.5);
    expect(contrast(p.quiet, p.page)).toBeGreaterThanOrEqual(4.5);
  });
  it('is dark at night', () => expect(palette(colour, true).dark).toBe(true));
});

it('keeps the hue of the photo', () => {
  const { page } = palette('#3b5d2a', false);
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(page.slice(i, i + 2), 16)) as [number, number, number];
  expect(g).toBeGreaterThan(r);
  expect(r).toBeGreaterThan(b);
});

it('makes a deep colour from a photo, and leaves a grey photo grey', () => {
  const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const [r, g, b] = parts(rich('#a9a061'));
  expect(r).toBeLessThan(110);
  expect(Math.min(r, g) - b).toBeGreaterThan(40);
  const grey = parts(rich('#808080'));
  expect(Math.max(...grey) - Math.min(...grey)).toBeLessThan(4);
});
