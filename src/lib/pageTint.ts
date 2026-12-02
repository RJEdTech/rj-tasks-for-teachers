/*
  Page background (1.5, same as RJ Tasks for Students 2.1; keep the two files the same): off unless chosen in Settings.

  A very light tint behind Canvas pages, to take the glare off pure white.
  Jason (Dec 1): only backgrounds that never get in the way of what teachers
  post, so it always appears exactly the way they made it.

  - Only Canvas's own page wrappers get the tint. Anything a teacher colored
    (text, tables, boxes) and every image keeps its own colors.
  - Every tint keeps at least 93% of the contrast any color has on white
    (MIN_KEPT), checked in tests/rj/pageTint.unit.test.ts; a tint that fails
    can't ship.
  - Quizzes and grading always stay white (same rule as dark mode), dark mode
    wins when it's on, and printing is never affected.
*/

export const PAGE_BG_KEY = 'page_bg'; // chrome.storage.sync: one of TINTS' ids
export const TINT_CLASS = 'rj-page-tint';

export interface Tint {
  id: string;
  name: string;
  color: string;
}

export const TINTS: Tint[] = [
  { id: 'white', name: 'White (Canvas)', color: '#ffffff' },
  { id: 'soft', name: 'Soft white', color: '#f7f7f4' },
  { id: 'warm', name: 'Warm paper', color: '#fbf7ef' },
  { id: 'cool', name: 'Cool gray', color: '#f5f7fa' },
];

export const MIN_KEPT = 0.93;

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/* Share of a dark color's contrast on white that it keeps on this tint (same for every dark color). */
export function contrastKept(tint: string): number {
  return (luminance(tint) + 0.05) / 1.05;
}

export function tintFor(id: unknown): Tint | null {
  const t = TINTS.find((x) => x.id === id);
  return t && t.id !== 'white' ? t : null;
}

/* Canvas's own page wrappers (not teacher content). */
const WRAPPERS = [
  'body',
  '#application',
  '#wrapper',
  '#main',
  '#not_right_side',
  '#content-wrapper',
  '#content',
  '#left-side',
  '#right-side-wrapper',
  '#right-side',
  '.ic-Layout-wrapper',
  '.ic-Layout-columns',
  '.ic-Layout-contentWrapper',
  '.ic-Layout-contentMain',
  '.ic-app-main-content',
  '.ic-app-nav-toggle-and-crumbs',
];

export function tintCss(color: string): string {
  const sel = WRAPPERS.map((w) => `html.${TINT_CLASS} ${w}`).join(',\n');
  return `@media screen {
html.${TINT_CLASS} { background-color: ${color} !important; }
${sel} { background-color: ${color} !important; }
}`;
}
