/*
  1.5: counts on each class card on the Dashboard (Card View).

  For each of this semester's classes, under the card:
  - "12 to grade": submissions waiting. Click: the panel's To grade view for
    that class.
  - "3 students 3+ missing": students at or over the Settings threshold this
    grading period. Click: the Students view for that class (names stay
    hidden there until Show names, as always).
  - Due next: the next 2 published, graded assignments, linking to each.

  Counts only, never student names: the Dashboard is often on a projector.
  Read-only, and it uses the same in-memory Loader as the sidebar card and
  the panel, so nothing is downloaded twice. Text only, in a shadow root, so
  Canvas's styles can't reach it and it can't restyle Canvas.
  Setting: "Counts on each class card" (cardCounts), on by default.
  1.9.1: "Show the class average on each class card" (cardAverage) turns off
  the class average and the under-60% count, for teachers sharing a screen.

  Canvas load: like the sidebar card, the counts are kept in this tab's
  sessionStorage for 5 minutes (counts, assignment ids, titles and dates
  only), so going back to the Dashboard doesn't ask Canvas again. Nothing is
  kept while acting as another user (ownedKey).
*/
import { watchLang } from '../lib/i18n';
import { canvasLink } from '../lib/canvasApi';
import { ownedKey } from '../lib/acting';
import { Settings } from '../lib/settings';
import { TeacherCourse } from '../lib/types';
import { Loader } from '../data/loader';
import { countByCourse, dayLabel, dueNext, DueItem } from '../data/dueNext';
import { h, plural } from './dom';
import type { Tab } from './panel';

declare const SHADOW_MODE: 'open' | 'closed';

const HOST_ATTR = 'data-rjtt-cc';
const DUE_SHOWN = 2;
const CACHE_PREFIX = 'rjtt-cc-v1:';
const CACHE_TTL_MS = 5 * 60 * 1000;

type Soon = { aid: string; name: string; turnedIn: number; total: number; due: number };
type Cached = Array<[string, { grade?: number; students?: number; due?: Array<[string, string, number]>; avg?: number | null; failing?: number; soon?: Soon[] }]>;

function cacheKey(s: Settings): string {
  return [s.allClasses ? 'all' : 'sem', s.excludedCourses.slice().sort().join(','), s.missingThreshold, s.lookAhead].join('|');
}

function readCache(s: Settings): Map<string, CourseCounts> | null {
  const k = ownedKey(CACHE_PREFIX + cacheKey(s));
  if (!k) return null;
  try {
    const v = JSON.parse(window.sessionStorage.getItem(k) || 'null') as { t?: unknown; d?: unknown } | null;
    if (!v || typeof v.t !== 'number' || Date.now() - v.t > CACHE_TTL_MS || !Array.isArray(v.d)) return null;
    const out = new Map<string, CourseCounts>();
    for (const [id, c] of v.d as Cached) {
      if (!/^\d{1,20}$/.test(String(id))) continue;
      out.set(String(id), {
        grade: typeof c.grade === 'number' ? c.grade : undefined,
        students: typeof c.students === 'number' ? c.students : undefined,
        due: Array.isArray(c.due) ? c.due.map(([a, n, t]) => ({ assignmentId: String(a), name: String(n), due: new Date(Number(t)) })) : undefined,
        avg: typeof c.avg === 'number' ? c.avg : c.avg === null ? null : undefined,
        failing: typeof c.failing === 'number' ? c.failing : undefined,
        soon: Array.isArray(c.soon) ? c.soon.map((x) => ({ ...x, aid: String(x.aid), name: String(x.name), due: Number(x.due) })) : undefined,
      });
    }
    return out;
  } catch {
    return null;
  }
}

function writeCache(s: Settings, data: Map<string, CourseCounts>): void {
  const k = ownedKey(CACHE_PREFIX + cacheKey(s));
  if (!k) return;
  const d: Cached = [...data].map(([id, c]) => [
    id,
    { grade: c.grade, students: c.students, due: c.due?.map((x) => [x.assignmentId, x.name, x.due.getTime()] as [string, string, number]), avg: c.avg, failing: c.failing, soon: c.soon },
  ]);
  try {
    window.sessionStorage.setItem(k, JSON.stringify({ t: Date.now(), d }));
  } catch {
    /* storage full or blocked: just load again next time */
  }
}

export function clearCountsCache(): void {
  try {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i);
      if (k && k.includes(CACHE_PREFIX)) window.sessionStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
}

export const CC_CSS = `
:host { display: block; }
* { box-sizing: border-box; }
.box { margin: 0 10px 10px; padding-top: 8px; border-top: 1px solid #e2e8f0;
  font: 13px/1.35 "Lato Extended", Lato, "Helvetica Neue", Helvetica, Arial, sans-serif; color: #273540; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 6px; }
.chip { display: inline-block; padding: 2px 9px; border-radius: 999px; border: 0; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
.chip.grade { background: #fde8e8; color: #9b0d26; }
.chip.students { background: #fff4e0; color: #7a4a00; }
.chip.none { background: #eef6ee; color: #1f5f2a; cursor: default; }
.chip:not(.none):hover { text-decoration: underline; }
.chip:focus-visible, a:focus-visible { outline: 3px solid #2563eb; outline-offset: 2px; }
.head { margin: 0 0 3px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: #4b5563; }
ul { list-style: none; margin: 0; padding: 0; }
li { display: flex; gap: 8px; align-items: baseline; padding: 1px 0; }
.when { flex: 0 0 60px; font-weight: 700; }
.when.today { color: #9b0d26; }
a { color: #1d4ed8; text-decoration: none; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
a:hover { text-decoration: underline; }
.quiet { color: #4b5563; }
.stat { margin: 0 0 4px; color: #273540; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.warn { color: #9b0d26; font-weight: 700; }
.in { flex: none; margin-left: auto; padding-left: 6px; color: #4b5563; font-size: 12px; font-weight: 700; white-space: nowrap; }
`;

/* The class id on a Dashboard card, from its own link to the class. */
export function cardCourseId(card: Element): string | null {
  const link = card.querySelector<HTMLAnchorElement>('a.ic-DashboardCard__link');
  const m = link?.pathname.match(/^\/courses\/(\d{1,20})\/?$/);
  return m ? m[1] : null;
}

export interface CourseCounts {
  grade?: number;
  students?: number;
  due?: DueItem[];
  /* 1.5 class data: average and how many under 60% (aggregates only) */
  avg?: number | null;
  failing?: number;
  /* work due in the next 2 days: how many turned it in */
  soon?: Soon[];
}

export interface DashCardsOptions {
  loader: Loader;
  settings: Settings;
  onOpen: (tab: Tab, courseId: string) => void;
  now?: () => Date;
}

export class DashCards {
  private data = new Map<string, CourseCounts>();
  private shown = new Set<string>();
  private token = 0;
  private off = false;
  private observer: MutationObserver | null = null;
  private queued = false;
  private now: () => Date;

  constructor(private opts: DashCardsOptions) {
    this.now = opts.now ?? (() => new Date());
  }

  start(): void {
    // Canvas draws the cards after the page loads, and redraws them when the
    // teacher switches views or reorders cards: draw again whenever it does.
    this.observer = new MutationObserver(() => {
      if (this.queued) return;
      this.queued = true;
      window.requestAnimationFrame(() => {
        this.queued = false;
        this.drawAll();
      });
    });
    this.observer.observe(document.body, { childList: true, subtree: true });
    void this.load();
  }

  setOff(off: boolean): void {
    this.off = off;
    if (off) this.removeAll();
    else this.drawAll();
  }

  updateSettings(s: Settings): void {
    const prev = this.opts.settings;
    this.opts.settings = s;
    if (!s.cardCounts) return this.removeAll();
    const reload =
      !prev.cardCounts ||
      prev.missingThreshold !== s.missingThreshold ||
      prev.allClasses !== s.allClasses ||
      prev.lookAhead !== s.lookAhead ||
      prev.excludedCourses.join(',') !== s.excludedCourses.join(',');
    if (reload) void this.load();
    else if (prev.cardAverage !== s.cardAverage) this.drawAll();
  }

  /* After Refresh in the panel. */
  refresh(): void {
    clearCountsCache();
    void this.load();
  }

  private live(token: number): boolean {
    return token === this.token && this.opts.settings.cardCounts;
  }

  async load(): Promise<void> {
    const token = ++this.token;
    if (!this.opts.settings.cardCounts) return;
    const s = this.opts.settings;
    const L = this.opts.loader;
    const cached = readCache(s);
    if (cached) {
      this.removeAll();
      this.data = cached;
      this.shown = new Set(cached.keys());
      this.drawAll();
      return;
    }
    let courses: TeacherCourse[];
    try {
      courses = await L.courses(s.excludedCourses, s.allClasses);
    } catch {
      return;
    }
    if (!this.live(token)) return;
    this.data.clear();
    this.shown = new Set(courses.map((c) => c.id));
    this.removeAll(); // classes turned off in Settings lose their counts
    for (const c of courses) this.entry(c.id); // every shown class is in the cache

    // Cheapest first, Students (the heaviest) last; each part shows as soon as it's in.
    const now = this.now();
    await Promise.all(
      courses.map((c) =>
        L.assignments(c.id)
          .then((a) => (this.entry(c.id).due = dueNext(a, now, DUE_SHOWN, s.lookAhead)))
          .catch(() => undefined)
      )
    );
    if (!this.live(token)) return;
    this.drawAll();
    try {
      const r = await L.toGrade(courses);
      if (!this.live(token)) return;
      const byCourse = countByCourse(r.value, (row) => row.count);
      for (const c of courses) if (!r.failed.includes(c)) this.entry(c.id).grade = byCourse.get(c.id) ?? 0;
      this.drawAll();
    } catch {
      /* leave the chip off */
    }
    try {
      const r = await L.students(courses, s.missingThreshold);
      if (!this.live(token)) return;
      const byCourse = countByCourse(r.value);
      for (const c of courses) if (!r.failed.includes(c)) this.entry(c.id).students = byCourse.get(c.id) ?? 0;
      this.drawAll();
    } catch {
      /* leave the chip off */
    }
    try {
      const [sn, so] = await Promise.all([L.snapshots(courses), L.turnIns(courses).catch(() => null)]);
      if (!this.live(token)) return;
      for (const x of sn.value) {
        const e = this.entry(x.course.id);
        e.avg = x.whole.avg;
        e.failing = x.failing.length;
      }
      if (so) for (const c of courses) this.entry(c.id).soon = so.value.filter((t) => t.course.id === c.id).map((t) => ({ aid: t.assignmentId, name: t.name, turnedIn: t.turnedIn, total: t.total, due: t.dueAt.getTime() }));
      this.drawAll();
      writeCache(s, this.data);
    } catch {
      /* leave the chip off */
    }
  }

  private entry(id: string): CourseCounts {
    let e = this.data.get(id);
    if (!e) {
      e = {};
      this.data.set(id, e);
    }
    return e;
  }

  private removeAll(): void {
    document.querySelectorAll(`[${HOST_ATTR}]`).forEach((el) => el.remove());
  }

  private drawAll(): void {
    if (this.off || !this.opts.settings.cardCounts) return;
    document.querySelectorAll<HTMLElement>('.ic-DashboardCard').forEach((card) => {
      const id = cardCourseId(card);
      if (!id || !this.shown.has(id)) return;
      const d = this.data.get(id);
      if (!d) return;
      const host = this.hostFor(card, id);
      const key = JSON.stringify([d.grade, d.students, d.due?.map((x) => [x.assignmentId, x.due.getTime()]), d.avg, d.failing, d.soon, this.opts.settings.missingThreshold, this.opts.settings.cardAverage]);
      if (host.getAttribute('data-k') === key) return; // nothing new: leave it (keeps keyboard focus)
      host.setAttribute('data-k', key);
      this.draw(host, id, d);
    });
  }

  private roots = new WeakMap<HTMLElement, ShadowRoot>();

  private hostFor(card: HTMLElement, id: string): HTMLElement {
    let host = card.querySelector<HTMLElement>(`:scope > [${HOST_ATTR}]`);
    if (host && host.getAttribute(HOST_ATTR) !== id) {
      host.remove();
      host = null;
    }
    if (!host) {
      host = document.createElement('div');
      host.setAttribute(HOST_ATTR, id);
      const root = host.attachShadow({ mode: SHADOW_MODE });
      watchLang(root);
      this.roots.set(host, root);
      card.appendChild(host);
    }
    return host;
  }

  private draw(host: HTMLElement, id: string, d: CourseCounts): void {
    const root = this.roots.get(host);
    if (!root) return;
    while (root.firstChild) root.removeChild(root.firstChild);
    const style = document.createElement('style');
    style.textContent = CC_CSS;
    const box = h('div', { class: 'box' });

    const chips = h('div', { class: 'chips' });
    const t = this.opts.settings.missingThreshold;
    if (d.grade) chips.append(this.chip('grade', id, `${d.grade > 99 ? '99+' : d.grade} to grade`, `${plural(d.grade, 'submission')} to grade in this class. Opens To grade.`));
    if (d.students)
      chips.append(
        this.chip('students', id, `${plural(d.students, 'student')} ${t}+ missing`, `${plural(d.students, 'student')} with ${t} or more missing assignments. Opens Students.`)
      );
    if (d.grade === 0 && d.students === 0) chips.append(h('span', { class: 'chip none' }, 'All caught up'));
    if (chips.childNodes.length) box.append(chips);
    if (this.opts.settings.cardAverage && typeof d.avg === 'number') box.append(h('p', { class: 'stat' }, `Class average ${d.avg}%`, d.failing ? h('span', { class: 'warn' }, ` · ${d.failing} under 60%`) : null));

    if (d.due) {
      box.append(h('p', { class: 'head' }, 'Due next'));
      if (!d.due.length) box.append(h('p', { class: 'quiet' }, `Nothing due in the next ${this.opts.settings.lookAhead} days`));
      else {
        const now = this.now();
        const ul = h('ul');
        for (const item of d.due) {
          const label = dayLabel(item.due, now);
          ul.append(
            h(
              'li',
              {},
              h('span', { class: label === 'Today' ? 'when today' : 'when' }, label),
              h('a', { href: canvasLink('/courses/:c/assignments/:a', { c: id, a: item.assignmentId }), title: item.name, translate: 'no' }, item.name),
              this.turnedIn(d, item.assignmentId)
            )
          );
        }
        box.append(ul);
      }
    }
    root.append(style, box);
  }

  /* "12/25 in" next to work due in the next 2 days (online work only). */
  private turnedIn(d: CourseCounts, aid: string): HTMLElement | null {
    const t = d.soon?.find((x) => x.aid === aid);
    return t ? h('span', { class: 'in', title: `${t.turnedIn} of ${t.total} students have turned it in` }, `${t.turnedIn}/${t.total} in`) : null;
  }

  private chip(tab: Tab, id: string, text: string, label: string): HTMLElement {
    const b = h('button', { class: `chip ${tab}`, type: 'button', 'aria-label': label }, text);
    b.addEventListener('click', (e) => {
      // the card itself is a link to the class: don't follow it
      e.preventDefault();
      e.stopPropagation();
      this.opts.onOpen(tab, id);
    });
    return b;
  }
}
