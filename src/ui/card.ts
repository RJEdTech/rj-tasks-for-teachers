/*
  The sidebar card: a compact summary of To grade, Check-up, Students and
  Week, placed in Canvas's own right sidebar on the Dashboard (all classes)
  and on a course's home page (that class only). Each section opens the full
  panel at that view. Lives in a closed shadow root like the panel, and uses
  the same in-memory Loader, so opening the panel downloads nothing twice.

  Student names never appear here: the sidebar is always on screen, so it
  only ever shows counts.

  Canvas load: the summary is kept in this tab's sessionStorage for 5
  minutes (counts, course codes and assignment titles only), so going back
  to the Dashboard doesn't ask Canvas for everything again. Sections load one
  after another, not all at once, and Students (the heaviest) goes last.
*/
import { titleIsName } from '../data/checkup';
import { issueHref, LINK_LABEL, speedGraderAt } from './views';
import { watchLang } from '../lib/i18n';
import { ownedKey } from '../lib/acting';
import { canvasLink } from '../lib/canvasApi';
import { PD_COURSE_PATH } from '../lib/constants';
import { Settings, loadIgnored, loadSettings, saveSettings } from '../lib/settings';
import { TeacherCourse } from '../lib/types';
import { Loader } from '../data/loader';
import { GradingRow } from '../data/grading';
import { WeekDay } from '../data/week';
import { waitingFor } from '../lib/dates';
import { DayColor, countdownByColor, dayColor, dayColorLine } from '../lib/rjDays';
import { spiritLine, spiritStrip } from '../lib/spiritDays';
import { lights, spiritIcon } from './spiritArt';
import { gradesDue, gradesDueText, seniorCheck } from '../lib/rjGrading';
import { CARD_CSS } from './styles';
import { Shape, append, clear, h, icon, plural } from './dom';
import type { Tab } from './panel';

declare const SHADOW_MODE: 'open' | 'closed';

const TOP_ROWS = 3;
const CACHE_PREFIX = 'rjtt-card-v4:'; // 1.9: missing counts by RJ grading period (1.8.2: v3)
const CACHE_TTL_MS = 5 * 60 * 1000;
const DAY_LETTER = new Intl.DateTimeFormat('en-US', { weekday: 'narrow' });
const DAY_NAME = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const LABELS: Record<Tab, string> = { grade: 'To grade', checkup: 'Check-up', students: 'Students', grades: 'Grades', week: 'Week' };
/* 1.5: the card shows one section at a time, picked from a row of icon tabs,
   like the student panel in RJ Tasks for Students 2.0 (Jason, Dec 2, 2026).
   "All" stacks every section, as before. The pick is remembered in this
   browser (chrome.storage.local). */
export const CARD_TAB_KEY = 'rjtt_card_tab';
export type CardTab = Tab | 'all';
const TAB_NAMES: Record<CardTab, string> = { grade: 'To grade', checkup: 'Check-up', students: 'Students', grades: 'Grades', week: 'Week', all: 'All' };
const ICONS: Record<CardTab, Shape[]> = {
  grade: [['path', { d: 'M4 20h4L19 9l-4-4L4 16z' }], ['path', { d: 'M13 7l4 4' }]],
  checkup: [['rect', { x: 5, y: 4.5, width: 14, height: 16, rx: 2 }], ['path', { d: 'M9 3.5h6v3H9z' }], ['path', { d: 'M9 13.5l2 2 4-4.5' }]],
  students: [
    ['circle', { cx: 9, cy: 8, r: 3.2 }],
    ['path', { d: 'M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5' }],
    ['circle', { cx: 17, cy: 9, r: 2.4 }],
    ['path', { d: 'M16.5 14.2c2.2.3 3.6 1.9 4.1 4.8' }],
  ],
  grades: [['path', { d: 'M5 20V12M10 20V6M15 20v-9M20 20V9M3 20h18' }]],
  week: [['rect', { x: 3.5, y: 5, width: 17, height: 15, rx: 2 }], ['path', { d: 'M3.5 10h17M8 3v4M16 3v4' }]],
  all: [['path', { d: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01' }]],
};

/* The saved pick if it's still one of the tabs, else the first section. */
export function pickCardTab(tabs: CardTab[], wanted: unknown): CardTab {
  if (typeof wanted === 'string' && (tabs as string[]).includes(wanted)) return wanted as CardTab;
  return tabs[0] ?? 'all';
}

async function readCardTab(): Promise<unknown> {
  try {
    const got = await chrome.storage.local.get(CARD_TAB_KEY);
    return got[CARD_TAB_KEY];
  } catch {
    return undefined;
  }
}

const SUMMARY_KEY = { grade: 'grade', checkup: 'checkup', students: 'students', grades: 'grades', week: 'week' } as const;

/* What the card shows. Plain data, so it can be cached as JSON. No student names. */
export interface GradeSummary {
  total: number;
  assignments: number;
  rows: Array<{ courseId: string; code: string; assignmentId: string; name: string; count: number; oldest: number | null }>;
}
export interface CheckupSummary {
  fix: number;
  check: number;
  /* 1.8.2: each item links straight to the fix (Jason, Dec 8: shouldn't have
     to open the full view to act on it); Grading waiting lists its
     assignments, each opening SpeedGrader on the oldest waiting submission. */
  top: Array<{
    code: string;
    title: string;
    name?: boolean;
    href?: string;
    action?: string;
    waits?: Array<{ name: string; href: string; count: number; oldest: number }>;
  }>;
}
export interface StudentsSummary {
  n: number;
  periodKnown: boolean;
}
export interface GradesSummary {
  blank: number; // assignments with blank grades
  hidden: number; // assignments with grades not posted
  failing: number; // students under 60%
}
export interface WeekSummary {
  total: number;
  days: Array<{ at: number; n: number; flagged: boolean }>;
}
export interface CardSummary {
  grade?: GradeSummary | null; // null = couldn't load
  checkup?: CheckupSummary | null;
  students?: StudentsSummary | null;
  week?: WeekSummary | null;
  grades?: GradesSummary | null;
}

export function summarizeGrade(rows: GradingRow[]): GradeSummary {
  return {
    total: rows.reduce((n, r) => n + r.count, 0),
    assignments: rows.length,
    rows: rows.slice(0, TOP_ROWS).map((r) => ({
      courseId: r.course.id,
      code: r.course.code,
      assignmentId: r.assignmentId,
      name: r.name,
      count: r.count,
      oldest: r.oldest ? r.oldest.getTime() : null,
    })),
  };
}

export function summarizeWeek(days: WeekDay[]): WeekSummary {
  return {
    total: days.reduce((n, d) => n + d.items.length, 0),
    days: days.map((d) => ({ at: d.date.getTime(), n: d.items.length, flagged: d.stars.length > 0 })),
  };
}

function readCache(key: string, want: Tab[]): CardSummary | null {
  const k = ownedKey(CACHE_PREFIX + key);
  if (!k) return null;
  try {
    const raw = window.sessionStorage.getItem(k);
    if (!raw) return null;
    const v = JSON.parse(raw) as { t?: unknown; s?: unknown };
    if (typeof v.t !== 'number' || Date.now() - v.t > CACHE_TTL_MS || !v.s || typeof v.s !== 'object') return null;
    const s = v.s as CardSummary;
    // only a complete summary is reused
    return want.every((t) => !!s[SUMMARY_KEY[t]]) ? s : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, s: CardSummary): void {
  const k = ownedKey(CACHE_PREFIX + key);
  if (!k) return;
  try {
    window.sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), s }));
  } catch {
    /* storage full or blocked: just load again next time */
  }
}

export function clearCardCache(): void {
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) window.sessionStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}

export interface CardOptions {
  onSettings: () => void;
  loader: Loader;
  settings: Settings;
  /* null on the Dashboard (all classes); a course id on that course's home page */
  courseId: string | null;
  onOpen: (tab: Tab) => void;
  /* the To grade total, for the badge; called only for the latest load */
  onGradeCount?: (n: number) => void;
  now?: () => Date;
}

export class SidebarCard {
  readonly host: HTMLElement;
  private root: ShadowRoot;
  private wrap: HTMLElement;
  private sections = new Map<Tab, HTMLElement>();
  private token = 0;
  private lastTab: Tab | null = null;
  private now: () => Date;
  private saved: Promise<unknown>;
  private picked: CardTab | null = null;
  private tabButtons = new Map<CardTab, HTMLButtonElement>();

  constructor(private opts: CardOptions) {
    this.now = opts.now ?? (() => new Date());
    this.saved = readCardTab();
    this.host = document.createElement('div');
    this.host.setAttribute('data-rjtt-card', '');
    this.root = this.host.attachShadow({ mode: SHADOW_MODE });
    watchLang(this.root);
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CARD_CSS);
      this.root.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = CARD_CSS;
      this.root.appendChild(style);
    }
    this.wrap = h('section', { class: 'card', 'aria-labelledby': 'rjtt-card-title' });
    this.root.appendChild(this.wrap);
    // Remember what had keyboard focus, in case Canvas re-renders its
    // sidebar and the card has to be put back (which drops focus).
    this.wrap.addEventListener('focusin', (e) => {
      const t = e.target as HTMLElement;
      this.lastFocus = { cls: t.className, sec: t.closest('.sec')?.getAttribute('data-sec') ?? null };
    });
    this.wrap.addEventListener('focusout', () => (this.lostAt = Date.now()));
  }

  private lastFocus: { cls: string; sec: string | null } | null = null;
  private lostAt = 0;

  /* After the card is moved back into the sidebar: if it had focus a moment
     ago and nothing else has it now, give it back. */
  refocusAfterMove(): void {
    const idle = document.activeElement === document.body || document.activeElement === null;
    if (!this.lastFocus || !idle || Date.now() - this.lostAt > 1000) return;
    const f = this.lastFocus;
    const el = f.sec
      ? this.sections.get(f.sec as Tab)?.querySelector<HTMLElement>('.sec-head')
      : this.wrap.querySelector<HTMLElement>(f.cls === 'hide' ? '.hide' : '.open');
    el?.focus();
  }

  private cacheKey(): string {
    return this.cacheKeyFor(this.opts.settings);
  }

  private cacheKeyFor(s: Settings): string {
    return [
      this.opts.courseId ?? 'all',
      s.allClasses ? 'all' : 'sem',
      s.excludedCourses.slice().sort().join(','),
      s.missingThreshold,
      s.cardHidden.join(','),
      s.checksOff.slice().sort().join(','),
      // 1.8: which assignments Links students can't open looks at
      s.linksWholeCourse ? 'course' : s.lookAhead,
    ].join('|');
  }

  /* What the card's contents depend on. */
  private layoutKey(s: Settings): string {
    return [this.cacheKeyFor(s), s.sectionOrder.join(','), s.cardCollapsed, s.showDayColor, s.showGradesDue, s.showCountdown].join('#');
  }

  /* Always keeps the latest settings (so Hide can't save a stale copy);
     reloads only when something the card shows has changed. */
  updateSettings(s: Settings): void {
    const changed = this.layoutKey(s) !== this.layoutKey(this.opts.settings);
    this.opts.settings = s;
    if (changed) void this.load();
  }

  /* After Refresh or Ignore in the panel: drop the cached summary and reload. */
  refresh(): void {
    clearCardCache();
    void this.load();
  }

  /* Focus the section heading that opened the panel (for when it closes). */
  focusLast(): void {
    const tab = this.lastTab ?? this.shown()[0] ?? 'grade';
    const b = this.sections.get(tab)?.querySelector('.sec-head') as HTMLElement | null;
    (b ?? (this.wrap.querySelector('.open') as HTMLElement | null))?.focus();
  }

  private open(tab: Tab): void {
    this.lastTab = tab;
    this.opts.onOpen(tab);
  }

  async load(): Promise<void> {
    const token = ++this.token;
    const live = () => token === this.token;
    const scoped = this.opts.courseId !== null;
    const key = this.cacheKey();
    const summary: CardSummary = {};
    const want = this.shown();
    if (this.picked === null) {
      const saved = await this.saved;
      if (!live()) return;
      this.picked = pickCardTab(want.length > 1 ? [...want, 'all'] : want, saved);
    }

    this.buildShell(scoped, this.opts.settings.cardCollapsed ? [] : want);
    if (this.opts.settings.cardCollapsed) return; // hidden: header only, nothing loaded
    if (!want.length) {
      this.message('All sections are turned off in RJ Tasks settings. Click Full view to see everything.');
      return;
    }

    const cached = readCache(key, want);
    if (cached) {
      this.render(cached, scoped);
      if (cached.grade) this.opts.onGradeCount?.(cached.grade.total);
      return;
    }

    let courses: TeacherCourse[];
    let all: TeacherCourse[];
    try {
      all = await this.opts.loader.courses(this.opts.settings.excludedCourses, this.opts.settings.allClasses);
      courses = scoped ? all.filter((c) => c.id === this.opts.courseId) : all;
    } catch {
      if (live()) this.message("Couldn't reach Canvas. Refresh the page to try again.");
      return;
    }
    if (!live()) return;
    if (!courses.length) {
      this.message(
        scoped
          ? 'This class is turned off in RJ Tasks settings.'
          : 'No classes this semester. Classes you turned off in Settings are left out.'
      );
      return;
    }

    const L = this.opts.loader;
    const s = this.opts.settings;

    // One section at a time (not all at once), cheapest first; Students last.
    // Sections turned off in Settings aren't loaded at all.
    const steps: Array<[Tab, () => Promise<void>]> = [
      ['grade', async () => {
        const r = await L.toGrade(courses);
        summary.grade = summarizeGrade(r.value);
        if (live()) this.opts.onGradeCount?.(summary.grade.total);
      }],
      ['week', async () => {
        const r = await L.week(courses);
        summary.week = summarizeWeek(r.value);
      }],
      ['checkup', async () => {
        // 1.8: the card checks links in assignments and Modules, not page bodies (kept light)
        const r = await L.checkup(courses, await loadIgnored(), s.checksOff, all, {
          linkPages: false,
          linkDays: s.linksWholeCourse ? null : s.lookAhead,
        });
        const fix = r.value.filter((i) => i.severity === 'fix');
        summary.checkup = {
          fix: fix.length,
          check: r.value.filter((i) => i.severity === 'check').length,
          top: fix.slice(0, TOP_ROWS).map((i) => ({
            code: i.course.code,
            title: i.title,
            name: titleIsName(i.rule),
            href: issueHref(i),
            action: LINK_LABEL[i.link.kind],
            waits: i.waits?.slice(0, TOP_ROWS).map((w) => ({
              name: w.name,
              href: speedGraderAt(i.course.id, w.assignmentId, w.studentId),
              count: w.count,
              oldest: w.oldest,
            })),
          })),
        };
      }],
      ['grades', async () => {
        const [r, sn] = await Promise.all([L.readiness(courses), L.snapshots(courses).catch(() => null)]);
        summary.grades = {
          blank: r.value.blank.length,
          hidden: r.value.hidden.length,
          failing: (sn?.value ?? []).reduce((n, x) => n + x.failing.length, 0),
        };
      }],
      ['students', async () => {
        const r = await L.students(courses, s.missingThreshold);
        summary.students = { n: r.value.length, periodKnown: r.periodKnown };
      }],
    ];
    for (const [tab, run] of steps) {
      if (!want.includes(tab)) continue;
      try {
        await run();
      } catch {
        summary[SUMMARY_KEY[tab]] = null;
      }
      if (!live()) return;
      this.render(summary, scoped);
    }
    if (want.every((t) => !!summary[SUMMARY_KEY[t]])) writeCache(key, summary);
  }

  /* Visible sections, in the order chosen in Settings. */
  private shown(): Tab[] {
    const s = this.opts.settings;
    return s.sectionOrder.filter((t) => !s.cardHidden.includes(t));
  }

  private buildShell(scoped: boolean, want: Tab[]): void {
    // Rebuilding removes the focused button; put focus back on its twin.
    const had = (this.root.activeElement as HTMLElement | null)?.className;
    clear(this.wrap);
    this.sections.clear();
    const open = h('button', { class: 'open', type: 'button' }, 'Full view');
    open.addEventListener('click', () => this.open(this.shown()[0] ?? this.opts.settings.sectionOrder[0]));
    const collapsed = this.opts.settings.cardCollapsed;
    const hide = h(
      'button',
      { class: 'hide', type: 'button', 'aria-expanded': String(!collapsed), 'aria-label': collapsed ? 'Show the My Classes summary' : 'Hide the My Classes summary' },
      collapsed ? 'Show' : 'Hide'
    );
    hide.addEventListener('click', async () => {
      // Start from the saved settings, not this page's copy, so nothing
      // changed elsewhere (like "Hide student names") is undone.
      const fresh = await loadSettings();
      const next = { ...fresh, cardCollapsed: !collapsed };
      this.opts.settings = next;
      await this.load();
      (this.wrap.querySelector('.hide') as HTMLElement | null)?.focus();
      void saveSettings(next).catch(() => undefined); // every open Canvas tab follows
    });
    // 1.5: a gear that opens Settings, like RJ Tasks for Students (Jason, Dec 2)
    const gear = h('button', { class: 'gear', type: 'button', title: 'RJ Tasks settings', 'aria-label': 'RJ Tasks for Teachers settings' }, '⚙');
    gear.addEventListener('click', () => this.opts.onSettings());
    this.wrap.append(
      h(
        'div',
        { class: 'head' },
        h('h2', { id: 'rjtt-card-title' }, scoped ? 'This class' : 'My Classes'),
        hide,
        open,
        gear
      )
    );
    const day = this.dayLine();
    if (day) this.wrap.append(day);
    const spirit = this.spiritBox();
    if (spirit) this.wrap.append(spirit);
    const due = this.gradesLine();
    if (due) this.wrap.append(due);
    const left = this.countdownLine();
    if (left) this.wrap.append(left);
    if (had === 'hide') hide.focus();
    else if (had === 'open') open.focus();
    this.tabButtons.clear();
    if (want.length > 1) this.wrap.append(this.tabRow(want));
    const pick = want.length > 1 ? pickCardTab([...want, 'all'], this.picked) : 'all';
    for (const tab of want) {
      const sec = h(
        'div',
        { class: 'sec', 'data-sec': tab, id: `rjtt-sec-${tab}`, role: want.length > 1 ? 'tabpanel' : null, 'aria-labelledby': want.length > 1 ? `rjtt-ctab-${tab}` : null, hidden: pick !== 'all' && pick !== tab },
        this.sectionHead(tab, null),
        h('p', { class: 'muted' }, 'Loading…')
      );
      this.sections.set(tab, sec);
      this.wrap.append(sec);
    }
    const settingsLink = h('button', { class: 'setlink', type: 'button' }, 'Settings');
    settingsLink.addEventListener('click', () => this.opts.onSettings());
    if (want.length)
      this.wrap.append(
        h(
          'p',
          { class: 'foot' },
          'Questions? ',
          h('a', { href: canvasLink(PD_COURSE_PATH, {}), target: '_blank', rel: 'noopener' }, 'Canvas PD course'),
          ' · ',
          settingsLink
        )
      );
  }

  /* The icon tabs: equal tiles, three across. Left/Right/Home/End move
     between them (the WAI-ARIA tabs pattern). */
  private tabRow(want: Tab[]): HTMLElement {
    const tabs: CardTab[] = [...want, 'all'];
    const pick = pickCardTab(tabs, this.picked);
    const row = h('div', { class: 'ctabs', role: 'tablist', 'aria-label': 'My Classes sections' });
    for (const t of tabs) {
      const on = t === pick;
      const b = h(
        'button',
        { class: 'ctab', type: 'button', role: 'tab', id: `rjtt-ctab-${t}`, 'data-tab': t, 'aria-selected': String(on), tabindex: on ? 0 : -1 },
        icon(ICONS[t]) as unknown as Node,
        h('span', { class: 'label' }, TAB_NAMES[t])
      ) as HTMLButtonElement;
      if (t !== 'all') b.setAttribute('aria-controls', `rjtt-sec-${t}`);
      b.addEventListener('click', () => this.select(t));
      this.tabButtons.set(t, b);
      row.append(b);
    }
    row.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(this.picked ?? pick);
      let j = -1;
      if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = tabs.length - 1;
      if (j < 0) return;
      e.preventDefault();
      this.select(tabs[j]);
      this.tabButtons.get(tabs[j])?.focus();
    });
    return row;
  }

  private select(t: CardTab): void {
    this.picked = t;
    for (const [id, b] of this.tabButtons) {
      b.setAttribute('aria-selected', String(id === t));
      b.tabIndex = id === t ? 0 : -1;
    }
    for (const [id, sec] of this.sections) sec.hidden = t !== 'all' && t !== id;
    try {
      void chrome.storage.local.set({ [CARD_TAB_KEY]: t });
    } catch {
      /* tests */
    }
  }

  /* The count on a tab: the same number as its section heading. */
  private tabCount(tab: Tab, n: number | null): void {
    const b = this.tabButtons.get(tab);
    if (!b) return;
    b.querySelector('.count')?.remove();
    if (!n) return;
    const alert = tab === 'checkup' || tab === 'grade' || tab === 'grades';
    b.append(h('span', { class: alert ? 'count alert' : 'count' }, n > 99 ? '99+' : String(n)));
  }

  /* "Today is a Red Day", from the table inside the extension
     (lib/rjDays.ts). Today only, and only on school days: the days alternate,
     so tomorrow's color goes without saying (Jason, Dec 2, 2026; same as RJ
     Tasks for Students). Each day in the Week strip is still labeled.
     Shown even when the card is hidden. */
  private dayLine(): HTMLElement | null {
    if (!this.opts.settings.showDayColor) return null;
    const today = dayColorLine(this.now())?.today;
    if (!today) return null;
    const pill = (c: DayColor) => h('span', { class: `day-pill ${c === 'Red' ? 'red' : 'white'}` }, `${c} Day`);
    return h('p', { class: 'dayline' }, h('span', {}, 'Today is a ', pill(today)));
  }

  /* 1.5.2: Winter Spirit Week under the Red/White line, the same box as RJ
     Tasks for Students 2.2.1 (Jason: "let's do this for the teacher extension
     too"). Holiday lights, a Mon–Fri strip with a drawing per day (today
     ringed, the next school day tagged), today's and the next day's theme,
     the week's events (the 2RW ones matter to 2RW teachers), light snow
     (none with reduced motion) and "Try the Winter Spirit look", which
     remembers the teacher's own card theme for "Back to my look". Nothing
     shows outside an event. Shown even when the card is hidden. */
  private spiritBox(): HTMLElement | null {
    if (!this.opts.settings.showSpiritDays) return null;
    const now = this.now();
    const line = spiritLine(now);
    if (!line) return null;
    const { event, today, next } = line;
    const box = h('section', { class: 'spirit', 'aria-label': `${event.name}, ${event.dates}` });
    for (let i = 0; i < 6; i++) box.append(h('span', { class: `snow s${i}`, 'aria-hidden': 'true' }, '❄'));
    box.append(lights());
    box.append(h('div', { class: 'spirit-head' }, h('span', { class: 'spirit-name' }, event.name), h('span', { class: 'spirit-dates' }, event.dates)));
    const strip = h('ol', { class: 'spirit-strip', 'aria-label': "This week's themes" });
    for (const d of spiritStrip(event, now)) {
      const li = h(
        'li',
        { class: d.when, title: `${d.weekday}: ${d.title}`, 'aria-current': d.when === 'today' ? 'date' : null },
        d.when === 'today' || d.when === 'next' ? h('span', { class: 'spirit-tag', 'aria-hidden': 'true' }, d.when === 'today' ? 'Today' : 'Next') : null,
        h('span', { class: 'sr' }, `${d.weekday}: ${d.title}`),
        h('span', { 'aria-hidden': 'true' }, d.weekday)
      );
      const icon = spiritIcon(d.icon);
      if (icon) li.insertBefore(icon, li.querySelector('.sr'));
      strip.append(li);
    }
    box.append(strip);
    const dayP = (label: string, d: { title: string; detail: string; required?: boolean }) =>
      h(
        'p',
        { class: 'spirit-day' },
        `${label}: `,
        h('b', {}, d.title),
        d.required ? h('span', { class: 'spirit-req' }, 'Required') : null,
        h('span', { class: 'spirit-detail' }, d.detail)
      );
    if (today) box.append(dayP('Today', today));
    if (next) box.append(dayP(next.label, next));
    if (event.extras?.length) box.append(h('ul', { class: 'spirit-extras' }, ...event.extras.map((x) => h('li', {}, x))));
    if (event.note) box.append(h('p', { class: 'spirit-note' }, event.note));
    const s = this.opts.settings;
    const on = s.cardTheme === 'winter_spirit';
    const btn = h('button', { class: 'spirit-try', type: 'button' }, on ? 'Back to my look' : '🎄 Try the Winter Spirit look');
    btn.addEventListener('click', () => {
      const cur = this.opts.settings;
      const next =
        cur.cardTheme === 'winter_spirit'
          ? { ...cur, cardTheme: cur.spiritPrevTheme && cur.spiritPrevTheme !== 'winter_spirit' ? cur.spiritPrevTheme : ('canvas' as const), spiritPrevTheme: '' as const }
          : { ...cur, spiritPrevTheme: cur.cardTheme, cardTheme: 'winter_spirit' as const };
      this.opts.settings = next;
      btn.textContent = next.cardTheme === 'winter_spirit' ? 'Back to my look' : '🎄 Try the Winter Spirit look';
      void saveSettings(next);
    });
    box.append(btn);
    return box;
  }

  /* "3rd grading period ends Fri, Dec 18 (in 16 days) · Grades due Wed,
     Jan 6", from the table inside the extension (lib/rjGrading.ts). Once
     the grading period ends it counts down to the grades due date, in red
     the last week. Shown even when the card is hidden. */
  private gradesLine(): HTMLElement | null {
    if (!this.opts.settings.showGradesDue) return null;
    const g = gradesDue(this.now());
    const senior = seniorCheck(this.now());
    if (!g && !senior) return null;
    const t = g ? gradesDueText(g) : null;
    return h(
      'p',
      { class: t?.soon || senior ? 'gdue soon' : 'gdue' },
      t ? h('span', { class: 'gmain' }, t.main) : null,
      t?.sub ? h('span', { class: 'gsub' }, t.sub) : null,
      senior ? h('span', { class: 'gmain' }, senior) : null
    );
  }

  /* "8 class days before the break: 4 Red, 4 White · last day Mon, Dec 14".
     Each class meets on Red or White days, so both counts are shown. */
  private countdownLine(): HTMLElement | null {
    if (!this.opts.settings.showCountdown) return null;
    const c = countdownByColor(this.now());
    if (!c) return null;
    const last = c.lastDay.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return h(
      'p',
      { class: 'left' },
      h('b', {}, `${plural(c.days, 'class day')} before the break`),
      `: ${c.red} Red, ${c.white} White · last day ${last}`
    );
  }

  private message(msg: string): void {
    const head = this.wrap.querySelector('.head');
    const day = this.wrap.querySelector('.dayline');
    const spirit = this.wrap.querySelector('.spirit');
    const due = this.wrap.querySelector('.gdue');
    const left = this.wrap.querySelector('.left');
    clear(this.wrap);
    this.sections.clear();
    if (head) this.wrap.append(head);
    if (day) this.wrap.append(day);
    if (spirit) this.wrap.append(spirit);
    if (due) this.wrap.append(due);
    if (left) this.wrap.append(left);
    this.wrap.append(h('p', { class: 'muted pad' }, msg));
  }

  /* The whole heading is a button that opens the full panel at that view. */
  private sectionHead(tab: Tab, n: number | null): HTMLElement {
    const label = LABELS[tab];
    const b = h(
      'button',
      { class: 'sec-head', type: 'button', 'aria-label': `${label}${n ? `, ${n}` : ''}: open in the full view` },
      h('span', { class: 'label' }, label),
      n ? h('span', { class: tab === 'checkup' || tab === 'grade' || tab === 'grades' ? 'pill red' : 'pill' }, n > 99 ? '99+' : String(n)) : null,
      h('span', { class: 'chev', 'aria-hidden': 'true' }, '›')
    );
    b.addEventListener('click', () => this.open(tab));
    return b;
  }

  /* Fill whichever sections have data; leave the rest saying Loading. Keeps
     keyboard focus on the same section heading if it was there. */
  private render(s: CardSummary, scoped: boolean): void {
    const focused = this.root.activeElement?.closest('.sec')?.getAttribute('data-sec') as Tab | undefined;
    const now = this.now();
    if (s.grade !== undefined) this.fill('grade', s.grade ? s.grade.total : null, s.grade ? this.gradeBody(s.grade, !scoped, now) : this.failed());
    if (s.checkup !== undefined) this.fill('checkup', s.checkup ? s.checkup.fix : null, s.checkup ? this.checkupBody(s.checkup, !scoped) : this.failed());
    if (s.students !== undefined) this.fill('students', s.students ? s.students.n : null, s.students ? this.studentsBody(s.students) : this.failed());
    if (s.week !== undefined) this.fill('week', null, s.week ? this.weekStrip(s.week) : this.failed());
    if (s.grades !== undefined) this.fill('grades', s.grades ? s.grades.blank + s.grades.hidden : null, s.grades ? this.gradesBody(s.grades) : this.failed());
    if (focused) (this.sections.get(focused)?.querySelector('.sec-head') as HTMLElement | null)?.focus();
  }

  private fill(tab: Tab, n: number | null, body: HTMLElement): void {
    const sec = this.sections.get(tab);
    if (!sec) return;
    clear(sec);
    append(sec, this.sectionHead(tab, n), body);
    this.tabCount(tab, n);
  }

  private failed(): HTMLElement {
    return h('p', { class: 'muted' }, "Couldn't load. Refresh the page to try again.");
  }

  private gradeBody(g: GradeSummary, showCourse: boolean, now: Date): HTMLElement {
    const box = h('div');
    if (!g.rows.length) {
      box.append(h('p', { class: 'muted' }, 'Nothing waiting. Nice.'));
      return box;
    }
    const list = h('ul', { class: 'list' });
    for (const r of g.rows) {
      const href = canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: r.courseId, a: r.assignmentId });
      list.append(
        h(
          'li',
          {},
          h('a', { href, translate: 'no' }, r.name),
          h('span', { class: 'small' }, `${showCourse ? `${r.code} · ` : ''}${r.count} to grade${r.oldest ? ` · waiting ${waitingFor(new Date(r.oldest), now)}` : ''}`)
        )
      );
    }
    box.append(list);
    if (g.assignments > g.rows.length) {
      const more = h('button', { class: 'more', type: 'button' }, `${plural(g.assignments - g.rows.length, 'more assignment')} (${plural(g.total, 'submission')} in all)`);
      more.addEventListener('click', () => this.open('grade'));
      box.append(more);
    }
    return box;
  }

  private checkupBody(c: CheckupSummary, showCourse: boolean): HTMLElement {
    const body = h('div');
    if (!c.fix && !c.check) {
      body.append(h('p', { class: 'muted' }, 'No setup problems found.'));
      return body;
    }
    body.append(h('p', { class: 'line' }, [c.fix ? `${c.fix} to fix` : '', c.check ? `${c.check} worth a look` : ''].filter(Boolean).join(' · ')));
    const now = this.now();
    const list = h('ul', { class: 'cu' });
    for (const i of c.top) {
      const title = i.name ? h('span', { translate: 'no' }, i.title) : h('span', {}, i.title);
      const li = h(
        'li',
        {},
        i.href ? h('a', { href: i.href, title: i.action ?? null }, title) : title,
        showCourse ? h('span', { class: 'small', translate: 'no' }, i.code) : null
      );
      if (i.waits?.length) {
        const ul = h('ul', { class: 'cu-waits' });
        for (const w of i.waits)
          ul.append(h('li', {}, h('a', { href: w.href, translate: 'no' }, w.name), h('span', { class: 'small' }, `${w.count} to grade · waiting ${waitingFor(new Date(w.oldest), now)}`)));
        li.append(ul);
      }
      list.append(li);
    }
    body.append(list);
    if (c.fix > c.top.length || c.check) {
      const more = h('button', { class: 'more', type: 'button' }, c.fix > c.top.length ? `${c.fix - c.top.length} more to fix` : 'See all in Check-up');
      more.addEventListener('click', () => this.open('checkup'));
      body.append(more);
    }
    return body;
  }

  private gradesBody(g: GradesSummary): HTMLElement {
    const bits = [
      g.blank ? `${plural(g.blank, 'assignment')} with blank grades` : '',
      g.hidden ? `${plural(g.hidden, 'assignment')} not posted` : '',
      g.failing ? `${plural(g.failing, 'student')} under 60%` : '',
    ].filter(Boolean);
    return h('p', { class: bits.length ? 'line' : 'muted' }, bits.length ? bits.join(' · ') : 'Ready: no blank grades, nothing unposted, no one under 60%.');
  }

  private studentsBody(st: StudentsSummary): HTMLElement {
    const t = this.opts.settings.missingThreshold;
    const when = st.periodKnown ? 'this grading period' : 'so far';
    return h(
      'p',
      { class: st.n ? 'line' : 'muted' },
      st.n ? `${plural(st.n, 'student')} with ${t}+ missing ${when}` : `No students with ${t}+ missing ${when}.`
    );
  }

  private weekStrip(w: WeekSummary): HTMLElement {
    const box = h('div');
    const strip = h('ol', { class: 'strip', 'aria-label': 'Items due each of the next 7 days' });
    w.days.forEach((d, i) => {
      const date = new Date(d.at);
      const name = i === 0 ? 'Today' : DAY_NAME.format(date);
      const color = this.opts.settings.showDayColor ? dayColor(date) : null;
      strip.append(
        h(
          'li',
          {
            class: d.flagged ? 'flag' : d.n ? 'some' : '',
            title: `${name}${color ? `, ${color} Day` : ''}: ${plural(d.n, 'assignment')}${d.flagged ? ', a test or big project' : ''}`,
          },
          h('span', { class: 'd', 'aria-hidden': 'true', 'data-rj-wd': i === 0 ? null : String(date.getDay()) }, i === 0 ? 'Today' : DAY_LETTER.format(date)),
          color ? h('span', { class: `c${color === 'Red' ? ' red' : ''}`, 'aria-hidden': 'true' }, color) : null,
          h('span', { class: 'n', 'aria-hidden': 'true' }, String(d.n)),
          d.flagged ? h('span', { class: 'star', 'aria-hidden': 'true' }, '★') : null,
          h('span', { class: 'sr' }, `${name}${color ? `, ${color} Day` : ''}, ${plural(d.n, 'assignment')}${d.flagged ? ', test or big project' : ''}`)
        )
      );
    });
    box.append(strip);
    const heavy = w.days.filter((d) => d.flagged).length;
    box.append(h('p', { class: 'small' }, `${plural(w.total, 'assignment')} due in the next 7 days${heavy ? ` · ★ ${plural(heavy, 'day')} with a test or big project` : ''}`));
    return box;
  }
}

/* Course home: Canvas keeps To Do under the teacher buttons, inside
   #course_show_secondary. Lift it out to just above them, so the order is
   this card, To Do, then the buttons. Canvas's own elements are moved, not
   copied, so its links and "ignore" buttons keep working. */
export function moveTodoUp(doc: Document): void {
  const box = doc.querySelector('#right-side > #course_show_secondary');
  const head = box?.querySelector(':scope > .todo-list-header');
  const list = box?.querySelector(':scope > .to-do-list');
  if (!box || !head || !list) return;
  box.parentElement!.insertBefore(head, box);
  box.parentElement!.insertBefore(list, box);
}

/* Where the card goes: the top of the right sidebar, above To Do on both the
   Dashboard and a course's home page.
   Canvas fills the Dashboard sidebar after the page loads, so the caller
   re-runs this when #right-side changes. */
export function cardSlot(doc: Document, kind: 'dashboard' | 'course'): { parent: Element; before: Node | null } | null {
  const side = doc.querySelector('#right-side');
  if (!side) return null;
  if (kind === 'course') {
    const todo = side.querySelector(':scope > .todo-list-header');
    if (todo) return { parent: side, before: todo };
    const buttons = side.querySelector(':scope > #course_show_secondary');
    if (buttons) return { parent: side, before: buttons };
  } else {
    const todo = side.querySelector(':scope > .todo-list-header');
    if (todo) return { parent: side, before: todo };
    const logo = side.querySelector(':scope > .ic-sidebar-logo');
    if (logo) return { parent: side, before: logo.nextSibling };
  }
  return { parent: side, before: side.firstChild };
}

/* Is the card where it belongs? */
export function inSlot(host: Element, slot: { parent: Element; before: Node | null }): boolean {
  return host.parentElement === slot.parent && (slot.before === host || host.nextSibling === slot.before);
}

export function isShown(el: Element): boolean {
  if (!el.isConnected) return false;
  const r = el.getBoundingClientRect();
  return el.getClientRects().length > 0 && r.width > 0 && r.height > 0;
}
