/*
  1.5: how the Dashboard's class cards look (Card View only).

  Two settings:
  - Card size (cardSize): Canvas's own, Large or Extra large. Bigger cards
    leave room for the counts and Due next under each class.
  - Card style (cardDepth): Canvas's flat cards, Raised (rounded, soft shadow,
    lifts a little when pointed at; the same as RJ Tasks for Students) or 3D
    (deeper, layered shadow, a light top edge and a shaded card top, lifting
    further when pointed at). No motion with "reduce motion" turned on.

  Same ground rule as the student extension: this is a style layer on the
  Dashboard's class cards only. It never touches pages, assignments,
  announcements or anything a teacher publishes, and nothing is written to
  Canvas. It comes off the moment a setting changes or RJ Tasks is switched
  off.

  Dark mode flips the page's colors, which would turn dark shadows into a
  white glow, so in dark mode the shadows are drawn light and the flip turns
  them dark again.
*/
import { Settings } from '../lib/settings';
import { cardLook } from '../lib/themes';
import { DARK_KEY } from '../lib/constants';
import { PAGE_BG_KEY, inkOn, tintFor, washFor } from '../lib/pageTint';

const STYLE_ID = 'rjtt-card-look';
const DARK = 'rj-dark-canvas'; // set by dark.ts
export const ROOT = {
  large: 'rjtt-cards-large',
  xlarge: 'rjtt-cards-xlarge',
  raised: 'rjtt-cards-raised',
  deep: 'rjtt-cards-3d',
  even: 'rjtt-cards-even',
} as const;
const THEMED = 'rjtt-themed';
const WASHED = 'rjtt-washed';

const C = '.ic-DashboardCard';
export const LOOK_CSS = `
html { --rjtt-sh: 0, 0, 0; --rjtt-hi: 255, 255, 255; }
html.${DARK} { --rjtt-sh: 255, 255, 255; --rjtt-hi: 0, 0, 0; }

/* themes: the card top, its icons and the class name only */
${C}.${THEMED} ${C}__header_hero, ${C}.${THEMED} ${C}__header-button-bg { background-color: var(--rjtt-fill) !important; }
${C}.${THEMED} ${C}__header-button { color: var(--rjtt-icon) !important; }
${C}.${THEMED} ${C}__header-title, ${C}.${THEMED} ${C}__header-title * { color: var(--rjtt-ink) !important; }
/* a band of the theme color under the card top, so it shows on cards with a course picture too (the picture itself is never covered) */
${C}.${THEMED} ${C}__header_content { border-top: 5px solid var(--rjtt-fill) !important; }

/* card bodies follow the page background, with a wash of the card's theme color */
${C}.${WASHED}, ${C}.${WASHED} ${C}__header_content { background-color: var(--rjtt-card) !important; }

/* sizes */
html.${ROOT.large} ${C} { width: 312px !important; }
html.${ROOT.large} ${C}__header_hero { height: 168px !important; }
html.${ROOT.xlarge} ${C} { width: 372px !important; }
html.${ROOT.xlarge} ${C}__header_hero { height: 196px !important; }
html.${ROOT.xlarge} ${C}__header-title { font-size: 1.15rem !important; }

/* cards in a row line up to the same height, so the counts don't make the grid ragged */
html.${ROOT.even} .ic-DashboardCard__box__container { display: flex !important; flex-wrap: wrap !important; align-items: stretch !important; }

/* Raised */
html.${ROOT.raised} ${C} {
  border-radius: 14px !important;
  overflow: hidden !important;
  border-color: transparent !important;
  box-shadow: 0 1px 2px rgba(var(--rjtt-sh), .10), 0 6px 16px rgba(var(--rjtt-sh), .14) !important;
  transition: transform .15s ease, box-shadow .15s ease;
}
html.${ROOT.raised} ${C}:hover, html.${ROOT.raised} ${C}:focus-within {
  transform: translateY(-2px);
  box-shadow: 0 2px 4px rgba(var(--rjtt-sh), .12), 0 10px 24px rgba(var(--rjtt-sh), .18) !important;
}

/* 3D */
html.${ROOT.deep} ${C} {
  border-radius: 16px !important;
  overflow: hidden !important;
  border-color: transparent !important;
  box-shadow:
    inset 0 1px 0 rgba(var(--rjtt-hi), .65),
    0 1px 2px rgba(var(--rjtt-sh), .10),
    0 4px 8px rgba(var(--rjtt-sh), .10),
    0 14px 28px -6px rgba(var(--rjtt-sh), .22),
    0 28px 48px -20px rgba(var(--rjtt-sh), .30) !important;
  transition: transform .18s ease, box-shadow .18s ease;
}
html.${ROOT.deep} ${C}__header_hero { box-shadow: inset 0 -14px 22px -14px rgba(0, 0, 0, .35) !important; }
html.${ROOT.deep} ${C}:hover, html.${ROOT.deep} ${C}:focus-within {
  transform: translateY(-5px);
  box-shadow:
    inset 0 1px 0 rgba(var(--rjtt-hi), .65),
    0 2px 4px rgba(var(--rjtt-sh), .12),
    0 8px 16px rgba(var(--rjtt-sh), .12),
    0 22px 40px -8px rgba(var(--rjtt-sh), .26),
    0 40px 64px -24px rgba(var(--rjtt-sh), .34) !important;
}

@media (prefers-reduced-motion: reduce) {
  html.${ROOT.raised} ${C}, html.${ROOT.raised} ${C}:hover, html.${ROOT.raised} ${C}:focus-within,
  html.${ROOT.deep} ${C}, html.${ROOT.deep} ${C}:hover, html.${ROOT.deep} ${C}:focus-within {
    transition: none; transform: none;
  }
}
`;

export type CardSize = Settings['cardSize'];
export type CardDepth = Settings['cardDepth'];

/* Which classes go on <html> for these settings. Empty when off. */
export function rootClasses(s: Pick<Settings, 'cardSize' | 'cardDepth' | 'cardCounts'>, off: boolean): string[] {
  if (off) return [];
  const out: string[] = [];
  if (s.cardSize === 'large') out.push(ROOT.large);
  if (s.cardSize === 'xlarge') out.push(ROOT.xlarge);
  if (s.cardDepth === 'raised') out.push(ROOT.raised);
  if (s.cardDepth === '3d') out.push(ROOT.deep);
  if (s.cardCounts) out.push(ROOT.even);
  return out;
}

export class CardLook {
  private off = false;
  constructor(private settings: Settings) {}

  start(): void {
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = LOOK_CSS;
      (document.head || document.documentElement).appendChild(style);
    }
    this.apply();
    this.watchDark();
  }

  private dark = false;
  private tint: string | null = null;
  private timer: number | undefined;

  updateSettings(s: Settings): void {
    this.settings = s;
    this.apply();
  }

  setOff(off: boolean): void {
    this.off = off;
    this.apply();
  }

  /* Dark mode changes which icon color reads best on each theme color. */
  watchDark(): void {
    try {
      chrome.storage.sync.get([DARK_KEY, PAGE_BG_KEY], (r) => {
        this.dark = r[DARK_KEY] === true;
        this.tint = tintFor(r[PAGE_BG_KEY])?.color ?? null;
        this.paint();
      });
      chrome.storage.onChanged.addListener((c, area) => {
        if (area !== 'sync') return;
        if (DARK_KEY in c) this.dark = c[DARK_KEY].newValue === true;
        if (PAGE_BG_KEY in c) this.tint = tintFor(c[PAGE_BG_KEY].newValue)?.color ?? null;
        if (DARK_KEY in c || PAGE_BG_KEY in c) this.paint();
      });
    } catch {
      /* tests */
    }
    // Canvas draws the cards after the page loads and redraws them later.
    // Painting only changes attributes, which this observer ignores.
    new MutationObserver(() => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.paint(), 120);
    }).observe(document.body, { childList: true, subtree: true });
  }

  private apply(): void {
    const root = document.documentElement;
    const want = new Set(rootClasses(this.settings, this.off));
    for (const c of Object.values(ROOT)) root.classList.toggle(c, want.has(c));
    this.paint();
  }

  private paint(): void {
    const theme = this.off ? 'canvas' : this.settings.cardTheme;
    // Light mode only: dark mode flips the page and wins over backgrounds.
    const darkShown = document.documentElement.classList.contains(DARK);
    const base = !this.off && !darkShown ? this.tint : null;
    document.querySelectorAll<HTMLElement>('.ic-DashboardCard').forEach((card, i) => {
      const look = cardLook(theme, i, this.dark);
      const wash = !this.off && !darkShown && (look || base) ? (look ? washFor(base ?? '#ffffff', look.fill) : base) : null;
      if (wash) {
        card.classList.add(WASHED);
        card.style.setProperty('--rjtt-card', wash);
      } else if (card.classList.contains(WASHED)) {
        card.classList.remove(WASHED);
        card.style.removeProperty('--rjtt-card');
      }
      if (!look) {
        if (!card.classList.contains(THEMED)) return;
        card.classList.remove(THEMED);
        for (const v of ['--rjtt-fill', '--rjtt-icon', '--rjtt-ink']) card.style.removeProperty(v);
        return;
      }
      card.classList.add(THEMED);
      card.style.setProperty('--rjtt-fill', look.fill);
      card.style.setProperty('--rjtt-icon', look.icon);
      card.style.setProperty('--rjtt-ink', wash ? inkOn(look.ink, wash) : look.ink);
    });
    this.paintWidgets(theme, base, darkShown);
  }

  /* The widget row gets the same wash and color band as the first four cards would. */
  private paintWidgets(theme: Settings['cardTheme'], base: string | null, darkShown: boolean): void {
    const root = document.documentElement.style;
    let banded = false;
    for (let i = 0; i < 4; i++) {
      const look = cardLook(theme, i, this.dark);
      const wash = !this.off && !darkShown && (look || base) ? (look ? washFor(base ?? '#ffffff', look.fill) : base) : null;
      if (wash) root.setProperty(`--rjtt-w${i}-card`, wash);
      else root.removeProperty(`--rjtt-w${i}-card`);
      if (look && !this.off) {
        root.setProperty(`--rjtt-w${i}-fill`, look.fill);
        banded = true;
      } else root.removeProperty(`--rjtt-w${i}-fill`);
    }
    if (banded) root.setProperty('--rjtt-w-band', '5px');
    else root.removeProperty('--rjtt-w-band');
  }
}
