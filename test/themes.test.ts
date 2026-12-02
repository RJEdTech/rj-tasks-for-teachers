import {
  THEMES,
  THEME_IDS,
  asThemeId,
  cardLook,
  deltaE,
  flipColor,
  iconOn,
  inkFor,
  seenContrast,
  simulate,
} from '../src/lib/themes';

/*
  The readability promise for themes (Jason, Dec 1, 2026): only curated themes,
  and each one must stay readable in light AND dark mode. If you add or change a
  swatch and this fails, change the color, not the test.
*/
const MIN_TEXT = 4.5; // WCAG AA, normal text
const MIN_APART = 10; // CIE76: clearly different colors
const MIN_APART_CVD = 4.5; // still tellable apart with red-green color blindness

const themed = THEME_IDS.filter((id) => id !== 'canvas');

describe('themes: readable in light and dark mode', () => {
  for (const id of themed) {
    for (const fill of THEMES[id].swatches) {
      for (const dark of [false, true]) {
        test(`${id} ${fill} ${
          dark ? 'dark' : 'light'
        }: icons on the card top`, () => {
          expect(
            seenContrast(iconOn(fill, dark), fill, dark)
          ).toBeGreaterThanOrEqual(MIN_TEXT);
        });
        test(`${id} ${fill} ${
          dark ? 'dark' : 'light'
        }: class name on the white card`, () => {
          expect(
            seenContrast(inkFor(fill), '#ffffff', dark)
          ).toBeGreaterThanOrEqual(MIN_TEXT);
        });
      }
    }
  }
});

describe('themes: colors in a theme stay apart', () => {
  for (const id of themed) {
    const sw = THEMES[id].swatches;
    test(`${id}: has 6 to 8 colors, no repeats`, () => {
      expect(sw.length).toBeGreaterThanOrEqual(6);
      expect(sw.length).toBeLessThanOrEqual(8);
      expect(new Set(sw.map((s) => s.toLowerCase())).size).toBe(sw.length);
    });
    test(`${id}: every pair is clearly different, also with color blindness`, () => {
      for (let i = 0; i < sw.length; i++)
        for (let j = i + 1; j < sw.length; j++) {
          expect(deltaE(sw[i], sw[j])).toBeGreaterThanOrEqual(MIN_APART);
          for (const kind of ['deutan', 'protan'] as const)
            expect(
              deltaE(simulate(sw[i], kind), simulate(sw[j], kind))
            ).toBeGreaterThanOrEqual(MIN_APART_CVD);
        }
    });
  }
});

describe('theme helpers', () => {
  test('dark mode flip matches the page filter on the basics', () => {
    // invert(.93): white -> 7% gray, black -> 93% gray; hue-rotate keeps grays gray
    expect(flipColor([255, 255, 255])).toEqual([18, 18, 18]);
    expect(flipColor([0, 0, 0])).toEqual([237, 237, 237]);
  });
  test('unknown or missing theme falls back to Canvas colors', () => {
    expect(asThemeId('nope')).toBe('canvas');
    expect(asThemeId(undefined)).toBe('canvas');
    expect(asThemeId('neon')).toBe('neon');
  });
  test('Canvas colors theme changes nothing', () => {
    expect(cardLook('canvas', 0, false)).toBeNull();
  });
  test('cards cycle through a theme in order', () => {
    const n = THEMES.ocean.swatches.length;
    expect(cardLook('ocean', n, false)?.fill).toBe(THEMES.ocean.swatches[0]);
    expect(cardLook('ocean', 1, true)?.fill).toBe(THEMES.ocean.swatches[1]);
  });
});
