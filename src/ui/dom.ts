/*
  The only way this extension creates DOM. Text always goes in as text nodes,
  never as HTML, so a student name or assignment title like
  "<img src=x onerror=...>" shows up as those characters and can't run.
  Inline event-handler attributes are refused; events are added with
  addEventListener by the caller.
*/
import { ED_TECH_URGENT_TEAMS } from '../lib/constants';
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined>;

const ALLOWED_ATTR = /^(class|id|role|type|title|tabindex|hidden|disabled|href|target|rel|value|selected|for|name|open|lang|translate|aria-[a-z]+|data-[a-z-]+)$/;

export function h(tag: string, attrs: Attrs = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (!ALLOWED_ATTR.test(k)) throw new Error('Refused attribute ' + k);
    if (k === 'href') {
      el.setAttribute('href', safeLink(String(v)));
      continue;
    }
    el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, ...children);
  return el;
}

export function append(el: Node, ...children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
}

export function clear(el: Node): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/* Links can only point at this Canvas site. */
export function safeLink(href: string): string {
  try {
    const u = new URL(href, window.location.origin);
    return u.origin === window.location.origin && (u.protocol === 'https:' || u.protocol === 'http:')
      ? u.toString()
      : '#';
  } catch {
    return '#';
  }
}

/* 1.8: the one exception to safeLink: a mailto: link made by data/email.ts
   (Email buttons). It only opens a new message in the teacher's own mail app.
   Anything else becomes '#'. */
export function mailLink(text: string, href: string, cls = 'btn'): HTMLElement {
  const a = h('a', { class: cls }, text);
  a.setAttribute('href', /^mailto:[^\s<>"]*$/.test(href) && href.length < 8000 ? href : '#');
  return a;
}

/* 1.8: the second exception to safeLink: "I need this now" opens a Teams chat
   to Jason Beyer with the request written out (Links students can't open).
   Only that one chat address, with a message; anything else becomes '#'. */
export function teamsLink(text: string, href: string, cls = 'btn'): HTMLElement {
  const a = h('a', { class: cls, target: '_blank', rel: 'noopener noreferrer' }, text);
  const ok =
    href.startsWith(ED_TECH_URGENT_TEAMS + '&message=') && /^[^\s<>"]*$/.test(href) && href.length < 4000;
  a.setAttribute('href', ok ? href : '#');
  return a;
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`;
}

/* Small line icons, drawn from fixed shapes in this extension (never from
   Canvas data). Decorative: whatever they sit next to carries the name. */
export type Shape = ['path' | 'circle' | 'rect', Record<string, string | number>];
const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_ATTR = /^(d|cx|cy|r|x|y|width|height|rx)$/;
export function icon(shapes: Shape[], size = 15): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const base: Record<string, string> = {
    class: 'icon', 'aria-hidden': 'true', focusable: 'false', viewBox: '0 0 24 24', width: String(size), height: String(size),
    fill: 'none', stroke: 'currentColor', 'stroke-width': '2.2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  };
  for (const [k, v] of Object.entries(base)) svg.setAttribute(k, v);
  for (const [tag, attrs] of shapes) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (!SVG_ATTR.test(k)) throw new Error('Refused attribute ' + k);
      el.setAttribute(k, String(v));
    }
    svg.appendChild(el);
  }
  return svg;
}

/*
  1.5.2: small drawings (Winter Spirit Week). SVG elements are made with
  createElementNS from fixed shapes in ui/spiritArt.ts; only drawing
  attributes are allowed, never event handlers or links.
*/
const DRAW_NS = 'http://www.w3.org/2000/svg';
const DRAW_ATTR =
  /^(class|viewBox|width|height|d|points|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|transform|opacity|preserveAspectRatio|focusable|aria-hidden|data-[a-z-]+)$/;

export function svg(tag: string, attrs: Record<string, string | number> = {}, ...children: (SVGElement | null)[]): SVGElement {
  const el = document.createElementNS(DRAW_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (!DRAW_ATTR.test(k)) throw new Error('Refused attribute ' + k);
    el.setAttribute(k, String(v));
  }
  for (const c of children) if (c) el.appendChild(c);
  return el;
}
