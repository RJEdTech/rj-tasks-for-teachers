/*
  1.7: Markup not opened yet (an option, off by default).

  Jason (Dec 6, 2026): "for teachers who do markup, they would love that."

  Canvas tells a teacher one thing about whether a student opened feedback:
  whether they have opened the SpeedGrader markup (DocViewer annotations) on
  an uploaded file. GET .../submissions/:student/document_annotations/read
  answers {read} for that student (canvas-lms submissions_api_controller,
  document_annotations_read_state). With no markup it answers read: true, so
  only real, unopened markup is ever flagged.

  Canvas does not share whether a student read comments, rubric scores or a
  grade (its unread counts are for whoever is asking), so this covers markup
  only, and says so.

  Speed: it runs only when the teacher turns it on and opens the Grades tab;
  it checks only uploads graded in the window, at most MAX_CHECKS per load,
  a few at a time.
*/
import { CanvasAssignment, CanvasSubmission, CanvasUser, TeacherCourse } from '../lib/types';
import { parse } from '../lib/dates';

export const MAX_CHECKS = 250;

export interface UploadToCheck {
  course: TeacherCourse;
  assignmentId: string;
  userId: string;
}

export interface MarkupRow {
  course: TeacherCourse;
  assignmentId: string;
  name: string;
  dueAt: Date | null;
  checked: number; // graded uploads looked at
  unopened: Array<{ id: string; name: string }>;
}

/* Graded uploads by active students on the given assignments. */
export function uploadsToCheck(
  course: TeacherCourse,
  assignmentIds: string[],
  subs: CanvasSubmission[],
  users: CanvasUser[]
): UploadToCheck[] {
  const ids = new Set(assignmentIds);
  const active = new Set(users.map((u) => String(u.id)));
  const seen = new Set<string>();
  const out: UploadToCheck[] = [];
  for (const s of subs) {
    const aid = String(s.assignment_id);
    const uid = String(s.user_id);
    if (!ids.has(aid) || !active.has(uid)) continue;
    if (s.submission_type !== 'online_upload') continue;
    if (s.workflow_state !== 'graded' || s.excused) continue;
    const key = `${aid}:${uid}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ course, assignmentId: aid, userId: uid });
  }
  return out;
}

/* One row per assignment with at least one student who hasn't opened the markup. */
export function markupRows(
  checks: Array<UploadToCheck & { read: boolean | null }>,
  assignments: Map<string, CanvasAssignment>,
  names: Map<string, string>
): MarkupRow[] {
  const rows = new Map<string, MarkupRow>();
  for (const c of checks) {
    const key = `${c.course.id}:${c.assignmentId}`;
    let row = rows.get(key);
    if (!row) {
      const a = assignments.get(key);
      row = {
        course: c.course,
        assignmentId: c.assignmentId,
        name: a?.name ?? 'Assignment',
        dueAt: parse(a?.due_at ?? null),
        checked: 0,
        unopened: [],
      };
      rows.set(key, row);
    }
    if (c.read === null) continue; // couldn't check this one
    row.checked++;
    if (!c.read) row.unopened.push({ id: c.userId, name: names.get(`${c.course.id}:${c.userId}`) ?? 'Student' });
  }
  return [...rows.values()]
    .filter((r) => r.unopened.length)
    .map((r) => ({ ...r, unopened: r.unopened.sort((x, y) => x.name.localeCompare(y.name)) }))
    .sort((x, y) => (y.dueAt?.getTime() ?? 0) - (x.dueAt?.getTime() ?? 0));
}

/* For the "turn it on?" hint: does this teacher grade uploads at all? */
export function gradedUploads(subs: CanvasSubmission[]): number {
  return subs.filter((s) => s.submission_type === 'online_upload' && s.workflow_state === 'graded').length;
}
