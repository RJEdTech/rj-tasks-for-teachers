/*
  1.8: Check-up's "Links students can't open" section. Renders already-loaded
  data; no network here.

  Outside addresses (the teacher's link, Ed Tech's replacement) are shown as
  text to copy, never as links: the extension links only to RJ Canvas, and
  every href here goes through canvasLink().
*/
import { canvasLink } from '../lib/canvasApi';
import { ED_TECH_REQUEST_EMAIL, ED_TECH_URGENT_TEAMS, PD_COURSE_PATH, PD_HELP } from '../lib/constants';
import { formatDay } from '../lib/dates';
import type { Issue } from '../data/checkup';
import type { LinksMeta } from '../data/loader';
import {
  ALTERNATIVES,
  canAsk,
  compareFindings,
  dayOf,
  LinkFinding,
  LinkPlace,
  reasonFor,
  SOME_LINE,
  STATUS_LABEL,
  UNKNOWN_LINE,
} from '../data/links';
import { TeacherCourse } from '../lib/types';
import { h, mailLink, teamsLink } from './dom';
import { extendTables } from '../lib/i18n';
import contentOnly from '../lib/i18n/contentOnly';

// This section's translations ship only with the in-page panel (content.js).
extendTables(contentOnly);

export const TOP_NOTE =
  "Checking this yourself won't tell you: teacher laptops use a different filter from student laptops. The school filter also follows student laptops home, so blocked at school means blocked at home on that laptop.";
export const ASK_NOTE =
  "Ed Tech checks requests every school morning. Opened sites show here as 'Opened by Ed Tech' after the next update.";
export const NOW_NOTE = 'Need it for class today? "I need this now" sends Jason Beyer a Teams message.';
export const UNAVAILABLE = "Link status isn't available right now.";
export const STALE = "This list hasn't been updated recently; results may be out of date.";

const PLACE_LABEL: Record<LinkPlace['kind'], string> = { assignment: 'Assignment', page: 'Page', module_item: 'Module link' };

/* 12/5 */
function md(day: string): string {
  const d = dayOf(day);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function placeHref(course: TeacherCourse, p: LinkPlace): string {
  if (p.kind === 'assignment') return canvasLink('/courses/:c/assignments/:a/edit', { c: course.id, a: p.id });
  if (p.kind === 'page') return canvasLink('/courses/:c/modules/items/:i', { c: course.id, i: p.id });
  return canvasLink('/courses/:c/modules#context_module_item_:i', { c: course.id, i: p.id });
}

function helpKey(f: LinkFinding): string | null {
  if (f.openedRecently) return null;
  if (f.status === 'dead') return 'link_dead';
  if (f.status === 'unknown') return 'ask_ed_tech';
  if (f.entry?.reason === 'youtube_video') return 'youtube_video';
  return 'link_blocked';
}

export function requestLine(f: LinkFinding): string | null {
  const r = f.request;
  if (!r) return null;
  const asked = `Asked ${md(r.date)}`;
  switch (r.state) {
    case 'received':
      return `${asked}: Ed Tech has your request.`;
    case 'opened':
      return f.entry?.opened ? `${asked}: opened ${md(f.entry.opened)}` : `${asked}: opened`;
    case 'wont_open':
      return `${asked}: Ed Tech can't open this one for students.`;
    default:
      return `${asked}: Ed Tech found the right link.`;
  }
}

/* What Ed Tech gets: course, where the link is, due date, the link. Kept in English. */
export function askText(f: LinkFinding, course: TeacherCourse): string {
  const lines = [`Course: ${course.code === course.name ? course.name : `${course.code} (${course.name})`}`];
  for (const p of f.places)
    lines.push(`${PLACE_LABEL[p.kind]}: ${p.title || '(untitled)'}${p.due !== null ? ` (due ${formatDay(new Date(p.due))})` : ''}`);
  lines.push(`Link: ${f.url}`);
  return lines.join('\n');
}

/* "I need this now": a Teams chat to Jason with the request written out. */
export function urgentHref(text: string, askedOn?: string): string {
  const already = askedOn ? ` I already asked by email on ${askedOn}.` : '';
  return `${ED_TECH_URGENT_TEAMS}&message=${encodeURIComponent(`Urgent: please open this link for students today.${already}\n\n${text}`)}`;
}

/* "Not urgent": an email to Ed Tech. Long lists of places are cut so the link
   stays short enough for every mail app. */
export function emailHref(f: LinkFinding, text: string): string {
  // The page, not just the site, so the new-mail notice shows which link it is.
  const subject = `Please open for students: ${f.display}`;
  let body = `Please open this link for students.\n\n${text}\n\nSent from RJ Tasks for Teachers`;
  const make = () => `mailto:${ED_TECH_REQUEST_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  if (make().length > 1900) body = `Please open this link for students.\n\nLink: ${f.url}\n\nSent from RJ Tasks for Teachers`;
  return make();
}

function copyButton(text: string): HTMLElement {
  const b = h('button', { class: 'btn', type: 'button' }, 'Copy');
  b.addEventListener('click', () => {
    navigator.clipboard
      .writeText(text)
      .then(() => (b.textContent = 'Copied'))
      .catch(() => (b.textContent = "Couldn't copy"));
  });
  return b;
}

export function statusLine(f: LinkFinding): string {
  if (f.openedRecently) return f.entry?.opened ? `Opened by Ed Tech ${formatDay(dayOf(f.entry.opened))}.` : 'Opened by Ed Tech.';
  return STATUS_LABEL[f.status];
}

function findingRow(i: Issue, f: LinkFinding, showCourse: boolean, onIgnore: (i: Issue) => void): HTMLElement {
  const row = h('div', { class: `link ${i.severity}`, 'data-rule': 'student_links', 'data-status': f.openedRecently ? 'opened' : f.status });
  if (showCourse) row.append(h('span', { class: 'code', translate: 'no' }, i.course.code));
  row.append(h('span', { class: 'title plain' }, statusLine(f)), h('code', { class: 'url', translate: 'no' }, f.url));

  if (f.status === 'some') row.append(h('span', { class: 'meta' }, SOME_LINE));
  if (f.status === 'unknown') row.append(h('span', { class: 'meta' }, UNKNOWN_LINE));
  const reason = f.openedRecently ? null : reasonFor(f);
  if (reason?.why) row.append(h('span', { class: 'meta' }, reason.why));
  if (reason?.fix) row.append(h('span', { class: 'meta' }, h('b', {}, 'What to do:'), ' ', h('span', {}, reason.fix)));
  const alt = f.entry?.alternative ? ALTERNATIVES[f.entry.alternative] : null;
  if (alt) row.append(h('span', { class: 'meta' }, h('b', {}, 'Approved alternative:'), ' ', h('span', {}, alt)));
  if (f.entry?.replacement && !f.openedRecently)
    row.append(
      h('span', { class: 'meta' }, h('b', {}, 'Ed Tech found this address instead:')),
      h('div', { class: 'copyrow' }, h('code', { class: 'url', translate: 'no' }, f.entry.replacement), copyButton(f.entry.replacement))
    );

  const where = h('ul', { class: 'where', 'aria-label': 'Where it appears' });
  for (const p of f.places)
    where.append(
      h(
        'li',
        {},
        h('span', { class: 'kind' }, PLACE_LABEL[p.kind]),
        ' ',
        h('a', { href: placeHref(i.course, p), translate: 'no' }, p.title || '(untitled)'),
        p.due !== null ? h('span', { class: 'due' }, ` due ${formatDay(new Date(p.due))}`) : null
      )
    );
  row.append(where);

  const actions = h('div', { class: 'actions' });
  const req = requestLine(f);
  if (req) {
    row.append(h('p', { class: 'meta req' }, req));
    // Still waiting on Ed Tech: a teacher who needs it today can still reach Jason.
    if (f.request!.state === 'received' && !f.openedRecently && canAsk(f)) {
      row.append(h('p', { class: 'meta' }, NOW_NOTE));
      actions.append(teamsLink('I need this now: Teams Jason', urgentHref(askText(f, i.course), md(f.request!.date)), 'btn teams'));
    }
  } else if (!f.openedRecently && canAsk(f)) {
    const text = askText(f, i.course);
    row.append(
      h('p', { class: 'meta' }, h('b', {}, 'What Ed Tech will get:')),
      h('pre', { class: 'copytext', translate: 'no' }, text),
      h('p', { class: 'meta' }, ASK_NOTE),
      h('p', { class: 'meta' }, NOW_NOTE)
    );
    actions.append(
      teamsLink('I need this now: Teams Jason', urgentHref(text), 'btn teams'),
      mailLink('Not urgent: email Ed Tech', emailHref(f, text), 'btn edtech')
    );
  }
  const help = helpKey(f);
  if (help && PD_HELP[help]) actions.append(h('a', { class: 'btn', href: canvasLink(PD_HELP[help], {}), target: '_blank', rel: 'noopener' }, 'How to (PD)'));
  const ignore = h('button', { class: 'btn', type: 'button' }, 'Ignore');
  ignore.addEventListener('click', () => onIgnore(i));
  actions.append(ignore);
  row.append(actions);
  return row;
}

export function countLine(meta: LinksMeta): string {
  if (!meta.found) return 'No outside links found in the assignments and pages checked.';
  if (meta.loads === meta.found) return `${meta.found} ${meta.found === 1 ? 'link' : 'links'} checked, all load for students.`;
  return `${meta.loads} of ${meta.found} links load for students.`;
}

export function linksSection(meta: LinksMeta, items: Issue[], showCourse: boolean, onIgnore: (i: Issue) => void): HTMLElement {
  const box = h('section', { class: 'links', 'data-rule': 'student_links' }, h('h3', {}, "Links students can't open"));
  if (!meta.available) {
    box.append(h('p', { class: 'note unavailable' }, h('a', { href: canvasLink(PD_COURSE_PATH, {}) }, UNAVAILABLE)));
    return box;
  }
  if (meta.generatedAt !== null) box.append(h('p', { class: 'note listdate' }, `Status list updated ${formatDay(new Date(meta.generatedAt))}.`));
  if (meta.stale) box.append(h('p', { class: 'flag stale', role: 'status' }, STALE));
  box.append(h('p', { class: 'note' }, TOP_NOTE), h('p', { class: 'summary linkcount' }, countLine(meta)));
  // Soonest due, then Blocked, Dead, Some students, Not checked yet (across classes)
  const sorted = items.filter((i) => i.found).sort((a, b) => compareFindings(a.found!, b.found!) || a.course.code.localeCompare(b.course.code));
  for (const i of sorted) box.append(findingRow(i, i.found!, showCourse, onIgnore));
  box.append(
    h(
      'p',
      { class: 'note' },
      'Checks assignment instructions (due in your look-ahead, or the whole course in Settings), pages in Modules and links added to Modules. Not checked yet: announcements, discussion replies, quiz questions and the syllabus.'
    )
  );
  return box;
}
