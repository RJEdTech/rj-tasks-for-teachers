/*
  The My Classes button and panel. Everything lives in a closed shadow root:
  Canvas's page scripts and styles can't reach inside it, and it can't
  restyle Canvas.
*/
import { watchLang } from '../lib/i18n';
import { isActingAs } from '../lib/acting';
import { PD_COURSE_PATH, PRODUCT_NAME } from '../lib/constants';
import { canvasLink } from '../lib/canvasApi';
import { TeacherCourse } from '../lib/types';
import { Loader } from '../data/loader';
import { Issue } from '../data/checkup';
import { studentsAsText, StudentRow } from '../data/students';
import { Section, Settings, loadIgnored, saveKnownCourses, saveSettings, setIgnored } from '../lib/settings';
import { formatDayTime } from '../lib/dates';
import { CSS } from './styles';
import { append, clear, h, plural } from './dom';
import { checkupView, failedNote, forecastView, gradingView, studentsView, weekView } from './views';
import { GRADES_CSS, gradesView } from './gradesView';

/* 'closed' in the shipped build; the test build uses 'open' so Playwright can see inside. */
declare const SHADOW_MODE: 'open' | 'closed';

export type Tab = Section;
export const TAB_LABELS: Record<Tab, string> = {
  grade: 'To grade',
  checkup: 'Check-up',
  students: 'Students',
  grades: 'Grades',
  week: 'Week',
};

export interface PanelOptions {
  settings: Settings;
  currentCourseId: string | null;
  showButton: boolean;
  openSettings: () => void;
  now?: () => Date;
  /* shared with the sidebar card so nothing downloads twice */
  loader?: Loader;
  /* where focus goes when the panel closes and the button isn't showing */
  onClosed?: () => void;
  /* after Refresh, or an Ignore in Check-up: the sidebar card reloads */
  onDataChanged?: () => void;
}

export class Panel {
  readonly host: HTMLElement;
  private root: ShadowRoot;
  private wrap: HTMLElement;
  private launcher: HTMLButtonElement;
  private badge: HTMLElement;
  private panel: HTMLElement | null = null;
  private body!: HTMLElement;
  private status!: HTMLElement;
  private foot!: HTMLElement;
  private tabButtons = new Map<Tab, HTMLButtonElement>();
  private tabBar!: HTMLElement;
  private counts = new Map<Tab, number>();
  private scope: string = 'all';
  private tab: Tab = 'grade';
  private namesShown = false;
  private loader: Loader;
  private courses: TeacherCourse[] = [];
  private lastStudents: StudentRow[] = [];
  private renderToken = 0;
  private now: () => Date;
  /* the all-classes To grade total, whenever the panel works it out */
  onGradeTotal: ((n: number) => void) | null = null;

  constructor(private opts: PanelOptions) {
    this.now = opts.now ?? (() => new Date());
    this.loader = opts.loader ?? new Loader(this.now);
    this.host = document.createElement('div');
    this.host.setAttribute('data-rjtt', '');
    this.root = this.host.attachShadow({ mode: SHADOW_MODE });
    watchLang(this.root);
    this.applyStyles();
    this.wrap = h('div', { class: 'wrap' });
    this.root.appendChild(this.wrap);

    this.badge = h('span', { class: 'badge', hidden: true });
    this.launcher = h(
      'button',
      { class: 'launcher', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false' },
      'My Classes',
      this.badge
    ) as HTMLButtonElement;
    this.launcher.hidden = !opts.showButton;
    if (isActingAs()) this.launcher.style.bottom = '76px'; // stay above "Stop Acting as User"
    this.launcher.addEventListener('click', () => this.toggle());
    this.wrap.appendChild(this.launcher);

    // Escape closes the panel when focus is in it (or nowhere in particular),
    // and is left alone for Canvas's own dialogs.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !this.isOpen()) return;
      const inPanel = e.composedPath().includes(this.host);
      const idle = document.activeElement === document.body || document.activeElement === null;
      if (!inPanel && !idle) return;
      e.stopPropagation();
      this.close();
    }, true);
  }

  private applyStyles(): void {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS + GRADES_CSS);
      this.root.adoptedStyleSheets = [sheet];
    } catch {
      const style = document.createElement('style');
      style.textContent = CSS + GRADES_CSS;
      this.root.appendChild(style);
    }
  }

  setBadge(n: number | null): void {
    if (n && n > 0) {
      this.badge.textContent = n > 99 ? '99+' : String(n);
      this.badge.hidden = false;
      this.launcher.setAttribute('aria-label', `My Classes, ${plural(n, 'submission')} to grade`);
    } else {
      this.badge.hidden = true;
      this.launcher.setAttribute('aria-label', 'My Classes');
    }
  }

  /* The floating button: shown only where there's no sidebar card in view. */
  setLauncherVisible(v: boolean): void {
    this.opts.showButton = v;
    if (!this.isOpen()) this.launcher.hidden = !v;
  }

  updateSettings(s: Settings): void {
    const prev = this.opts.settings;
    this.opts.settings = s;
    if (!s.hideNames) this.namesShown = true;
    if (!this.isOpen()) return;
    if (this.tabBar && prev.sectionOrder.join(',') !== s.sectionOrder.join(',')) this.buildTabs();
    const classesChanged =
      prev.excludedCourses.join(',') !== s.excludedCourses.join(',') || prev.allClasses !== s.allClasses;
    if (classesChanged) void this.loadCourses(); // course list is filtered, data stays cached
    else if (
      prev.missingThreshold !== s.missingThreshold ||
      prev.hideNames !== s.hideNames ||
      prev.checksOff.join(',') !== s.checksOff.join(',') ||
      prev.showDayColor !== s.showDayColor ||
      prev.lookAhead !== s.lookAhead ||
      prev.linksWholeCourse !== s.linksWholeCourse
    )
      void this.renderTab();
  }

  isOpen(): boolean {
    return !!this.panel && !this.panel.hidden;
  }

  toggle(): void {
    if (this.isOpen()) this.close();
    else void this.openPanel();
  }

  close(): void {
    if (!this.panel) return;
    this.panel.hidden = true;
    this.launcher.hidden = !this.opts.showButton;
    this.launcher.setAttribute('aria-expanded', 'false');
    this.namesShown = !this.opts.settings.hideNames; // re-hide names every time it closes
    if (!this.launcher.hidden) this.launcher.focus();
    else this.opts.onClosed?.();
  }

  /* Open at a given view, e.g. from a sidebar card section. scope is 'all'
     or a course id; omitted keeps the current choice. */
  async openAt(tab: Tab, scope?: string): Promise<void> {
    if (!this.panel) this.build();
    if (scope) this.scope = scope;
    this.select(tab, false);
    await this.openPanel();
  }

  async openPanel(): Promise<void> {
    if (!this.panel) this.build();
    this.panel!.hidden = false;
    this.launcher.hidden = true;
    this.launcher.setAttribute('aria-expanded', 'true');
    this.namesShown = this.namesShown || !this.opts.settings.hideNames;
    (this.panel!.querySelector('h2') as HTMLElement).focus();
    await this.loadCourses();
  }

  private build(): void {
    const close = h('button', { class: 'close', type: 'button', 'aria-label': 'Close' }, '✕');
    close.addEventListener('click', () => this.close());
    const gear = h('button', { class: 'gearbtn', type: 'button', title: 'Settings', 'aria-label': 'RJ Tasks for Teachers settings' }, '⚙');
    gear.addEventListener('click', () => this.opts.openSettings());

    const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Views' });
    this.tabBar = tabs;
    this.buildTabs();

    this.status = h('span', { role: 'status', 'aria-live': 'polite' });
    const refresh = h('button', { class: 'linkbtn', type: 'button' }, 'Refresh');
    refresh.addEventListener('click', () => {
      this.loader.reset();
      void this.loadCourses();
      this.opts.onDataChanged?.();
    });
    const settings = h('button', { class: 'linkbtn', type: 'button' }, 'Settings');
    settings.addEventListener('click', () => this.opts.openSettings());
    const pd = h('a', { class: 'linkbtn', href: canvasLink(PD_COURSE_PATH, {}), target: '_blank', rel: 'noopener', title: 'Regis Jesuit Professional Development in Canvas' }, 'Questions?');
    this.foot = h('div', { class: 'foot' }, this.status, h('span', { class: 'spacer' }), pd, refresh, settings);

    this.body = h('div', { class: 'body', id: 'rjtt-body', role: 'tabpanel', tabindex: '-1' });

    this.panel = h(
      'section',
      { class: 'panel', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'rjtt-title' },
      h(
        'div',
        { class: 'mast' },
        h('div', { class: 'mark', 'aria-hidden': 'true' }, 'RJ'),
        h('div', {}, h('h2', { id: 'rjtt-title', tabindex: '-1' }, PRODUCT_NAME), h('p', { class: 'tag' }, 'Grading · Check-up · Students · Grades · Week')),
        gear,
        close
      ),
      h('div', { class: 'scope' }, h('label', { for: 'rjtt-scope' }, 'Show'), h('select', { id: 'rjtt-scope' })),
      tabs,
      this.body,
      this.foot
    );
    this.panel.hidden = true;
    const sel = this.panel.querySelector('select') as HTMLSelectElement;
    sel.addEventListener('change', () => {
      this.scope = sel.value;
      this.renderTab();
    });
    this.wrap.appendChild(this.panel);
    this.select(this.tab, false);
  }

  /* Tabs follow the order chosen in Settings. */
  private buildTabs(): void {
    const order = this.opts.settings.sectionOrder;
    clear(this.tabBar);
    this.tabButtons.clear();
    for (const id of order) {
      const b = h('button', { class: 'tab', type: 'button', role: 'tab', id: `rjtt-tab-${id}`, 'aria-selected': String(id === this.tab), 'aria-controls': 'rjtt-body', 'data-tab': id }, TAB_LABELS[id]) as HTMLButtonElement;
      b.tabIndex = id === this.tab ? 0 : -1;
      b.addEventListener('click', () => this.select(id));
      b.addEventListener('keydown', (e) => {
        const tabs = this.opts.settings.sectionOrder;
        const i = tabs.indexOf(id);
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
          this.select(next);
          this.tabButtons.get(next)!.focus();
          e.preventDefault();
        }
      });
      this.tabButtons.set(id, b);
      this.tabBar.append(b);
      const n = this.counts.get(id);
      if (n !== undefined) this.setCount(id, n);
    }
  }

  private select(tab: Tab, render = true): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) {
      b.setAttribute('aria-selected', String(id === tab));
      b.tabIndex = id === tab ? 0 : -1;
    }
    this.body.setAttribute('aria-labelledby', `rjtt-tab-${tab}`);
    if (render) this.renderTab();
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  private async loadCourses(): Promise<void> {
    clear(this.body);
    this.body.append(h('p', { class: 'empty' }, 'Loading your classes…'));
    this.setStatus('Loading…');
    try {
      const all = this.opts.settings.allClasses;
      this.courses = await this.loader.courses(this.opts.settings.excludedCourses, all);
      void this.loader
        .courses([], all)
        .then((all) => saveKnownCourses(all))
        .catch(() => undefined);
    } catch {
      clear(this.body);
      this.body.append(h('p', { class: 'empty' }, "Couldn't reach Canvas. Check that you're signed in, then click Refresh."));
      this.setStatus('');
      return;
    }
    const sel = this.panel!.querySelector('select') as HTMLSelectElement;
    clear(sel);
    sel.append(h('option', { value: 'all' }, `All my classes (${this.courses.length})`));
    for (const c of this.courses) sel.append(h('option', { value: c.id, translate: 'no' }, c.code === c.name ? c.name : `${c.code} · ${c.name}`));
    const cur = this.opts.currentCourseId;
    if (this.scope === 'all' && cur && this.courses.some((c) => c.id === cur)) this.scope = cur;
    if (this.scope !== 'all' && !this.courses.some((c) => c.id === this.scope)) this.scope = 'all';
    sel.value = this.scope;
    this.renderTab();
  }

  private inScope(): TeacherCourse[] {
    return this.scope === 'all' ? this.courses : this.courses.filter((c) => c.id === this.scope);
  }

  private async renderTab(): Promise<void> {
    if (!this.panel) return;
    const token = ++this.renderToken;
    const courses = this.inScope();
    const showCourse = this.scope === 'all';
    clear(this.body);
    if (!this.courses.length) {
      this.body.append(
        h('p', { class: 'empty' }, this.opts.settings.allClasses ? "You aren't listed as the teacher of any current Canvas classes." : "You aren't listed as the teacher of any classes this semester."),
        h('p', { class: 'note' }, 'If that seems wrong, check Settings for classes you turned off.')
      );
      this.setStatus('');
      return;
    }
    this.body.append(h('p', { class: 'empty' }, 'Loading…'));
    this.setStatus('Loading…');
    const now = this.now();
    let content: HTMLElement;
    let note: HTMLElement | null = null;
    try {
      if (this.tab === 'grade') {
        const r = await this.loader.toGrade(courses);
        content = gradingView(r.value, showCourse, now);
        note = failedNote(r.failed, r.partial);
        const total = r.value.reduce((s, x) => s + x.count, 0);
        this.setCount('grade', total);
        if (this.scope === 'all' && token === this.renderToken) this.onGradeTotal?.(total);
      } else if (this.tab === 'checkup') {
        const ignored = await loadIgnored();
        const st = this.opts.settings;
        const r = await this.loader.checkup(courses, ignored, st.checksOff, this.courses, {
          linkPages: true,
          linkDays: st.linksWholeCourse ? null : st.lookAhead,
        });
        const ids = new Set(courses.map((c) => c.id));
        const ignoredHere = [...ignored].filter((k) => ids.has(k.split(':')[0])).length;
        content = checkupView(r.value, ignoredHere, showCourse, (i) => this.ignore(i), () => this.unignore(courses), r.links);
        note = failedNote(r.failed, r.partial);
        this.setCount('checkup', r.value.filter((i) => i.severity === 'fix').length);
      } else if (this.tab === 'students') {
        const [r, ba] = await Promise.all([
          this.loader.students(courses, this.opts.settings.missingThreshold),
          this.loader.missingAssignments(courses).catch(() => null),
        ]);
        this.lastStudents = r.value;
        content = studentsView({
          byAssignment: ba ? ba.value : null,
          onCopyText: (text, status) => {
            void navigator.clipboard
              ?.writeText(text)
              .then(() => this.setStatus(status))
              .catch(() => this.setStatus("Couldn't copy the addresses."));
          },
          rows: r.value,
          courses,
          threshold: this.opts.settings.missingThreshold,
          periodKnown: r.periodKnown,
          namesShown: this.namesShown,
          showCourse,
          onShowNames: () => {
            this.namesShown = true;
            this.renderTab();
          },
          onHideNames: () => {
            this.namesShown = false;
            this.renderTab();
          },
          onCopy: () => this.copyStudents(),
          onThreshold: (n) => {
            this.opts.settings = { ...this.opts.settings, missingThreshold: n };
            void saveSettings(this.opts.settings).catch(() => undefined);
            this.renderTab();
          },
        });
        note = failedNote(r.failed, r.partial);
      } else if (this.tab === 'grades') {
        const settle = <T>(p: Promise<{ value: T; failed: TeacherCourse[] }>) => p.then((x) => x).catch(() => null);
        // 1.7: markup check only when the teacher turned it on; otherwise just
        // count graded uploads (from data already loaded) for the hint line.
        const markupOn = this.opts.settings.markupCheck;
        const [rd, sn, so, rs, mk, up] = await Promise.all([
          settle(this.loader.readiness(courses)),
          settle(this.loader.snapshots(courses)),
          settle(this.loader.turnIns(courses)),
          settle(this.loader.results(courses)),
          markupOn ? settle(this.loader.markup(courses)) : Promise.resolve(undefined),
          markupOn ? Promise.resolve(0) : this.loader.gradedUploadCount(courses).catch(() => 0),
        ]);
        content = gradesView(
          {
            blank: rd?.value.blank ?? null,
            hidden: rd?.value.hidden ?? null,
            snaps: sn?.value ?? null,
            soon: so?.value ?? null,
            results: rs?.value ?? null,
            markup: markupOn ? mk?.value ?? null : undefined,
            gradedUploads: up,
          },
          showCourse,
          now,
          this.namesShown,
          {
            onShowNames: () => {
              this.namesShown = true;
              this.renderTab();
            },
            onTurnOnMarkup: () => {
              this.opts.settings = { ...this.opts.settings, markupCheck: true };
              void saveSettings(this.opts.settings).catch(() => undefined);
              this.renderTab();
            },
          }
        );
        const failed = [...new Set([...(rd?.failed ?? []), ...(sn?.failed ?? []), ...(rs?.failed ?? [])])];
        note = failedNote(failed, false);
        this.setCount('grades', (rd?.value.blank.length ?? 0) + (rd?.value.hidden.length ?? 0));
      } else {
        const [r, f, g] = await Promise.all([
          this.loader.week(courses, this.opts.settings.lookAhead),
          this.loader.forecast(courses, Math.max(14, this.opts.settings.lookAhead)).catch(() => null),
          this.loader.toGrade(courses).catch(() => null),
        ]);
        content = h('div');
        if (f) content.append(forecastView(f.value, courses, g ? g.value.reduce((s, x) => s + x.count, 0) : null));
        content.append(weekView(r.value, showCourse, now, this.opts.settings.showDayColor));
        note = failedNote(r.failed, r.partial);
      }
    } catch {
      content = h('p', { class: 'empty' }, "Couldn't load this from Canvas. Click Refresh to try again.");
    }
    if (token !== this.renderToken) return; // a newer render started
    clear(this.body);
    append(this.body, content, note);
    this.setStatus(`Updated ${formatDayTime(now).split(', ').pop()}`);
  }

  private setCount(tab: Tab, n: number): void {
    this.counts.set(tab, n);
    const b = this.tabButtons.get(tab);
    if (!b) return;
    const label = TAB_LABELS[tab];
    clear(b);
    append(b, label, n ? h('span', { class: 'n' }, ` ${n}`) : null);
  }

  private async ignore(i: Issue): Promise<void> {
    const set = await loadIgnored();
    set.add(i.key);
    await setIgnored(set).catch(() => undefined);
    this.renderTab();
    this.opts.onDataChanged?.();
  }

  private async unignore(courses: TeacherCourse[]): Promise<void> {
    const ids = new Set(courses.map((c) => c.id));
    const set = await loadIgnored();
    for (const k of [...set]) if (ids.has(k.split(':')[0])) set.delete(k);
    await setIgnored(set).catch(() => undefined);
    this.renderTab();
    this.opts.onDataChanged?.();
  }

  private async copyStudents(): Promise<void> {
    try {
      await navigator.clipboard.writeText(studentsAsText(this.lastStudents));
      this.setStatus('List copied');
    } catch {
      this.setStatus("Couldn't copy. Select the names instead.");
    }
  }
}
