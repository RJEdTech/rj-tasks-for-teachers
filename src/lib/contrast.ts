/*
  Keep course-colored text readable.

  Students pick their own course colors in Canvas, and light picks (yellow, pale
  green) make colored text unreadable on white. Anywhere RJ Tasks for Students draws text in
  a course color, it goes through readableText(), which darkens (or, in dark
  mode, lightens) the color just enough to reach WCAG AA contrast (4.5:1).
  The student's chosen hue is kept; only its lightness changes.
*/

type RGB = [number, number, number];

function parseHex(color: string): RGB | null {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3)
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function parseRgb(color: string): RGB | null {
  const m = color.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
  return m ? [+m[1], +m[2], +m[3]] : null;
}

export function parseColor(color: string | undefined | null): RGB | null {
  if (!color) return null;
  return parseHex(color) || parseRgb(color);
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminance([r, g, b]: RGB): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: RGB, b: RGB): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function toHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
const DARK_BG: RGB = [24, 24, 27];

/* Text in `color` on the panel background, adjusted to at least `min`:1. */
export function readableText(
  color: string | undefined | null,
  dark = false,
  min = 4.5
): string {
  const fallback = dark ? '#f4f4f5' : '#2d3b45';
  const rgb = parseColor(color);
  if (!rgb) return color && color.startsWith('var(') ? color : fallback;
  const bg = dark ? DARK_BG : WHITE;
  const toward = dark ? WHITE : BLACK;
  if (contrastRatio(rgb, bg) >= min) return toHex(rgb);
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(rgb, toward, t);
    if (contrastRatio(c, bg) >= min) return toHex(c);
  }
  return fallback;
}

/* Black or white text, whichever reads better on a course-colored fill. */
export function textOn(fill: string | undefined | null): string {
  const rgb = parseColor(fill);
  if (!rgb) return '#ffffff';
  return contrastRatio(rgb, WHITE) >= contrastRatio(rgb, BLACK)
    ? '#ffffff'
    : '#000000';
}
