/*
  1.8: Email students about missing work, from Outlook.

  Jason (Dec 6, 2026): like the Gradebook's "Message Students Who...", an
  option to email all students missing an assignment, or just one student.

  RJ Tasks for Teachers still only reads from Canvas. These build a mailto:
  link that opens a new message in the teacher's own mail app (Outlook on RJ
  laptops) with the addresses, subject and a starting message filled in. The
  teacher edits and sends it; nothing is sent by RJ Tasks.
  - Several students: they go in BCC, so no student sees the others.
  - One student: To: that student, and the message lists their own missing work.
  - Addresses come only from Canvas (the teacher must be allowed to see them);
    nothing is ever guessed from a name.
*/
import { TeacherCourse } from '../lib/types';
import { formatDay } from '../lib/dates';
import { MissingItem, StudentRow } from './students';

/* Some mail apps cut a mailto: link that's much longer than this. */
export const MAX_MAILTO = 1900;

export interface MissingByAssignment {
  course: TeacherCourse;
  assignmentId: string;
  name: string;
  dueAt: Date | null;
  students: Array<{ userId: string; name: string; sortableName: string; email: string | null }>;
}

/* Turn per-student rows (threshold 1) into one entry per assignment, newest due first. */
export function byAssignment(rows: StudentRow[]): MissingByAssignment[] {
  const map = new Map<string, MissingByAssignment>();
  for (const r of rows)
    for (const m of r.missing) {
      const key = `${r.course.id}:${m.assignmentId}`;
      let e = map.get(key);
      if (!e) {
        e = { course: r.course, assignmentId: m.assignmentId, name: m.name, dueAt: m.dueAt, students: [] };
        map.set(key, e);
      }
      // a student's own due date can differ; keep the latest for the heading
      if (m.dueAt && (!e.dueAt || m.dueAt > e.dueAt)) e.dueAt = m.dueAt;
      e.students.push({ userId: r.userId, name: r.name, sortableName: r.sortableName, email: r.email ?? null });
    }
  return [...map.values()]
    .map((e) => ({ ...e, students: e.students.sort((a, b) => a.sortableName.localeCompare(b.sortableName)) }))
    .sort((a, b) => (b.dueAt?.getTime() ?? 0) - (a.dueAt?.getTime() ?? 0));
}

/* "Ellis, Casey" -> "Casey"; "Casey Ellis" -> "Casey". */
export function firstName(name: string, sortable?: string): string {
  const s = sortable && sortable.includes(',') ? sortable.split(',')[1].trim() : '';
  return (s || name.trim()).split(/\s+/)[0] || name;
}

const courseName = (c: TeacherCourse) => c.name || c.code;
const enc = encodeURIComponent;

function link(to: string[], bcc: string[], subject: string, body: string): string {
  const q = [`subject=${enc(subject)}`, `body=${enc(body)}`];
  if (bcc.length) q.unshift(`bcc=${bcc.map(enc).join(',')}`);
  return `mailto:${to.map(enc).join(',')}?${q.join('&')}`;
}

export interface Draft {
  href: string;
  /* addresses that had to be left out of the link because it got too long (copy them instead) */
  overflow: string[];
  count: number;
}

/* One message to everyone missing this assignment, in BCC. */
export function assignmentDraft(a: MissingByAssignment): Draft | null {
  const emails = [...new Set(a.students.map((s) => s.email).filter((e): e is string => !!e))];
  if (!emails.length) return null;
  const subject = `Missing: ${a.name} (${courseName(a.course)})`;
  const due = a.dueAt ? ` It was due ${formatDay(a.dueAt)}.` : '';
  const body =
    `Hi,\n\nI don't have your ${a.name} for ${courseName(a.course)} yet.${due} ` +
    `Please turn it in on Canvas as soon as you can, or come see me if you need help.\n\n`;
  let href = link([], emails, subject, body);
  if (href.length <= MAX_MAILTO) return { href, overflow: [], count: emails.length };
  // too long for some mail apps: open it without BCC; the addresses get copied
  href = link([], [], subject, body);
  return { href, overflow: emails, count: emails.length };
}

/* One message to one student, listing their own missing work in that class. */
export function studentDraft(r: Pick<StudentRow, 'course' | 'name' | 'sortableName' | 'email'> & { missing: MissingItem[] }): Draft | null {
  if (!r.email) return null;
  const items = r.missing.map((m) => `- ${m.name}${m.dueAt ? ` (due ${formatDay(m.dueAt)})` : ''}`);
  const subject = `Missing work in ${courseName(r.course)}`;
  const intro = `Hi ${firstName(r.name, r.sortableName)},\n\nCanvas shows ${r.missing.length === 1 ? 'this' : 'these'} as missing in ${courseName(r.course)}:\n`;
  const outro = `\n\nPlease turn ${r.missing.length === 1 ? 'it' : 'them'} in on Canvas as soon as you can, or come see me if you need help.\n\n`;
  let shown = items.length;
  let href = link([r.email], [], subject, intro + items.join('\n') + outro);
  // a very long list: keep the first ones and say how many more
  while (href.length > MAX_MAILTO && shown > 1) {
    shown--;
    href = link([r.email], [], subject, intro + items.slice(0, shown).join('\n') + `\n- and ${items.length - shown} more in Canvas` + outro);
  }
  return { href, overflow: [], count: 1 };
}
