/*
  RJ grading periods and when grades are due, 2026-27.

  Read on Dec 2, 2026 from the "School Days" calendar in myRJ
  (Calendar > School Calendars), which marks the start and end of each
  grading period. Canvas has no grading periods set up at RJ, so Canvas
  can't tell us.

  When grades are due: 10 a.m. on the Wednesday after the next grading
  period starts. Confirmed by Jason Beyer and by the Assistant Principal for
  Academics' emails (Sep 30 and Nov 11, 2026; Apr 8, 2026). Jason confirmed
  Jan 6, 2027 for the 3rd grading period. test/rjGrading.test.ts checks every
  date below against that rule and the Red/White table.

  Final grades: in 2025 and 2026 they were due Thursday at 8:30 a.m. after
  Memorial Day, but the 2027 calendar is laid out differently, so the 6th
  grading period has no due date until RJ announces one; the card shows only
  when it ends.

  Seniors: diplomas are handed out at graduation, so teachers have to report
  any failing senior before then. SENIOR_CHECK shows that reminder from the
  seniors' last day to graduation.

  Like rjDays.ts, nothing here is fetched: the table ships inside the
  extension. Refresh it each summer with the same myRJ calendar.
*/
import { localKey, nextSchoolDay } from './rjDays';

export const RJ_GRADING_YEAR = '2026-27';

export interface GradingPeriod {
  n: number; // 1st, 2nd, ... grading period
  end: string; // last day, YYYY-MM-DD (from myRJ)
  due: string | null; // grades due, YYYY-MM-DD
  time?: string; // time of day grades are due
  semester?: 1 | 2; // this grading period ends the semester: its grades are semester grades
}

export const GRADING_PERIODS: GradingPeriod[] = [
  { n: 1, end: '2026-09-25', due: '2026-09-30', time: '10 a.m.' },
  { n: 2, end: '2026-11-06', due: '2026-11-11', time: '10 a.m.' },
  { n: 3, end: '2026-12-18', due: '2027-01-06', time: '10 a.m.', semester: 1 },
  { n: 4, end: '2027-02-12', due: '2027-02-17', time: '10 a.m.' },
  { n: 5, end: '2027-04-09', due: '2027-04-14', time: '10 a.m.' },
  { n: 6, end: '2027-05-27', due: null, semester: 2 },
];

/* From the seniors' last day through graduation (myRJ School Events). */
export const SENIOR_CHECK = { from: '2027-05-11', graduation: '2027-05-16' };

/* "Any senior failing? Tell the Assistant Principal for Academics before
   graduation, Sun, May 16." during those days; otherwise null. */
export function seniorCheck(now: Date = new Date(), c = SENIOR_CHECK): string | null {
  const today = localKey(now);
  if (today < c.from || today > c.graduation) return null;
  return `Any senior failing? Tell the Assistant Principal for Academics before graduation, ${shortDay(fromKey(c.graduation))}.`;
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

export function ordinal(n: number): string {
  return ORDINAL[n] ?? `${n}th`;
}

/* A YYYY-MM-DD date at local noon, so daylight saving can't shift the day. */
export function fromKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/* Whole calendar days from a to b (b later is positive). */
function dayDiff(a: Date, b: Date): number {
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ub - ua) / 86400000);
}

export interface GradesDue {
  n: number;
  label: string; // "3rd grading period"
  end: Date;
  due: Date | null;
  time: string | null;
  ended: boolean; // the grading period is over; grades are what's left
  daysToEnd: number;
  daysToDue: number | null;
}

/*
  The grading period a teacher is working toward today: the current one, or,
  once it has ended, that one until its grades are due. Nothing after the
  last date in the table, so an old table goes quiet instead of being wrong.
*/
export function gradesDue(now: Date = new Date(), periods: GradingPeriod[] = GRADING_PERIODS): GradesDue | null {
  const today = localKey(now);
  for (const p of periods) {
    const last = p.due && p.due > p.end ? p.due : p.end;
    if (today > last) continue;
    const end = fromKey(p.end);
    const due = p.due ? fromKey(p.due) : null;
    return {
      n: p.n,
      label: `${ordinal(p.n)} grading period${p.semester ? ` (end of ${ordinal(p.semester)} semester)` : ''}`,
      end,
      due,
      time: p.time ?? null,
      ended: today > p.end,
      daysToEnd: dayDiff(now, end),
      daysToDue: due ? dayDiff(now, due) : null,
    };
  }
  return null;
}

/* "today", "tomorrow", "in 5 days", "in 5 weeks" (from 3 weeks out). */
export function inDays(n: number): string {
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n >= 21) return `in ${Math.round(n / 7)} weeks`;
  return `in ${n} days`;
}

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function shortDay(d: Date): string {
  return DAY.format(d);
}

/*
  The card's line, as plain parts:
  before the end: "3rd grading period ends Fri, Dec 18 (in 16 days)" and
                  "Grades due Wed, Jan 6"
  after the end:  "3rd grading period grades due Wed, Jan 6 (in 4 days)"
*/
export interface GradesDueText {
  main: string;
  sub: string | null;
  soon: boolean; // due within 7 days: shown in red
}

export function gradesDueText(g: GradesDue): GradesDueText {
  if (!g.ended) {
    return {
      main: `${g.label[0].toUpperCase()}${g.label.slice(1)} ends ${shortDay(g.end)} (${inDays(g.daysToEnd)})`,
      sub: g.due ? `Grades due ${shortDay(g.due)}${g.time ? `, ${g.time}` : ''}` : null,
      soon: false,
    };
  }
  if (!g.due || g.daysToDue === null) return { main: `${g.label[0].toUpperCase()}${g.label.slice(1)} has ended`, sub: null, soon: false };
  return {
    main: `${g.label[0].toUpperCase()}${g.label.slice(1)} grades due ${shortDay(g.due)}${g.time ? `, ${g.time}` : ''} (${inDays(g.daysToDue)})`,
    sub: null,
    soon: g.daysToDue <= 7,
  };
}

/*
  1.9 (Soren Donnelly's form #91 on the student side, Dec 12, 2026): Canvas
  has no grading periods at RJ, so "missing this grading period" counted the
  whole course. When Canvas has none, the loader uses this window instead.

  A grading period starts on the first school day after the one before it
  ends (Red/White table in rjDays.ts); the 1st starts with the school year.
  Days in between, like winter break, stay in the period that just ended.
  Same rule as RJ Tasks for Students (utils/rjGrading.ts there).
*/
export const YEAR_START = '2026-08-01';

export function periodStartKeys(periods: GradingPeriod[] = GRADING_PERIODS): string[] {
  return periods.map((_p, i) => {
    if (i === 0) return YEAR_START;
    const prevEnd = fromKey(periods[i - 1].end);
    const next = nextSchoolDay(prevEnd, 45);
    const d = next ? next.date : new Date(prevEnd.getFullYear(), prevEnd.getMonth(), prevEnd.getDate() + 1, 12);
    return localKey(d);
  });
}

export interface RjPeriodWindow {
  id: string;
  title: string;
  start_date: string; // ISO, local midnight on the first day
  end_date: string; // ISO, the last moment of the last day
}

/* The RJ grading period today belongs to, as a Canvas-style window, or null
   outside the table's school year.
   1.10.1: with a semester, the window stays inside that semester. A 1st
   semester class is still listed for a few days in January while its grades
   are due (teachers' term ends Jan 8), after the 4th grading period has
   started; it keeps the 3rd, so its missing work doesn't drop to zero. */
export function rjPeriodWindow(
  now: Date = new Date(),
  periods: GradingPeriod[] = GRADING_PERIODS,
  semester?: 1 | 2
): RjPeriodWindow | null {
  const today = localKey(now);
  const starts = periodStartKeys(periods);
  if (today < starts[0] || !periods.length) return null;
  let i = periods.findIndex((p) => today <= p.end);
  if (i < 0) {
    // after the last day of the year: nothing (an old table goes quiet)
    return null;
  }
  if (i > 0 && today < starts[i]) i -= 1; // break between periods
  const split = periods.findIndex((p) => p.semester === 1); // last period of 1st semester
  if (semester && split >= 0) {
    if (semester === 1) i = Math.min(i, split);
    else if (split + 1 < periods.length) i = Math.max(i, split + 1);
  }
  const [sy, sm, sd] = starts[i].split('-').map(Number);
  const [ey, em, ed] = periods[i].end.split('-').map(Number);
  return {
    id: `rj-${periods[i].n}`,
    title: `${ordinal(periods[i].n)} grading period`,
    start_date: new Date(sy, sm - 1, sd, 0, 0, 0, 0).toISOString(),
    end_date: new Date(ey, em - 1, ed, 23, 59, 59, 999).toISOString(),
  };
}
