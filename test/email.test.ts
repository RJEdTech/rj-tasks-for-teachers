/* 1.8: Email students about missing work (opens Outlook; nothing is sent by RJ Tasks). */
import { assignmentDraft, byAssignment, firstName, MAX_MAILTO, studentDraft } from '../src/data/email';
import { schoolEmail, StudentRow } from '../src/data/students';
import { TeacherCourse } from '../src/lib/types';

const course = { id: '101', code: 'ALG 1', name: 'Algebra 1', weighted: false } as TeacherCourse;
const due = new Date('2026-12-01T06:59:00Z');
const row = (id: string, name: string, sortable: string, email: string | null, missing: string[][]): StudentRow => ({
  course,
  userId: id,
  name,
  sortableName: sortable,
  email,
  missing: missing.map(([aid, n]) => ({ assignmentId: aid, name: n, dueAt: due })),
});

const casey = row('2', 'Casey Ellis', 'Ellis, Casey', 'ellisca29@student.regisjesuit.com', [['10', 'HW 2.4'], ['11', 'Essay']]);
const avery = row('1', 'Avery Cole', 'Cole, Avery', 'coleav29@student.regisjesuit.com', [['10', 'HW 2.4']]);
const nomail = row('3', 'Jordan Kim', 'Kim, Jordan', null, [['10', 'HW 2.4']]);

describe('addresses', () => {
  it('only plain addresses from Canvas; nothing made up', () => {
    expect(schoolEmail('ellisca29@student.regisjesuit.com')).toBe('ellisca29@student.regisjesuit.com');
    expect(schoolEmail('Casey Ellis')).toBeNull();
    expect(schoolEmail('a@b.com?bcc=x@y.com')).toBeNull();
    expect(schoolEmail('a@b.com,c@d.com')).toBeNull();
    expect(schoolEmail(undefined)).toBeNull();
  });
  it('first names', () => {
    expect(firstName('Casey Ellis', 'Ellis, Casey')).toBe('Casey');
    expect(firstName('Casey Ellis')).toBe('Casey');
  });
});

describe('by assignment', () => {
  it('everyone missing each assignment, names sorted, newest first', () => {
    const list = byAssignment([casey, avery, nomail]);
    expect(list.map((a) => a.name)).toEqual(['HW 2.4', 'Essay']);
    expect(list[0].students.map((s) => s.name)).toEqual(['Avery Cole', 'Casey Ellis', 'Jordan Kim']);
  });
});

describe('drafts', () => {
  it('assignment: students in BCC only, subject and message filled in', () => {
    const d = assignmentDraft(byAssignment([casey, avery, nomail])[0])!;
    const href = decodeURIComponent(d.href);
    expect(href.startsWith('mailto:?bcc=')).toBe(true);
    expect(href).toContain('coleav29@student.regisjesuit.com,ellisca29@student.regisjesuit.com');
    expect(href).toContain('subject=Missing: HW 2.4 (Algebra 1)');
    expect(href).toContain("I don't have your HW 2.4 for Algebra 1 yet.");
    expect(d.count).toBe(2);
    expect(d.overflow).toEqual([]);
  });

  it('assignment with no addresses: no button', () => {
    expect(assignmentDraft(byAssignment([nomail])[0])).toBeNull();
  });

  it('a very large class: opens without BCC and hands the addresses over to copy', () => {
    const many = Array.from({ length: 80 }, (_, i) => row(String(100 + i), `S ${i}`, `S, ${i}`, `student${i}longername@student.regisjesuit.com`, [['10', 'HW 2.4']]));
    const d = assignmentDraft(byAssignment(many)[0])!;
    expect(d.href.length).toBeLessThanOrEqual(MAX_MAILTO);
    expect(d.href).not.toContain('bcc=');
    expect(d.overflow).toHaveLength(80);
  });

  it('one student: To them, with their own missing work', () => {
    const href = decodeURIComponent(studentDraft(casey)!.href);
    expect(href.startsWith('mailto:ellisca29@student.regisjesuit.com?')).toBe(true);
    expect(href).toContain('subject=Missing work in Algebra 1');
    expect(href).toContain('Hi Casey,');
    expect(href).toContain('- HW 2.4 (due ');
    expect(href).toContain('- Essay (due ');
    expect(href).not.toContain('bcc=');
  });

  it('one student with a very long list: trimmed, says how many more', () => {
    const long = row('9', 'Long List', 'List, Long', 'list@student.regisjesuit.com', Array.from({ length: 60 }, (_, i) => [String(i), `A very long assignment title number ${i}`]));
    const d = studentDraft(long)!;
    expect(d.href.length).toBeLessThanOrEqual(MAX_MAILTO);
    expect(decodeURIComponent(d.href)).toMatch(/- and \d+ more in Canvas/);
  });

  it('no address: no button', () => {
    expect(studentDraft(nomail)).toBeNull();
  });
});
