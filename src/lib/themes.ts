/*
  Card themes: the same curated, tested list as RJ Tasks for Students (src/pages/Content/modules/utils/themes.ts there); keep the two files the same.

  Students asked for neon, pastel, darker and sunset looks. Jason's rule: a
  short, curated list we can guarantee stays readable, never a free color
  picker, and themes change only the frame (dashboard cards and our panel),
  never what a teacher publishes.

  Every swatch is checked by tests/rj/themes.unit.test.ts:
  - the course name drawn in the swatch's "ink" on a white card is >= 4.5:1;
  - the card icons on the swatch's fill (black or white, picked here) are >= 4.5:1;
  - both still hold with RJ Tasks dark mode on, which flips the whole page with
    `invert(.93) hue-rotate(180deg)` (see Content/dark/index.ts), so the check
    runs on the flipped colors and the dark-mode text color is picked for the
    flipped fill;
  - the swatches in a theme stay apart from each other, including under
    simulated red-green color blindness. Class names always show as text too,
    so color is never the only signal.
  A theme that fails any check fails the build. Add or change colors here, run
  the test, and adjust until it passes.
*/
import { contrastRatio, parseColor } from './contrast';

export type RGB = [number, number, number];

export interface Theme {
  id: ThemeId;
  name: string;
  hint: string;
  swatches: string[]; // card fills, used in dashboard order
}

export const THEME_IDS = [
  'canvas',
  'classic_rj',
  'pastel',
  'neon',
  'sunset',
  'ocean',
  'forest',
  'midnight',
  'winter_spirit',
  'high_contrast',
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEMES: Record<ThemeId, Theme> = {
  canvas: {
    id: 'canvas',
    name: 'Canvas colors',
    hint: 'Your class colors from Canvas, unchanged.',
    swatches: [],
  },
  classic_rj: {
    id: 'classic_rj',
    name: 'Classic RJ',
    hint: 'RJ red with deep, school colors.',
    swatches: [
      '#9b1b30',
      '#4b5563',
      '#1f3a5f',
      '#7c2d12',
      '#14532d',
      '#5b21b6',
      '#0f766e',
    ],
  },
  pastel: {
    id: 'pastel',
    name: 'Pastel',
    hint: 'Soft, light colors.',
    swatches: [
      '#f9c6d0',
      '#fde2b3',
      '#fff3b0',
      '#c8f0d2',
      '#bfe3f7',
      '#c9b6ff',
    ],
  },
  neon: {
    id: 'neon',
    name: 'Neon',
    hint: 'Bright, glowing colors on the card tops only.',
    swatches: [
      '#39ff14',
      '#00f0ff',
      '#ff2bd6',
      '#ffd000',
      '#ff7a00',
      '#b026ff',
      '#00ff9c',
    ],
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset',
    hint: 'Warm oranges, pinks and purples.',
    swatches: [
      '#ff6b4a',
      '#ff9e57',
      '#ffc75f',
      '#d65db1',
      '#845ec2',
      '#c34a36',
    ],
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean',
    hint: 'Blues and teals.',
    swatches: [
      '#03396c',
      '#005b96',
      '#0e7c86',
      '#2a9d8f',
      '#4a6fa5',
      '#264653',
      '#5e60ce',
    ],
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    hint: 'Greens and earth tones.',
    swatches: [
      '#2d6a4f',
      '#40916c',
      '#52734d',
      '#7f5539',
      '#a3b18a',
      '#283618',
      '#99582a',
    ],
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    hint: 'Dark, deep colors.',
    swatches: [
      '#1e1b4b',
      '#312e81',
      '#3b0764',
      '#0c4a6e',
      '#134e4a',
      '#422006',
      '#1f2937',
    ],
  },
  /* 2.2.1 / Teachers 1.5.2, for Winter Spirit Week (Kingston Smetana's idea):
     Santa red, elf green, snow, silver and gold. Same readability checks as
     every theme. */
  winter_spirit: {
    id: 'winter_spirit',
    name: 'Winter Spirit',
    hint: 'Santa red, elf green, snow, silver and gold.',
    swatches: [
      '#b3122e',
      '#1b6b3a',
      '#dfe9f3',
      '#a37b12',
      '#7a0f1f',
      '#8fb8a0',
      '#9aa3ad',
    ],
  },
  high_contrast: {
    id: 'high_contrast',
    name: 'High contrast',
    hint: 'The strongest contrast, for the easiest reading.',
    swatches: [
      '#000000',
      '#ffff00',
      '#00ffff',
      '#ff00ff',
      '#0000aa',
      '#aa0000',
      '#006400',
    ],
  },
};

export function asThemeId(v: unknown): ThemeId {
  return (THEME_IDS as readonly unknown[]).includes(v)
    ? (v as ThemeId)
    : 'canvas';
}

/* ---------- color math ---------- */

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

function hex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

function rgbOf(color: string): RGB {
  const c = parseColor(color);
  if (!c) throw new Error(`Not a color: ${color}`);
  return c;
}

/*
  What RJ Tasks dark mode does to a color: CSS `invert(.93)` then
  `hue-rotate(180deg)`, computed the way browsers apply CSS filter functions
  (on sRGB values, per the Filter Effects spec matrices).
*/
export function flipColor([r, g, b]: RGB): RGB {
  const amt = 0.93;
  const v = [r, g, b].map((c) => (c / 255) * (1 - 2 * amt) + amt);
  const cos = Math.cos(Math.PI);
  const sin = Math.sin(Math.PI);
  const m = [
    [
      0.213 + cos * 0.787 - sin * 0.213,
      0.715 - cos * 0.715 - sin * 0.715,
      0.072 - cos * 0.072 + sin * 0.928,
    ],
    [
      0.213 - cos * 0.213 + sin * 0.143,
      0.715 + cos * 0.285 + sin * 0.14,
      0.072 - cos * 0.072 - sin * 0.283,
    ],
    [
      0.213 - cos * 0.213 - sin * 0.787,
      0.715 - cos * 0.715 + sin * 0.715,
      0.072 + cos * 0.928 + sin * 0.072,
    ],
  ];
  return m.map((row) => {
    const x = row[0] * v[0] + row[1] * v[1] + row[2] * v[2];
    return Math.round(255 * Math.min(1, Math.max(0, x)));
  }) as RGB;
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return a.map((x, i) => Math.round(x + (b[i] - x) * t)) as RGB;
}

/* Black or white for icons on a fill, judged as the student will see it. */
export function iconOn(fill: string, dark = false): string {
  const f = rgbOf(fill);
  const see = (c: RGB) => (dark ? flipColor(c) : c);
  return contrastRatio(see(f), see(WHITE)) >= contrastRatio(see(f), see(BLACK))
    ? '#ffffff'
    : '#000000';
}

/*
  The swatch's color for the course name on the white card: the swatch itself
  if it already reads at 4.5:1, otherwise darkened step by step until it does.
  Checked with and without dark mode.
*/
export function inkFor(fill: string): string {
  const f = rgbOf(fill);
  const ok = (c: RGB) =>
    contrastRatio(c, WHITE) >= 4.5 &&
    contrastRatio(flipColor(c), flipColor(WHITE)) >= 4.5;
  if (ok(f)) return hex(f);
  for (let t = 0.05; t <= 1.0001; t += 0.05) {
    const c = mix(f, BLACK, t);
    if (ok(c)) return hex(c);
  }
  return '#000000';
}

/* What a card gets from a theme: the fill, the icon color and the name color. */
export interface CardLook {
  fill: string;
  icon: string;
  ink: string;
}

export function cardLook(
  theme: ThemeId,
  index: number,
  dark: boolean
): CardLook | null {
  const sw = THEMES[theme].swatches;
  if (!sw.length || index < 0) return null;
  const fill = sw[index % sw.length];
  return { fill, icon: iconOn(fill, dark), ink: inkFor(fill) };
}

/* ---------- checks used by the tests (and handy when adding a theme) ---------- */

export function seenContrast(fg: string, bg: string, dark: boolean): number {
  const a = rgbOf(fg);
  const b = rgbOf(bg);
  return dark ? contrastRatio(flipColor(a), flipColor(b)) : contrastRatio(a, b);
}

function lin(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function toSrgb(c: number): number {
  const v = Math.max(0, Math.min(1, c));
  return Math.round(
    255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
  );
}

function lab([r, g, b]: RGB): [number, number, number] {
  const R = lin(r);
  const G = lin(g);
  const B = lin(b);
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

/* CIE76 color difference. About 2.3 is just noticeable; 10+ is clearly different. */
export function deltaE(a: string, b: string): number {
  const p = lab(rgbOf(a));
  const q = lab(rgbOf(b));
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/* Machado et al. (2009), full severity. */
const CVD: Record<'deutan' | 'protan', number[][]> = {
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
};

export function simulate(color: string, kind: 'deutan' | 'protan'): string {
  const [r, g, b] = rgbOf(color).map(lin);
  return hex(
    CVD[kind].map((row) => toSrgb(row[0] * r + row[1] * g + row[2] * b)) as RGB
  );
}
