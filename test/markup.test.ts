/* 1.7: Markup not opened yet (an option, off by default). */
import { gradedUploads, markupRows, uploadsToCheck } from '../src/data/markup';
import { clean, DEFAULTS } from '../src/lib/settings';
import { resolveApiUrl } from '../src/lib/canvasApi';
import { CanvasAssignment, CanvasSubmission, TeacherCourse } from '../src/lib/types';

const course = { id: '101', code: 'ALG 1', name: 'Algebra 1' } as unknown as TeacherCourse;
const users = [
  { id: '1', name: 'Avery Cole' },
  { id: '2', name: 'Blake Diaz' },
  { id: '3', name: 'Casey Ellis' },
] as never[];
const sub = (aid: string, uid: string, extra: Partial<CanvasSubmission> = {}): CanvasSubmission => ({
  assignment_id: aid,
  user_id: uid,
  workflow_state: 'graded',
  submitted_at: '2026-12-01T10:00:00Z',
  submission_type: 'online_upload',
  ...extra,
});

describe('which papers get checked', () => {
  it('only graded uploads by active students on the recent assignments', () => {
    const subs = [
      sub('10', '1'),
      sub('10', '2'),
      sub('10', '3', { submission_type: 'online_text_entry' }), // typed in Canvas: no markup
      sub('10', '1'), // duplicate
      sub('11', '1'), // not a recent assignment
      sub('10', '9'), // dropped student
      sub('10', '2', { workflow_state: 'submitted' }), // not graded yet (a second record)
      sub('12', '3', { excused: true }),
    ];
    const todo = uploadsToCheck(course, ['10', '12'], subs, users);
    expect(todo.map((t) => `${t.assignmentId}:${t.userId}`)).toEqual(['10:1', '10:2']);
  });

  it('counts graded uploads for the "turn it on?" line', () => {
    expect(gradedUploads([sub('10', '1'), sub('10', '2', { submission_type: 'online_quiz' }), sub('10', '3', { workflow_state: 'submitted' })])).toBe(1);
  });
});

describe('rows', () => {
  const assignments = new Map<string, CanvasAssignment>([
    ['101:10', { id: '10', name: 'Essay draft', due_at: '2026-12-01T06:59:00Z' } as CanvasAssignment],
    ['101:12', { id: '12', name: 'Lab report', due_at: '2026-12-03T06:59:00Z' } as CanvasAssignment],
  ]);
  const names = new Map([
    ['101:1', 'Avery Cole'],
    ['101:2', 'Blake Diaz'],
    ['101:3', 'Casey Ellis'],
  ]);
  const c = (aid: string, uid: string, read: boolean | null) => ({ course, assignmentId: aid, userId: uid, read });

  it('lists only assignments with unopened markup, newest first, names sorted', () => {
    const rows = markupRows([c('10', '2', false), c('10', '1', false), c('10', '3', true), c('12', '1', false), c('12', '2', true)], assignments, names);
    expect(rows.map((r) => r.name)).toEqual(['Lab report', 'Essay draft']);
    expect(rows[1].unopened.map((p) => p.name)).toEqual(['Avery Cole', 'Blake Diaz']);
    expect(rows[1].checked).toBe(3);
  });

  it('leaves out papers that could not be checked, and shows nothing when all are opened', () => {
    expect(markupRows([c('10', '1', true), c('10', '2', null)], assignments, names)).toEqual([]);
    const rows = markupRows([c('10', '1', false), c('10', '2', null)], assignments, names);
    expect(rows[0].checked).toBe(1);
  });
});

describe('setting and endpoint', () => {
  it('is off by default and survives a bad value', () => {
    expect(DEFAULTS.markupCheck).toBe(false);
    expect(clean({}).markupCheck).toBe(false);
    expect(clean({ markupCheck: 'yes' }).markupCheck).toBe(false);
    expect(clean({ markupCheck: true }).markupCheck).toBe(true);
  });

  it('the read check is an allowed Canvas path; nearby paths are not', () => {
    expect(() => resolveApiUrl('/api/v1/courses/101/assignments/10/submissions/1/document_annotations/read')).not.toThrow();
    expect(() => resolveApiUrl('/api/v1/courses/101/assignments/10/submissions/1/read')).toThrow();
    expect(() => resolveApiUrl('/api/v1/courses/101/assignments/10/submissions/1/document_annotations')).toThrow();
  });
});
