/*
  2.1 page backgrounds: a tint can't ship unless every color keeps at least
  93% of the contrast it has on white, so nothing a teacher posts gets harder
  to read in any meaningful way.
*/
import {
  contrast,
  contrastKept,
  MIN_KEPT,
  tintCss,
  tintFor,
  TINTS,
  TINT_CLASS,
} from '../src/lib/pageTint';

const TEACHER_COLORS = [
  '#000000',
  '#2d3b45', // Canvas body text
  '#c41130', // red
  '#0b6e4f', // green
  '#1d4ed8', // blue
  '#6b21a8', // purple
  '#b45309', // dark orange
  '#767676', // the lightest gray that passes 4.5:1 on white
];

describe('page background tints', () => {
  it.each(TINTS.map((t) => [t.name, t.color]))(
    '%s keeps at least 93% of every color’s contrast',
    (_name, color) => {
      expect(contrastKept(color)).toBeGreaterThanOrEqual(MIN_KEPT);
      for (const c of TEACHER_COLORS)
        expect(
          contrast(color, c) / contrast('#ffffff', c)
        ).toBeGreaterThanOrEqual(MIN_KEPT - 1e-9);
    }
  );

  it('Canvas body text stays well above the 7:1 AAA level on every tint', () => {
    for (const t of TINTS)
      expect(contrast(t.color, '#2d3b45')).toBeGreaterThan(10);
  });

  it('a gray that just passes on white still passes AA-large on every tint', () => {
    for (const t of TINTS)
      expect(contrast(t.color, '#767676')).toBeGreaterThan(4.1);
  });

  it('White means no tint; unknown ids mean no tint', () => {
    expect(tintFor('white')).toBeNull();
    expect(tintFor('neon')).toBeNull();
    expect(tintFor(undefined)).toBeNull();
    expect(tintFor('soft')?.color).toBe('#f7f7f4');
  });

  it('the CSS only touches Canvas page wrappers, on screen only, never teacher content', () => {
    const css = tintCss('#f7f7f4');
    expect(css.startsWith('@media screen')).toBe(true);
    expect(css).toContain(`html.${TINT_CLASS} #content`);
    expect(css).not.toMatch(/user_content|img|iframe|video|table|\*/);
  });
});
