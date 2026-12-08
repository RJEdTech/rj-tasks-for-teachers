/* Renders each tab's content from already-loaded data. No network here. */
import { canvasLink } from '../lib/canvasApi';
import { PD_HELP } from '../lib/constants';
import { formatDay, formatDayTime, waitingFor, daysBetween } from '../lib/dates';
import { GradingRow } from '../data/grading';
import { Issue, titleIsName } from '../data/checkup';
import { StudentRow } from '../data/students';
import { ForecastDay, WeekDay } from '../data/week';
import { dayColor } from '../lib/rjDays';
import { TeacherCourse } from '../lib/types';
import { h, mailLink, plural } from './dom';
import { assignmentDraft, MissingByAssignment, studentDraft } from '../data/email';
import type { LinksMeta } from '../data/loader';
import { linksSection } from './linksView';

const OLD_DAYS = 7;

function codeChip(c: TeacherCourse, show: boolean): HTMLElement | null {
  return show ? h('span', { class: 'code', translate: 'no' }, c.code) : null;
}

export function failedNote(failed: TeacherCourse[], partial: boolean): HTMLElement | null {
  const parts: string[] = [];
  if (failed.length)
    parts.push(`Couldn't load ${failed.map((c) => c.code).join(', ')}. Try Refresh, or open the class in Canvas.`);
  if (partial) parts.push('Some lists were very long, so a few items may be missing here.');
  return parts.length ? h('p', { class: 'note', role: 'status' }, parts.join(' ')) : null;
}

/* ---------------- To grade ---------------- */

export function gradingView(rows: GradingRow[], showCourse: boolean, now: Date): HTMLElement {
  const box = h('div');
  if (!rows.length) {
    box.append(h('p', { class: 'empty' }, 'Nothing is waiting to be graded.'));
    return box;
  }
  const total = rows.reduce((s, r) => s + r.count, 0);
  box.append(
    h('p', { class: 'summary' }, `${plural(total, 'submission')} to grade in ${plural(rows.length, 'assignment')}. Oldest first.`)
  );
  for (const r of rows) {
    const old = !!r.oldest && daysBetween(r.oldest, now) >= OLD_DAYS;
    const href = canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', {
      c: r.course.id,
      a: r.assignmentId,
    });
    const meta = h('span', { class: 'meta' }, h('b', {}, `${r.count} to grade`));
    if (r.late) meta.append(' · ', h('span', { class: 'late' }, `${r.late} late`));
    if (r.resubmitted) meta.append(` · ${r.resubmitted} resubmitted`);
    if (r.review) meta.append(` · ${r.review} quiz ${r.review === 1 ? 'answer' : 'answers'} to review`);
    if (r.oldest) meta.append(` · oldest waiting ${waitingFor(r.oldest, now)}`);
    box.append(
      h(
        'div',
        { class: old ? 'row old' : 'row' },
        codeChip(r.course, showCourse),
        h('a', { class: 'title', href, translate: 'no' }, r.name),
        meta,
        h('div', { class: 'actions' }, h('a', { class: 'btn primary', href }, 'Open SpeedGrader'))
      )
    );
  }
  return box;
}

/* ---------------- Check-up ---------------- */

export function issueHref(i: Issue): string {
  switch (i.link.kind) {
    case 'assignment_edit':
      return canvasLink('/courses/:c/assignments/:a/edit', { c: i.course.id, a: i.link.assignmentId });
    case 'modules':
      return canvasLink('/courses/:c/modules', { c: i.course.id });
    case 'gradebook':
      return canvasLink('/courses/:c/gradebook', { c: i.course.id });
    case 'speedgrader':
      return speedGraderAt(i.course.id, i.link.assignmentId, i.link.studentId);
    default:
      return canvasLink('/courses/:c/assignments', { c: i.course.id });
  }
}

/* 1.8.2: SpeedGrader opened on one student's submission (Jason, Dec 8:
   "go to the actual submission"). */
export function speedGraderAt(courseId: string, assignmentId: string, studentId?: string): string {
  return studentId
    ? canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a&student_id=:s', { c: courseId, a: assignmentId, s: studentId })
    : canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: courseId, a: assignmentId });
}

export const LINK_LABEL = { assignment_edit: 'Edit assignment', modules: 'Open Modules', gradebook: 'Open Gradebook', speedgrader: 'Open SpeedGrader', assignments_index: 'Open assignments' } as const;

/* 1.8.2: under "Grading waiting 7+ days", each assignment with work waiting,
   linked straight to its oldest waiting submission. */
const WAIT_SHOWN = 5;
function waitList(i: Issue, now: Date): HTMLElement | null {
  if (!i.waits?.length) return null;
  const ul = h('ul', { class: 'waits' });
  for (const w of i.waits.slice(0, WAIT_SHOWN))
    ul.append(
      h(
        'li',
        {},
        h('a', { href: speedGraderAt(i.course.id, w.assignmentId, w.studentId), translate: 'no' }, w.name),
        h('span', { class: 'meta inline' }, ' · ', `${w.count} to grade · waiting ${waitingFor(new Date(w.oldest), now)}`)
      )
    );
  if (i.waits.length > WAIT_SHOWN) ul.append(h('li', { class: 'meta' }, `; and ${i.waits.length - WAIT_SHOWN} more`));
  return ul;
}

export function checkupView(
  issues: Issue[],
  ignoredHere: number,
  showCourse: boolean,
  onIgnore: (i: Issue) => void,
  onUnignore: () => void,
  links?: LinksMeta
): HTMLElement {
  const box = h('div');
  // 1.8: link items count toward "to fix" / "worth a look", but are listed in their own section
  const fix = issues.filter((i) => i.severity === 'fix');
  const check = issues.filter((i) => i.severity === 'check');
  if (!fix.length && !check.length) {
    box.append(h('p', { class: 'empty' }, 'No setup problems found.'));
  } else {
    const bits: string[] = [];
    if (fix.length) bits.push(`${fix.length} to fix`);
    if (check.length) bits.push(`${check.length} worth a look`);
    box.append(h('p', { class: 'summary' }, bits.join(', ') + '.'));
  }
  const section = (title: string, list: Issue[]) => {
    if (!list.length) return;
    box.append(h('h3', {}, title));
    for (const i of list) {
      const ignore = h('button', { class: 'btn', type: 'button' }, 'Ignore');
      ignore.addEventListener('click', () => onIgnore(i));
      box.append(
        h(
          'div',
          { class: `row ${i.severity}`, 'data-rule': i.rule },
          codeChip(i.course, showCourse),
          h('span', { class: 'title plain', translate: titleIsName(i.rule) ? 'no' : null }, i.title),
          h('span', { class: 'meta' }, i.detail),
          waitList(i, new Date()),
          h(
            'div',
            { class: 'actions' },
            h('a', { class: 'btn primary', href: issueHref(i) }, LINK_LABEL[i.link.kind]),
            PD_HELP[i.rule] ? h('a', { class: 'btn', href: canvasLink(PD_HELP[i.rule], {}), target: '_blank', rel: 'noopener' }, 'How to (PD)') : null,
            ignore
          )
        )
      );
    }
  };
  const setup = (l: Issue[]) => l.filter((i) => i.rule !== 'student_links');
  section('To fix', setup(fix));
  section('Worth a look', setup(check));
  if (links) box.append(linksSection(links, issues.filter((i) => i.rule === 'student_links'), showCourse, onIgnore));
  if (ignoredHere) {
    const again = h('button', { class: 'linkbtn', type: 'button' }, 'Show them again');
    again.addEventListener('click', onUnignore);
    box.append(h('p', { class: 'note' }, `${plural(ignoredHere, 'item')} ignored. `, again));
  }
  box.append(
    h(
      'p',
      { class: 'note' },
      'Checks the RJ Baseline (everything in Modules, missing policy on, a graded item every week, grading kept current) plus setup slips: missing or out-of-semester due dates, unpublished work that is due, open/lock dates, rubric and point mismatches, group weights, duplicate names, weekend and 12:00 AM due times.'
    )
  );
  return box;
}

/* ---------------- Students ---------------- */

export function studentsView(opts: {
  rows: StudentRow[];
  courses: TeacherCourse[];
  threshold: number;
  periodKnown: boolean;
  namesShown: boolean;
  showCourse: boolean;
  onShowNames: () => void;
  onHideNames: () => void;
  onCopy: () => void;
  onThreshold: (n: number) => void;
  /* 1.8: everyone missing each assignment (null = couldn't load) */
  byAssignment?: MissingByAssignment[] | null;
  onCopyText?: (text: string, status: string) => void;
}): HTMLElement {
  const { rows, threshold, namesShown, showCourse } = opts;
  const box = h('div');

  const sel = h('select', { 'aria-label': 'Minimum missing assignments' }) as HTMLSelectElement;
  for (const n of [1, 2, 3, 4, 5]) sel.append(h('option', { value: n, selected: n === threshold }, String(n)));
  sel.addEventListener('change', () => opts.onThreshold(Number(sel.value)));
  box.append(
    h('p', { class: 'summary' }, 'Students with at least ', sel, opts.periodKnown ? ' missing this grading period.' : ' missing so far this course.')
  );

  if (!rows.length) {
    box.append(h('p', { class: 'empty' }, 'No students at that level. Nice.'));
    // 1.8: there can still be single missing assignments to follow up on
    if (opts.byAssignment?.length) {
      if (namesShown) box.append(byAssignmentView(opts.byAssignment, showCourse, opts.onCopyText));
      else {
        const show = h('button', { class: 'btn primary', type: 'button' }, 'Show names');
        show.addEventListener('click', opts.onShowNames);
        box.append(h('div', { class: 'privacy' }, h('span', {}, `${plural(opts.byAssignment.length, 'assignment')} with someone missing it. Names are hidden in case your screen is shared.`), show));
      }
    }
    return box;
  }

  if (!namesShown) {
    const show = h('button', { class: 'btn primary', type: 'button' }, 'Show names');
    show.addEventListener('click', opts.onShowNames);
    box.append(h('div', { class: 'privacy' }, h('span', {}, 'Names are hidden in case your screen is shared.'), show));
    const byCourse = new Map<string, { course: TeacherCourse; n: number }>();
    for (const r of rows) {
      const e = byCourse.get(r.course.id) ?? { course: r.course, n: 0 };
      e.n++;
      byCourse.set(r.course.id, e);
    }
    for (const { course, n } of byCourse.values())
      box.append(h('div', { class: 'count' }, h('span', {}, course.code), h('b', {}, plural(n, 'student'))));
    return box;
  }

  const hide = h('button', { class: 'btn', type: 'button' }, 'Hide names');
  hide.addEventListener('click', opts.onHideNames);
  const copy = h('button', { class: 'btn', type: 'button' }, 'Copy list');
  copy.addEventListener('click', opts.onCopy);
  box.append(h('div', { class: 'actions' }, hide, copy));

  let course = '';
  for (const r of rows) {
    if (showCourse && r.course.id !== course) {
      course = r.course.id;
      box.append(h('h3', {}, r.course.code));
    }
    const list = h('ul');
    for (const m of r.missing)
      list.append(
        h(
          'li',
          {},
          h('span', { translate: 'no' }, m.name),
          m.dueAt ? h('span', { class: 'meta' }, `Due ${formatDay(m.dueAt)}`) : null,
          m.untaken ? h('span', { class: 'meta' }, 'Not taken, no grade yet') : null
        )
      );
    box.append(
      h(
        'details',
        { class: 'row student' },
        h('summary', {}, h('span', { class: 'plain', translate: 'no' }, r.name), h('span', { class: 'meta' }, `${r.missing.length} missing`)),
        list,
        h(
          'div',
          { class: 'actions' },
          h('a', { class: 'btn', href: canvasLink('/courses/:c/grades/:u', { c: r.course.id, u: r.userId }) }, 'Open grades'),
          emailStudent(r)
        )
      )
    );
  }
  box.append(h('p', { class: 'note' }, "Counts Canvas's Missing flag plus any 0 you entered for online work that was never turned in. Excused work is left out."));
  if (opts.byAssignment !== undefined) box.append(byAssignmentView(opts.byAssignment, showCourse, opts.onCopyText));
  return box;
}

/* 1.8: Email one student, listing their own missing work. */
function emailStudent(r: StudentRow): HTMLElement | null {
  const d = studentDraft(r);
  return d ? mailLink('Email', d.href) : null;
}

const SHOW_FIRST = 8;

/* 1.8: everyone missing each assignment, with "Email the N". */
function byAssignmentView(list: MissingByAssignment[] | null, showCourse: boolean, onCopyText?: (text: string, status: string) => void): HTMLElement {
  const sec = h('div', { class: 'by-assignment' });
  sec.append(
    h('h3', {}, 'By assignment'),
    h('p', { class: 'meta' }, 'Everyone missing each assignment this grading period, not just the students above. Email opens a new Outlook message with the students in BCC; you edit it and send it.')
  );
  if (!list) {
    sec.append(h('p', { class: 'empty' }, "Couldn't load this from Canvas."));
    return sec;
  }
  if (!list.length) {
    sec.append(h('p', { class: 'empty' }, 'Nothing missing. Nice.'));
    return sec;
  }
  const anyEmail = list.some((a) => a.students.some((s) => s.email));
  const row = (a: MissingByAssignment): HTMLElement => {
    const n = a.students.length;
    const noAddr = a.students.filter((s) => !s.email).length;
    const el = h('details', { class: 'row assignment', 'data-aid': `${a.course.id}:${a.assignmentId}` });
    el.append(
      h(
        'summary',
        {},
        showCourse ? h('span', { class: 'code', translate: 'no' }, a.course.code) : null,
        h('span', { class: 'plain', translate: 'no' }, a.name),
        h('span', { class: 'meta' }, `${plural(n, 'student')} missing${a.dueAt ? ` · due ${formatDay(a.dueAt)}` : ''}`)
      )
    );
    const ul = h('ul');
    for (const s of a.students) ul.append(h('li', { translate: 'no' }, s.name, s.email ? null : h('span', { class: 'meta inline' }, ' · no email in Canvas')));
    const actions = h('div', { class: 'actions' });
    const d = assignmentDraft(a);
    if (d) {
      const btn = mailLink(`Email ${d.count === 1 ? 'this student' : `the ${d.count}`}`, d.href, 'btn primary');
      if (d.overflow.length)
        btn.addEventListener('click', () => onCopyText?.(d.overflow.join('; '), `${plural(d.overflow.length, 'address', 'addresses')} copied. Paste them into BCC.`));
      actions.append(btn);
    }
    actions.append(h('a', { class: 'btn', href: canvasLink('/courses/:c/gradebook/speed_grader?assignment_id=:a', { c: a.course.id, a: a.assignmentId }) }, 'SpeedGrader'));
    el.append(ul, actions);
    if (noAddr && d) el.append(h('p', { class: 'meta' }, `${plural(noAddr, 'student')} without an email in Canvas ${noAddr === 1 ? 'isn’t' : 'aren’t'} in the email.`));
    return el;
  };
  for (const a of list.slice(0, SHOW_FIRST)) sec.append(row(a));
  if (list.length > SHOW_FIRST) {
    const more = h('details', { class: 'more' }, h('summary', {}, `Show ${plural(list.length - SHOW_FIRST, 'more assignment')}`));
    for (const a of list.slice(SHOW_FIRST)) more.append(row(a));
    sec.append(more);
  }
  if (!anyEmail)
    sec.append(h('p', { class: 'note' }, 'Email buttons appear when Canvas shares your students’ email addresses with your account. Ask Ed Tech if they’re missing.'));
  return sec;
}

/* ---------------- Your week ---------------- */

const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export function weekView(days: WeekDay[], showCourse: boolean, now: Date, showDayColor = true): HTMLElement {
  const box = h('div');
  const total = days.reduce((s, d) => s + d.items.length, 0);
  const flagged = days.filter((d) => d.stars.length).length;
  box.append(
    h(
      'p',
      { class: 'summary' },
      `${plural(total, 'assignment')} due from your classes in the next ${days.length} days.` +
        (flagged ? ` ${plural(flagged, 'day')} with a test or big project (★, 5% or more of the class grade, the same days students see starred).` : '')
    )
  );
  days.forEach((d, idx) => {
    const label = idx === 0 ? 'Today' : idx === 1 ? 'Tomorrow' : idx < 7 ? d.date.toLocaleDateString('en-US', { weekday: 'long' }) : d.date.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
    const color = showDayColor ? dayColor(d.date) : null;
    const day = h(
      'div',
      { class: 'day' },
      h(
        'h4',
        {},
        label,
        ' ',
        h(
          'span',
          { class: 'muted' },
          `${formatDay(d.date)}${color ? ` · ${color} Day` : ''} · ${plural(d.items.length, 'assignment')}`
        )
      )
    );
    for (const it of d.items)
      day.append(
        h(
          'div',
          { class: 'item' },
          h('span', { class: 'time' }, timeFmt.format(it.dueAt)),
          h(
            'span',
            {},
            showCourse ? h('span', { class: 'code' }, it.course.code) : null,
            h('a', { href: canvasLink('/courses/:c/assignments/:a', { c: it.course.id, a: it.assignmentId }), translate: 'no' }, it.name),
            it.forWhom ? h('span', { class: 'meta' }, it.forWhom) : null
          ),
          (it.share ?? 0) >= 0.05 && it.scope !== 'some'
            ? h('span', { class: 'pts star', title: 'A test or big project: 5% or more of the class grade. Students see this day starred.' }, `★ ${Math.round((it.share ?? 0) * 100)}% of grade`)
            : it.points != null && it.points > 0
            ? h('span', { class: 'pts' }, `${it.points} pts`)
            : null
        )
      );
    box.append(day);
  });
  box.append(
    h(
      'p',
      { class: 'note' },
      `Shows your classes only. Canvas doesn't let teachers see what students have due in other classes. Updated ${formatDayTime(now)}.`
    )
  );
  return box;
}

/* ---------------- Grading coming in (Week tab) ---------------- */

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const LETTER = new Intl.DateTimeFormat('en-US', { weekday: 'narrow' });

export function forecastView(days: ForecastDay[], courses: TeacherCourse[], waitingNow: number | null): HTMLElement {
  const box = h('section', { class: 'fc', 'aria-labelledby': 'rjtt-fc-title' });
  box.append(h('h3', { id: 'rjtt-fc-title' }, `Grading coming in · next ${days.length === 14 ? '2 weeks' : `${days.length} days`}`));
  const total = days.reduce((s, d) => s + d.total, 0);
  const max = Math.max(1, ...days.map((d) => d.total));
  const busiest = days.reduce((b, d) => (d.total > b.total ? d : b), days[0]);
  const bits = [total ? `About ${plural(total, 'submission')} due from students in the next ${days.length} days.` : `Nothing that needs your grading is due in the next ${days.length} days.`];
  if (total) bits.push(`Busiest: ${SHORT_DAY.format(busiest.date)} (about ${busiest.total}).`);
  if (waitingNow !== null) bits.push(`Waiting now: ${waitingNow}.`);
  box.append(h('p', { class: 'summary' }, bits.join(' ')));

  const color = new Map(courses.map((c, i) => [c.id, i % 6]));
  const bars = h('ol', { class: 'bars', 'aria-label': 'Submissions due each day' });
  days.forEach((d, i) => {
    const wd = d.date.getDay();
    const parts = d.byCourse.map((r) => `${r.course.code} ${r.n}`).join(', ');
    const col = h(
      'li',
      { class: `col${wd === 0 || wd === 6 ? ' wknd' : ''}${wd === 1 && i > 0 ? ' mon' : ''}`, title: `${SHORT_DAY.format(d.date)}: about ${d.total}${parts ? ` (${parts})` : ''}` },
      h('span', { class: 'tot', 'aria-hidden': 'true' }, d.total ? String(d.total) : '')
    );
    const stack = h('div', { class: 'stack', 'aria-hidden': 'true' });
    stack.style.height = `${Math.round((d.total / max) * 100)}%`;
    for (const r of d.byCourse) {
      const seg = h('span', { class: `seg c${color.get(r.course.id) ?? 0}` });
      seg.style.flexGrow = String(r.n);
      stack.append(seg);
    }
    col.append(
      h('div', { class: 'well' }, stack),
      h('span', { class: 'dl', 'aria-hidden': 'true', 'data-rj-wd': i === 0 ? null : String(d.date.getDay()) }, i === 0 ? 'Today' : LETTER.format(d.date)),
      h('span', { class: 'sr' }, `${i === 0 ? 'Today' : SHORT_DAY.format(d.date)}: about ${plural(d.total, 'submission')}${parts ? `: ${parts}` : ''}`)
    );
    bars.append(col);
  });
  box.append(bars);
  const shown = courses.filter((c) => days.some((d) => d.byCourse.some((r) => r.course.id === c.id)));
  if (shown.length > 1) {
    const legend = h('p', { class: 'legend' });
    for (const c of shown) legend.append(h('span', {}, h('span', { class: `chip c${color.get(c.id) ?? 0}`, 'aria-hidden': 'true' }), c.code));
    box.append(legend);
  }
  box.append(
    h('p', { class: 'note' }, "Estimated from due dates and class size. Leaves out quizzes Canvas grades for you and one-student extensions. Week starts are marked; weekends are shaded.")
  );
  return box;
}
