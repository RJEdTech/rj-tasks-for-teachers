/*
  1.5: tests and big projects, the same rule students see in RJ Tasks for
  Students: one item worth at least 5% of the class grade after category
  weights. A student's share is figured from the points graded so far, so
  here each item is measured against the work due on or before its own due
  date: what the class grade looks like when that item lands.
  Pure function, no network.
*/
import { CanvasAssignment, CanvasAssignmentGroup } from '../lib/types';
import { dueDates, isGraded } from './assignments';

export const BIG_SHARE = 0.05;

export function shares(assignments: CanvasAssignment[], groups: CanvasAssignmentGroup[], weighted: boolean): Map<string, number> {
  const counted = assignments.filter((a) => a.published && isGraded(a) && (a.points_possible ?? 0) > 0);
  const firstDue = (a: CanvasAssignment) => Math.min(...dueDates(a).map((d) => d.getTime()), Infinity);
  const out = new Map<string, number>();
  for (const a of counted) {
    const when = firstDue(a);
    if (!isFinite(when)) continue;
    const upTo = counted.filter((x) => firstDue(x) <= when);
    const pts = (gid: string | null) => upTo.filter((x) => x.assignment_group_id === gid).reduce((s, x) => s + (x.points_possible ?? 0), 0);
    let share: number | null = null;
    if (!weighted) {
      const all = upTo.reduce((s, x) => s + (x.points_possible ?? 0), 0);
      share = all > 0 ? (a.points_possible ?? 0) / all : null;
    } else {
      const g = groups.find((x) => String(x.id) === String(a.assignment_group_id));
      const inUse = groups.filter((x) => pts(String(x.id)) > 0).reduce((s, x) => s + (x.group_weight || 0), 0);
      const gp = pts(a.assignment_group_id);
      if (g && (g.group_weight ?? 0) > 0 && inUse > 0 && gp > 0) share = ((g.group_weight ?? 0) / inUse) * ((a.points_possible ?? 0) / gp);
    }
    if (share !== null) out.set(String(a.id), Math.min(1, share));
  }
  return out;
}
