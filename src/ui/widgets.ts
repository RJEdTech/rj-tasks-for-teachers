/*
  1.5: a row of widgets below the class cards on the Dashboard (Card View or
  List View), the same idea as RJ Tasks for Students' widgets.

  - To grade: the 3 longest waits, each linked to SpeedGrader.
  - Before grades are due: the grading period line, blank grades, not posted
    and under 60%, as counts. Opens the Grades tab.
  - Students to check on: students with the Settings number of missing
    assignments or more, as a count per class. Opens Students.
  - Grading coming in: a small chart of submissions due each day.

  Counts only, never names. Each widget has its own switch in Settings, plus
  one for the whole row (widgetsOn / widgetsOff). Read-only, from the same
  in-memory Loader as everything else, in a shadow root. Placed below Canvas's
  card grid, never over anything a teacher posts.
*/
import { canvasLink } from '../lib/canvasApi';
import { ownedKey } from '../lib/acting';
import { gradesDue, gradesDueText } from '../lib/rjGrading';
import { Settings } from '../lib/settings';
import { TeacherCourse } from '../lib/types';
import { Loader } from '../data/loader';
import { waitingFor } from '../lib/dates';
import { h, plural } from './dom';
import type { Tab } from './panel';

declare const SHADOW_MODE: 'open' | 'closed';

import { WIDGETS, WidgetId } from '../lib/widgetList';

const HOST_ID = 'rjtt-widgets';

export const WIDGET_CSS = `
:host { display: block; margin: 8px 0 24px; }
* { box-sizing: border-box; }
.row { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 16px;
  font: 14px/1.35 "Lato Extended", Lato, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #273540; }
/* Widgets wear the same look as the class cards: the theme's wash and color band, and the card depth. */
.w { position: relative; padding: 12px 14px; border: 0; border-radius: 4px;
  background: var(--card, var(--rjtt-tint, #fff));
  border-top: var(--rjtt-w-band, 0px) solid var(--fill, transparent);
  box-shadow: 0 2px 5px rgba(0,0,0,.3); transition: transform .15s ease, box-shadow .15s ease; }
.w:nth-child(4n+1) { --card: var(--rjtt-w0-card); --fill: var(--rjtt-w0-fill); }
.w:nth-child(4n+2) { --card: var(--rjtt-w1-card); --fill: var(--rjtt-w1-fill); }
.w:nth-child(4n+3) { --card: var(--rjtt-w2-card); --fill: var(--rjtt-w2-fill); }
.w:nth-child(4n+4) { --card: var(--rjtt-w3-card); --fill: var(--rjtt-w3-fill); }
:host-context(html.rjtt-cards-raised) .w { border-radius: 14px;
  box-shadow: 0 1px 2px rgba(var(--rjtt-sh, 0,0,0), .10), 0 6px 16px rgba(var(--rjtt-sh, 0,0,0), .14); }
:host-context(html.rjtt-cards-raised) .w:hover, :host-context(html.rjtt-cards-raised) .w:focus-within { transform: translateY(-2px);
  box-shadow: 0 2px 4px rgba(var(--rjtt-sh, 0,0,0), .12), 0 10px 24px rgba(var(--rjtt-sh, 0,0,0), .18); }
:host-context(html.rjtt-cards-3d) .w { border-radius: 16px; transition: transform .18s ease, box-shadow .18s ease;
  box-shadow: inset 0 1px 0 rgba(var(--rjtt-hi, 255,255,255), .65), 0 1px 2px rgba(var(--rjtt-sh, 0,0,0), .10),
    0 4px 8px rgba(var(--rjtt-sh, 0,0,0), .10), 0 14px 28px -6px rgba(var(--rjtt-sh, 0,0,0), .22), 0 28px 48px -20px rgba(var(--rjtt-sh, 0,0,0), .30); }
:host-context(html.rjtt-cards-3d) .w:hover, :host-context(html.rjtt-cards-3d) .w:focus-within { transform: translateY(-5px);
  box-shadow: inset 0 1px 0 rgba(var(--rjtt-hi, 255,255,255), .65), 0 2px 4px rgba(var(--rjtt-sh, 0,0,0), .12),
    0 8px 16px rgba(var(--rjtt-sh, 0,0,0), .12), 0 22px 40px -8px rgba(var(--rjtt-sh, 0,0,0), .26), 0 40px 64px -24px rgba(var(--rjtt-sh, 0,0,0), .34); }
@media (prefers-reduced-motion: reduce) { .w, .w:hover, .w:focus-within { transition: none; transform: none; } }
h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; font-size: 15px; }
.n { min-width: 20px; padding: 0 7px; border-radius: 10px; background: #c41130; color: #fff; font-size: 12px; line-height: 20px; text-align: center; }
.n.calm { background: #e8eaec; color: #273540; }
.go { margin-left: auto; padding: 0; border: 0; background: none; color: #0e68b3; font: inherit; font-size: 12px; cursor: pointer; }
.go:hover { text-decoration: underline; }
ul { list-style: none; margin: 0; padding: 0; }
li { padding: 3px 0; }
a { color: #0e68b3; text-decoration: none; }
a:hover { text-decoration: underline; }
a:focus-visible, button:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
.small { display: block; color: #5b6870; font-size: 12px; }
.quiet { color: #5b6870; }
.due { margin: 0 0 6px; padding: 6px 8px; border-radius: 6px; background: rgba(255,255,255,.55); font-size: 13px; }
.due.soon { background: #fdecef; color: #9b0d26; font-weight: 700; }
.bars { display: flex; align-items: flex-end; gap: 2px; height: 60px; margin-top: 4px; }
.bar { flex: 1; background: #7aa6d6; border-radius: 2px 2px 0 0; min-height: 2px; }
.bar.wknd { background: #c7cdd1; }
.axis { display: flex; justify-content: space-between; color: #5b6870; font-size: 11px; margin-top: 2px; }
`;

/* Right after the class cards you teach. A teacher's Dashboard splits cards
   into "Published Courses" and "Unpublished Courses" boxes; the row goes
   between them, not under the unpublished ones (Jason, Dec 2). */
export function widgetSpot(doc: Document = document): Element | null {
  const container = doc.getElementById('DashboardCard_Container');
  const boxes = container ? container.querySelectorAll('.ic-DashboardCard__box') : doc.querySelectorAll('.ic-DashboardCard__box');
  if (boxes.length > 1) return boxes[0];
  return container || boxes[0] || doc.querySelector('#dashboard-planner');
}

function place(host: HTMLElement): boolean {
  const cards = widgetSpot();
  if (!cards || !cards.parentElement) return false;
  if (cards.nextElementSibling !== host) cards.parentElement.insertBefore(host, cards.nextSibling);
  return true;
}

export interface WidgetOptions {
  loader: Loader;
  settings: Settings;
  onOpen: (tab: Tab) => void;
  now?: () => Date;
}

export class Widgets {
  private host: HTMLElement | null = null;
  private root: ShadowRoot | null = null;
  private off = false;
  private token = 0;
  private now: () => Date;

  constructor(private opts: WidgetOptions) {
    this.now = opts.now ?? (() => new Date());
  }

  private shown(): WidgetId[] {
    const s = this.opts.settings;
    return s.widgetsOn ? WIDGETS.map((w) => w.id).filter((id) => !s.widgetsOff.includes(id)) : [];
  }

  start(): void {
    const tryPlace = () => {
      if (this.off || !this.shown().length) return;
      if (!this.host) {
        this.host = document.createElement('div');
        this.host.id = HOST_ID;
        this.root = this.host.attachShadow({ mode: SHADOW_MODE });
      }
      const first = !this.host.isConnected;
      if (place(this.host) && first) void this.load();
    };
    tryPlace();
    // Canvas draws the Published box first and the Unpublished box a moment
    // later; move the row whenever the right spot changes (Jason, Dec 2: it
    // ended up under Unpublished on real Canvas).
    new MutationObserver(() => {
      if (!this.host?.isConnected) return tryPlace();
      if (this.off || !this.shown().length) return;
      const spot = widgetSpot();
      if (spot && spot.nextElementSibling !== this.host) place(this.host);
    }).observe(document.body, { childList: true, subtree: true });
  }

  setOff(off: boolean): void {
    this.off = off;
    if (off) this.host?.remove();
    else if (this.shown().length && this.host && place(this.host)) void this.load();
  }

  updateSettings(s: Settings): void {
    this.opts.settings = s;
    if (!this.shown().length) return void this.host?.remove();
    if (!this.host) return this.start();
    if (place(this.host)) void this.load();
  }

  refresh(): void {
    clearWidgetCache();
    void this.load();
  }

  private async load(): Promise<void> {
    const token = ++this.token;
    const root = this.root;
    if (!root) return;
    const want = this.shown();
    const s = this.opts.settings;
    const style = document.createElement('style');
    style.textContent = WIDGET_CSS;
    const row = h('div', { class: 'row', role: 'region', 'aria-label': 'RJ Tasks for Teachers widgets' });
    const boxes = new Map<WidgetId, HTMLElement>();
    for (const id of want) {
      const label = WIDGETS.find((w) => w.id === id)!.label;
      const box = h('section', { class: 'w', 'aria-label': label }, h('h3', {}, label), h('p', { class: 'quiet' }, 'Loading…'));
      boxes.set(id, box);
      row.append(box);
    }
    while (root.firstChild) root.removeChild(root.firstChild);
    root.append(style, row);

    const key = [s.allClasses ? 'all' : 'sem', s.excludedCourses.slice().sort().join(','), s.missingThreshold, s.lookAhead, want.join(',')].join('|');
    const cached = readCache(key);
    const data: WidgetData = cached ?? {};
    const draw = () => {
      if (token === this.token) for (const id of want) if (data[id] !== undefined) this.draw(boxes.get(id)!, id, data);
    };
    if (cached) return draw();

    let courses: TeacherCourse[];
    try {
      courses = await this.opts.loader.courses(s.excludedCourses, s.allClasses);
    } catch {
      return;
    }
    const L = this.opts.loader;
    const steps: Array<[WidgetId, () => Promise<void>]> = [
      ['grade', async () => {
        const r = await L.toGrade(courses);
        data.grade = {
          total: r.value.reduce((n, x) => n + x.count, 0),
          rows: r.value.slice(0, 3).map((x) => ({ cid: x.course.id, aid: x.assignmentId, name: x.name, code: x.course.code, count: x.count, oldest: x.oldest ? x.oldest.getTime() : null })),
        };
      }],
      ['ready', async () => {
        const [r, sn] = await Promise.all([L.readiness(courses), L.snapshots(courses).catch(() => null)]);
        data.ready = {
          assignments: r.value.blank.length + r.value.hidden.length,
          blank: r.value.blank.reduce((n, x) => n + x.n, 0),
          hidden: r.value.hidden.reduce((n, x) => n + x.n, 0),
          failing: (sn?.value ?? []).reduce((n, x) => n + x.failing.length, 0),
        };
      }],
      ['students', async () => {
        const r = await L.students(courses, s.missingThreshold);
        const by = new Map<string, [string, number]>();
        for (const x of r.value) by.set(x.course.id, [x.course.code, (by.get(x.course.id)?.[1] ?? 0) + 1]);
        data.students = { total: r.value.length, byClass: [...by.values()] };
      }],
      ['forecast', async () => {
        const days = Math.max(14, s.lookAhead);
        const r = await L.forecast(courses, days);
        data.forecast = r.value.map((d) => [d.date.getTime(), d.total] as [number, number]);
      }],
    ];
    for (const [id, run] of steps) {
      if (!want.includes(id)) continue;
      try {
        await run();
      } catch {
        data[id] = null;
      }
      draw();
    }
    if (token === this.token && want.every((id) => data[id])) writeCache(key, data);
  }

  private draw(box: HTMLElement, id: WidgetId, data: WidgetData): void {
    const s = this.opts.settings;
    const now = this.now();
    const fill = (n: number | null, calm: boolean, tab: Tab | null, ...body: Array<HTMLElement | null>) => {
      while (box.firstChild) box.removeChild(box.firstChild);
      const head = h('h3', {}, WIDGETS.find((w) => w.id === id)!.label, n ? h('span', { class: calm ? 'n calm' : 'n' }, n > 99 ? '99+' : String(n)) : null);
      if (tab) {
        const go = h('button', { class: 'go', type: 'button' }, 'Open');
        go.addEventListener('click', () => this.opts.onOpen(tab));
        head.append(go);
      }
      box.append(head);
      for (const b of body) if (b) box.append(b);
    };
    if (data[id] === null) return fill(null, true, null, h('p', { class: 'quiet' }, "Couldn't load. Refresh the page to try again."));
    if (id === 'grade' && data.grade) {
      const g = data.grade;
      const ul = h('ul');
      for (const x of g.rows)
        ul.append(
          h(
            'li',
            {},
            h('a', { href: canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: x.cid, a: x.aid }) }, x.name),
            h('span', { class: 'small' }, `${x.code} · ${x.count} to grade${x.oldest ? ` · waiting ${waitingFor(new Date(x.oldest), now)}` : ''}`)
          )
        );
      return fill(g.total, false, 'grade', g.total ? ul : h('p', { class: 'quiet' }, 'Nothing waiting. Nice.'));
    }
    if (id === 'ready' && data.ready) {
      const r = data.ready;
      const gd = gradesDue(now);
      const t = gd ? gradesDueText(gd) : null;
      const ul = h('ul');
      if (r.blank) ul.append(h('li', {}, `${plural(r.blank, 'blank grade')} on past-due work`));
      if (r.hidden) ul.append(h('li', {}, `${plural(r.hidden, 'grade')} not posted to students`));
      if (r.failing) ul.append(h('li', {}, `${plural(r.failing, 'student')} under 60%`));
      return fill(
        r.assignments,
        false,
        'grades',
        t ? h('p', { class: t.soon ? 'due soon' : 'due' }, t.main, t.sub ? h('span', { class: 'small' }, t.sub) : null) : null,
        r.blank || r.hidden || r.failing ? ul : h('p', { class: 'quiet' }, 'Ready: no blank grades, nothing unposted, no one under 60%.')
      );
    }
    if (id === 'students' && data.students) {
      const st = data.students;
      const ul = h('ul');
      for (const [code, n] of st.byClass) ul.append(h('li', {}, `${code}: ${plural(n, 'student')}`));
      return fill(
        st.total,
        true,
        'students',
        st.total ? h('p', { class: 'small' }, `${s.missingThreshold} or more missing`) : null,
        st.total ? ul : h('p', { class: 'quiet' }, `No students with ${s.missingThreshold}+ missing.`)
      );
    }
    if (id === 'forecast' && data.forecast) {
      const days = data.forecast;
      const total = days.reduce((n, d) => n + d[1], 0);
      const max = Math.max(1, ...days.map((d) => d[1]));
      const bars = h('div', { class: 'bars', role: 'img', 'aria-label': `About ${plural(total, 'submission')} due from students in the next ${days.length} days` });
      for (const [t, n] of days) {
        const d = new Date(t);
        const b = h('span', { class: `bar${d.getDay() % 6 === 0 ? ' wknd' : ''}`, title: `${d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: about ${n}` });
        b.style.height = `${Math.round((n / max) * 100)}%`;
        bars.append(b);
      }
      return fill(
        null,
        true,
        'week',
        h('p', { class: 'small' }, `About ${plural(total, 'submission')} in the next ${days.length} days`),
        bars,
        h('div', { class: 'axis', 'aria-hidden': 'true' }, h('span', {}, 'Today'), h('span', {}, `+${days.length - 1} days`))
      );
    }
  }
}

/* What the widgets show. Counts, titles and dates only, never student names,
   so it can be kept in this tab's sessionStorage for 5 minutes like the card. */
interface WidgetData {
  grade?: { total: number; rows: Array<{ cid: string; aid: string; name: string; code: string; count: number; oldest: number | null }> } | null;
  ready?: { assignments: number; blank: number; hidden: number; failing: number } | null;
  students?: { total: number; byClass: Array<[string, number]> } | null;
  forecast?: Array<[number, number]> | null;
}

const CACHE_PREFIX = 'rjtt-w-v1:';
const CACHE_TTL_MS = 5 * 60 * 1000;

function readCache(key: string): WidgetData | null {
  const k = ownedKey(CACHE_PREFIX + key);
  if (!k) return null;
  try {
    const v = JSON.parse(window.sessionStorage.getItem(k) || 'null') as { t?: unknown; d?: unknown } | null;
    if (!v || typeof v.t !== 'number' || Date.now() - v.t > CACHE_TTL_MS || !v.d || typeof v.d !== 'object') return null;
    return v.d as WidgetData;
  } catch {
    return null;
  }
}

function writeCache(key: string, d: WidgetData): void {
  const k = ownedKey(CACHE_PREFIX + key);
  if (!k) return;
  try {
    window.sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d }));
  } catch {
    /* storage full or blocked */
  }
}

export function clearWidgetCache(): void {
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i);
      if (k && k.includes(CACHE_PREFIX)) window.sessionStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}
