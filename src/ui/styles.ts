/*
  Panel styles, scoped inside a shadow root so Canvas's CSS can't change the
  panel and the panel can't change Canvas. Follows the RJEdTech tool
  standard: charcoal masthead with a Raider-red rule, 16px body text, 14px
  minimum for secondary text, neutral charcoal dark mode, WCAG AA contrast.
*/
import { RJ_MARK } from './rjMark';

export const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.wrap {
  --bg: #ffffff; --fg: #1f2329; --muted: #5b6168; --line: #d8dbe0; --card: #f6f7f9;
  --red: #C11430; --red-text: #a3122a; --warn-bg: #fff4e5; --warn-fg: #7a4100;
  --fix-bg: #fdecef; --link: #0b5cad; --focus: #2563eb;
  font: 16px/1.5 "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif;
  color: var(--fg);
}
@media (prefers-color-scheme: dark) {
  .wrap {
    --bg: #15161a; --fg: #e8e9ec; --muted: #a9adb4; --line: #33363d; --card: #1d1f24;
    --red-text: #ed516a; --warn-bg: #3a2a12; --warn-fg: #ffd28a; --fix-bg: #3a1a20; --link: #8ab8ff;
  }
}
button, select { font: inherit; color: inherit; }
/* Explicit colors so the native box follows the theme (it showed light text on white in dark mode). */
select { background: var(--bg); color: var(--fg); color-scheme: light dark; border: 1px solid var(--line); border-radius: 4px; }
/* Canvas dark mode flips the whole page. A panel already in dark colors flips
   back on itself. The filter can't go on the host: that would trap these
   fixed elements inside a zero-height box, off the screen. */
@media (prefers-color-scheme: dark) {
  :host-context(html.rj-dark-canvas) .launcher,
  :host-context(html.rj-dark-canvas) .panel { filter: invert(1) hue-rotate(180deg); }
}
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }

.launcher {
  position: fixed; right: 20px; bottom: 20px; z-index: 2147483000;
  display: inline-flex; align-items: center; gap: 8px;
  padding: 10px 16px; border-radius: 999px; border: 0; cursor: pointer;
  background: #2a2a2a; color: #fff; font-weight: 600; font-size: 15px;
  box-shadow: 0 4px 14px rgba(0,0,0,.25); border-bottom: 3px solid var(--red);
}
.launcher:hover { background: #3a3a3a; }
.badge {
  min-width: 24px; padding: 0 7px; border-radius: 999px; background: var(--red);
  color: #fff; font-size: 14px; line-height: 24px; text-align: center;
}

.panel {
  position: fixed; top: 0; right: 0; bottom: 0; z-index: 2147483001;
  width: min(460px, 100vw); display: flex; flex-direction: column;
  background: var(--bg); color: var(--fg); border-left: 1px solid var(--line);
  box-shadow: -8px 0 24px rgba(0,0,0,.18);
}
.mast { background: #2a2a2a; color: #fff; border-bottom: 6px solid var(--red); padding: 14px 16px 12px; display: flex; align-items: center; gap: 12px; }
.mark { width: 34px; height: 40px; background: url(${RJ_MARK}) center / contain no-repeat; font-size: 0; color: transparent; }
.mast h2 { margin: 0; font-size: 18px; font-weight: 700; line-height: 1.2; }
.mast .tag { margin: 2px 0 0; color: #b8b8b8; font-size: 13px; text-transform: uppercase; letter-spacing: .12em; }
.mast .gearbtn { margin-left: auto; background: transparent; border: 1px solid #555; color: #fff; border-radius: 6px; width: 36px; height: 36px; cursor: pointer; font-size: 18px; line-height: 1; }
.mast .gearbtn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.mast .close { margin-left: 8px; background: transparent; border: 1px solid #555; color: #fff; border-radius: 6px; width: 36px; height: 36px; cursor: pointer; font-size: 18px; line-height: 1; }

.scope { display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
.scope label { font-size: 14px; color: var(--muted); }
.scope select { flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); }

.tabs { display: flex; border-bottom: 1px solid var(--line); padding: 0 8px; }
.tab { flex: 1; padding: 10px 4px 8px; background: none; border: 0; border-bottom: 3px solid transparent; cursor: pointer; font-size: 15px; color: var(--muted); font-weight: 600; }
.tab[aria-selected="true"] { color: var(--fg); border-bottom-color: var(--red); }
.tab .n { font-weight: 700; }

.body { flex: 1; overflow-y: auto; padding: 12px 16px 20px; }
.summary { margin: 0 0 12px; font-size: 16px; }
.note { margin: 12px 0 0; font-size: 14px; color: var(--muted); }
.empty { padding: 24px 8px; text-align: center; color: var(--muted); }
h3 { margin: 16px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
h3:first-child { margin-top: 0; }

.row { display: block; padding: 10px 12px; margin: 0 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); }
.row.old { border-left: 4px solid var(--red); }
.row.fix { border-left: 4px solid var(--red); }
.row.check { border-left: 4px solid #b26b00; }
/* 1.8.2: Grading waiting — each assignment, linked to its oldest submission */
.waits { margin: 6px 0 0; padding-left: 20px; font-size: 14px; }
.waits li { margin: 2px 0; }
.waits a { color: var(--link); text-decoration: none; overflow-wrap: anywhere; }
.waits a:hover { text-decoration: underline; }
.meta.inline { display: inline; }
.code { display: inline-block; font-size: 13px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.title { display: block; font-weight: 600; color: var(--link); text-decoration: none; overflow-wrap: anywhere; }
a.title:hover { text-decoration: underline; }
.plain { color: var(--fg); }
.meta { display: block; font-size: 14px; color: var(--muted); }
.meta b { color: var(--fg); font-weight: 600; }
.late { color: var(--red-text); font-weight: 600; }
.actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.btn { display: inline-flex; align-items: center; padding: 5px 12px; border-radius: 6px; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 14px; cursor: pointer; text-decoration: none; }
.btn.primary { background: #2a2a2a; color: #fff; border-color: #2a2a2a; }
@media (prefers-color-scheme: dark) { .btn.primary { background: #e8e9ec; color: #15161a; border-color: #e8e9ec; } }
/* 1.8: Links students can't open. Teams purple for "I need this now", Raider red for "email Ed Tech". Same in dark mode. */
.btn.teams { background: #5B5FC7; color: #fff; border-color: #5B5FC7; }
.btn.teams:hover { background: #4F52B2; border-color: #4F52B2; }
.btn.edtech { background: var(--red); color: #fff; border-color: var(--red); }
.btn.edtech:hover { background: #a3122a; border-color: #a3122a; }

.privacy { display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 10px 12px; margin: 0 0 12px; border-radius: 8px; background: var(--warn-bg); color: var(--warn-fg); font-size: 14px; }
.count { display: flex; justify-content: space-between; padding: 8px 12px; border: 1px solid var(--line); border-radius: 8px; margin: 0 0 8px; }
details.row > summary { cursor: pointer; list-style: revert; }
details.row ul { margin: 8px 0 0; padding-left: 20px; font-size: 15px; }

.day { margin: 0 0 14px; }
.day h4 { margin: 0 0 6px; font-size: 16px; }
.day h4 .muted { color: var(--muted); font-weight: 400; font-size: 14px; }
.flag { padding: 6px 10px; margin: 0 0 6px; border-radius: 6px; background: var(--warn-bg); color: var(--warn-fg); font-size: 14px; }
.item { display: flex; gap: 8px; padding: 5px 0; border-bottom: 1px solid var(--line); font-size: 15px; }
.item .time { flex: none; width: 74px; color: var(--muted); font-size: 14px; }
.item a { color: var(--link); text-decoration: none; overflow-wrap: anywhere; }
.item .code { display: block; }
.item .pts { margin-left: auto; flex: none; color: var(--muted); font-size: 14px; }
.item .pts.star { color: var(--red); font-weight: 700; }

/* grading coming in */
.fc { margin: 0 0 18px; padding: 10px 12px 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); }
.fc h3 { margin: 0 0 4px; }
.fc .summary { font-size: 15px; margin: 0 0 8px; }
.bars { list-style: none; display: grid; grid-template-columns: repeat(14, 1fr); gap: 3px; margin: 0; padding: 0; height: 132px; }
.col { display: flex; flex-direction: column; align-items: stretch; min-width: 0; }
.col.wknd .well { background: rgba(127,127,127,.12); }
.col.mon { border-left: 2px solid var(--line); padding-left: 2px; }
.tot { font-size: 12px; font-weight: 700; text-align: center; height: 16px; line-height: 16px; }
.well { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; border-radius: 3px; }
.stack { display: flex; flex-direction: column-reverse; min-height: 0; border-radius: 3px; overflow: hidden; }
.seg { display: block; min-height: 2px; }
.dl { font-size: 11px; color: var(--muted); text-align: center; line-height: 16px; }
.col:first-child .dl { font-size: 9px; font-weight: 700; text-transform: uppercase; }
.c0 { background: #1d4ed8; } .c1 { background: #c2410c; } .c2 { background: #047857; }
.c3 { background: #7c3aed; } .c4 { background: #b91c1c; } .c5 { background: #0e7490; }
@media (prefers-color-scheme: dark) {
  .c0 { background: #60a5fa; } .c1 { background: #fb923c; } .c2 { background: #34d399; }
  .c3 { background: #a78bfa; } .c4 { background: #f87171; } .c5 { background: #22d3ee; }
}
.legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin: 6px 0 0; font-size: 13px; color: var(--muted); }
.legend > span { display: inline-flex; align-items: center; gap: 5px; }
.chip { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }
.fc .note { margin-top: 6px; }

.foot { display: flex; align-items: center; gap: 8px; padding: 10px 16px; border-top: 1px solid var(--line); font-size: 14px; color: var(--muted); }
.foot .spacer { flex: 1; }
.linkbtn { background: none; border: 0; padding: 4px 6px; color: var(--link); cursor: pointer; font-size: 14px; text-decoration: underline; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* 1.8: Links students can't open */
.links { margin-top: 20px; }
.links .summary { margin-top: 8px; }
.link { display: block; padding: 10px 12px; margin: 0 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); }
.link.fix { border-left: 4px solid var(--red); }
.link.check { border-left: 4px solid #b26b00; }
.link.info { border-left: 4px solid var(--muted); }
.link .title { color: var(--fg); }
.link .url { display: block; margin: 2px 0 4px; font: 13px/1.4 ui-monospace, "Cascadia Mono", Consolas, monospace; color: var(--fg); overflow-wrap: anywhere; }
.link .meta + .meta { margin-top: 2px; }
.copyrow { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.copyrow .url { flex: 1 1 200px; }
pre.copytext { margin: 4px 0 6px; padding: 6px 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--bg); color: var(--fg); font: 13px/1.4 ui-monospace, "Cascadia Mono", Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
.where { list-style: none; margin: 6px 0 0; padding: 0; font-size: 14px; }
.where li { margin: 2px 0; }
.where .kind { color: var(--muted); }
.where a { color: var(--link); }
.where .due { color: var(--muted); }
`;

/*
  The sidebar card sits inside Canvas's own right sidebar, so it is built to
  read as one more Canvas section, like To Do and Coming Up: no box or banner,
  same type sizes, colors, heading rule and badge. Values measured on RJ's
  live Canvas (Nov 2026). Light only, as Canvas is, and links follow the
  school's Canvas theme color when it's available.
*/
export const CARD_CSS = `
:host { all: initial; display: block; margin: 0 0 18px; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.card {
  --ink: #273540; --quiet: #767676; --rule: #e8eaec; --red: #c41130;
  --link: var(--ic-link-color, #0e68b3);
  font: 14px/1.3 "Lato Extended", Lato, "Helvetica Neue", Helvetica, Arial, sans-serif;
  color: var(--ink);
}
:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; border-radius: 2px; }
button { font: inherit; color: inherit; }

/* heading: same as "Coming Up  View Calendar" */
.head { display: flex; align-items: baseline; gap: 10px; padding: 0 0 6px; border-bottom: 1px solid var(--rule); }
.head h2 { margin: 0 auto 0 0; font-size: 16px; line-height: 24px; font-weight: 700; color: var(--ink); }
.open, .hide { padding: 0; background: none; border: 0; color: var(--link); font-size: 12px; line-height: 18px; cursor: pointer; }
.gear { padding: 0 2px; background: none; border: 0; color: var(--ink); font-size: 21px; font-weight: 700; line-height: 18px; cursor: pointer; align-self: center; }
.gear:hover { color: var(--link); }
.open:hover, .hide:hover { text-decoration: underline; }

/* icon tabs (like RJ Tasks for Students 2.0): equal tiles, three across */
.ctabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px 4px; margin: 10px 0 2px; }
/* icon above the name, so the names fit in Canvas's narrow sidebar */
.ctab { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-width: 0; padding: 5px 2px 4px;
  border: 1px solid #c7cdd1; border-radius: 7px; background: transparent; color: #2d3b45; font-size: 11.5px; line-height: 1.15; cursor: pointer; }
.ctab .label { max-width: 100%; }
.ctab .icon { flex: none; }
.ctab .label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ctab:hover { border-color: #2d3b45; }
.ctab[aria-selected="true"] { background: #2d3b45; border-color: #2d3b45; color: #fff; font-weight: 700; }
.ctab .count { position: absolute; top: -7px; right: -3px; z-index: 1; min-width: 16px; padding: 0 4px; border-radius: 999px;
  background: #1e3a8a; color: #fff; font-size: 10px; font-weight: 700; line-height: 16px; text-align: center; box-shadow: 0 0 0 2px #fff; }
.ctab .count.alert { background: #9b0d26; }
.sec { padding: 10px 0 2px; }
.sec-head { display: flex; align-items: center; gap: 6px; width: 100%; padding: 0; background: none; border: 0; cursor: pointer; text-align: left; }
.sec-head .label { font-size: 14px; line-height: 18px; font-weight: 700; color: var(--ink); }
.sec-head:hover .label { color: var(--link); text-decoration: underline; }
.sec-head .chev { margin-left: auto; color: var(--quiet); font-size: 16px; line-height: 18px; }
/* same as Canvas's To Do count badge */
.pill { min-width: 18px; padding: 0 6px; border-radius: 9px; background: #e8eaec; color: var(--ink); font-size: 11px; line-height: 18px; text-align: center; }
.pill.red { background: var(--red); color: #fff; }

.muted, .small { margin: 3px 0 0; color: var(--quiet); font-size: 12px; line-height: 15.6px; overflow-wrap: anywhere; }
.small { display: block; }
.muted.pad { padding: 10px 0 0; margin: 0; }
.line { margin: 3px 0 0; font-size: 14px; line-height: 18.2px; }

/* assignment rows: same as a To Do row */
.list, .cu { list-style: none; margin: 0; padding: 0; }
.list li, .cu li { padding: 6px 0 0; }
.list a, .cu a { color: var(--link); text-decoration: none; overflow-wrap: anywhere; }
.list a:hover, .cu a:hover { text-decoration: underline; }
/* 1.8.2: Check-up items act right from the card */
.cu-waits { list-style: none; margin: 2px 0 0; padding: 0 0 0 10px; border-left: 2px solid var(--rule); }
.cu-waits li { padding: 4px 0 0; }
.more { display: block; margin: 6px 0 0; padding: 0; background: none; border: 0; color: var(--link); font-size: 12px; line-height: 15.6px; cursor: pointer; text-align: left; }
.more:hover { text-decoration: underline; }

/* the week: a tinted box for each day, so it reads at a glance */
.strip { list-style: none; display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; margin: 6px 0 0; padding: 0; }
.strip li { display: flex; flex-direction: column; align-items: center; padding: 3px 0; border-radius: 4px; background: #f3f4f5; }
.strip li.some { background: #e7eef7; }
.strip li.flag { background: #fdecef; box-shadow: inset 0 -3px 0 var(--red); }
.strip .d { color: #5b6870; font-size: 11px; line-height: 14px; }
.strip .n { font-size: 15px; font-weight: 700; line-height: 20px; color: var(--ink); }
.strip .c { font-size: 10px; line-height: 12px; font-weight: 700; color: #5b6870; }
.strip .c.red { color: #9b0d26; }
.strip .star { font-size: 11px; line-height: 12px; color: #9b0d26; }

/* Red/White day: the color's name is always written in the pill */
.dayline { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; margin: 8px 0 0; font-size: 13px; line-height: 20px; color: var(--ink); }
.day-pill { display: inline-block; padding: 0 7px; border-radius: 999px; font-size: 12px; line-height: 18px; font-weight: 700; white-space: nowrap; }
.day-pill.red { color: #9b0d26; background: #fdecef; border: 1px solid #e8a3b0; }
.day-pill.white { color: var(--ink); background: #fff; border: 1px solid #c7cdd1; }
.spirit { position: relative; overflow: hidden; margin: 8px 0 2px; padding: 0 10px 9px; border-radius: 10px; font-size: 12px; line-height: 17px; color: var(--ink); background: linear-gradient(180deg, #fff6f6 0%, #f3faf5 100%); border: 1px solid #e4c9cc; }
.spirit .lights { display: block; margin: 0 -10px; width: calc(100% + 20px); }
.spirit .bulb { animation: rjtwinkle 1.6s ease-in-out infinite alternate; }
.spirit .bulb.b1 { animation-delay: .4s; } .spirit .bulb.b2 { animation-delay: .8s; } .spirit .bulb.b3 { animation-delay: 1.2s; }
@keyframes rjtwinkle { from { opacity: 1; } to { opacity: .45; } }
.spirit-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; margin: 2px 0 6px; }
.spirit-name { font-weight: 800; font-size: 14px; color: #a50f27; }
.spirit-dates { font-weight: 700; font-size: 11px; color: #14632f; white-space: nowrap; }
.spirit-strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; margin: 0 0 7px; padding: 0; list-style: none; }
.spirit-strip li { position: relative; display: flex; flex-direction: column; align-items: center; padding: 4px 0 3px; border-radius: 8px; background: #fff; border: 1px solid #e5e7eb; font-size: 10.5px; font-weight: 700; line-height: 13px; }
.spirit-strip li.past { opacity: .5; }
.spirit-strip li.today { border: 2px solid #c8102e; box-shadow: 0 0 0 2px #fde2e4; }
.spirit-strip li.next { border: 2px dashed #1b7a3e; }
.spirit-tag { position: absolute; top: -7px; padding: 0 4px; border-radius: 6px; font-size: 8.5px; line-height: 12px; letter-spacing: .03em; text-transform: uppercase; color: #fff; background: #c8102e; }
.spirit-strip li.next .spirit-tag { background: #1b7a3e; }
.spirit .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.spirit-day { margin: 3px 0 0; }
.spirit-detail { display: block; color: #4b5563; }
.spirit-req { display: inline-block; margin-left: 4px; padding: 0 5px; border-radius: 6px; font-size: 10px; font-weight: 700; color: #8a0f22; background: #fde2e4; }
.spirit-extras { margin: 6px 0 0; padding: 0 0 0 16px; color: #4b5563; }
.spirit-note { margin: 5px 0 0; font-size: 11px; color: #6b7280; }
.spirit-try { margin-top: 7px; padding: 3px 10px; border-radius: 999px; border: 1px solid #1b7a3e; background: #fff; color: #14632f; font: inherit; font-weight: 700; cursor: pointer; }
.spirit-try:focus-visible { outline: 2px solid #0e68b3; outline-offset: 2px; }
.spirit .snow { position: absolute; top: -10px; color: #9cc3e6; font-size: 10px; pointer-events: none; opacity: .8; animation: rjsnow linear infinite; }
.spirit .snow.s0 { left: 8%; animation-duration: 9s; } .spirit .snow.s1 { left: 27%; animation-duration: 12s; animation-delay: 3s; }
.spirit .snow.s2 { left: 46%; animation-duration: 10s; animation-delay: 6s; } .spirit .snow.s3 { left: 64%; animation-duration: 13s; animation-delay: 1.5s; }
.spirit .snow.s4 { left: 82%; animation-duration: 11s; animation-delay: 4.5s; } .spirit .snow.s5 { left: 94%; animation-duration: 14s; animation-delay: 8s; }
@keyframes rjsnow { from { transform: translateY(0) rotate(0deg); } to { transform: translateY(330px) rotate(200deg); } }
@media (prefers-reduced-motion: reduce) { .spirit .snow { display: none; } .spirit .bulb { animation: none; } }
.left { margin: 6px 0 0; font-size: 13px; line-height: 17px; color: var(--ink); }
/* grading period and grades due: red only in the last week before grades are due */
.gdue { display: flex; flex-direction: column; gap: 1px; margin: 8px 0 0; padding: 6px 8px; border-radius: 4px; background: #f3f4f5; font-size: 13px; line-height: 17px; color: var(--ink); }
.gdue .gmain { font-weight: 700; }
.gdue .gsub { color: #5b6870; font-size: 12px; }
.gdue.soon { background: #fdecef; box-shadow: inset 3px 0 0 var(--red); }
.gdue.soon .gmain { color: #9b0d26; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.foot { margin: 12px 0 0; color: var(--quiet); font-size: 12px; line-height: 15.6px; }
.foot a { color: var(--link); text-decoration: none; }
.foot a:hover, .setlink:hover { text-decoration: underline; }
.setlink { padding: 0; border: 0; background: none; color: var(--link); font: inherit; cursor: pointer; }
`;
