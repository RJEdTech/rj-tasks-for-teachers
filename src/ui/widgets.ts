/*
  1.5: a row of widgets between the Published and Unpublished class cards on
  the Dashboard. Each one shows something the My Classes card doesn't, mostly
  as a picture (Jason, Dec 2, 2026); the ones that only repeated it are gone.

  - Quiz check: the latest Canvas quiz from the last 14 days, one bar per
    question (share of students who got it right). Under 40%: look at the
    question first (key, wording, taught yet?), then reteach, regrade or drop
    it. 40-69%: worth reteaching. Links to Quiz statistics and the PD pages.
  - Grading coming in: a small chart of submissions due each day.
  - Class averages: each class's average with its A-F spread, side by side.
  - Missing work by class: a bar per class.
  - Grades students can't see: graded work not posted yet, by assignment.

  A widget with nothing to show (no quiz lately, nothing missing, everything
  posted) hides itself. The row is off until a teacher turns it on in
  Settings (Jason, Dec 2, 2026).

  Numbers and titles only, never student names. Each widget has its own
  switch in Settings, plus one for the whole row (widgetsOn / widgetsOff).
  Read-only, from the same in-memory Loader as everything else, in a shadow
  root.

  1.10 (same as RJ Tasks for Students 2.10, Kayden Teves's form #96): the row
  packs (each widget spans only its own height, so the next one moves up into
  the gap under a shorter one), and "Arrange widgets" under the row lets a
  teacher drag widgets or use arrows to reorder them, make one Wide (two
  columns) and Reset. Saved in Settings (widgetOrder, widgetWide). Nothing is
  written to Canvas.
*/
import { watchLang } from '../lib/i18n';
import { canvasLink } from '../lib/canvasApi';
import { ownedKey } from '../lib/acting';
import { Settings } from '../lib/settings';
import { TeacherCourse } from '../lib/types';
import { Loader } from '../data/loader';
import { h, plural } from './dom';
import { PD_PAGES } from '../lib/constants';
import type { Tab } from './panel';

declare const SHADOW_MODE: 'open' | 'closed';

import { WIDGETS, WidgetId } from '../lib/widgetList';
import { saveSettings } from '../lib/settings';
import { ROW_PX, columnCount, dropOn, moveWidget, rowSpan, toggleWide, wideSet, widgetOrder } from '../lib/widgetLayout';

const HOST_ID = 'rjtt-widgets';

/* 1.10 (Kayden, #96): the row's grid has short rows (grid-auto-rows), and each
   widget spans as many as its height needs (pack), so the next one moves up into
   the space under a shorter one. The color band follows each widget's place
   among the ones showing (data-band), not its place in the page. */
export const WIDGET_CSS = `
:host { display: block; margin: 8px 0 24px; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.row { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  grid-auto-rows: ${ROW_PX}px; column-gap: 16px; row-gap: 0; align-items: start;
  font: 14px/1.35 "Lato Extended", Lato, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #273540; }
/* Widgets wear the same look as the class cards: the theme's wash and color band, and the card depth. */
.w { position: relative; padding: 12px 14px; border: 0; border-radius: 4px;
  background: var(--card, var(--rjtt-tint, #fff));
  border-top: var(--rjtt-w-band, 0px) solid var(--fill, transparent);
  box-shadow: 0 2px 5px rgba(0,0,0,.3); transition: transform .15s ease, box-shadow .15s ease; }
.w[data-band="0"] { --card: var(--rjtt-w0-card); --fill: var(--rjtt-w0-fill); }
.w[data-band="1"] { --card: var(--rjtt-w1-card); --fill: var(--rjtt-w1-fill); }
.w[data-band="2"] { --card: var(--rjtt-w2-card); --fill: var(--rjtt-w2-fill); }
.w[data-band="3"] { --card: var(--rjtt-w3-card); --fill: var(--rjtt-w3-fill); }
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
.qtitle { margin: 0 0 6px; }
.qtitle .small { margin-top: 1px; }
.qbars { display: flex; align-items: flex-end; gap: 2px; height: 64px; margin-top: 4px; padding-top: 2px;
  background: linear-gradient(to top, transparent calc(70% - 1px), rgba(39,53,64,.25) calc(70% - 1px), rgba(39,53,64,.25) 70%, transparent 70%); }
.qbar { flex: 1; border-radius: 2px 2px 0 0; min-width: 3px; }
.qbar.ok, .key.ok { background: #7aa6d6; }
.qbar.reteach, .key.reteach { background: #c98a12; }
.qbar.look, .key.look { background: #b3122e; }
.qnext li { padding: 4px 0 0; font-size: 13px; }
.key { display: inline-block; width: 9px; height: 9px; margin-right: 5px; border-radius: 2px; }
.links { display: flex; flex-wrap: wrap; gap: 4px 10px; margin: 8px 0 0; }
.links a { display: inline; }
a.small { color: #0e68b3; }
.avgs li { padding: 3px 0 4px; }
.avg-head { display: flex; justify-content: space-between; font-size: 13px; }
.avg-head b.low, .low { color: #9b0d26; }
.cls { font-size: 12px; font-weight: 700; color: #5b6870; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.letters { display: flex; gap: 1px; height: 14px; margin-top: 2px; border-radius: 3px; overflow: hidden; font-size: 10px; font-weight: 700; line-height: 14px; }
.lt { display: flex; justify-content: center; min-width: 4px; }
.lt.A { background: #1f6f43; color: #fff; }
.lt.B { background: #3d7a2a; color: #fff; }
.lt.C { background: #b8860b; color: #1b1b1b; }
.lt.D { background: #a9520f; color: #fff; }
.lt.F { background: #b3122e; color: #fff; }
.hbars li { display: grid; grid-template-columns: minmax(0, 7em) 1fr auto; align-items: center; gap: 6px; padding: 3px 0 0; }
.hbars li.sub { display: block; padding: 0 0 2px; }
.track { height: 10px; border-radius: 5px; background: rgba(39,53,64,.08); overflow: hidden; }
.hbar { display: block; height: 100%; border-radius: 5px; background: #b3122e; }
.num { font-size: 13px; font-weight: 700; }
.axis { display: flex; justify-content: space-between; color: #5b6870; font-size: 11px; margin-top: 2px; }
.tools,.arr{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font-size:13px;color:#273540}
.tools{justify-content:flex-end;margin-top:8px;font-family:Lato,Arial,sans-serif}
.tools p{margin:0;flex:1 1 260px}
.tools button,.arr button{font:inherit;padding:3px 8px;border-radius:6px;border:1px solid #c7cdd1;background:#fff;color:inherit;cursor:pointer}
.tools .arrange{border:0;background:none;text-decoration:underline}
.arranging .w{outline:2px dashed #6b7280;outline-offset:2px;cursor:grab;transform:none!important}
.arranging .w>:not(.arr){pointer-events:none}
.arranging .w.drop{outline:2px solid #2563eb}
.arr{position:absolute;z-index:2;top:6px;left:6px;right:6px;padding:6px 8px;border-radius:8px;background:#fffffff5;box-shadow:0 2px 8px #0004}
.arr b{flex:1;min-width:0}
.arr [aria-pressed=true]{background:#e5edf5;font-weight:700}
.arr :disabled{opacity:.4;cursor:default}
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
  // 1.10: Arrange widgets
  private row: HTMLElement | null = null;
  private tools: HTMLElement | null = null;
  private boxes = new Map<WidgetId, HTMLElement>();
  private arranging = false;
  private dragging: WidgetId | null = null;
  private ro: ResizeObserver | null = null;

  constructor(private opts: WidgetOptions) {}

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
        watchLang(this.root);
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
    // 1.10: only the order or Wide changed (Arrange widgets): move the boxes
    // that are there, without loading anything again.
    if (this.host && this.row && layoutOnly(this.opts.settings, s)) {
      this.opts.settings = s;
      return this.layout();
    }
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
    const s = this.opts.settings;
    const shown = this.shown();
    const want = widgetOrder(s.widgetOrder).filter((id) => shown.includes(id));
    const style = document.createElement('style');
    style.textContent = WIDGET_CSS;
    const row = h('div', { class: 'row', role: 'region', 'aria-label': 'RJ Tasks for Teachers widgets' });
    const boxes = new Map<WidgetId, HTMLElement>();
    for (const id of want) {
      const label = WIDGETS.find((w) => w.id === id)!.label;
      const box = h('section', { class: 'w', 'aria-label': label, 'data-widget': id }, h('h3', {}, label), h('p', { class: 'quiet' }, 'Loading…'));
      boxes.set(id, box);
      this.wireDrag(box, id);
      row.append(box);
    }
    while (root.firstChild) root.removeChild(root.firstChild);
    const tools = h('div', { class: 'tools' });
    root.append(style, row, tools);
    this.row = row;
    this.tools = tools;
    this.boxes = boxes;
    this.watchSizes();
    this.layout();

    const key = [s.allClasses ? 'all' : 'sem', s.excludedCourses.slice().sort().join(','), s.missingThreshold, s.lookAhead, want.join(',')].join('|');
    const cached = readCache(key);
    const data: WidgetData = cached ?? {};
    const draw = () => {
      if (token !== this.token) return;
      for (const id of want) if (data[id] !== undefined) this.draw(boxes.get(id)!, id, data);
      this.layout();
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
      ['quiz', async () => {
        const r = (await L.quizCheck(courses)).value;
        data.quiz = r
          ? {
              cid: r.result.course.id, aid: r.result.assignmentId, qid: r.result.quizId, nq: r.result.newQuiz,
              name: r.result.name, code: r.result.course.code, avg: r.result.avg, graded: r.result.graded,
              qs: r.questions.map((q) => [q.position, q.correct, q.text.slice(0, 80)] as [number, number, string]),
            }
          : { cid: '', aid: '', qid: null, nq: false, name: '', code: '', avg: 0, graded: 0, qs: [] };
      }],
      ['forecast', async () => {
        const days = Math.max(14, s.lookAhead);
        const r = await L.forecast(courses, days);
        data.forecast = r.value.map((d) => [d.date.getTime(), d.total] as [number, number]);
      }],
      ['averages', async () => {
        const r = await L.snapshots(courses);
        data.averages = r.value
          .filter((x) => x.whole.n > 0)
          .map((x) => ({ code: x.course.code, avg: x.whole.avg, n: x.whole.n, letters: ['A', 'B', 'C', 'D', 'F'].map((l) => x.whole.letters[l] ?? 0) }));
      }],
      ['missing', async () => {
        const r = await L.missingByClass(courses);
        data.missing = r.value.map((x) => [x.course.code, x.missing, x.students] as [string, number, number]);
      }],
      ['unposted', async () => {
        const r = await L.readiness(courses);
        data.unposted = r.value.hidden.map((x) => ({ cid: x.course.id, code: x.course.code, name: x.name, n: x.n }));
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
    box.hidden = false;
    // A widget with nothing to act on stays out of the way (Jason, Dec 2, 2026).
    const empty = () => {
      box.hidden = true;
    };
    if (data[id] === null) return fill(null, true, null, h('p', { class: 'quiet' }, "Couldn't load. Refresh the page to try again."));
    if (id === 'quiz' && data.quiz) return data.quiz.qs.length || data.quiz.nq ? this.drawQuiz(fill, data.quiz) : empty();
    if (id === 'averages' && data.averages) {
      const list = data.averages;
      if (!list.length) return empty();
      const ul = h('ul', { class: 'avgs' });
      for (const x of list) {
        const strip = h('span', { class: 'letters', role: 'img', 'aria-label': `${x.code}: ${['A', 'B', 'C', 'D', 'F'].map((l, i) => `${x.letters[i]} ${l}`).join(', ')}` });
        ['A', 'B', 'C', 'D', 'F'].forEach((l, i) => {
          if (!x.letters[i]) return;
          const seg = h('span', { class: `lt ${l}`, title: `${x.letters[i]} ${l}` }, x.letters[i] >= 2 ? l : '');
          seg.style.flexGrow = String(x.letters[i]);
          strip.append(seg);
        });
        ul.append(h('li', {}, h('span', { class: 'avg-head' }, h('span', { class: 'cls' }, x.code), h('b', { class: x.avg !== null && x.avg < 70 ? 'low' : '' }, x.avg === null ? '–' : `${x.avg}%`)), strip));
      }
      return fill(null, true, 'grades', ul, h('p', { class: 'small' }, "Canvas's current grades. Letters use RJ's scale."));
    }
    if (id === 'missing' && data.missing) {
      const list = data.missing.filter((x) => x[1] > 0);
      if (!list.length) return empty();
      const max = Math.max(...list.map((x) => x[1]));
      const ul = h('ul', { class: 'hbars' });
      for (const [code, n, st] of list.sort((a, b) => b[1] - a[1])) {
        const bar = h('span', { class: 'hbar' });
        bar.style.width = `${Math.max(4, Math.round((n / max) * 100))}%`;
        ul.append(h('li', {}, h('span', { class: 'cls' }, code), h('span', { class: 'track' }, bar), h('span', { class: 'num' }, String(n))), h('li', { class: 'small sub' }, `${plural(st, 'student')}`));
      }
      return fill(list.reduce((t, x) => t + x[1], 0), true, 'students', ul, h('p', { class: 'small' }, 'Missing assignments this grading period.'));
    }
    if (id === 'unposted' && data.unposted) {
      const list = data.unposted;
      if (!list.length) return empty();
      const ul = h('ul');
      for (const x of list.slice(0, 4))
        ul.append(h('li', {}, h('a', { href: canvasLink('/courses/:c/gradebook', { c: x.cid }), translate: 'no' }, x.name), h('span', { class: 'small' }, `${x.code} · ${plural(x.n, 'grade')} hidden`)));
      if (list.length > 4) ul.append(h('li', { class: 'small' }, `and ${list.length - 4} more`));
      return fill(list.length, false, 'grades', ul, h('a', { class: 'small', href: canvasLink(PD_PAGES.notPosted, {}), target: '_blank', rel: 'noopener' }, 'How to post grades (PD)'));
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

  /* 1.10: the widgets showing right now (one with nothing to show hides). */
  private visible(): WidgetId[] {
    return widgetOrder(this.opts.settings.widgetOrder).filter((id) => {
      const b = this.boxes.get(id);
      return !!b && !b.hidden;
    });
  }

  /* 1.10: put the boxes in the teacher's order, add the arrange bars, pack. */
  private layout(): void {
    const row = this.row;
    if (!row) return;
    const order = widgetOrder(this.opts.settings.widgetOrder);
    for (const id of order) {
      const b = this.boxes.get(id);
      if (b) row.append(b);
    }
    row.classList.toggle('arranging', this.arranging);
    const vis = this.visible();
    const wide = wideSet(this.opts.settings.widgetWide);
    this.boxes.forEach((b, id) => {
      b.querySelector(':scope > .arr')?.remove();
      b.draggable = this.arranging && !b.hidden;
      if (this.arranging && !b.hidden) b.prepend(this.arrangeBar(id, vis, wide.includes(id)));
    });
    this.drawTools(vis.length > 0);
    this.pack();
  }

  /* Each widget spans as many short rows as it is tall; wide ones take two
     columns when there's room. Also numbers the showing ones for the color band. */
  private pack(): void {
    const row = this.row;
    if (!row) return;
    const cols = columnCount(getComputedStyle(row).gridTemplateColumns);
    const wide = wideSet(this.opts.settings.widgetWide);
    let band = 0;
    for (const id of this.visible()) {
      const b = this.boxes.get(id)!;
      b.setAttribute('data-band', String(band++ % 4));
      b.style.gridColumn = cols >= 2 && wide.includes(id) ? 'span 2' : '';
      b.style.gridRowEnd = `span ${rowSpan(b.getBoundingClientRect().height)}`;
    }
  }

  /* Widgets fill in as their data loads, and the row changes width with the
     window: pack again whenever any of them changes size. */
  private watchSizes(): void {
    this.ro?.disconnect();
    if (typeof ResizeObserver === 'undefined' || !this.row) return;
    this.ro = new ResizeObserver(() => this.pack());
    this.ro.observe(this.row);
    this.boxes.forEach((b) => this.ro!.observe(b));
  }

  private drawTools(any: boolean): void {
    const tools = this.tools;
    if (!tools) return;
    while (tools.firstChild) tools.removeChild(tools.firstChild);
    tools.hidden = !any;
    if (!any) return;
    if (!this.arranging) {
      const open = h('button', { class: 'arrange', type: 'button' }, 'Arrange widgets');
      open.addEventListener('click', () => this.setArranging(true));
      tools.append(open);
      return;
    }
    const reset = h('button', { type: 'button' }, 'Reset');
    reset.addEventListener('click', () => void this.save({ widgetOrder: WIDGETS.map((w) => w.id), widgetWide: [] }));
    const done = h('button', { type: 'button' }, 'Done');
    done.addEventListener('click', () => this.setArranging(false));
    tools.append(h('p', {}, 'Drag a widget to a new spot, or use its arrows. Wide makes a widget two columns.'), reset, done);
  }

  private setArranging(on: boolean): void {
    this.arranging = on;
    if (on) document.addEventListener('keydown', this.onKey);
    else document.removeEventListener('keydown', this.onKey);
    this.layout();
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') this.setArranging(false);
  };

  private arrangeBar(id: WidgetId, vis: WidgetId[], isWide: boolean): HTMLElement {
    const name = WIDGETS.find((w) => w.id === id)!.label;
    const i = vis.indexOf(id);
    const btn = (text: string, label: string, disabled: boolean, run: () => void) => {
      const b = h('button', { type: 'button', title: label, 'aria-label': label, disabled }, text);
      b.addEventListener('click', run);
      return b;
    };
    const order = () => widgetOrder(this.opts.settings.widgetOrder);
    const wideB = h('button', { type: 'button', title: 'Wide takes two columns', 'aria-pressed': isWide ? 'true' : 'false' }, 'Wide');
    wideB.addEventListener('click', () => void this.save({ widgetWide: toggleWide(wideSet(this.opts.settings.widgetWide), id) }));
    const bar = h(
      'div',
      { class: 'arr', title: 'Drag to move' },
      h('span', { 'aria-hidden': 'true' }, '⠿'),
      h('b', {}, name),
      btn('◀', `Move ${name} earlier`, i <= 0, () => void this.save({ widgetOrder: moveWidget(order(), id, -1, vis) })),
      btn('▶', `Move ${name} later`, i >= vis.length - 1, () => void this.save({ widgetOrder: moveWidget(order(), id, 1, vis) })),
      wideB
    );
    return bar;
  }

  /* Drag and drop between widgets while arranging. Set once per box. */
  private wireDrag(box: HTMLElement, id: WidgetId): void {
    box.addEventListener('dragstart', (e) => {
      if (!this.arranging) return e.preventDefault();
      this.dragging = id;
      e.dataTransfer?.setData('text/plain', id);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    box.addEventListener('dragover', (e) => {
      if (!this.arranging || !this.dragging || this.dragging === id) return;
      e.preventDefault();
      box.classList.add('drop');
    });
    box.addEventListener('dragleave', () => box.classList.remove('drop'));
    box.addEventListener('drop', (e) => {
      box.classList.remove('drop');
      if (!this.arranging || !this.dragging) return;
      e.preventDefault();
      const from = this.dragging;
      this.dragging = null;
      void this.save({ widgetOrder: dropOn(widgetOrder(this.opts.settings.widgetOrder), from, id) });
    });
    box.addEventListener('dragend', () => {
      this.dragging = null;
      this.boxes.forEach((b) => b.classList.remove('drop'));
    });
  }

  /* Save the new order or Wide list. The row changes at once; the settings
     change that comes back only moves the boxes (layoutOnly). */
  private async save(patch: Partial<Pick<Settings, 'widgetOrder' | 'widgetWide'>>): Promise<void> {
    this.opts.settings = { ...this.opts.settings, ...patch };
    this.layout();
    try {
      await saveSettings(this.opts.settings);
    } catch {
      /* storage blocked: the change lasts until the page reloads */
    }
  }

  /* One bar per question. Red under 40% (look at the question first), amber
     40-69% (reteach), blue 70% and up. */
  private drawQuiz(fill: (n: number | null, calm: boolean, tab: Tab | null, ...body: Array<HTMLElement | null>) => void, q: NonNullable<WidgetData['quiz']>): void {
    const pd = (path: string, label: string) => h('a', { class: 'small', href: canvasLink(path, {}), target: '_blank', rel: 'noopener' }, label);
    const pdLinks = h('p', { class: 'links' }, pd(PD_PAGES.quizData, 'Reading quiz data (PD)'), pd(PD_PAGES.fixQuestion, 'Fix or drop a question (PD)'));
    if (!q.name) return fill(null, true, 'grades', h('p', { class: 'quiet' }, 'No quiz or test graded in the last 14 days yet (at least 3 scores needed).'), pdLinks);
    const title = h('p', { class: 'qtitle' }, h('a', { href: canvasLink('/courses/:c/assignments/:a', { c: q.cid, a: q.aid }), translate: 'no' }, q.name), h('span', { class: 'small' }, `${q.code} · average ${q.avg}% · ${q.graded} graded`));
    if (!q.qs.length) {
      const how = q.nq
        ? h('p', { class: 'small' }, "It's a New Quiz: its question data is in the quiz. ", h('a', { href: canvasLink('/courses/:c/assignments/:a', { c: q.cid, a: q.aid }) }, 'Open it, then Reports'))
        : h('p', { class: 'small' }, 'No Canvas quiz in the last 14 days, so there are no question numbers to show.');
      return fill(null, true, 'grades', title, how, pdLinks);
    }
    const band = (c: number) => (c < 40 ? 'look' : c < 70 ? 'reteach' : 'ok');
    const bars = h('div', { class: 'qbars', role: 'img', 'aria-label': `Share of students who got each question right: ${q.qs.map(([p, c]) => `question ${p} ${c}%`).join(', ')}` });
    for (const [p, c, t] of q.qs) {
      const b = h('span', { class: `qbar ${band(c)}`, title: `Q${p}: ${c}% correct${t ? ` · ${t}` : ''}` });
      b.style.height = `${Math.max(3, c)}%`;
      bars.append(b);
    }
    const look = q.qs.filter(([, c]) => c < 40);
    const reteach = q.qs.filter(([, c]) => c >= 40 && c < 70);
    const list = (rows: Array<[number, number, string]>) => rows.slice(0, 4).map(([p, c]) => `Q${p} (${c}%)`).join(', ') + (rows.length > 4 ? `, +${rows.length - 4}` : '');
    const ul = h('ul', { class: 'qnext' });
    if (look.length) ul.append(h('li', {}, h('span', { class: 'key look' }), h('b', {}, 'Look again: '), list(look), h('span', { class: 'small' }, 'Check the key and wording, and whether it was taught. Then reteach, regrade or drop it.')));
    if (reteach.length) ul.append(h('li', {}, h('span', { class: 'key reteach' }), h('b', {}, 'Reteach: '), list(reteach)));
    if (!look.length && !reteach.length) ul.append(h('li', {}, h('span', { class: 'key ok' }), 'Every question 70% or better.'));
    const stats = q.qid ? h('a', { class: 'small', href: canvasLink('/courses/:c/quizzes/:q/statistics', { c: q.cid, q: q.qid }) }, 'Quiz statistics') : null;
    if (stats) pdLinks.prepend(stats);
    return fill(look.length + reteach.length || null, true, 'grades', title, bars, h('div', { class: 'axis', 'aria-hidden': 'true' }, h('span', {}, `Q${q.qs[0][0]}`), h('span', {}, '% who got it right'), h('span', {}, `Q${q.qs[q.qs.length - 1][0]}`)), ul, pdLinks);
  }
}

/* What the widgets show. Counts, titles and dates only, never student names,
   so it can be kept in this tab's sessionStorage for 5 minutes like the card. */
interface WidgetData {
  quiz?: {
    cid: string; aid: string; qid: string | null; nq: boolean; name: string; code: string;
    avg: number; graded: number; qs: Array<[number, number, string]>; // [question, % correct, text]
  } | null;
  forecast?: Array<[number, number]> | null;
  averages?: Array<{ code: string; avg: number | null; n: number; letters: number[] }> | null;
  missing?: Array<[string, number, number]> | null; // [class, missing assignments, students]
  unposted?: Array<{ cid: string; code: string; name: string; n: number }> | null;
}

const CACHE_PREFIX = 'rjtt-w-v3:';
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

/* 1.10: true when the only settings that changed are the widget order and Wide. */
export function layoutOnly(a: Settings, b: Settings): boolean {
  const strip = (x: Settings) => JSON.stringify({ ...x, widgetOrder: null, widgetWide: null });
  return strip(a) === strip(b);
}
