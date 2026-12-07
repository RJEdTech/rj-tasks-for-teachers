/*
  1.8: Links students can't open.

  Teachers can't test their own links: teacher laptops use a different, looser
  web filter than student laptops. Ed Tech checks student filtering every
  school morning and publishes the results as a status list (a Canvas page in
  the PD course). This module:

  - finds outside links in assignment descriptions, page bodies and module
    links, by regular expression on the text (nothing is parsed as HTML);
  - reads Ed Tech's status list (base64 JSON between two marker lines) and
    keeps only fields it knows, each checked;
  - matches each link to the list. No match is "Not checked yet", never "fine".

  Pure functions only: no network, no DOM, nothing stored. Nothing here is
  about students: the list never names, counts or identifies them.
*/
import { CanvasAssignment, CanvasModule, TeacherCourse } from '../lib/types';
import { addDays, parse, startOfDay } from '../lib/dates';
import { dueDates } from './assignments';
import type { Issue, Severity } from './checkup';

/* ---------------- the status list (contract with Ed Tech) ---------------- */

export type LinkStatus = 'loads' | 'some' | 'blocked' | 'dead' | 'unknown';
const STATUSES: LinkStatus[] = ['loads', 'some', 'blocked', 'dead', 'unknown'];

export type RequestState = 'received' | 'opened' | 'wont_open' | 'fixed_link';
const REQUEST_STATES: RequestState[] = ['received', 'opened', 'wont_open', 'fixed_link'];

export interface StatusEntry {
  status: LinkStatus;
  reason?: string;
  checked?: string; // YYYY-MM-DD
  opened?: string; // YYYY-MM-DD
  replacement?: string; // shown as text, never as a link
  alternative?: string; // one of ALTERNATIVES
}

export interface RequestEntry {
  state: RequestState;
  date: string; // YYYY-MM-DD
}

export interface StatusList {
  generatedAt: number; // ms
  hosts: Map<string, StatusEntry>;
  urls: Map<string, StatusEntry>; // "host-without-www/path-prefix", lowercase
  videos: Map<string, StatusEntry>; // 11-character YouTube ids
  requests: Map<string, RequestEntry>; // normalized host or url
}

export const BEGIN_MARK = 'RJ-LINK-STATUS-BEGIN';
export const END_MARK = 'RJ-LINK-STATUS-END';
const MAX_BODY = 4_000_000; // characters of page body we are willing to look at
const MAX_ENTRIES = 20_000; // per map
const MAX_URL = 2048;

const HOST_RE = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const VIDEO_RE = /^[A-Za-z0-9_-]{11}$/;
const REASON_RE = /^[a-z_]{1,40}$/;

function isDay(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

/* A plain http(s) address, or null. Used for "replacement". */
function httpUrl(s: unknown): string | null {
  if (typeof s !== 'string' || !s || s.length > MAX_URL || /\s/.test(s)) return null;
  try {
    const u = new URL(s);
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}

function entryOf(raw: unknown): StatusEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!STATUSES.includes(r.status as LinkStatus)) return null;
  const e: StatusEntry = { status: r.status as LinkStatus };
  if (typeof r.reason === 'string' && REASON_RE.test(r.reason)) e.reason = r.reason;
  if (isDay(r.checked)) e.checked = r.checked;
  if (isDay(r.opened)) e.opened = r.opened;
  const rep = httpUrl(r.replacement);
  if (rep) e.replacement = rep;
  if (typeof r.alternative === 'string' && Object.prototype.hasOwnProperty.call(ALTERNATIVES, r.alternative)) e.alternative = r.alternative;
  return e;
}

function mapOf<T>(raw: unknown, key: (k: string) => string | null, value: (v: unknown) => T | null): Map<string, T> {
  const out = new Map<string, T>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of Object.keys(raw)) {
    if (out.size >= MAX_ENTRIES) break;
    const kk = key(k);
    if (kk === null) continue;
    const v = value((raw as Record<string, unknown>)[k]);
    if (v !== null) out.set(kk, v);
  }
  return out;
}

function hostKey(k: string): string | null {
  const h = k.trim().toLowerCase();
  return HOST_RE.test(h) ? h : null;
}

function urlKey(k: string): string | null {
  let s = k.trim().toLowerCase();
  if (!s || s.length > MAX_URL || /\s/.test(s)) return null;
  s = s.replace(/^https?:\/\//, '').replace(/^www\./, '');
  const slash = s.indexOf('/');
  const host = slash < 0 ? s : s.slice(0, slash);
  return HOST_RE.test(host) ? s : null;
}

/* Request keys are a host or a url; both are kept in one normalized form. */
export function requestKey(k: string): string | null {
  const s = urlKey(k);
  return s === null ? null : s.replace(/\/+$/, '');
}

function requestOf(raw: unknown): RequestEntry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!REQUEST_STATES.includes(r.state as RequestState) || !isDay(r.date)) return null;
  return { state: r.state as RequestState, date: r.date };
}

/* Checks every field of the decoded JSON and drops anything unexpected.
   null when it isn't a version 1 list with a real generated_at. */
export function validateStatus(raw: unknown): StatusList | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || typeof r.generated_at !== 'string') return null;
  const gen = parse(r.generated_at);
  if (!gen) return null;
  return {
    generatedAt: gen.getTime(),
    hosts: mapOf(r.hosts, hostKey, entryOf),
    urls: mapOf(r.urls, urlKey, entryOf),
    videos: mapOf(r.videos, (k) => (VIDEO_RE.test(k) ? k : null), entryOf),
    requests: mapOf(r.requests, requestKey, requestOf),
  };
}

/* The page body holds base64 of UTF-8 JSON between the two marker lines.
   Plain string work: take the text between the markers, drop tags and
   whitespace, then atob → TextDecoder → JSON.parse, all inside try/catch. */
export function decodeStatusBody(body: unknown): unknown | null {
  if (typeof body !== 'string' || body.length > MAX_BODY) return null;
  const b = body.indexOf(BEGIN_MARK);
  if (b < 0) return null;
  const e = body.indexOf(END_MARK, b + BEGIN_MARK.length);
  if (e < 0) return null;
  const b64 = body
    .slice(b + BEGIN_MARK.length, e)
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/g, '')
    .replace(/\s+/g, '');
  if (!b64 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

export function parseStatusPage(body: unknown): StatusList | null {
  return validateStatus(decodeStatusBody(body));
}

const STALE_MS = 4 * 86400000;
/* More than 4 days old: say so above the results. */
export function isStale(list: StatusList, now: Date): boolean {
  return now.getTime() - list.generatedAt > STALE_MS;
}

/* ---------------- finding links ---------------- */

/* Never checked: Canvas itself, Canvas Studio, Canvas's file hosts, RJ's own
   site, and w3.org (it appears in every SVG). */
export function skipHost(host: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  const under = (d: string) => h === d || h.endsWith('.' + d);
  return (
    under('instructure.com') ||
    under('instructuremedia.com') ||
    under('canvas-user-content.com') ||
    under('inscloudgate.net') ||
    under('regisjesuit.com') ||
    under('w3.org')
  );
}

const MAX_LINKS_PER_TEXT = 300;

/* Outside links in a piece of HTML, found by regex on the string (no DOM):
   href="..." and src="..." values plus bare https:// addresses. &amp; is
   decoded; only http(s); the #fragment is dropped; each link once. */
export function extractLinks(html: string | null | undefined): string[] {
  if (!html || typeof html !== 'string') return [];
  const text = html.length > MAX_BODY ? html.slice(0, MAX_BODY) : html;
  const raw: string[] = [];
  const attr = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  let m: RegExpExecArray | null;
  while ((m = attr.exec(text)) !== null && raw.length < MAX_LINKS_PER_TEXT * 4) raw.push(m[1] ?? m[2] ?? '');
  const bare = /\bhttps?:\/\/[^\s"'<>]+/gi;
  while ((m = bare.exec(text)) !== null && raw.length < MAX_LINKS_PER_TEXT * 8) raw.push(trimBare(m[0]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const u = normalizeLink(r);
    if (!u || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length >= MAX_LINKS_PER_TEXT) break;
  }
  return out;
}

/* A bare address in running text: leave off punctuation that ends the sentence. */
function trimBare(s: string): string {
  let t = s.replace(/[.,;:!?]+$/, '');
  if (t.endsWith(')') && !t.includes('(')) t = t.slice(0, -1).replace(/[.,;:!?]+$/, '');
  return t;
}

/* The one form we keep and compare: http(s) only, not Canvas or RJ, no #fragment. */
export function normalizeLink(s: string): string | null {
  const t = s.trim().replace(/&amp;/gi, '&');
  const lower = t.slice(0, 8).toLowerCase();
  if (!(lower.startsWith('https://') || lower.startsWith('http://')) || t.length > MAX_URL) return null;
  try {
    const u = new URL(t);
    if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname || skipHost(u.hostname)) return null;
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}

/* ---------------- matching ---------------- */

const YOUTUBE_HOSTS = ['youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'youtu.be'];

function noWww(host: string): string {
  return host.toLowerCase().replace(/^www\./, '');
}

/* The 11-character video id from watch?v=, youtu.be/, embed/, shorts/ or
   live/. null for playlists, channels and anything else. */
export function youtubeId(u: URL): string | null {
  const host = noWww(u.hostname);
  if (!YOUTUBE_HOSTS.includes(host)) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') id = parts[0] ?? null;
  else if (parts[0] === 'watch') id = u.searchParams.get('v');
  else if (['embed', 'shorts', 'live'].includes(parts[0] ?? '')) id = parts[1] ?? null;
  return id && VIDEO_RE.test(id) ? id : null;
}

export function isYouTube(u: URL): boolean {
  return YOUTUBE_HOSTS.includes(noWww(u.hostname));
}

/* "host-without-www/path", lowercase: what "urls" entries are prefixes of. */
export function hostPath(u: URL): string {
  return (noWww(u.hostname) + u.pathname).toLowerCase();
}

export interface Match {
  status: LinkStatus;
  entry: StatusEntry | null;
  request: RequestEntry | null;
}

/* 1. YouTube: by video id ("videos"); no id → Not checked yet.
   2. "urls": the longest entry that is a case-insensitive prefix wins over the host.
   3. "hosts": exact, then without www.
   4. Nothing matched: Not checked yet (never "fine"). */
export function matchLink(link: string, list: StatusList): Match {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return { status: 'unknown', entry: null, request: null };
  }
  const request = findRequest(u, list);
  const hit = (entry: StatusEntry | null | undefined): Match =>
    entry ? { status: entry.status, entry, request } : { status: 'unknown', entry: null, request };
  if (isYouTube(u)) {
    const id = youtubeId(u);
    return hit(id ? list.videos.get(id) : null);
  }
  const hp = hostPath(u);
  let best: [string, StatusEntry] | null = null;
  for (const [k, e] of list.urls) if (hp.startsWith(k) && (!best || k.length > best[0].length)) best = [k, e];
  if (best) return hit(best[1]);
  const host = u.hostname.toLowerCase();
  return hit(list.hosts.get(host) ?? list.hosts.get(noWww(host)));
}

function findRequest(u: URL, list: StatusList): RequestEntry | null {
  if (!list.requests.size) return null;
  const hp = hostPath(u).replace(/\/+$/, '');
  return list.requests.get(hp) ?? list.requests.get(noWww(u.hostname)) ?? null;
}

/* ---------------- what the teacher reads ---------------- */

/* Plain words only: no filter jargon (category, policy, product names). */
export const STATUS_LABEL: Record<LinkStatus, string> = {
  loads: 'Loads for students',
  some: "Some students can't open this.",
  blocked: 'Blocked on school laptops',
  dead: "This link doesn't work for anyone",
  unknown: 'Not checked yet.',
};

export const SOME_LINE = 'Students with stricter school settings can\'t open it. Most of the class can.';
export const UNKNOWN_LINE = "No student has opened it yet, so we can't tell. Ask Ed Tech and we'll check it.";

/* Why it happens / what to do. `ask`: show "Ask Ed Tech to open this". */
export interface Reason {
  why: string;
  fix: string;
  ask: boolean;
}

export const REASONS: Record<string, Reason> = {
  uncategorized: { why: "The filter doesn't recognize this site yet.", fix: 'Ask Ed Tech to open it; this is usually quick.', ask: true },
  address_type: {
    why: 'This kind of web address is blocked for students (some free hosting and some domain endings are blocked school-wide).',
    fix: 'Ask Ed Tech to open this site.',
    ask: true,
  },
  youtube_video: {
    why: 'YouTube is blocking this video for students.',
    fix: "Add the video to Canvas Studio and link or embed it from there. If it still won't play in Studio, record it with Screencast-O-Matic (with audio) and embed the recording.",
    ask: false,
  },
  streaming: {
    why: 'Streaming video and music services are blocked for students.',
    fix: 'Play it in class, or students can use a personal device. Podcasts can usually be opened: ask Ed Tech.',
    ask: true,
  },
  ai_chat: { why: 'This AI chat site is blocked for students.', fix: 'See the approved alternative, or ask Ed Tech.', ask: true },
  ai_restricted_students: {
    why: "Students with AI restrictions can't open this; the rest of the class can.",
    fix: 'Give those students another way in (a PDF or a Canvas page), or ask Ed Tech.',
    ask: true,
  },
  writing_ai: { why: 'Writing tools that rewrite student work are blocked for students.', fix: 'Point students to Microsoft Editor in Word and Edge.', ask: false },
  games: { why: 'Game sites are blocked during class.', fix: "If it's for class, ask Ed Tech; we may open one page or a set time.", ask: true },
  social: { why: 'Social media is blocked for students.', fix: 'Ask Ed Tech to open the specific article or page, not the whole site.', ask: true },
  whole_site_blocked_page_open: {
    why: 'The site is blocked, but specific pages have been opened.',
    fix: "This page isn't one of them: ask Ed Tech to open it.",
    ask: true,
  },
  needs_account: {
    why: 'The page loads, but students hit a sign-up or login wall.',
    fix: "Check that students have accounts, or choose a page that doesn't need one.",
    ask: false,
  },
  site_gone: { why: 'This site no longer exists.', fix: "Replace the link. If Ed Tech found where it moved, it's shown here.", ask: false },
  service_retired: {
    why: 'The service behind this link was shut down (for example the old Microsoft Stream, or Stitcher).',
    fix: 'Re-share the file from OneDrive or SharePoint, or replace the link.',
    ask: false,
  },
  redirects_away: {
    why: "This link now sends people somewhere else (for example a show's homepage instead of the episode).",
    fix: "Replace it with the episode's own page.",
    ask: false,
  },
  on_purpose: { why: 'Blocked on purpose for students.', fix: 'Ask Ed Tech if you need it for class.', ask: true },
};

/* When a reason is missing or unknown: the status's own generic wording. */
export const GENERIC: Partial<Record<LinkStatus, Reason>> = {
  blocked: { why: 'The school filter blocks this site on student laptops.', fix: 'Ask Ed Tech to open it, or choose another link.', ask: true },
  dead: { why: "This page doesn't open anymore.", fix: 'Replace the link.', ask: false },
  some: { why: '', fix: 'Give those students another way in, or ask Ed Tech.', ask: true },
};

export const ALTERNATIVES: Record<string, string> = {
  chatgpt: 'ChatGPT is open for most students.',
  ms_editor: 'Microsoft Editor (built into Word and Edge) is the approved writing checker.',
  raider_randomizer: 'Use the Raider Randomizer for picking names (built at RJ; class lists stay in-house).',
  studio: 'Put the video in Canvas Studio.',
  chess: 'Chess is the allowed game for free time in class.',
  nitro_type: 'Nitro Type is allowed for typing practice.',
};

/* The reason to show for a match, or null (loads, unknown, "opened"). */
export function reasonFor(m: Pick<Match, 'status' | 'entry'>): Reason | null {
  if (m.status === 'loads' || m.status === 'unknown') return null;
  const code = m.entry?.reason;
  if (code && code !== 'opened' && REASONS[code]) {
    // ai_restricted_students repeats the "some" sub-line; keep only its fix there
    return m.status === 'some' && code === 'ai_restricted_students' ? { ...REASONS[code], why: '' } : REASONS[code];
  }
  return GENERIC[m.status] ?? null;
}

/* Whether "Ask Ed Tech to open this" is offered. Only Ed Tech can open
   sites; dead links and YouTube videos are the teacher's to fix. */
export function canAsk(m: Pick<Match, 'status' | 'entry'>): boolean {
  if (m.status === 'unknown') return true;
  if (m.status === 'loads' || m.status === 'dead') return false;
  return reasonFor(m)?.ask ?? true;
}

/* ---------------- per course ---------------- */

export type PlaceKind = 'assignment' | 'page' | 'module_item';

export interface LinkPlace {
  kind: PlaceKind;
  id: string; // assignment id, or module item id
  title: string;
  due: number | null;
}

export interface LinkSource extends LinkPlace {
  html?: string | null; // assignment description or page body
  url?: string; // an ExternalUrl module item's address
}

/* "Opened by Ed Tech" stays in the list this long, then counts as loading. */
const OPENED_SHOWN_DAYS = 14;

export interface LinkFinding {
  url: string;
  display: string; // host + path, for titles
  status: LinkStatus;
  entry: StatusEntry | null;
  request: RequestEntry | null;
  places: LinkPlace[];
  due: number | null; // soonest due among the places
  openedRecently: boolean; // loads, and Ed Tech opened it in the last 14 days
}

/* What's checked in one course:
   - published assignments due today or later, or with no due date; with
     `days` set, only those due within that many days (today counts as day 1);
   - every published item in a published module: pages (their bodies, when
     `pages` has them) and module links (ExternalUrl). */
export function linkSources(
  assignments: CanvasAssignment[],
  modules: CanvasModule[] | null,
  pages: Map<string, string | null>,
  now: Date,
  days: number | null
): LinkSource[] {
  const out: LinkSource[] = [];
  const today = startOfDay(now).getTime();
  const end = days === null ? Infinity : addDays(startOfDay(now), days).getTime();
  for (const a of assignments) {
    if (!a.published || !a.description) continue;
    const due = dueDates(a).map((d) => d.getTime());
    let when: number | null = null;
    if (due.length) {
      const ahead = due.filter((t) => t >= today && t < end).sort((x, y) => x - y);
      if (!ahead.length) continue;
      when = ahead[0];
    }
    out.push({ kind: 'assignment', id: String(a.id), title: a.name, due: when, html: a.description });
  }
  for (const m of modules ?? []) {
    if (m.published === false) continue;
    for (const it of m.items ?? []) {
      if (it.published === false || it.id == null) continue;
      const title = it.title ?? '';
      if (it.type === 'Page' && it.page_url && pages.has(it.page_url))
        out.push({ kind: 'page', id: String(it.id), title, due: null, html: pages.get(it.page_url) ?? null });
      else if (it.type === 'ExternalUrl' && it.external_url)
        out.push({ kind: 'module_item', id: String(it.id), title, due: null, url: it.external_url });
    }
  }
  return out;
}

/* Page slugs to read, once each, in module order. */
export function pageSlugs(modules: CanvasModule[] | null): string[] {
  const out: string[] = [];
  for (const m of modules ?? []) {
    if (m.published === false) continue;
    for (const it of m.items ?? [])
      if (it.published !== false && it.type === 'Page' && it.page_url && /^[a-z0-9-]{1,200}$/.test(it.page_url) && !out.includes(it.page_url))
        out.push(it.page_url);
  }
  return out;
}

export function findLinks(sources: LinkSource[], list: StatusList, now: Date): LinkFinding[] {
  const byUrl = new Map<string, LinkFinding>();
  for (const s of sources) {
    const urls = s.url ? [normalizeLink(s.url)].filter((x): x is string => !!x) : extractLinks(s.html);
    for (const url of urls) {
      let f = byUrl.get(url);
      if (!f) {
        const m = matchLink(url, list);
        f = {
          url,
          display: displayOf(url),
          status: m.status,
          entry: m.entry,
          request: m.request,
          places: [],
          due: null,
          openedRecently: m.status === 'loads' && m.entry?.reason === 'opened' && recent(m.entry.opened, now),
        };
        byUrl.set(url, f);
      }
      if (!f.places.some((p) => p.kind === s.kind && p.id === s.id))
        f.places.push({ kind: s.kind, id: s.id, title: s.title, due: s.due });
      if (s.due !== null && (f.due === null || s.due < f.due)) f.due = s.due;
    }
  }
  return [...byUrl.values()];
}

function recent(day: string | undefined, now: Date): boolean {
  if (!day) return false;
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(y, m - 1, d).getTime();
  return t <= now.getTime() && now.getTime() - t <= OPENED_SHOWN_DAYS * 86400000;
}

export function displayOf(url: string): string {
  try {
    const u = new URL(url);
    const s = noWww(u.hostname) + (u.pathname === '/' ? '' : u.pathname) + u.search;
    return s.length > 80 ? s.slice(0, 77) + '…' : s;
  } catch {
    return url.slice(0, 80);
  }
}

/* Listed: everything but "loads" (except recently opened ones, as good news). */
export function isListed(f: LinkFinding): boolean {
  return f.status !== 'loads' || f.openedRecently;
}

export function severityOf(f: LinkFinding): Severity {
  return f.status === 'blocked' || f.status === 'dead' ? 'fix' : f.status === 'some' ? 'check' : 'info';
}

const ORDER: Record<string, number> = { blocked: 0, dead: 1, some: 2, unknown: 3, loads: 4 };

/* Soonest due first (no due date last), then Blocked, Dead link, Some
   students, Not checked yet, Opened by Ed Tech. */
export function compareFindings(a: LinkFinding, b: LinkFinding): number {
  const da = a.due ?? Number.MAX_SAFE_INTEGER;
  const db = b.due ?? Number.MAX_SAFE_INTEGER;
  return da - db || ORDER[a.status] - ORDER[b.status] || a.display.localeCompare(b.display);
}

/* A short digit key for a link (FNV-1a), so Ignore covers exactly this link
   in this course. */
export function linkKey(url: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) {
    h ^= url.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return String(h);
}

/* Check-up items for one course: one per link, never for links that load. */
export function linkIssues(course: TeacherCourse, findings: LinkFinding[]): Issue[] {
  return findings
    .filter(isListed)
    .sort(compareFindings)
    .map((f) => ({
      key: `${course.id}:student_links:${linkKey(f.url)}`,
      course,
      rule: 'student_links' as const,
      severity: severityOf(f),
      title: f.display,
      detail: f.openedRecently ? 'Opened by Ed Tech' : STATUS_LABEL[f.status],
      link: { kind: 'modules' as const },
      sortDate: f.due ?? Number.MAX_SAFE_INTEGER,
      found: f,
    }));
}

/* "2026-12-06" → a local Date (noon, so no time zone moves the day). */
export function dayOf(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}
