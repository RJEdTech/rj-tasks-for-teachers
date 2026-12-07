// @vitest-environment jsdom
/* 1.8: Links students can't open — extraction, the status list, matching, staleness. */
import {
  ALTERNATIVES,
  canAsk,
  compareFindings,
  decodeStatusBody,
  extractLinks,
  findLinks,
  GENERIC,
  isListed,
  isStale,
  linkIssues,
  linkSources,
  matchLink,
  pageSlugs,
  parseStatusPage,
  reasonFor,
  REASONS,
  severityOf,
  SOME_LINE,
  STATUS_LABEL,
  StatusList,
  UNKNOWN_LINE,
  validateStatus,
  youtubeId,
} from '../src/data/links';
import { askText, countLine, emailHref, NOW_NOTE, requestLine, statusLine, TOP_NOTE, ASK_NOTE, STALE, UNAVAILABLE, urgentHref } from '../src/ui/linksView';
import { mailLink, teamsLink } from '../src/ui/dom';
import { CanvasAssignment, CanvasModule, TeacherCourse } from '../src/lib/types';
import { clean } from '../src/lib/settings';
import { RULE_INFO } from '../src/data/checkup';

// Sunday Dec 6 2026, 10:00 AM in Denver
const NOW = new Date(2026, 11, 6, 10, 0, 0);
const ALG: TeacherCourse = { id: '1', name: 'Algebra 1', code: 'ALGEBRA 1', weighted: true };

function b64(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

const LIST = {
  version: 1,
  generated_at: '2026-12-06T06:30:00-07:00',
  hosts: {
    'mrhalehistory.org': { status: 'blocked', reason: 'uncategorized', checked: '2026-12-06' },
    'sites.google.com': { status: 'blocked', reason: 'whole_site_blocked_page_open' },
    'www.uncivil.show': { status: 'dead', reason: 'site_gone', replacement: 'https://example.org/uncivil' },
    'open.spotify.com': { status: 'blocked', reason: 'streaming' },
    'chatgpt.com': { status: 'loads' },
    'claude.ai': { status: 'some', reason: 'ai_restricted_students', alternative: 'chatgpt' },
    'en.wikipedia.org': { status: 'loads' },
    'newsite.example': { status: 'loads', reason: 'opened', opened: '2026-12-04' },
    'bad.example': { status: 'maybe' }, // dropped: unknown status
    'EVIL HOST': { status: 'blocked' }, // dropped: not a host
  },
  urls: {
    'sites.google.com/view/rj-algebra': { status: 'loads', reason: 'opened', opened: '2026-12-05' },
    'Sites.Google.com/view/rj-algebra/unit3': { status: 'blocked', reason: 'on_purpose' },
  },
  videos: {
    'Abc123XYZ_-': { status: 'blocked', reason: 'youtube_video', alternative: 'studio' },
    'okVideo1234': { status: 'loads' },
    tooShort: { status: 'blocked' },
  },
  requests: {
    'mrhalehistory.org': { state: 'received', date: '2026-12-05' },
    'https://www.newsite.example/': { state: 'opened', date: '2026-12-03' },
    'x.example': { state: 'maybe', date: '2026-12-05' },
  },
  extra_field: 'ignored',
};

const pageOf = (obj: unknown, wrap = (s: string) => `<p>RJ-LINK-STATUS-BEGIN</p>\n<p>${s}</p>\n<p>RJ-LINK-STATUS-END</p>`) =>
  `<h2>Student link status</h2><p>Ed Tech keeps this page up to date.</p>${wrap(b64(obj))}`;

const list = (): StatusList => parseStatusPage(pageOf(LIST))!;

describe('extracting links from text (no HTML parsing)', () => {
  it('finds href, src and bare addresses, decodes &amp;, and keeps each once', () => {
    const html =
      '<p>Read <a href="https://www.mrhalehistory.org/civil-war?unit=3&amp;page=2">this</a> and ' +
      "<a href='http://Example.COM/a#top'>that</a>.</p><iframe src=\"https://www.youtube.com/embed/Abc123XYZ_-\"></iframe>" +
      '<p>Also see https://en.wikipedia.org/wiki/Quadratic_equation. And (https://uncivil.show/episodes).</p>' +
      '<a href="https://www.mrhalehistory.org/civil-war?unit=3&amp;page=2">again</a>';
    expect(extractLinks(html)).toEqual([
      'https://www.mrhalehistory.org/civil-war?unit=3&page=2',
      'http://example.com/a',
      'https://www.youtube.com/embed/Abc123XYZ_-',
      'https://en.wikipedia.org/wiki/Quadratic_equation',
      'https://uncivil.show/episodes',
    ]);
  });
  it('skips Canvas, Studio, Canvas files, RJ, w3.org and anything not http(s)', () => {
    const html = [
      '<a href="https://rjhs.instructure.com/courses/1/files/2">file</a>',
      '<a href="https://community.instructure.com/x">x</a>',
      '<iframe src="https://rjhs.instructuremedia.com/embed/abc"></iframe>',
      '<img src="https://cdn.canvas-user-content.com/x.png">',
      '<img src="https://x.inscloudgate.net/y">',
      '<a href="https://www.regisjesuit.com/academics">RJ</a>',
      '<a href="https://library.regisjesuit.com/">RJ library</a>',
      '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
      '<a href="mailto:jbeyer@regisjesuit.com">mail</a>',
      '<a href="/courses/1/pages/x">relative</a>',
      '<a href="javascript:alert(1)">js</a>',
      '<a href="ftp://files.example/x">ftp</a>',
    ].join('');
    expect(extractLinks(html)).toEqual([]);
  });
  it('handles nothing at all', () => {
    expect(extractLinks(null)).toEqual([]);
    expect(extractLinks('')).toEqual([]);
  });
});

describe('the status list', () => {
  it('reads base64 JSON between the markers, with tags and whitespace around it', () => {
    const l = list();
    expect(l.generatedAt).toBe(new Date('2026-12-06T06:30:00-07:00').getTime());
    expect(l.hosts.get('mrhalehistory.org')?.status).toBe('blocked');
    // the base64 split across lines and wrapped in tags still reads
    const chunked = pageOf(LIST, (s) => `RJ-LINK-STATUS-BEGIN<br><span>${s.slice(0, 40)}</span>\n  ${s.slice(40)}<br>RJ-LINK-STATUS-END`);
    expect(parseStatusPage(chunked)?.hosts.size).toBe(l.hosts.size);
  });
  it('reads UTF-8 text in the JSON', () => {
    const l = parseStatusPage(pageOf({ ...LIST, hosts: { 'cafe.example': { status: 'dead', reason: 'site_gone' } }, note: 'café ✓' }));
    expect(l?.hosts.get('cafe.example')?.status).toBe('dead');
  });
  it('drops anything unexpected', () => {
    const l = list();
    expect(l.hosts.has('bad.example')).toBe(false);
    expect(l.hosts.has('evil host')).toBe(false);
    expect(l.videos.has('tooShort')).toBe(false);
    expect(l.requests.has('x.example')).toBe(false);
    expect(l.urls.get('sites.google.com/view/rj-algebra/unit3')?.status).toBe('blocked'); // keys are lowercased
    const e = validateStatus({
      version: 1,
      generated_at: '2026-12-06T06:30:00Z',
      hosts: {
        'a.example': { status: 'blocked', reason: 'Not A Code', checked: '2026-13-40', replacement: 'javascript:alert(1)', alternative: 'nope', student: 'x' },
        'b.example': { status: 'dead', replacement: 'https://user:pw@evil.example/' },
        __proto__: { status: 'blocked' },
      },
    })!;
    expect(e.hosts.get('a.example')).toEqual({ status: 'blocked' });
    expect(e.hosts.get('b.example')).toEqual({ status: 'dead' });
    expect([...e.hosts.keys()]).toEqual(['a.example', 'b.example']);
  });
  it('is unreadable without both markers, valid base64, UTF-8 and JSON, version 1 and a date', () => {
    const good = b64(LIST);
    expect(parseStatusPage('<p>nothing here</p>')).toBeNull();
    expect(parseStatusPage(`RJ-LINK-STATUS-BEGIN ${good}`)).toBeNull();
    expect(parseStatusPage(`RJ-LINK-STATUS-END ${good} RJ-LINK-STATUS-BEGIN`)).toBeNull();
    expect(parseStatusPage('RJ-LINK-STATUS-BEGIN not*base64! RJ-LINK-STATUS-END')).toBeNull();
    expect(parseStatusPage(`RJ-LINK-STATUS-BEGIN ${btoa('{not json')} RJ-LINK-STATUS-END`)).toBeNull();
    expect(parseStatusPage(`RJ-LINK-STATUS-BEGIN ${btoa('\xff\xfe{}')} RJ-LINK-STATUS-END`)).toBeNull(); // not UTF-8
    expect(parseStatusPage(pageOf({ ...LIST, version: 2 }))).toBeNull();
    expect(parseStatusPage(pageOf({ ...LIST, generated_at: 'yesterday' }))).toBeNull();
    expect(parseStatusPage(pageOf([1, 2, 3]))).toBeNull();
    expect(parseStatusPage(42)).toBeNull();
    expect(decodeStatusBody(undefined)).toBeNull();
  });
  it('is stale when more than 4 days old', () => {
    const l = list();
    expect(isStale(l, NOW)).toBe(false);
    expect(isStale(l, new Date(l.generatedAt + 4 * 86400000))).toBe(false);
    expect(isStale(l, new Date(l.generatedAt + 4 * 86400000 + 60000))).toBe(true);
  });
});

describe('matching a link', () => {
  const l = list();
  it('takes YouTube video ids from every address form', () => {
    for (const u of [
      'https://www.youtube.com/watch?v=Abc123XYZ_-&t=30',
      'https://m.youtube.com/watch?v=Abc123XYZ_-',
      'https://youtu.be/Abc123XYZ_-?si=x',
      'https://www.youtube.com/embed/Abc123XYZ_-',
      'https://www.youtube-nocookie.com/embed/Abc123XYZ_-',
      'https://youtube.com/shorts/Abc123XYZ_-',
      'https://www.youtube.com/live/Abc123XYZ_-',
    ]) {
      expect(youtubeId(new URL(u)), u).toBe('Abc123XYZ_-');
      expect(matchLink(u, l).status, u).toBe('blocked');
    }
    expect(matchLink('https://youtu.be/okVideo1234', l).status).toBe('loads');
  });
  it('says Not checked yet for playlists, channels and videos not on the list', () => {
    expect(matchLink('https://www.youtube.com/playlist?list=PL123', l).status).toBe('unknown');
    expect(matchLink('https://www.youtube.com/@SomeChannel', l).status).toBe('unknown');
    expect(matchLink('https://www.youtube.com/watch?v=Zzzzzzzzzzz', l).status).toBe('unknown');
  });
  it('lets a "urls" prefix win over its host, longest first, ignoring case and www.', () => {
    expect(matchLink('https://sites.google.com/view/rj-algebra/home', l).status).toBe('loads');
    expect(matchLink('https://SITES.google.com/View/RJ-Algebra/Unit3/x', l).entry?.reason).toBe('on_purpose');
    expect(matchLink('https://sites.google.com/view/other-teacher', l).entry?.reason).toBe('whole_site_blocked_page_open');
  });
  it('matches the host exactly, then without www.', () => {
    expect(matchLink('https://www.mrhalehistory.org/x', l).status).toBe('blocked');
    expect(matchLink('https://www.uncivil.show/', l).status).toBe('dead');
    expect(matchLink('https://uncivil.show/', l).status).toBe('unknown'); // the list only has www.uncivil.show
  });
  it('never calls an unmatched link fine', () => {
    const m = matchLink('https://never-seen.example/page', l);
    expect(m.status).toBe('unknown');
    expect(isListed({ ...dummy(), status: m.status })).toBe(true);
  });
  it('finds Ed Tech requests by host or address', () => {
    expect(matchLink('https://mrhalehistory.org/a', l).request).toEqual({ state: 'received', date: '2026-12-05' });
    expect(matchLink('https://newsite.example/', l).request?.state).toBe('opened');
    expect(matchLink('https://en.wikipedia.org/', l).request).toBeNull();
  });
});

function dummy() {
  return { url: 'https://x.example/', display: 'x.example', status: 'unknown' as const, entry: null, request: null, places: [], due: null, openedRecently: false };
}

describe('wording', () => {
  const all = [
    ...Object.values(STATUS_LABEL),
    SOME_LINE,
    UNKNOWN_LINE,
    ...Object.values(REASONS).flatMap((r) => [r.why, r.fix]),
    ...Object.values(GENERIC).flatMap((r) => [r!.why, r!.fix]),
    ...Object.values(ALTERNATIVES),
    TOP_NOTE,
    ASK_NOTE,
    NOW_NOTE,
    STALE,
    UNAVAILABLE,
  ];
  it('has no filter jargon', () => {
    for (const s of all) expect(s, s).not.toMatch(/categor|polic|securly/i);
  });
  it('never says which students', () => {
    for (const s of all) expect(s, s).not.toMatch(/\bstudent(?:'s|s')? (?:names?|ids?)\b/i);
  });
  it('falls back to the generic wording for unknown reason codes', () => {
    expect(reasonFor({ status: 'blocked', entry: { status: 'blocked', reason: 'brand_new_code' } })).toBe(GENERIC.blocked);
    expect(reasonFor({ status: 'dead', entry: { status: 'dead' } })).toBe(GENERIC.dead);
    expect(reasonFor({ status: 'blocked', entry: { status: 'blocked', reason: 'streaming' } })).toBe(REASONS.streaming);
  });
  it('offers "Ask Ed Tech" only where Ed Tech can help', () => {
    expect(canAsk({ status: 'blocked', entry: { status: 'blocked', reason: 'uncategorized' } })).toBe(true);
    expect(canAsk({ status: 'blocked', entry: { status: 'blocked', reason: 'youtube_video' } })).toBe(false);
    expect(canAsk({ status: 'dead', entry: { status: 'dead', reason: 'site_gone' } })).toBe(false);
    expect(canAsk({ status: 'unknown', entry: null })).toBe(true);
  });
});

describe('what each class is checked for', () => {
  const at = (m: number, d: number) => new Date(2026, m, d, 23, 59).toISOString();
  const A = (id: string, due: string | null, html: string, published = true): CanvasAssignment => ({
    id, name: `A${id}`, published, due_at: due, points_possible: 10, grading_type: 'points', assignment_group_id: 'g', description: html,
  });
  const link = (h: string) => `<a href="https://${h}/">x</a>`;
  const assignments = [
    A('1', at(11, 5), link('past.example')), // due yesterday: skipped
    A('2', at(11, 6), link('today.example')), // due today
    A('3', at(11, 12), link('in7.example')), // the 7th day
    A('4', at(11, 13), link('in8.example')), // past a 7-day look-ahead
    A('5', null, link('undated.example')), // no due date
    A('6', at(11, 8), link('unpub.example'), false), // not published
  ];
  const modules: CanvasModule[] = [
    { id: 'm1', published: true, items: [
      { id: '11', type: 'Page', title: 'Unit 3 resources', page_url: 'unit-3-resources', published: true },
      { id: '12', type: 'ExternalUrl', title: 'Podcast', external_url: 'https://open.spotify.com/episode/1', published: true },
      { id: '13', type: 'ExternalUrl', title: 'Hidden', external_url: 'https://hidden.example/', published: false },
      { id: '14', type: 'Page', title: 'Odd slug', page_url: 'Bad Slug!', published: true },
      { id: '15', type: 'Page', title: 'Again', page_url: 'unit-3-resources', published: true },
    ] },
    { id: 'm2', published: false, items: [{ id: '21', type: 'ExternalUrl', title: 'Draft', external_url: 'https://draft.example/', published: true }] },
  ];
  it('takes assignments due today through the look-ahead, or undated; whole course takes all from today on', () => {
    const hosts = (days: number | null) =>
      linkSources(assignments, null, new Map(), NOW, days).map((s) => new URL(String(s.html?.match(/https:\/\/[^/]+/)?.[0])).hostname);
    expect(hosts(7)).toEqual(['today.example', 'in7.example', 'undated.example']);
    expect(hosts(null)).toEqual(['today.example', 'in7.example', 'in8.example', 'undated.example']);
  });
  it('reads published module pages (valid slugs, once) and module links', () => {
    expect(pageSlugs(modules)).toEqual(['unit-3-resources']);
    const src = linkSources([], modules, new Map([['unit-3-resources', link('page.example')]]), NOW, 7);
    expect(src.map((s) => `${s.kind}:${s.id}`)).toEqual(['page:11', 'module_item:12', 'page:15']);
  });
  it('makes one item per link per class, with every place it appears, soonest due first', () => {
    const l = list();
    const src = linkSources(
      [A('2', at(11, 9), link('www.mrhalehistory.org') + link('en.wikipedia.org')), A('3', at(11, 7), link('www.mrhalehistory.org'))],
      modules,
      new Map([['unit-3-resources', '<iframe src="https://www.youtube.com/embed/Abc123XYZ_-"></iframe>' + link('never-seen.example') + link('newsite.example')]]),
      NOW,
      7
    );
    const found = findLinks(src, l, NOW);
    const hale = found.find((f) => f.url.includes('mrhalehistory'))!;
    expect(hale.places.map((p) => p.id)).toEqual(['2', '3']);
    expect(hale.due).toBe(new Date(at(11, 7)).getTime());
    const issues = linkIssues(ALG, found);
    // loads (wikipedia) is counted, not listed; "opened" 2 days ago is shown as good news
    expect(issues.map((i) => i.found!.display)).toEqual([
      'mrhalehistory.org',
      'open.spotify.com/episode/1',
      'youtube.com/embed/Abc123XYZ_-',
      'never-seen.example',
      'newsite.example',
    ]);
    expect(issues.map((i) => i.severity)).toEqual(['fix', 'fix', 'fix', 'info', 'info']);
    expect(issues.every((i) => /^1:student_links:\d+$/.test(i.key))).toBe(true);
    expect(found.find((f) => f.url.includes('wikipedia'))!.status).toBe('loads');
  });
  it('sorts by soonest due, then Blocked, Dead, Some students, Not checked yet', () => {
    const f = (status: 'blocked' | 'dead' | 'some' | 'unknown', due: number | null, d = status) => ({ ...dummy(), status, due, display: d });
    const sorted = [f('unknown', null), f('some', null), f('dead', null), f('blocked', null), f('unknown', 5), f('dead', 9)].sort(compareFindings);
    expect(sorted.map((x) => `${x.status}${x.due ?? ''}`)).toEqual(['unknown5', 'dead9', 'blocked', 'dead', 'some', 'unknown']);
    expect(severityOf(f('some', null))).toBe('check');
  });
});

describe('panel text', () => {
  const l = list();
  const finding = (url: string) => findLinks([{ kind: 'assignment', id: '7', title: 'HW 3.1', due: new Date(2026, 11, 8, 23, 59).getTime(), html: `<a href="${url}">x</a>` }], l, NOW)[0];
  it('counts links that load instead of listing them', () => {
    expect(countLine({ available: true, generatedAt: 0, stale: false, found: 38, loads: 38 })).toBe('38 links checked, all load for students.');
    expect(countLine({ available: true, generatedAt: 0, stale: false, found: 40, loads: 34 })).toBe('34 of 40 links load for students.');
  });
  it('shows a request instead of the button, and Opened by Ed Tech with its date', () => {
    expect(requestLine(finding('https://mrhalehistory.org/a'))).toBe('Asked 12/5: Ed Tech has your request.');
    const opened = finding('https://newsite.example/');
    expect(requestLine(opened)).toBe('Asked 12/3: opened 12/4');
    expect(statusLine(opened)).toBe('Opened by Ed Tech Fri, Dec 4.');
  });
  it('writes the text for Ed Tech: course, title, due date and link', () => {
    expect(askText(finding('https://never-seen.example/x'), ALG)).toBe(
      'Course: ALGEBRA 1 (Algebra 1)\nAssignment: HW 3.1 (due Tue, Dec 8)\nLink: https://never-seen.example/x'
    );
  });
});

describe('asking Ed Tech (urgent: Teams to Jason; not urgent: email)', () => {
  const l = list();
  const f = findLinks([{ kind: 'page', id: '8', title: 'Unit 3 resources', due: null, html: '<a href="https://never-seen.example/x?a=1&amp;b=2">x</a>' }], l, NOW)[0];
  const text = askText(f, ALG);
  it('opens a Teams chat to Jason with the request written out', () => {
    const href = urgentHref(text);
    expect(href.startsWith('https://teams.microsoft.com/l/chat/0/0?users=jbeyer@regisjesuit.com&message=')).toBe(true);
    expect(decodeURIComponent(href.split('&message=')[1])).toBe(`Urgent: please open this link for students today.\n\n${text}`);
    expect(teamsLink('x', href).getAttribute('href')).toBe(href);
  });
  it('says when the teacher already emailed, so Jason knows it is waiting', () => {
    const msg = decodeURIComponent(urgentHref(text, '12/6').split('&message=')[1]);
    expect(msg).toBe(`Urgent: please open this link for students today. I already asked by email on 12/6.\n\n${text}`);
  });
  it('opens an email to Ed Tech with the request', () => {
    const href = emailHref(f, text);
    const u = new URL(href);
    expect(u.protocol + u.pathname).toBe('mailto:securly@regisjesuit.com');
    expect(u.searchParams.get('subject')).toBe('Please open for students: never-seen.example/x?a=1&b=2');
    expect(u.searchParams.get('body')).toContain('Link: https://never-seen.example/x?a=1&b=2');
    expect(mailLink('x', href).getAttribute('href')).toBe(href);
  });
  it('keeps a long email short enough for every mail app', () => {
    const many = { ...f, places: Array.from({ length: 80 }, (_, i) => ({ kind: 'page' as const, id: String(i), title: `A very long page title number ${i}`, due: null })) };
    const href = emailHref(many, askText(many, ALG));
    expect(href.length).toBeLessThan(1900);
    expect(new URL(href).searchParams.get('body')).toContain('Link: https://never-seen.example/x?a=1&b=2');
  });
  it('refuses any other Teams address', () => {
    for (const bad of ['https://teams.microsoft.com/l/chat/0/0?users=someone@evil.example&message=x', 'https://evil.example/?users=jbeyer@regisjesuit.com&message=x', 'javascript:alert(1)'])
      expect(teamsLink('x', bad).getAttribute('href'), bad).toBe('#');
  });
});

describe('settings', () => {
  it('has an on/off switch like the other checks, and a whole-course choice', () => {
    expect(RULE_INFO.find((r) => r.rule === 'student_links')?.label).toBe("Links students can't open");
    expect(clean({}).linksWholeCourse).toBe(false);
    expect(clean({ linksWholeCourse: true }).linksWholeCourse).toBe(true);
    expect(clean({ linksWholeCourse: 'yes' }).linksWholeCourse).toBe(false);
  });
});

describe('languages (drafts)', () => {
  it('translates the new wording, with dates and numbers', async () => {
    const { tr } = await import('../src/lib/i18n');
    expect(tr('Blocked on school laptops', 'es')).toBe('Bloqueado en las laptops de la escuela');
    expect(tr('Status list updated Mon, Dec 7.', 'fr')).toMatch(/^Liste d’état mise à jour : \S+, 7 \S+\.$/);
    expect(tr('38 links checked, all load for students.', 'zh')).toBe('已检查 38 个链接，学生都能打开。');
    expect(tr('Asked 12/5: opened 12/6', 'es')).toBe('Pedido el 12/5: abierto el 12/6');
    expect(tr(' due Tue, Dec 8', 'la')).toMatch(/^ reddendum /);
    for (const s of [...Object.values(STATUS_LABEL), SOME_LINE, UNKNOWN_LINE, TOP_NOTE, ASK_NOTE, STALE, UNAVAILABLE, ...Object.values(ALTERNATIVES), ...Object.values(REASONS).flatMap((r) => [r.why, r.fix])])
      for (const l of ['es', 'fr', 'zh', 'la'] as const) expect(tr(s, l), `${l}: ${s}`).not.toBe(s);
  });
});
