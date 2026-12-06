/*
  RJ Tasks for Teachers 1.6: language choice (same engine as RJ Tasks for
  Students 2.3).

  Jason (Dec 3, 2026): "we should have this for teachers too".

  - English in the code stays the source. Each language is a table of exact
    on-screen English strings plus patterns for text with numbers and dates.
    Anything not in a table stays in English.
  - Only RJ Tasks' own parts are translated: each shadow root the extension
    makes registers itself with watchLang(), and the Settings page and popup
    call startOnPage(). Canvas's own page is never touched.
  - Names (classes, assignments, students) are marked translate="no" and are
    never translated.
  - "Follow Canvas" (the default) uses the language set in Canvas, read from
    <html lang>. Latin is never automatic.
  - Every translation is a draft until an RJ language teacher checks it.
*/
import es from './es';
import fr from './fr';
import zh from './zh';
import la from './la';

export type Lang = 'en' | 'es' | 'fr' | 'zh' | 'la';
export type LangChoice = 'auto' | Lang;

export interface Table {
  strings: Record<string, string>;
  /* [regex source (anchored, matched against the trimmed text), replacement] */
  patterns: [string, string][];
  months?: string[]; // Jan..Dec short
  weekdays?: string[]; // Sun..Sat short
  weekdaysLong?: string[]; // Sunday..Saturday
  dayLetters?: string[]; // Sunday..Saturday, one letter each (column heads)
}

export const TABLES: Record<Exclude<Lang, 'en'>, Table> = { es, fr, zh, la };

export const LANG_NAMES: Record<LangChoice, string> = {
  auto: 'Follow Canvas',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  zh: '中文（简体）',
  la: 'Latina',
};

const HTML_LANG: Record<Lang, string> = {
  en: 'en',
  es: 'es',
  fr: 'fr',
  zh: 'zh-Hans',
  la: 'la',
};

/* Canvas's language code ("es", "es-MX", "fr-CA", "zh-Hans", "zh_TW"...) to ours. */
export function fromCanvasLocale(code: string | null | undefined): Lang {
  const c = (code || '').toLowerCase();
  if (c.startsWith('es')) return 'es';
  if (c.startsWith('fr')) return 'fr';
  if (c.startsWith('zh')) return 'zh';
  return 'en';
}

export function resolveLang(
  choice: LangChoice | string | undefined,
  canvasLocale?: string | null
): Lang {
  if (
    choice === 'en' ||
    choice === 'es' ||
    choice === 'fr' ||
    choice === 'zh' ||
    choice === 'la'
  )
    return choice;
  return fromCanvasLocale(canvasLocale);
}

let current: Lang = 'en';
export function currentLang(): Lang {
  return current;
}

const EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const EN_DAYS_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

interface Compiled {
  strings: Map<string, string>;
  patterns: [RegExp, string][];
}
const compiled = new Map<Lang, Compiled>();

function compile(lang: Exclude<Lang, 'en'>): Compiled {
  const hit = compiled.get(lang);
  if (hit) return hit;
  const tb = TABLES[lang];
  const strings = new Map(
    Object.entries(tb.strings).map(([k, v]) => [norm(k), v])
  );
  const patterns: [RegExp, string][] = tb.patterns.map(([re, rep]) => [
    new RegExp(`^${re}$`),
    rep,
  ]);
  // Dates and weekdays, from the table's month and day names.
  if (tb.months) {
    patterns.push([
      new RegExp(`^(${EN_MONTHS.join('|')}) (\\d{1,2})$`),
      '__MONTHDAY__',
    ]);
    patterns.push([
      new RegExp(
        `^(${EN_DAYS.join('|')}), (${EN_MONTHS.join('|')}) (\\d{1,2})$`
      ),
      '__DOWMONTHDAY__',
    ]);
  }
  const c = { strings, patterns };
  compiled.set(lang, c);
  return c;
}

/* Whitespace and curly quotes don't decide a match. */
function norm(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .trim();
}

function dateParts(tb: Table, rep: string, m: RegExpMatchArray): string | null {
  if (rep === '__MONTHDAY__' && tb.months) {
    const mi = EN_MONTHS.indexOf(m[1]);
    return fmtMonthDay(tb, mi, m[2]);
  }
  if (rep === '__DOWMONTHDAY__' && tb.months && tb.weekdays) {
    const di = EN_DAYS.indexOf(m[1]);
    const mi = EN_MONTHS.indexOf(m[2]);
    const md = fmtMonthDay(tb, mi, m[3]);
    // Chinese puts the date first: 12月14日 周一.
    return tb === TABLES.zh
      ? `${md} ${tb.weekdays[di]}`
      : `${tb.weekdays[di]}, ${md}`;
  }
  return null;
}

function fmtMonthDay(tb: Table, mi: number, day: string): string {
  const month = (tb.months as string[])[mi];
  // Chinese: 12月4日. Romance languages and Latin: 4 dic.
  return tb === TABLES.zh ? `${month}${day}日` : `${day} ${month}`;
}

/* 1.8: add phrases only one bundle needs (contentOnly.ts, Links students can't
   open), so the settings page and popup don't carry them. Their patterns go
   first: they are specific, and the table ends with catch-alls. */
export function extendTables(
  extra: Record<Exclude<Lang, 'en'>, { strings: Record<string, string>; patterns: [string, string][] }>
): void {
  for (const lang of Object.keys(extra) as Exclude<Lang, 'en'>[]) {
    const tb = TABLES[lang];
    for (const [k, v] of Object.entries(extra[lang].strings)) if (!(k in tb.strings)) tb.strings[k] = v;
    const have = new Set(tb.patterns.map(([re]) => re));
    tb.patterns.unshift(...extra[lang].patterns.filter(([re]) => !have.has(re)));
    compiled.delete(lang);
  }
}

/* Translate one piece of text, or return it unchanged. */
export function tr(text: string, lang: Lang = current): string {
  if (lang === 'en' || !text) return text;
  const key = norm(text);
  if (!key || !/[A-Za-z]/.test(key)) return text;
  const tb = TABLES[lang];
  const c = compile(lang);
  const lead = text.match(/^\s*/)?.[0] ?? '';
  const trail = text.match(/\s*$/)?.[0] ?? '';
  const exact = c.strings.get(key);
  if (exact !== undefined) return lead + exact + trail;
  const i = EN_DAYS.indexOf(key);
  if (i >= 0 && tb.weekdays) return lead + tb.weekdays[i] + trail;
  const j = EN_DAYS_LONG.indexOf(key);
  if (j >= 0 && tb.weekdaysLong) return lead + tb.weekdaysLong[j] + trail;
  for (const [re, rep] of c.patterns) {
    const m = key.match(re);
    if (!m) continue;
    const d = dateParts(tb, rep, m);
    if (d !== null) return lead + d + trail;
    // $1..$9; a group that is itself an English phrase gets translated too ($t1).
    // $l1: a list ("2 overdue, 3 still ahead"): translate each part.
    const out = rep.replace(/\$([tl])?(\d)/g, (_tok, kind, n) => {
      const g = m[Number(n)] ?? '';
      if (kind === 't') return tr(g, lang);
      if (kind === 'l')
        return g
          .split(', ')
          .map((x) => tr(x, lang))
          .join(lang === 'zh' ? '、' : ', ');
      return g;
    });
    return lead + out + trail;
  }
  return text;
}

/* For code that builds text itself: t('Due next'), t('{n} missing', {n: 3}). */
export function t(en: string, vars?: Record<string, string | number>): string {
  let s = tr(en);
  if (vars)
    for (const [k, v] of Object.entries(vars))
      s = s.split(`{${k}}`).join(String(v));
  return s;
}

/* ---------- swapping text on the page ---------- */

const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
const SKIP =
  'script,style,textarea,code,pre,[translate="no"],[contenteditable="true"],input[type="text"]';
/* For each piece of text: the English we saw and what we last put there, so
   switching languages (or back to English) works, and a change made by React
   or our own code is recognised as new English. */
interface Seen {
  en: string;
  out: string;
}
const ORIG = new WeakMap<Node, Seen>();
const ORIG_ATTR = new WeakMap<Element, Record<string, Seen>>();
let applying = false;

function skipped(el: Element | null): boolean {
  return !!el && !!el.closest(SKIP);
}

/* Column heads like "M T W T F": the letter alone can't say which day
   ("T"), so the element says it: data-rj-wd="2" (Tue) or "6,0" (Sat/Sun). */
function dayLetters(el: Element | null, en: string): string {
  const wd = el?.getAttribute('data-rj-wd');
  if (!wd || current === 'en') return tr(en);
  const letters = TABLES[current].dayLetters;
  if (!letters) return en;
  return wd
    .split(',')
    .map((d) => letters[Number(d)] ?? '')
    .join('/');
}

function doText(n: Text): void {
  const v = n.nodeValue ?? '';
  const seen = ORIG.get(n);
  if (!seen && !/[A-Za-z]/.test(v)) return;
  const en = seen && v === seen.out ? seen.en : v;
  const want = dayLetters(n.parentElement, en);
  ORIG.set(n, { en, out: want });
  if (v !== want) n.nodeValue = want;
}

function doAttrs(el: Element): void {
  let saved = ORIG_ATTR.get(el);
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const seen = saved?.[a];
    if (!seen && !/[A-Za-z]/.test(v)) continue;
    const en = seen && v === seen.out ? seen.en : v;
    const want = tr(en);
    saved = saved || {};
    saved[a] = { en, out: want };
    if (v !== want) el.setAttribute(a, want);
  }
  if (saved) ORIG_ATTR.set(el, saved);
}

export function translateTree(root: Node): void {
  applying = true;
  try {
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            return (node as Element).matches(SKIP)
              ? NodeFilter.FILTER_REJECT
              : NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );
    if (root.nodeType === Node.ELEMENT_NODE) doAttrs(root as Element);
    let n: Node | null = walker.nextNode();
    while (n) {
      if (n.nodeType === Node.TEXT_NODE) {
        if (!skipped(n.parentElement)) doText(n as Text);
      } else {
        doAttrs(n as Element);
        const sr = (n as Element).shadowRoot;
        if (sr) watch(sr);
      }
      n = walker.nextNode();
    }
  } finally {
    applying = false;
  }
}

const watched = new Set<Node>();

/* Re-run every watched part (after a language switch). */
function retranslateAll(): void {
  for (const r of Array.from(watched)) {
    const connected = (r as Node & { isConnected?: boolean }).isConnected;
    if (connected === false) watched.delete(r);
    else translateTree(r);
  }
}

/* Keep a part of the page translated as it changes. */
export function watch(root: Node): void {
  if (watched.has(root)) return;
  watched.add(root);
  translateTree(root);
  const mo = new MutationObserver((list) => {
    if (applying) return;
    for (const m of list) {
      if (m.type === 'characterData') {
        const tn = m.target as Text;
        if (!skipped(tn.parentElement)) {
          applying = true;
          try {
            doText(tn);
          } finally {
            applying = false;
          }
        }
      } else if (m.type === 'attributes') {
        const el = m.target as Element;
        if (!skipped(el)) {
          applying = true;
          try {
            doAttrs(el);
          } finally {
            applying = false;
          }
        }
      } else {
        m.addedNodes.forEach((a) => {
          if (a.nodeType === Node.TEXT_NODE) {
            if (!skipped(a.parentElement)) {
              applying = true;
              try {
                doText(a as Text);
              } finally {
                applying = false;
              }
            }
          } else if (
            a.nodeType === Node.ELEMENT_NODE &&
            !skipped(a as Element)
          ) {
            translateTree(a);
          }
        });
      }
    }
  });
  mo.observe(root, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
}

/* Our parts of a Canvas page. Shadow roots inside them are found as we go. */
/* Every part of the page this extension owns (its shadow roots). They are
   only watched while a language other than English is on, so English
   pages pay nothing. */
const roots = new Set<Node>();

export function watchLang(root: Node): void {
  roots.add(root);
  if (current !== 'en') watch(root);
}

/* Start (or switch) the language on a Canvas page. */
export function startOnCanvas(lang: Lang): void {
  const changed = lang !== current;
  current = lang;
  if (lang !== 'en') for (const r of Array.from(roots)) watch(r);
  if (changed) retranslateAll();
  // Tell screen readers which language our parts are in.
  for (const r of Array.from(roots)) {
    const host = (r as ShadowRoot).host;
    if (!host) continue;
    if (lang === 'en') host.removeAttribute('lang');
    else host.setAttribute('lang', HTML_LANG[lang]);
  }
}

/* The Settings page: the whole page is ours. */
export function startOnPage(lang: Lang, root: Element = document.body): void {
  const changed = lang !== current;
  current = lang;
  document.documentElement.lang = HTML_LANG[lang];
  if (changed) retranslateAll();
  watch(root);
}

/* Switching language while open: re-run everything with the new tables. */
export function setLang(lang: Lang, onCanvas: boolean): void {
  if (onCanvas) startOnCanvas(lang);
  else startOnPage(lang);
}

export function htmlLang(lang: Lang): string {
  return HTML_LANG[lang];
}
