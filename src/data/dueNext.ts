/*
  "Due next" for one class: the next few published, graded assignments due
  from now on. A teacher's own due dates can differ by section, so each
  assignment counts at its earliest due date still to come.
  Pure function: no network, no DOM.
*/
import { CanvasAssignment } from '../lib/types';
import { parse } from '../lib/dates';

export interface DueItem {
  assignmentId: string;
  name: string;
  due: Date;
}

/* The earliest due date (any section) at or after now, or null. */
export function nextDueDate(a: CanvasAssignment, now: Date): Date | null {
  const dates = (a.all_dates?.length ? a.all_dates.map((d) => d.due_at) : [a.due_at])
    .map((d) => parse(d))
    .filter((d): d is Date => !!d && d.getTime() >= now.getTime())
    .sort((x, y) => x.getTime() - y.getTime());
  return dates[0] ?? null;
}

export function dueNext(assignments: CanvasAssignment[], now: Date = new Date(), limit = 3, withinDays = Infinity): DueItem[] {
  const until = now.getTime() + withinDays * 86400000;
  return assignments
    .filter((a) => a.published && a.grading_type !== 'not_graded')
    .map((a) => ({ a, due: nextDueDate(a, now) }))
    .filter((x): x is { a: CanvasAssignment; due: Date } => !!x.due && x.due.getTime() <= until)
    .sort((x, y) => x.due.getTime() - y.due.getTime() || x.a.name.localeCompare(y.a.name))
    .slice(0, limit)
    .map(({ a, due }) => ({ assignmentId: String(a.id), name: a.name, due }));
}

/* Per class: submissions waiting to be graded, and students at or over the
   missing threshold. Counts only. */
export function countByCourse<T extends { course: { id: string } }>(rows: T[], weight: (r: T) => number = () => 1): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.course.id, (out.get(r.course.id) ?? 0) + weight(r));
  return out;
}

/* "Today", "Tomorrow", "Thu", or "Dec 9" a week or more out. */
export function dayLabel(due: Date, now: Date = new Date()): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(due) - day(now)) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff < 6) return due.toLocaleDateString('en-US', { weekday: 'short' });
  return due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
