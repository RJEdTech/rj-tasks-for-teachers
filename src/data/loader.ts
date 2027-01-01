/*
  Fetches what each panel tab needs, once per panel session. Nothing is
  written to disk: results live in memory and are gone when the tab closes
  or the teacher clicks Refresh.
*/
import { assertId, assertSlug, canvasGet, canvasGetAll, mapLimit } from '../lib/canvasApi';
import { LINK_STATUS_API } from '../lib/constants';
import {
  CanvasAssignment,
  CanvasAssignmentGroup,
  CanvasCourse,
  CanvasGradingPeriod,
  CanvasLatePolicy,
  CanvasModule,
  CanvasModuleItem,
  CanvasSubmission,
  CanvasUser,
  TeacherCourse,
} from '../lib/types';
import { teacherCourses } from './courses';
import { byAssignment, MissingByAssignment } from './email';
import { MAX_CHECKS, MarkupRow, UploadToCheck, gradedUploads, markupRows, uploadsToCheck } from './markup';
import { buildQueue, GradingRow, listWaiting, WaitItem, queueFromCounts, sortQueue } from './grading';
import { addDays } from '../lib/dates';
import { activeWeeksOf, Issue, runCheckup, sortIssues } from './checkup';
import { findLinks, isStale, LinkFinding, linkIssues, linkSources, pageSlugs, parseStatusPage, StatusList } from './links';
import { buildStudents, chunk, countsAsMissing, currentPeriod, pastDueIds, StudentRow } from './students';
import { byId } from './assignments';
import { rjPeriodWindow } from '../lib/rjGrading';
import { buildForecast, buildWeek, ForecastDay, WeekDay } from './week';
import {
  AssignmentCount,
  blankGrades,
  CanvasEnrollmentRow,
  CanvasSection,
  dueSoonIds,
  hardest,
  notPosted,
  QuizStats,
  recentIds,
  Result,
  results,
  Snapshot,
  snapshot,
  TurnIn,
  turnIns,
} from './gradesTab';

const PARALLEL = 3;
const MAX_MODULE_FETCHES = 30; // modules whose items Canvas left out, fetched one by one
const IDS_PER_REQUEST = 20;
const MAX_LINK_PAGES = 40; // 1.8: page bodies read per class for Links students can't open

/* 1.8: what Check-up says above the link items. */
export interface LinksMeta {
  /* false: Ed Tech's status list couldn't be read (not enrolled in the PD
     course, page missing, bad markers or JSON). Nothing is listed then. */
  available: boolean;
  generatedAt: number | null;
  stale: boolean; // more than 4 days old
  found: number; // links found, one per link per class
  loads: number; // of those, how many load for students
}

export interface CheckupOptions {
  /* read the bodies of pages in Modules (the full view does; the sidebar
     card doesn't, to keep the Dashboard light) */
  linkPages?: boolean;
  /* assignments due within this many days; null = whole course */
  linkDays?: number | null;
}

export interface Loaded<T> {
  value: T;
  /* classes whose data couldn't be read (shown as a note, not an error page) */
  failed: TeacherCourse[];
  /* true when a list was cut short at the page limit */
  partial: boolean;
}

interface CourseMissing {
  course: TeacherCourse;
  users: CanvasUser[];
  assignments: CanvasAssignment[];
  submissions: CanvasSubmission[];
  /* every submission for past-due work (active students), for the Grades tab */
  all: CanvasSubmission[];
  partial: boolean;
  periodKnown: boolean;
}

export class Loader {
  private memo = new Map<string, Promise<unknown>>();
  constructor(private now: () => Date = () => new Date()) {}

  reset(): void {
    this.memo.clear();
  }

  private once<T>(key: string, fn: () => Promise<T>): Promise<T> {
    let p = this.memo.get(key) as Promise<T> | undefined;
    if (!p) {
      p = fn();
      this.memo.set(key, p);
      p.catch(() => this.memo.delete(key));
    }
    return p;
  }

  private rawCourses(): Promise<CanvasCourse[]> {
    return this.once('courses', async () => {
      const { items } = await canvasGetAll<CanvasCourse>(
        '/api/v1/courses?enrollment_state=active&include[]=term&per_page=100'
      );
      return items;
    });
  }

  courses(excluded: string[] = [], allClasses = false): Promise<TeacherCourse[]> {
    return this.rawCourses().then((all) => teacherCourses(all, this.now(), excluded, allClasses));
  }

  assignments(cid: string): Promise<CanvasAssignment[]> {
    const id = assertId(cid);
    return this.once(`a:${id}`, async () => {
      const { items } = await canvasGetAll<CanvasAssignment>(
        `/api/v1/courses/${id}/assignments?include[]=all_dates&per_page=100`
      );
      return items;
    });
  }

  groups(cid: string): Promise<CanvasAssignmentGroup[]> {
    const id = assertId(cid);
    return this.once(`g:${id}`, async () => {
      const { items } = await canvasGetAll<CanvasAssignmentGroup>(
        `/api/v1/courses/${id}/assignment_groups?per_page=100`
      );
      return items;
    });
  }

  /* Active students only: the Test Student, dropped and concluded students are left out. */
  private users(cid: string): Promise<CanvasUser[]> {
    const id = assertId(cid);
    return this.once(`u:${id}`, async () => {
      const { items } = await canvasGetAll<CanvasUser>(
        `/api/v1/courses/${id}/users?enrollment_type[]=student&enrollment_state[]=active&include[]=email&per_page=100`
      );
      return items;
    });
  }

  private activeOnly(subs: CanvasSubmission[], users: CanvasUser[] | null): CanvasSubmission[] {
    if (!users) return subs;
    const ids = new Set(users.map((u) => String(u.id)));
    return subs.filter((s) => ids.has(String(s.user_id)));
  }

  private toGradeSubmissions(cid: string): Promise<{ subs: CanvasSubmission[]; partial: boolean }> {
    const id = assertId(cid);
    return this.once(`s:${id}`, async () => {
      const lists = await Promise.all(
        ['submitted', 'pending_review'].map((state) =>
          canvasGetAll<CanvasSubmission>(
            `/api/v1/courses/${id}/students/submissions?student_ids[]=all&enrollment_state=active&workflow_state=${state}&per_page=100`
          )
        )
      );
      return { subs: lists.flatMap((l) => l.items), partial: lists.some((l) => l.truncated) };
    });
  }

  async toGrade(courses: TeacherCourse[]): Promise<Loaded<GradingRow[]>> {
    const failed: TeacherCourse[] = [];
    let partial = false;
    const rows = await mapLimit(courses, PARALLEL, async (c) => {
      let assignments: CanvasAssignment[];
      try {
        assignments = await this.assignments(c.id);
      } catch {
        failed.push(c);
        return [];
      }
      try {
        const [r, users] = await Promise.all([
          this.toGradeSubmissions(c.id),
          this.users(c.id).catch(() => null),
        ]);
        partial ||= r.partial;
        return buildQueue(c, assignments, this.activeOnly(r.subs, users));
      } catch {
        return queueFromCounts(c, assignments);
      }
    });
    return { value: sortQueue(rows.flat()), failed, partial };
  }

  /* Modules with their items. Canvas leaves items out of very big modules;
     those are fetched one module at a time. */
  modules(cid: string): Promise<CanvasModule[]> {
    const id = assertId(cid);
    return this.once(`mod:${id}`, async () => {
      const { items, truncated } = await canvasGetAll<CanvasModule>(
        `/api/v1/courses/${id}/modules?include[]=items&per_page=100`
      );
      if (truncated) throw new Error('too many modules to check');
      if (items.filter((m) => !Array.isArray(m.items)).length > MAX_MODULE_FETCHES) throw new Error('too many modules to check');
      for (const m of items) {
        if (Array.isArray(m.items)) continue;
        const r = await canvasGetAll<CanvasModuleItem>(
          `/api/v1/courses/${id}/modules/${assertId(m.id)}/items?per_page=100`
        );
        if (r.truncated) throw new Error('too many module items to check');
        m.items = r.items;
      }
      return items;
    });
  }

  /* true/false for "Automatically apply grade for missing submissions";
     a course that never saved a late policy has it off. */
  missingPolicyOn(cid: string): Promise<boolean> {
    const id = assertId(cid);
    return this.once(`lp:${id}`, async () => {
      try {
        const r = await canvasGet<CanvasLatePolicy>(`/api/v1/courses/${id}/late_policy`);
        return !!r?.late_policy?.missing_submission_deduction_enabled;
      } catch (e) {
        if ((e as { status?: number }).status === 404) return false;
        throw e;
      }
    });
  }

  /* Submissions (active students, graded assignments) waiting 7+ days,
     per assignment, oldest first. */
  private async waiting7(c: TeacherCourse): Promise<WaitItem[]> {
    const [assignments, r, users] = await Promise.all([
      this.assignments(c.id),
      this.toGradeSubmissions(c.id),
      this.users(c.id).catch(() => null),
    ]);
    return listWaiting(assignments, this.activeOnly(r.subs, users), addDays(this.now(), -7));
  }

  /* A Baseline fact that couldn't be read stays "unknown" (null) for the
     rest of this page, instead of being asked for again on every view. */
  private soft<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
    return this.once(`soft:${key}`, () => fn().catch(() => null));
  }

  /* `allCourses`: every class shown to this teacher, so a one-class view
     still knows which weeks are breaks. */
  async checkup(
    courses: TeacherCourse[],
    ignored: Set<string>,
    off: string[] = [],
    allCourses: TeacherCourse[] = courses,
    opts: CheckupOptions = {}
  ): Promise<Loaded<Issue[]> & { links?: LinksMeta }> {
    const skip = new Set(off);
    const failed: TeacherCourse[] = [];
    const now = this.now();
    // 1.8: Ed Tech's status list first. Unreadable → nothing is classified.
    const wantLinks = !skip.has('student_links');
    const list = wantLinks ? await this.linkStatus() : null;
    let partial = false;
    let found = 0;
    let loads = 0;
    // Weeks with anything due in any of this teacher's classes (breaks have none).
    const lists = await Promise.all(allCourses.map((c) => this.assignments(c.id).catch(() => [] as CanvasAssignment[])));
    const activeWeeks = activeWeeksOf(lists);
    const all = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const [a, g] = await Promise.all([this.assignments(c.id), this.groups(c.id)]);
        // Each extra check is skipped (not guessed) if Canvas won't say.
        // Checks turned off in Settings don't ask Canvas for anything.
        const [modules, missingPolicyOn, waitingList] = await Promise.all([
          skip.has('not_in_module') ? null : this.soft(`mod:${c.id}`, () => this.modules(c.id)),
          skip.has('missing_policy') ? null : this.soft(`lp:${c.id}`, () => this.missingPolicyOn(c.id)),
          skip.has('grading_waiting') ? null : this.soft(`w7:${c.id}`, () => this.waiting7(c)),
        ]);
        const issues = runCheckup(c, a, g, now, { modules, missingPolicyOn, waitingList, activeWeeks }).filter((i) => !skip.has(i.rule));
        if (list) {
          try {
            const r = await this.courseLinks(c, list, now, opts);
            partial ||= r.partial;
            found += r.findings.length;
            loads += r.findings.filter((f) => f.status === 'loads').length;
            issues.push(...linkIssues(c, r.findings));
          } catch {
            partial = true;
          }
        }
        return issues;
      } catch {
        failed.push(c);
        return [];
      }
    });
    const links: LinksMeta | undefined = !wantLinks
      ? undefined
      : list
        ? { available: true, generatedAt: list.generatedAt, stale: isStale(list, now), found, loads }
        : { available: false, generatedAt: null, stale: false, found: 0, loads: 0 };
    return { value: sortIssues(all.flat().filter((i) => !ignored.has(i.key))), failed, partial, links };
  }

  /* ---------- 1.8: Links students can't open ---------- */

  /* Ed Tech's status list, once per panel session (Refresh reads it again).
     Any error, a missing page or a bad body is null: "isn't available",
     never "loads". */
  linkStatus(): Promise<StatusList | null> {
    return this.once('linkstatus', async () => {
      try {
        const r = await canvasGet<{ body?: unknown }>(LINK_STATUS_API);
        return parseStatusPage(r?.body);
      } catch {
        return null;
      }
    });
  }

  /* One page's body (HTML as a string; only searched with regular expressions). */
  private pageBody(cid: string, slug: string): Promise<string | null> {
    const id = assertId(cid);
    const sl = assertSlug(slug);
    return this.once(`pg:${id}:${sl}`, async () => {
      try {
        const r = await canvasGet<{ body?: unknown }>(`/api/v1/courses/${id}/pages/${sl}`);
        return typeof r?.body === 'string' ? r.body : '';
      } catch {
        return null;
      }
    });
  }

  private async courseLinks(
    c: TeacherCourse,
    list: StatusList,
    now: Date,
    opts: CheckupOptions
  ): Promise<{ findings: LinkFinding[]; partial: boolean }> {
    const assignments = await this.assignments(c.id);
    let partial = false;
    let modules: CanvasModule[] | null = null;
    try {
      modules = await this.modules(c.id);
    } catch {
      partial = true; // pages and module links couldn't be read for this class
    }
    const pages = new Map<string, string | null>();
    if (opts.linkPages && modules) {
      const slugs = pageSlugs(modules);
      if (slugs.length > MAX_LINK_PAGES) partial = true;
      const read = slugs.slice(0, MAX_LINK_PAGES);
      const bodies = await mapLimit(read, 2, (sl) => this.pageBody(c.id, sl));
      read.forEach((sl, i) => {
        if (bodies[i] === null) partial = true;
        pages.set(sl, bodies[i]);
      });
    }
    const days = opts.linkDays === undefined ? 7 : opts.linkDays;
    return { findings: findLinks(linkSources(assignments, modules, pages, now, days), list, now), partial };
  }

  private async period(cid: string, semester?: 1 | 2): Promise<CanvasGradingPeriod | null> {
    const id = assertId(cid);
    try {
      const r = await this.once(`p:${id}`, () =>
        canvasGet<{ grading_periods?: CanvasGradingPeriod[] }>(
          `/api/v1/courses/${id}/grading_periods?per_page=100`
        )
      );
      // 1.9: Canvas has no grading periods at RJ; use RJ's own (rjGrading.ts)
      return currentPeriod(r?.grading_periods ?? [], this.now()) ?? rjPeriodWindow(this.now(), undefined, semester);
    } catch {
      return rjPeriodWindow(this.now(), undefined, semester); // no access: RJ's own grading period, or the whole course outside the table
    }
  }

  /* Every submission Canvas flags Missing, whatever its state: Canvas's
     missing-submission policy grades missing work (state "graded") but keeps
     the Missing flag, and so does a teacher's own "Missing" mark with a 0.
     Plus a 0 typed in for online work never turned in (see countsAsMissing). */
  private missing(c: TeacherCourse): Promise<CourseMissing> {
    const id = assertId(c.id);
    return this.once(`m:${id}`, async () => {
      const [assignments, period, users] = await Promise.all([
        this.assignments(id),
        this.period(id, c.semester),
        this.users(id),
      ]);
      const ids = pastDueIds(assignments, period, this.now());
      const submissions: CanvasSubmission[] = [];
      const all: CanvasSubmission[] = [];
      const map = byId(assignments);
      let partial = false;
      for (const part of chunk(ids, IDS_PER_REQUEST)) {
        const q = part.map((a) => `assignment_ids[]=${assertId(a)}`).join('&');
        const r = await canvasGetAll<CanvasSubmission>(
          `/api/v1/courses/${id}/students/submissions?student_ids[]=all&enrollment_state=active&${q}&per_page=100`
        );
        partial ||= r.truncated;
        all.push(...r.items);
        submissions.push(...r.items.filter((s) => countsAsMissing(s, map.get(String(s.assignment_id)), this.now())));
      }
      return { course: c, users, assignments, submissions, all: this.activeOnly(all, users), partial, periodKnown: !!period };
    });
  }

  async students(
    courses: TeacherCourse[],
    threshold: number
  ): Promise<Loaded<StudentRow[]> & { periodKnown: boolean }> {
    const failed: TeacherCourse[] = [];
    let partial = false;
    let periodKnown = true;
    const rows = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const m = await this.missing(c);
        partial ||= m.partial;
        periodKnown &&= m.periodKnown;
        return buildStudents(c, m.users, m.submissions, m.assignments, threshold, this.now());
      } catch {
        failed.push(c);
        return [];
      }
    });
    return { value: rows.flat(), failed, partial, periodKnown };
  }

  /* 1.8: everyone missing each assignment this grading period (not just
     students at the threshold), for "Email the N who haven't turned it in".
     Same data as students(), so no extra requests. */
  async missingAssignments(courses: TeacherCourse[]): Promise<Loaded<MissingByAssignment[]>> {
    const failed: TeacherCourse[] = [];
    let partial = false;
    const rows = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const m = await this.missing(c);
        partial ||= m.partial;
        return buildStudents(c, m.users, m.submissions, m.assignments, 1, this.now());
      } catch {
        failed.push(c);
        return [];
      }
    });
    return { value: byAssignment(rows.flat()), failed, partial };
  }

  /* ---------- 1.5: Grades tab ---------- */

  private enrollments(cid: string): Promise<CanvasEnrollmentRow[]> {
    const id = assertId(cid);
    return this.once(`e:${id}`, async () => {
      const { items } = await canvasGetAll<CanvasEnrollmentRow>(
        `/api/v1/courses/${id}/enrollments?type[]=StudentEnrollment&state[]=active&per_page=100`
      );
      return items;
    });
  }

  private sections(cid: string): Promise<CanvasSection[]> {
    const id = assertId(cid);
    return this.once(`sec:${id}`, async () => (await canvasGetAll<CanvasSection>(`/api/v1/courses/${id}/sections?per_page=100`)).items);
  }

  /* Submissions for a few assignments (active students). */
  private subsFor(cid: string, ids: string[], key: string): Promise<CanvasSubmission[]> {
    const id = assertId(cid);
    return this.once(`${key}:${id}:${ids.join(',')}`, async () => {
      const out: CanvasSubmission[] = [];
      for (const part of chunk(ids, IDS_PER_REQUEST)) {
        const q = part.map((a) => `assignment_ids[]=${assertId(a)}`).join('&');
        out.push(...(await canvasGetAll<CanvasSubmission>(`/api/v1/courses/${id}/students/submissions?student_ids[]=all&enrollment_state=active&${q}&per_page=100`)).items);
      }
      return out;
    });
  }

  private quizStats(cid: string, qid: string): Promise<QuizStats | null> {
    const id = assertId(cid);
    const q = assertId(qid);
    return this.once(`qs:${id}:${q}`, async () => {
      try {
        const r = await canvasGet<{ quiz_statistics?: QuizStats[] }>(`/api/v1/courses/${id}/quizzes/${q}/statistics`);
        return r?.quiz_statistics?.[0] ?? null;
      } catch {
        return null; // too many submissions for Canvas to summarize, or no access
      }
    });
  }

  async readiness(courses: TeacherCourse[]): Promise<Loaded<{ blank: AssignmentCount[]; hidden: AssignmentCount[] }>> {
    const failed: TeacherCourse[] = [];
    let partial = false;
    const parts = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const m = await this.missing(c);
        partial ||= m.partial;
        return { blank: blankGrades(c, m.assignments, m.all, this.now()), hidden: notPosted(c, m.assignments, m.all) };
      } catch {
        failed.push(c);
        return { blank: [], hidden: [] };
      }
    });
    return { value: { blank: parts.flatMap((p) => p.blank), hidden: parts.flatMap((p) => p.hidden) }, failed, partial };
  }

  async snapshots(courses: TeacherCourse[]): Promise<Loaded<Snapshot[]>> {
    const failed: TeacherCourse[] = [];
    const out = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const [e, s] = await Promise.all([this.enrollments(c.id), this.sections(c.id).catch(() => [] as CanvasSection[])]);
        return [snapshot(c, e, s, this.now())];
      } catch {
        failed.push(c);
        return [];
      }
    });
    return { value: out.flat(), failed, partial: false };
  }

  async turnIns(courses: TeacherCourse[]): Promise<Loaded<TurnIn[]>> {
    const failed: TeacherCourse[] = [];
    const out = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const [a, users] = await Promise.all([this.assignments(c.id), this.users(c.id)]);
        const ids = dueSoonIds(a, this.now());
        if (!ids.length) return [];
        const subs = this.activeOnly(await this.subsFor(c.id, ids, 'soon'), users);
        return turnIns(c, a, subs, users.length, this.now());
      } catch {
        failed.push(c);
        return [];
      }
    });
    return { value: out.flat(), failed, partial: false };
  }

  async results(courses: TeacherCourse[], days = 14): Promise<Loaded<Result[]>> {
    const failed: TeacherCourse[] = [];
    const out = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const [a, users] = await Promise.all([this.assignments(c.id), this.users(c.id)]);
        const ids = recentIds(a, this.now(), days);
        if (!ids.length) return [];
        const subs = this.activeOnly(await this.subsFor(c.id, ids, 'res'), users);
        const list = results(c, a, subs, this.now(), days);
        for (const r of list.slice(0, 6)) if (r.quizId) r.hardest = hardest(await this.quizStats(c.id, r.quizId));
        return list;
      } catch {
        failed.push(c);
        return [];
      }
    });
    return { value: out.flat().sort((x, y) => (y.dueAt?.getTime() ?? 0) - (x.dueAt?.getTime() ?? 0)), failed, partial: false };
  }

  /* 1.7 (option): who hasn't opened your SpeedGrader markup on uploads graded
     in the last `days` days. Uses the same submissions as Recent results, so
     it adds only the read checks, a few at a time and at most MAX_CHECKS. */
  async markup(courses: TeacherCourse[], days = 14): Promise<Loaded<{ rows: MarkupRow[]; checked: number; capped: boolean }>> {
    const failed: TeacherCourse[] = [];
    const assignments = new Map<string, CanvasAssignment>();
    const names = new Map<string, string>();
    const todo = (
      await mapLimit(courses, PARALLEL, async (c) => {
        try {
          const [a, users] = await Promise.all([this.assignments(c.id), this.users(c.id)]);
          for (const x of a) assignments.set(`${c.id}:${x.id}`, x);
          for (const u of users) names.set(`${c.id}:${u.id}`, u.name);
          const ids = recentIds(a, this.now(), days);
          if (!ids.length) return [] as UploadToCheck[];
          return uploadsToCheck(c, ids, await this.subsFor(c.id, ids, 'res'), users);
        } catch {
          failed.push(c);
          return [] as UploadToCheck[];
        }
      })
    ).flat();
    const capped = todo.length > MAX_CHECKS;
    const checks = await mapLimit(todo.slice(0, MAX_CHECKS), 4, async (t) => {
      try {
        const r = await canvasGet<{ read?: unknown }>(
          `/api/v1/courses/${assertId(t.course.id)}/assignments/${assertId(t.assignmentId)}/submissions/${assertId(t.userId)}/document_annotations/read`
        );
        return { ...t, read: typeof r?.read === 'boolean' ? r.read : null };
      } catch {
        return { ...t, read: null };
      }
    });
    return {
      value: { rows: markupRows(checks, assignments, names), checked: checks.filter((c) => c.read !== null).length, capped },
      failed,
      partial: capped,
    };
  }

  /* 1.7: how many uploads were graded in the window (for the "turn it on?" hint). */
  async gradedUploadCount(courses: TeacherCourse[], days = 14): Promise<number> {
    const counts = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const a = await this.assignments(c.id);
        const ids = recentIds(a, this.now(), days);
        return ids.length ? gradedUploads(await this.subsFor(c.id, ids, 'res')) : 0;
      } catch {
        return 0;
      }
    });
    return counts.reduce((x, y) => x + y, 0);
  }

  /* 1.5 widget: the latest Canvas (classic) quiz graded in the last 14 days,
     with every question's share of students who got it right, in question
     order. When there's no classic quiz, the latest New Quiz (its question
     data lives in its Reports, which Canvas doesn't share), else null. */
  async quizCheck(courses: TeacherCourse[]): Promise<Loaded<{ result: Result; questions: Array<{ position: number; text: string; correct: number }> } | null>> {
    const r = await this.results(courses);
    const quiz = r.value.find((x) => x.quizId);
    if (!quiz) {
      const nq = r.value.find((x) => x.newQuiz);
      return { value: nq ? { result: nq, questions: [] } : null, failed: r.failed, partial: false };
    }
    const stats = await this.quizStats(quiz.course.id, quiz.quizId!);
    const questions = hardest(stats, 500).sort((a, b) => a.position - b.position);
    return { value: { result: quiz, questions }, failed: r.failed, partial: false };
  }

  /* 1.5 widget: missing assignments in each class (active students only). */
  async missingByClass(courses: TeacherCourse[]): Promise<Loaded<Array<{ course: TeacherCourse; missing: number; students: number }>>> {
    const failed: TeacherCourse[] = [];
    let partial = false;
    const out = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const m = await this.missing(c);
        partial ||= m.partial;
        const active = new Set(m.users.map((u) => String(u.id)));
        const subs = m.submissions.filter((x) => active.has(String(x.user_id)));
        return [{ course: c, missing: subs.length, students: new Set(subs.map((x) => String(x.user_id))).size }];
      } catch {
        failed.push(c);
        return [];
      }
    });
    return { value: out.flat(), failed, partial };
  }

  /* Grading coming in over the next 14 days (see buildForecast). */
  async forecast(courses: TeacherCourse[], days = 14): Promise<Loaded<ForecastDay[]>> {
    const failed: TeacherCourse[] = [];
    const data = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const [assignments, users] = await Promise.all([this.assignments(c.id), this.users(c.id)]);
        return { course: c, assignments, students: users.length };
      } catch {
        failed.push(c);
        return { course: c, assignments: [], students: 0 };
      }
    });
    return { value: buildForecast(data, this.now(), days), failed, partial: false };
  }

  async week(courses: TeacherCourse[], days = 7): Promise<Loaded<WeekDay[]>> {
    const failed: TeacherCourse[] = [];
    const data = await mapLimit(courses, PARALLEL, async (c) => {
      try {
        const [assignments, groups] = await Promise.all([this.assignments(c.id), this.groups(c.id).catch(() => undefined)]);
        return { course: c, assignments, groups };
      } catch {
        failed.push(c);
        return { course: c, assignments: [] };
      }
    });
    return { value: buildWeek(data, this.now(), days), failed, partial: false };
  }
}
