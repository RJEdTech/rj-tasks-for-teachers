/*
  1.5: the Grades tab. Pure functions, no network, no DOM.

  Before grades are due (readiness):
  - Blank grades: past-due, graded work where an active student has no score
    and nothing turned in (paper work never entered is the usual cause).
    Excused and missing-flagged work isn't blank: Canvas already treats it.
  - Not posted: work you graded that students can't see yet because the
    assignment posts grades manually.
  - Under 60% right now: students whose current Canvas grade is an F.

  Class snapshot: each class's average and A/B/C/D/F spread (RJ's Canvas
  cutoffs), each section separately when a class has more than one, students
  with no Canvas activity for 7+ days, and work due in the next 2 days with
  how many have turned it in.

  Recent results (formative): graded work due in the last 14 days: average,
  median, share under 70%, and for classic quizzes the hardest questions from
  Canvas's own quiz statistics.
*/
import { CanvasAssignment, CanvasSubmission, TeacherCourse } from '../lib/types';
import { parse } from '../lib/dates';
import { dueDates, isGraded } from './assignments';

/* What these views read from Canvas's enrollments and sections lists. */
export interface CanvasEnrollmentRow {
  user_id: string;
  course_section_id?: string | null;
  last_activity_at?: string | null;
  grades?: { current_score?: number | null } | null;
  user?: { name?: string; sortable_name?: string } | null;
}
export interface CanvasSection {
  id: string;
  name: string;
}
export interface QuizQuestionStat {
  id?: string;
  position?: number;
  question_type?: string;
  question_text?: string;
  answered_student_count?: number;
  correct_student_count?: number;
  correct_student_ratio?: number | null;
  difficulty_index?: number | null;
}
export interface QuizStats {
  submission_statistics?: { score_average?: number | null; unique_count?: number | null } | null;
  question_statistics?: QuizQuestionStat[];
}

/* RJ's Canvas grading scheme ("RJHS (MyRJ Scheme Applied)"): letter cutoffs. */
export const CUTOFFS: Array<[string, number]> = [
  ['A', 89.5],
  ['B', 79.5],
  ['C', 69.5],
  ['D', 59.5],
  ['F', 0],
];
export const F_BELOW = 59.5;

export function letterOf(score: number): string {
  for (const [l, c] of CUTOFFS) if (score >= c) return l;
  return 'F';
}

const ms = (d: Date) => d.getTime();
const DAY = 86400000;

/* ---------- readiness ---------- */

export interface AssignmentCount {
  course: TeacherCourse;
  assignmentId: string;
  name: string;
  n: number;
  dueAt: Date | null;
}

function isBlank(s: CanvasSubmission): boolean {
  if (s.excused || s.missing) return false;
  if (s.submitted_at || ['submitted', 'pending_review'].includes(s.workflow_state)) return false;
  return s.score === null || s.score === undefined;
}

/* Submissions for past-due work, active students only (the caller filters). */
export function blankGrades(course: TeacherCourse, assignments: CanvasAssignment[], subs: CanvasSubmission[], now: Date): AssignmentCount[] {
  const graded = new Map(
    assignments
      .filter((a) => a.published && isGraded(a) && (a.points_possible ?? 0) > 0)
      .map((a) => [String(a.id), a])
  );
  const n = new Map<string, number>();
  for (const s of subs) {
    const a = graded.get(String(s.assignment_id));
    if (!a || !isBlank(s)) continue;
    const due = parse(s.cached_due_date ?? null) ?? parse(a.due_at);
    if (!due || ms(due) > ms(now)) continue;
    n.set(String(a.id), (n.get(String(a.id)) ?? 0) + 1);
  }
  return [...n].map(([id, count]) => {
    const a = graded.get(id)!;
    return { course, assignmentId: id, name: a.name, n: count, dueAt: parse(a.due_at) };
  }).sort((x, y) => (x.dueAt?.getTime() ?? 0) - (y.dueAt?.getTime() ?? 0));
}

/* Graded but hidden from students (manual posting). */
export function notPosted(course: TeacherCourse, assignments: CanvasAssignment[], subs: CanvasSubmission[]): AssignmentCount[] {
  const map = new Map(assignments.filter((a) => a.published).map((a) => [String(a.id), a]));
  const n = new Map<string, number>();
  for (const s of subs) {
    const a = map.get(String(s.assignment_id));
    if (!a || s.excused) continue;
    const graded = s.workflow_state === 'graded' || (s.score !== null && s.score !== undefined);
    if (!graded || s.posted_at) continue;
    n.set(String(a.id), (n.get(String(a.id)) ?? 0) + 1);
  }
  return [...n].map(([id, count]) => {
    const a = map.get(id)!;
    return { course, assignmentId: id, name: a.name, n: count, dueAt: parse(a.due_at) };
  });
}

/* ---------- class snapshot ---------- */

export interface Person {
  course: TeacherCourse;
  userId: string;
  name: string;
  sortableName: string;
  detail: string;
}

export interface Spread {
  label: string; // class code, or section name
  n: number; // students with a grade
  avg: number | null;
  letters: Record<string, number>;
}

export interface Snapshot {
  course: TeacherCourse;
  whole: Spread;
  sections: Spread[]; // only when the class has 2+ sections with students
  failing: Person[];
  inactive: Person[];
}

function spread(label: string, rows: CanvasEnrollmentRow[]): Spread {
  const scores = rows.map((r) => r.grades?.current_score).filter((x): x is number => typeof x === 'number');
  const letters: Record<string, number> = { A: 0, B: 0, C: 0, D: 0, F: 0 };
  for (const s of scores) letters[letterOf(s)]++;
  return {
    label,
    n: scores.length,
    avg: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
    letters,
  };
}

function person(course: TeacherCourse, r: CanvasEnrollmentRow, detail: string): Person {
  const name = r.user?.name || 'Student';
  return { course, userId: String(r.user_id), name, sortableName: r.user?.sortable_name || name, detail };
}

export function snapshot(
  course: TeacherCourse,
  enrollments: CanvasEnrollmentRow[],
  sections: CanvasSection[],
  now: Date,
  inactiveDays = 7
): Snapshot {
  // one row per student (a student in two sections counts once for the class)
  const byUser = new Map<string, CanvasEnrollmentRow>();
  for (const e of enrollments) if (!byUser.has(String(e.user_id))) byUser.set(String(e.user_id), e);
  const students = [...byUser.values()];
  const names = new Map(sections.map((s) => [String(s.id), s.name]));
  const bySection = new Map<string, CanvasEnrollmentRow[]>();
  for (const e of enrollments) {
    const k = String(e.course_section_id ?? '');
    if (!k) continue;
    bySection.set(k, [...(bySection.get(k) ?? []), e]);
  }
  const secs = [...bySection].filter(([, rows]) => rows.length > 0);
  const failing = students
    .filter((r) => typeof r.grades?.current_score === 'number' && r.grades.current_score < F_BELOW)
    .map((r) => person(course, r, `${r.grades!.current_score}% now`));
  const cutoff = ms(now) - inactiveDays * DAY;
  const inactive = students
    .filter((r) => {
      const t = parse(r.last_activity_at ?? null);
      return !t || ms(t) < cutoff;
    })
    .map((r) => {
      const t = parse(r.last_activity_at ?? null);
      return person(course, r, t ? `last in Canvas ${Math.floor((ms(now) - ms(t)) / DAY)} days ago` : 'no Canvas activity yet');
    });
  const bySort = (a: Person, b: Person) => a.sortableName.localeCompare(b.sortableName);
  return {
    course,
    whole: spread(course.code, students),
    sections: secs.length > 1 ? secs.map(([id, rows]) => spread(names.get(id) ?? `Section ${id}`, rows)).sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true })) : [],
    failing: failing.sort(bySort),
    inactive: inactive.sort(bySort),
  };
}

/* Work due in the next `days` days, with how many active students turned it in. */
export interface TurnIn {
  course: TeacherCourse;
  assignmentId: string;
  name: string;
  dueAt: Date;
  turnedIn: number;
  total: number;
}

export function dueSoonIds(assignments: CanvasAssignment[], now: Date, days = 2): string[] {
  const until = ms(now) + days * DAY;
  return assignments
    .filter((a) => a.published && isGraded(a) && (a.submission_types ?? []).some((t) => !['none', 'on_paper', 'not_graded'].includes(t)))
    .filter((a) => dueDates(a).some((d) => ms(d) >= ms(now) && ms(d) <= until))
    .map((a) => String(a.id));
}

export function turnIns(course: TeacherCourse, assignments: CanvasAssignment[], subs: CanvasSubmission[], students: number, now: Date, days = 2): TurnIn[] {
  const ids = new Set(dueSoonIds(assignments, now, days));
  const map = new Map(assignments.map((a) => [String(a.id), a]));
  const n = new Map<string, number>();
  for (const s of subs) {
    if (!ids.has(String(s.assignment_id))) continue;
    if (s.submitted_at || ['submitted', 'pending_review'].includes(s.workflow_state)) n.set(String(s.assignment_id), (n.get(String(s.assignment_id)) ?? 0) + 1);
  }
  return [...ids]
    .map((id) => {
      const a = map.get(id)!;
      const due = dueDates(a).filter((d) => ms(d) >= ms(now)).sort((x, y) => ms(x) - ms(y))[0];
      return { course, assignmentId: id, name: a.name, dueAt: due, turnedIn: n.get(id) ?? 0, total: students };
    })
    .sort((x, y) => ms(x.dueAt) - ms(y.dueAt));
}

/* ---------- recent results ---------- */

export interface Result {
  course: TeacherCourse;
  assignmentId: string;
  name: string;
  dueAt: Date | null;
  graded: number;
  avg: number; // percent
  median: number; // percent
  under70: number; // share 0..1
  quizId: string | null; // classic quiz: has Canvas quiz statistics
  newQuiz: boolean;
  hardest?: Array<{ position: number; text: string; correct: number }>;
}

export function recentIds(assignments: CanvasAssignment[], now: Date, days = 14): string[] {
  const from = ms(now) - days * DAY;
  return assignments
    .filter((a) => a.published && isGraded(a) && (a.points_possible ?? 0) > 0)
    .filter((a) => dueDates(a).some((d) => ms(d) <= ms(now) && ms(d) >= from))
    .map((a) => String(a.id));
}

export function isNewQuiz(a: CanvasAssignment): boolean {
  return !!(a as { is_quiz_lti_assignment?: boolean }).is_quiz_lti_assignment;
}

export function results(course: TeacherCourse, assignments: CanvasAssignment[], subs: CanvasSubmission[], now: Date, days = 14, minGraded = 3): Result[] {
  const ids = new Set(recentIds(assignments, now, days));
  const map = new Map(assignments.map((a) => [String(a.id), a]));
  const scores = new Map<string, number[]>();
  for (const s of subs) {
    const id = String(s.assignment_id);
    if (!ids.has(id) || s.excused || s.missing) continue;
    if (typeof s.score !== 'number' || s.workflow_state !== 'graded') continue;
    // a typed 0 for work never turned in is missing work, not a result
    if (s.score === 0 && !s.submitted_at) continue;
    const pts = map.get(id)?.points_possible ?? 0;
    if (!(pts > 0)) continue;
    scores.set(id, [...(scores.get(id) ?? []), (s.score / pts) * 100]);
  }
  const out: Result[] = [];
  for (const [id, list] of scores) {
    if (list.length < minGraded) continue;
    const a = map.get(id)!;
    const sorted = [...list].sort((x, y) => x - y);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    out.push({
      course,
      assignmentId: id,
      name: a.name,
      dueAt: parse(a.due_at),
      graded: list.length,
      avg: Math.round((list.reduce((x, y) => x + y, 0) / list.length) * 10) / 10,
      median: Math.round(median * 10) / 10,
      under70: list.filter((x) => x < 69.5).length / list.length,
      quizId: a.quiz_id ? String(a.quiz_id) : null,
      newQuiz: isNewQuiz(a),
    });
  }
  return out.sort((x, y) => (y.dueAt?.getTime() ?? 0) - (x.dueAt?.getTime() ?? 0));
}

/* Question text from Canvas is HTML: keep only its words, as plain text. */
export function plainText(html: string, max = 90): string {
  const t = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/* The questions the fewest students got right (auto-graded questions only). */
export function hardest(stats: QuizStats | null | undefined, n = 3): Array<{ position: number; text: string; correct: number }> {
  const qs = stats?.question_statistics ?? [];
  return qs
    .map((q) => {
      const answered = q.answered_student_count ?? 0;
      const ratio =
        typeof q.correct_student_ratio === 'number'
          ? q.correct_student_ratio
          : typeof q.difficulty_index === 'number'
          ? q.difficulty_index
          : answered && typeof q.correct_student_count === 'number'
          ? q.correct_student_count / answered
          : null;
      return { q, answered, ratio };
    })
    .filter((x): x is { q: QuizQuestionStat; answered: number; ratio: number } => x.ratio !== null && x.answered > 0 && !/essay|file_upload|text_only/.test(x.q.question_type ?? ''))
    .sort((a, b) => a.ratio - b.ratio)
    .slice(0, n)
    .map(({ q, ratio }) => ({ position: q.position ?? 0, text: plainText(q.question_text ?? ''), correct: Math.round(ratio * 100) }));
}
