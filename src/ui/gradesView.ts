/*
  1.5: the Grades tab. Three parts, in order:
  1. Before grades are due: blank grades, graded but not posted, under 60%.
  2. Class snapshot: average and A–F spread (by section when there are
     several), work due in the next 2 days with how many turned it in, and
     students not in Canvas for 7+ days.
  3. Recent results: graded work from the last 14 days, for formative checks,
     with the hardest questions on classic quizzes.
  4. 1.7 (option, off by default): students who haven't opened your
     SpeedGrader markup on papers graded in the last 14 days.
  Student names only appear after Show names (the same switch as Students).
*/
import { canvasLink } from '../lib/canvasApi';
import { PD_PAGES } from '../lib/constants';
import { formatDay } from '../lib/dates';
import { gradesDue, gradesDueText } from '../lib/rjGrading';
import { TeacherCourse } from '../lib/types';
import { AssignmentCount, Person, Result, Snapshot, Spread, TurnIn } from '../data/gradesTab';
import { MarkupRow } from '../data/markup';
import { dayLabel } from '../data/dueNext';
import { h, plural } from './dom';

export interface GradesData {
  blank: AssignmentCount[] | null;
  hidden: AssignmentCount[] | null;
  snaps: Snapshot[] | null;
  soon: TurnIn[] | null;
  results: Result[] | null;
  /* 1.7: null = couldn't load; undefined = the option is off */
  markup?: { rows: MarkupRow[]; checked: number; capped: boolean } | null;
  /* 1.7: uploads graded in the last 14 days (for the "turn it on?" line when the option is off) */
  gradedUploads?: number;
}

export interface GradesHandlers {
  onShowNames: () => void;
  onTurnOnMarkup?: () => void;
}

const pd = (path: string, text: string) => h('a', { class: 'btn', href: canvasLink(path, {}), target: '_blank', rel: 'noopener' }, text);

function code(c: TeacherCourse, show: boolean): HTMLElement | null {
  return show ? h('span', { class: 'code', translate: 'no' }, c.code) : null;
}

/* 1.8.1: the first 12, then "Show N more" opens the rest. Before, the list
   stopped at 12 ("not posted" without saying so). */
export const MINI_FIRST = 12;
export function miniList<T>(items: T[], li: (x: T) => HTMLElement): HTMLElement {
  const box = h('div');
  const ul = h('ul', { class: 'mini' });
  for (const x of items.slice(0, MINI_FIRST)) ul.append(li(x));
  box.append(ul);
  if (items.length > MINI_FIRST) {
    const rest = h('ul', { class: 'mini' });
    for (const x of items.slice(MINI_FIRST)) rest.append(li(x));
    box.append(h('details', { class: 'more' }, h('summary', {}, `Show ${items.length - MINI_FIRST} more`), rest));
  }
  return box;
}

function people(list: Person[], namesShown: boolean, showCourse: boolean): HTMLElement {
  if (!namesShown) return h('span', {});
  const ul = h('ul', { class: 'names' });
  for (const p of list) ul.append(h('li', {}, showCourse ? `${p.course.code}: ` : '', h('span', { translate: 'no' }, p.name), h('span', { class: 'meta inline' }, ` · ${p.detail}`)));
  return ul;
}

function bar(s: Spread): HTMLElement {
  const box = h('div', { class: 'spread' });
  box.append(
    h('div', { class: 'spread-head' }, h('b', {}, s.label), h('span', { class: 'meta inline' }, s.avg === null ? 'no grades yet' : `average ${s.avg}% · ${plural(s.n, 'student')}`))
  );
  if (s.n) {
    const strip = h('div', { class: 'letters', role: 'img', 'aria-label': `${s.label}: ${['A', 'B', 'C', 'D', 'F'].map((l) => `${s.letters[l]} ${l}`).join(', ')}` });
    for (const l of ['A', 'B', 'C', 'D', 'F']) {
      if (!s.letters[l]) continue;
      const seg = h('span', { class: `lt ${l}`, title: `${s.letters[l]} with ${l === 'A' || l === 'F' ? 'an' : 'a'} ${l}`, 'aria-hidden': 'true' }, `${l} ${s.letters[l]}`);
      seg.style.flexGrow = String(s.letters[l]);
      strip.append(seg);
    }
    box.append(strip);
  }
  return box;
}

export function gradesView(d: GradesData, showCourse: boolean, now: Date, namesShown: boolean, handlers: GradesHandlers | (() => void)): HTMLElement {
  const on = typeof handlers === 'function' ? { onShowNames: handlers } : handlers;
  const onShowNames = on.onShowNames;
  const box = h('div');

  /* 1. Before grades are due */
  box.append(h('h3', {}, 'Before grades are due'));
  const g = gradesDue(now);
  if (g) {
    const t = gradesDueText(g);
    box.append(h('p', { class: `duebox${t.soon ? ' soon' : ''}` }, h('b', {}, t.main), t.sub ? h('span', {}, t.sub) : null));
  }
  const blank = d.blank ?? [];
  const hidden = d.hidden ?? [];
  const failing = (d.snaps ?? []).flatMap((s) => s.failing);
  if (d.blank && d.hidden && !blank.length && !hidden.length && !failing.length) box.append(h('p', { class: 'empty' }, 'No blank grades, everything graded is posted, and no one is under 60%.'));
  if (blank.length) {
    const n = blank.reduce((s, x) => s + x.n, 0);
    const row = h(
      'div',
      { class: 'row fix' },
      h('span', { class: 'title plain' }, `${plural(n, 'blank grade')} on ${plural(blank.length, 'past-due assignment')}`),
      h('span', { class: 'meta' }, 'Past due, with no score and nothing turned in. Click the assignment to open SpeedGrader, then enter the score, a 0, or Excused.')
    );
    const ul = miniList(blank, (b) =>
      h('li', {}, code(b.course, showCourse), h('a', { href: canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: b.course.id, a: b.assignmentId }), translate: 'no' }, b.name), h('span', { class: 'meta inline' }, ` · ${b.n} blank${b.dueAt ? ` · due ${formatDay(b.dueAt)}` : ''}`))
    );
    row.append(ul, h('div', { class: 'actions' }, pd(PD_PAGES.absent, 'Student was absent? (PD)')));
    box.append(row);
  }
  if (hidden.length) {
    const n = hidden.reduce((s, x) => s + x.n, 0);
    const row = h('div', { class: 'row fix' }, h('span', { class: 'title plain' }, `${plural(n, 'grade')} students can't see yet`), h('span', { class: 'meta' }, 'Graded, but the assignment posts grades manually and these haven’t been posted.'));
    const ul = miniList(hidden, (x) =>
      h('li', {}, code(x.course, showCourse), h('a', { href: canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: x.course.id, a: x.assignmentId }), translate: 'no' }, x.name), h('span', { class: 'meta inline' }, ` · ${x.n} not posted`))
    );
    row.append(ul, h('div', { class: 'actions' }, pd(PD_PAGES.notPosted, 'How to post grades (PD)')));
    box.append(row);
  }
  if (failing.length) {
    const row = h('div', { class: 'row check' }, h('span', { class: 'title plain' }, `${plural(failing.length, 'student')} under 60% right now`), h('span', { class: 'meta' }, 'Their current Canvas grade is an F. F’s at the end of a grading period affect eligibility.'));
    if (!namesShown) {
      const show = h('button', { class: 'btn', type: 'button' }, 'Show names');
      show.addEventListener('click', onShowNames);
      row.append(h('div', { class: 'actions' }, show));
    } else row.append(people(failing, true, showCourse));
    box.append(row);
  }
  box.append(h('div', { class: 'actions' }, pd(PD_PAGES.closingBooks, 'End-of-quarter checklist (PD)'), pd(PD_PAGES.submittingGrades, 'Submitting grades in myRJ (PD)')));

  /* 2. Class snapshot */
  box.append(h('h3', {}, 'Class snapshot'));
  const snaps = d.snaps ?? [];
  if (!d.snaps) box.append(h('p', { class: 'empty' }, "Couldn't load grades from Canvas."));
  for (const s of snaps) {
    const card = h('div', { class: 'row' });
    card.append(bar(s.whole));
    if (s.sections.length) {
      const secs = h('div', { class: 'sections' }, h('span', { class: 'meta' }, 'By section'));
      for (const x of s.sections) secs.append(bar(x));
      card.append(secs);
    }
    if (s.inactive.length) {
      card.append(h('p', { class: 'meta' }, `${plural(s.inactive.length, 'student')} not in Canvas for 7+ days`));
      card.append(people(s.inactive, namesShown, false));
    }
    box.append(card);
  }
  const soon = d.soon ?? [];
  if (soon.length) {
    box.append(h('p', { class: 'meta' }, 'Due in the next 2 days: turned in so far'));
    const ul = h('ul', { class: 'mini' });
    for (const t of soon) {
      const pct = t.total ? Math.round((t.turnedIn / t.total) * 100) : 0;
      ul.append(
        h(
          'li',
          {},
          code(t.course, showCourse),
          h('a', { href: canvasLink('/courses/:c/assignments/:a', { c: t.course.id, a: t.assignmentId }), translate: 'no' }, t.name),
          h('span', { class: 'meta inline' }, ` · ${dayLabel(t.dueAt, now)} · ${t.turnedIn} of ${t.total} turned in (${pct}%)`)
        )
      );
    }
    box.append(ul);
  }
  if (!namesShown && snaps.some((s) => s.inactive.length)) {
    const show = h('button', { class: 'btn', type: 'button' }, 'Show names');
    show.addEventListener('click', onShowNames);
    box.append(h('div', { class: 'privacy' }, h('span', {}, 'Names are hidden in case your screen is shared.'), show));
  }

  /* 3. Recent results */
  box.append(h('h3', {}, 'Recent results · last 14 days'));
  const res = d.results ?? [];
  if (!d.results) box.append(h('p', { class: 'empty' }, "Couldn't load recent results."));
  else if (!res.length) box.append(h('p', { class: 'empty' }, 'Nothing graded from the last 14 days yet (at least 3 scores needed).'));
  for (const r of res) {
    const row = h('div', { class: `row${r.avg < 70 ? ' check' : ''}` });
    const c = code(r.course, showCourse);
    if (c) row.append(c);
    row.append(
      h('a', { class: 'title', href: canvasLink('/courses/:c/assignments/:a', { c: r.course.id, a: r.assignmentId }), translate: 'no' }, r.name),
      h('span', { class: 'meta' }, `Average ${r.avg}% · median ${r.median}% · ${Math.round(r.under70 * 100)}% under 70 · ${r.graded} graded${r.dueAt ? ` · due ${formatDay(r.dueAt)}` : ''}`)
    );
    if (r.hardest?.length) {
      const ul = h('ul', { class: 'mini' });
      for (const q of r.hardest) ul.append(h('li', {}, h('b', {}, `Q${q.position}: ${q.correct}% correct`), q.text ? ` · ${q.text}` : ''));
      row.append(h('span', { class: 'meta' }, 'Hardest questions'), ul);
    }
    const actions = h('div', { class: 'actions' });
    if (r.quizId) actions.append(h('a', { class: 'btn primary', href: canvasLink('/courses/:c/quizzes/:q/statistics', { c: r.course.id, q: r.quizId }) }, 'Quiz statistics'));
    else if (r.newQuiz) actions.append(h('a', { class: 'btn primary', href: canvasLink('/courses/:c/assignments/:a', { c: r.course.id, a: r.assignmentId }) }, 'Open quiz, then Reports'));
    actions.append(h('a', { class: 'btn', href: canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: r.course.id, a: r.assignmentId }) }, 'SpeedGrader'));
    row.append(actions);
    box.append(row);
  }
  box.append(
    h('div', { class: 'actions' }, pd(PD_PAGES.quizData, 'Reading your quiz data (PD)'), pd(PD_PAGES.fixQuestion, 'Fixing a question after the fact (PD)')),
    h('p', { class: 'note' }, 'Grades and averages are Canvas’s current numbers. Your official grades are the ones you submit in myRJ. Missing work and excused work are left out of Recent results.')
  );

  /* 4. Markup not opened yet (1.7, an option) */
  if (d.markup !== undefined) box.append(markupSection(d.markup, showCourse, namesShown, onShowNames));
  else if ((d.gradedUploads ?? 0) > 0 && on.onTurnOnMarkup) {
    const turnOn = h('button', { class: 'btn', type: 'button' }, 'Turn it on');
    turnOn.addEventListener('click', on.onTurnOnMarkup);
    box.append(
      h(
        'div',
        { class: 'privacy markup-hint' },
        h('span', {}, `You graded ${plural(d.gradedUploads ?? 0, 'uploaded paper')} in the last 14 days. If you mark up papers in SpeedGrader, RJ Tasks can show who hasn’t opened your markup.`),
        turnOn
      )
    );
  }
  return box;
}

function markupSection(m: GradesData['markup'], showCourse: boolean, namesShown: boolean, onShowNames: () => void): HTMLElement {
  const sec = h('div', { class: 'markup' });
  sec.append(h('h3', {}, 'Markup not opened yet · last 14 days'));
  if (!m) {
    sec.append(h('p', { class: 'empty' }, "Couldn't check markup in Canvas. Click Refresh to try again."));
    return sec;
  }
  if (!m.rows.length)
    sec.append(
      h(
        'p',
        { class: 'empty' },
        m.checked
          ? `Every student has opened your markup on the ${plural(m.checked, 'paper')} you graded in the last 14 days.`
          : 'No uploaded papers graded in the last 14 days.'
      )
    );
  for (const r of m.rows) {
    const row = h('div', { class: 'row check' });
    const c = code(r.course, showCourse);
    if (c) row.append(c);
    row.append(
      h('a', { class: 'title', href: canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: r.course.id, a: r.assignmentId }), translate: 'no' }, r.name),
      h('span', { class: 'meta' }, `Not opened on ${r.unopened.length} of ${plural(r.checked, 'graded paper')}${r.dueAt ? ` · due ${formatDay(r.dueAt)}` : ''}`)
    );
    if (namesShown) {
      const ul = h('ul', { class: 'names' });
      for (const p of r.unopened) ul.append(h('li', { translate: 'no' }, p.name));
      const copy = h('button', { class: 'btn', type: 'button' }, 'Copy names');
      copy.addEventListener('click', () => {
        void navigator.clipboard
          ?.writeText(r.unopened.map((p) => p.name).join('\n'))
          .then(() => (copy.textContent = 'Copied'))
          .catch(() => undefined);
      });
      row.append(ul, h('div', { class: 'actions' }, copy));
    }
    sec.append(row);
  }
  if (!namesShown && m.rows.length) {
    const show = h('button', { class: 'btn', type: 'button' }, 'Show names');
    show.addEventListener('click', onShowNames);
    sec.append(h('div', { class: 'privacy' }, h('span', {}, 'Names are hidden in case your screen is shared.'), show));
  }
  sec.append(
    h(
      'p',
      { class: 'note' },
      `Markup is what you draw, highlight or write on an uploaded paper in SpeedGrader. A student drops off this list once they open it. Canvas doesn’t share whether students read comments, rubric scores or grades, so those aren’t here.${m.capped ? ' Only the first 250 graded papers were checked.' : ''} Turn this off in Settings > Markup on papers.`
    )
  );
  return sec;
}

export const GRADES_CSS = `
.duebox { display: flex; flex-direction: column; gap: 2px; padding: 8px 12px; margin: 0 0 10px; border-radius: 8px; background: var(--card); border: 1px solid var(--line); }
.duebox.soon { border-left: 4px solid var(--red); }
.mini { margin: 6px 0 0; padding-left: 18px; font-size: 15px; }
.mini li { margin: 2px 0; }
.meta.inline { display: inline; }
.names { margin: 6px 0 0; padding-left: 18px; font-size: 15px; }
.spread { margin: 0 0 8px; }
.spread-head { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
.letters { display: flex; gap: 2px; margin-top: 4px; height: 22px; border-radius: 4px; overflow: hidden; font-size: 12px; font-weight: 700; }
.lt { display: flex; align-items: center; justify-content: center; min-width: 30px; white-space: nowrap; }
.lt.A { background: #1f6f43; color: #fff; }
.lt.B { background: #3d7a2a; color: #fff; }
.lt.C { background: #b8860b; color: #1b1b1b; }
.lt.D { background: #a9520f; color: #fff; }
.lt.F { background: #b3122e; color: #fff; }
.sections { margin: 8px 0 0 12px; }
.markup-hint { margin-top: 14px; }
.code { display: inline-block; margin-right: 6px; font-size: 12px; font-weight: 700; color: var(--muted); }
`;
