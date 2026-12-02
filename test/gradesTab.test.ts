import { blankGrades, hardest, letterOf, notPosted, plainText, results, snapshot, turnIns } from '../src/data/gradesTab';
import { CanvasAssignment, CanvasSubmission, TeacherCourse } from '../src/lib/types';

const course: TeacherCourse = { id: '101', name: 'Algebra 1', code: 'ALG 1', weighted: false };
const now = new Date('2026-12-02T17:00:00Z');
const asg = (o: Partial<CanvasAssignment>): CanvasAssignment => ({
  id: '1', name: 'A', published: true, due_at: '2026-11-30T06:59:00Z', points_possible: 10, grading_type: 'points', assignment_group_id: '1', submission_types: ['on_paper'], ...o,
});
const sub = (o: Partial<CanvasSubmission>): CanvasSubmission => ({
  assignment_id: '1', user_id: '1', workflow_state: 'unsubmitted', submitted_at: null, score: null, ...o,
});

describe('readiness', () => {
  test('blank grades: past due, no score, nothing turned in; excused, missing and future left out', () => {
    const a = [asg({ id: '1', name: 'Paper quiz' }), asg({ id: '2', name: 'Next week', due_at: '2026-12-09T06:59:00Z' })];
    const s = [
      sub({ user_id: '1' }),
      sub({ user_id: '2' }),
      sub({ user_id: '3', excused: true }),
      sub({ user_id: '4', missing: true }),
      sub({ user_id: '5', score: 8, workflow_state: 'graded' }),
      sub({ user_id: '6', workflow_state: 'submitted', submitted_at: '2026-11-29T00:00:00Z' }),
      sub({ assignment_id: '2', user_id: '1' }),
    ];
    const r = blankGrades(course, a, s, now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: 'Paper quiz', n: 2 });
  });

  test('not posted: graded with no posted_at', () => {
    const r = notPosted(course, [asg({ id: '1', name: 'Essay' })], [
      sub({ user_id: '1', workflow_state: 'graded', score: 9, posted_at: null }),
      sub({ user_id: '2', workflow_state: 'graded', score: 7, posted_at: '2026-12-01T00:00:00Z' }),
      sub({ user_id: '3' }),
    ]);
    expect(r).toEqual([expect.objectContaining({ name: 'Essay', n: 1 })]);
  });
});

describe('class snapshot', () => {
  const enr = [
    { user_id: '1', course_section_id: '10', grades: { current_score: 95 }, last_activity_at: '2026-12-02T15:00:00Z', user: { name: 'Avery A', sortable_name: 'A, Avery' } },
    { user_id: '2', course_section_id: '10', grades: { current_score: 55 }, last_activity_at: '2026-11-20T15:00:00Z', user: { name: 'Blake B', sortable_name: 'B, Blake' } },
    { user_id: '3', course_section_id: '11', grades: { current_score: 82 }, last_activity_at: null, user: { name: 'Casey C', sortable_name: 'C, Casey' } },
  ];
  test('letters use RJ cutoffs', () => {
    expect([letterOf(89.5), letterOf(89.4), letterOf(59.5), letterOf(59.4)]).toEqual(['A', 'B', 'D', 'F']);
  });
  test('average, spread, sections, under 60, inactive 7+ days', () => {
    const s = snapshot(course, enr, [{ id: '10', name: 'Block 1' }, { id: '11', name: 'Block 3' }], now);
    expect(s.whole).toMatchObject({ n: 3, avg: 77.3, letters: { A: 1, B: 1, C: 0, D: 0, F: 1 } });
    expect(s.sections.map((x) => [x.label, x.n])).toEqual([['Block 1', 2], ['Block 3', 1]]);
    expect(s.failing.map((p) => p.name)).toEqual(['Blake B']);
    expect(s.inactive.map((p) => p.name)).toEqual(['Blake B', 'Casey C']);
  });
  test('one section: no section breakdown', () => {
    expect(snapshot(course, enr.slice(0, 2), [], now).sections).toEqual([]);
  });
  test('turned in so far for work due in the next 2 days (online work only)', () => {
    const a = [
      asg({ id: '1', name: 'Essay', due_at: '2026-12-03T06:59:00Z', submission_types: ['online_upload'] }),
      asg({ id: '2', name: 'Paper', due_at: '2026-12-03T06:59:00Z', submission_types: ['on_paper'] }),
    ];
    const r = turnIns(course, a, [sub({ user_id: '1', submitted_at: '2026-12-02T10:00:00Z', workflow_state: 'submitted' }), sub({ user_id: '2' })], 25, now);
    expect(r).toEqual([expect.objectContaining({ name: 'Essay', turnedIn: 1, total: 25 })]);
  });
});

describe('recent results', () => {
  test('average, median, share under 70; missing zeros and excused left out', () => {
    const a = [asg({ id: '1', name: 'Quiz 5', points_possible: 20, quiz_id: '77' })];
    const g = (u: string, score: number) => sub({ user_id: u, score, workflow_state: 'graded', submitted_at: '2026-11-29T00:00:00Z' });
    const r = results(course, a, [g('1', 20), g('2', 16), g('3', 10), g('4', 18), sub({ user_id: '5', score: 0, workflow_state: 'graded' }), sub({ user_id: '6', excused: true })], now);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ graded: 4, avg: 80, median: 85, under70: 0.25, quizId: '77' });
  });
  test('needs at least 3 graded', () => {
    const a = [asg({ id: '1' })];
    expect(results(course, a, [sub({ score: 5, workflow_state: 'graded', submitted_at: 'x' })], now)).toEqual([]);
  });
  test('hardest questions from quiz statistics, as plain text', () => {
    const h = hardest({
      question_statistics: [
        { position: 1, question_type: 'multiple_choice_question', question_text: '<p>Easy &amp; fine</p>', answered_student_count: 20, correct_student_ratio: 0.9 },
        { position: 2, question_type: 'multiple_choice_question', question_text: '<p>Solve <b>x</b></p><script>bad()</script>', answered_student_count: 20, correct_student_ratio: 0.3 },
        { position: 3, question_type: 'essay_question', question_text: 'Essay', answered_student_count: 20, correct_student_ratio: 0 },
        { position: 4, question_type: 'true_false_question', question_text: 'T/F', answered_student_count: 20, correct_student_count: 10 },
      ],
    });
    expect(h).toEqual([
      { position: 2, text: 'Solve x', correct: 30 },
      { position: 4, text: 'T/F', correct: 50 },
      { position: 1, text: 'Easy & fine', correct: 90 },
    ]);
    expect(plainText('<img src=x onerror=alert(1)>Hi')).toBe('Hi');
  });
});

import { shares } from '../src/data/stars';
describe('stars: tests and big projects (5%+ of the grade), as students see them', () => {
  const a = (id: string, pts: number, g: string, due: string) => ({ id, name: id, published: true, due_at: due, points_possible: pts, grading_type: 'points', assignment_group_id: g } as CanvasAssignment);
  test('weighted: share uses the group weight and points due so far', () => {
    const list = [a('hw1', 10, 'hw', '2026-11-02T06:00:00Z'), a('hw2', 10, 'hw', '2026-11-09T06:00:00Z'), a('test', 100, 'tests', '2026-11-10T06:00:00Z')];
    const m = shares(list, [{ id: 'hw', name: 'HW', group_weight: 30 }, { id: 'tests', name: 'Tests', group_weight: 70 }], true);
    expect(m.get('test')).toBeCloseTo(0.7);
    expect(m.get('hw2')).toBeCloseTo(0.5); // before any test, homework is the whole grade so far
    expect(m.get('hw1')).toBeCloseTo(1); // first graded item is the whole grade so far
  });
  test('unweighted: points over points due so far', () => {
    const list = [a('a1', 10, 'g', '2026-11-02T06:00:00Z'), a('a2', 90, 'g', '2026-11-09T06:00:00Z')];
    expect(shares(list, [], false).get('a2')).toBeCloseTo(0.9);
  });
});
