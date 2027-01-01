import { GRADING_PERIODS, fromKey, gradesDue, gradesDueText, inDays, periodStartKeys, rjPeriodWindow, seniorCheck } from '../src/lib/rjGrading';
import { dayColor, localKey } from '../src/lib/rjDays';
import { dueNext, countByCourse, dayLabel } from '../src/data/dueNext';
import { CanvasAssignment } from '../src/lib/types';

const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h);

describe('grading periods (myRJ School Days calendar, 2026-27)', () => {
  test('every due date is the first Wednesday after the next grading period starts', () => {
    for (const p of GRADING_PERIODS) {
      if (!p.due) continue;
      // first day of classes after the end (from the Red/White table)
      const d = fromKey(p.end);
      do d.setDate(d.getDate() + 1);
      while (!dayColor(d));
      const start = localKey(d);
      do d.setDate(d.getDate() + 1);
      while (d.getDay() !== 3);
      expect([p.n, localKey(d)]).toEqual([p.n, p.due]);
      expect(start < p.due).toBe(true);
    }
  });

  test('Christmas: 3rd grading period ends Dec 18, classes start Tue Jan 5, grades due Wed Jan 6', () => {
    const g = gradesDue(at(2026, 12, 2))!;
    expect(g.n).toBe(3);
    expect(g.ended).toBe(false);
    expect(localKey(g.end)).toBe('2026-12-18');
    expect(localKey(g.due!)).toBe('2027-01-06');
    expect(g.daysToEnd).toBe(16);
  });

  test('after the end, the same grading period stays until its grades are due', () => {
    const g = gradesDue(at(2027, 1, 4))!;
    expect(g.n).toBe(3);
    expect(g.ended).toBe(true);
    expect(g.daysToDue).toBe(2);
    expect(gradesDueText(g)).toEqual({ main: '3rd grading period (end of 1st semester) grades due Wed, Jan 6, 10 a.m. (in 2 days)', sub: null, soon: true });
    expect(gradesDue(at(2027, 1, 6, 23))!.n).toBe(3); // due day itself
    expect(gradesDue(at(2027, 1, 7))!.n).toBe(4);
  });

  test('only the semester-ending grading periods say so', () => {
    expect(gradesDue(at(2026, 10, 1))!.label).toBe('2nd grading period');
    expect(gradesDue(at(2027, 2, 1))!.label).toBe('4th grading period');
  });

  test('wording before the end', () => {
    expect(gradesDueText(gradesDue(at(2026, 12, 2))!)).toEqual({
      main: '3rd grading period (end of 1st semester) ends Fri, Dec 18 (in 16 days)',
      sub: 'Grades due Wed, Jan 6, 10 a.m.',
      soon: false,
    });
  });

  test('6th grading period: no due date yet, then nothing after the table', () => {
    const g = gradesDue(at(2027, 5, 1))!;
    expect(g.n).toBe(6);
    expect(g.due).toBeNull();
    expect(gradesDueText(g).sub).toBeNull();
    expect(gradesDueText(g).main).toMatch(/^6th grading period \(end of 2nd semester\) ends Thu, May 27/);
    expect(gradesDue(at(2027, 5, 28))).toBeNull();
  });

  test('failing seniors: reminder from the last day for seniors to graduation', () => {
    expect(seniorCheck(at(2027, 5, 10))).toBeNull();
    expect(seniorCheck(at(2027, 5, 11))).toBe('Any senior failing? Tell the Assistant Principal for Academics before graduation, Sun, May 16.');
    expect(seniorCheck(at(2027, 5, 16))).not.toBeNull();
    expect(seniorCheck(at(2027, 5, 17))).toBeNull();
  });

  test('inDays', () => {
    expect(inDays(0)).toBe('today');
    expect(inDays(1)).toBe('tomorrow');
    expect(inDays(20)).toBe('in 20 days');
    expect(inDays(35)).toBe('in 5 weeks');
  });
});

const asg = (over: Partial<CanvasAssignment>): CanvasAssignment => ({
  id: '1',
  name: 'A',
  published: true,
  due_at: null,
  points_possible: 10,
  grading_type: 'points',
  assignment_group_id: '1',
  ...over,
});

describe('due next on each class card', () => {
  const now = at(2026, 12, 2, 10);
  test('next published, graded work, soonest first; past and ungraded left out', () => {
    const list = dueNext(
      [
        asg({ id: '1', name: 'Past', due_at: '2026-12-01T06:59:00Z' }),
        asg({ id: '2', name: 'Essay', due_at: '2026-12-09T06:59:00Z' }),
        asg({ id: '3', name: 'Quiz', due_at: '2026-12-04T06:59:00Z' }),
        asg({ id: '4', name: 'Draft', due_at: '2026-12-03T06:59:00Z', published: false }),
        asg({ id: '5', name: 'Reading', due_at: '2026-12-03T06:59:00Z', grading_type: 'not_graded' }),
        asg({ id: '6', name: 'No date' }),
      ],
      now
    );
    expect(list.map((d) => d.name)).toEqual(['Quiz', 'Essay']);
  });

  test('section dates: the earliest one still to come', () => {
    const list = dueNext(
      [
        asg({
          id: '7',
          name: 'Lab',
          due_at: '2026-12-01T06:59:00Z',
          all_dates: [
            { due_at: '2026-12-01T06:59:00Z', base: true },
            { due_at: '2026-12-05T06:59:00Z', set_type: 'CourseSection', set_id: '9' },
          ],
        }),
      ],
      now
    );
    expect(list).toHaveLength(1);
    expect(localKey(list[0].due)).toBe('2026-12-04');
  });

  test('limit', () => {
    const many = Array.from({ length: 6 }, (_, i) => asg({ id: String(i + 10), name: `A${i}`, due_at: `2026-12-1${i}T18:00:00Z` }));
    expect(dueNext(many, now, 1)).toHaveLength(1);
    expect(dueNext(many, now)).toHaveLength(3);
  });

  test('counts per class', () => {
    const m = countByCourse(
      [
        { course: { id: '5' }, count: 4 },
        { course: { id: '5' }, count: 2 },
        { course: { id: '6' }, count: 1 },
      ],
      (r) => r.count
    );
    expect(m.get('5')).toBe(6);
    expect(m.get('6')).toBe(1);
  });

  test('day labels', () => {
    expect(dayLabel(at(2026, 12, 2, 23), now)).toBe('Today');
    expect(dayLabel(at(2026, 12, 3), now)).toBe('Tomorrow');
    expect(dayLabel(at(2026, 12, 4), now)).toBe('Fri');
    expect(dayLabel(at(2026, 12, 9), now)).toBe('Dec 9');
  });
});

describe('1.9: RJ grading period window (Canvas has none at RJ)', () => {
  test('each period starts on the first school day after the last one ends', () => {
    const s = periodStartKeys();
    expect(s[0]).toBe('2026-08-01');
    expect(s[3]).toBe('2027-01-05');
    s.slice(1).forEach((k, i) => expect(k > GRADING_PERIODS[i].end).toBe(true));
  });

  test('today in the 3rd: Nov 9 through the end of Dec 18', () => {
    const w = rjPeriodWindow(at(2026, 12, 12))!;
    expect(w.title).toBe('3rd grading period');
    expect(localKey(new Date(w.start_date))).toBe(periodStartKeys()[2]);
    expect(localKey(new Date(w.end_date))).toBe('2026-12-18');
    expect(new Date(w.end_date).getHours()).toBe(23);
  });

  test('winter break stays in the 3rd; Jan 5 is the 4th', () => {
    expect(rjPeriodWindow(at(2026, 12, 28))!.title).toBe('3rd grading period');
    expect(rjPeriodWindow(at(2027, 1, 5))!.title).toBe('4th grading period');
  });

  test('1.10.1: a class keeps to its own semester', () => {
    // Jan 5-6: 4th has started, semester grades are due Jan 6; fall classes stay on the 3rd
    for (const d of [5, 6, 7]) {
      expect(rjPeriodWindow(at(2027, 1, d), undefined, 1)!.title).toBe('3rd grading period');
      expect(rjPeriodWindow(at(2027, 1, d), undefined, 2)!.title).toBe('4th grading period');
      expect(rjPeriodWindow(at(2027, 1, d))!.title).toBe('4th grading period');
    }
    // a spring class built early never borrows a fall grading period
    expect(rjPeriodWindow(at(2026, 12, 12), undefined, 2)!.title).toBe('4th grading period');
    // inside its own semester nothing changes
    expect(rjPeriodWindow(at(2026, 10, 22), undefined, 1)!.title).toBe(rjPeriodWindow(at(2026, 10, 22))!.title);
    expect(rjPeriodWindow(at(2027, 3, 1), undefined, 2)!.title).toBe(rjPeriodWindow(at(2027, 3, 1))!.title);
    expect(rjPeriodWindow(at(2027, 6, 15), undefined, 1)).toBeNull();
  });

  test('outside the table: nothing', () => {
    expect(rjPeriodWindow(at(2026, 7, 20))).toBeNull();
    expect(rjPeriodWindow(at(2027, 6, 15))).toBeNull();
  });
});
