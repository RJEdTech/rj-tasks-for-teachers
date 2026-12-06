/*
  Content script: runs only on https://rjhs.instructure.com/* (top frame).
  For people who teach a class this semester it adds:
  - a card in Canvas's right sidebar on the Dashboard (all classes) and on
    a class's home page (that class), and
  - the floating My Classes button on other pages, or wherever the sidebar
    is hidden (narrow windows).
*/
import { resolveLang, startOnCanvas } from './lib/i18n';
import { canvasGetAll, onAllowedOrigin } from './lib/canvasApi';
import { CanvasCourse } from './lib/types';
import { isShownCourse } from './data/courses';
import { Loader } from './data/loader';
import { loadSettings, onSettingsChanged, Settings } from './lib/settings';
import { Panel } from './ui/panel';
import { isStudentView, loadOwner, ownedKey } from './lib/acting';
import { SidebarCard, cardSlot, inSlot, isShown, clearCardCache, moveTodoUp } from './ui/card';
import { isOff, onOffChanged } from './lib/onOff';
import { DashCards } from './ui/dashCards';
import { CardLook } from './ui/cardLook';
import { Widgets } from './ui/widgets';

const ROLE_KEY = 'rjtt-teaches-v2'; // sessionStorage: {v: 0|1, t} per filter, this tab only
const ROLE_TTL_MS = 60 * 60 * 1000; // re-check hourly, so a new semester shows up without closing the tab
const BADGE_KEY = 'rjtt-badge-v2'; // sessionStorage: {n, t, k}, a number only
const BADGE_TTL_MS = 5 * 60 * 1000;

export function courseIdFromPath(path: string): string | null {
  const m = path.match(/^\/courses\/(\d{1,20})(?:\/|$)/);
  return m ? m[1] : null;
}

/* SpeedGrader and the Gradebook have their own controls in the corner. */
export function isGradingPage(path: string): boolean {
  return /^\/courses\/\d{1,20}\/gradebook(?:\/|$)/.test(path);
}

/* Which page gets a sidebar card: the Dashboard, or a course's home page. */
export function cardKind(path: string): 'dashboard' | 'course' | null {
  if (path === '/' || path === '/dashboard' || path === '') return 'dashboard';
  if (/^\/courses\/\d{1,20}\/?$/.test(path)) return 'course';
  return null;
}

/* Saved numbers stay with the user they belong to: one person's must never
   show up as another's. */
function readSession(key: string): string | null {
  const k = ownedKey(key);
  if (!k) return null;
  try {
    return window.sessionStorage.getItem(k);
  } catch {
    return null;
  }
}

function writeSession(key: string, value: string): void {
  const k = ownedKey(key);
  if (!k) return;
  try {
    window.sessionStorage.setItem(k, value);
  } catch {
    /* storage blocked: just ask Canvas again next time */
  }
}

/* A short key for the settings that change which classes count. */
function filterKey(s: Settings): string {
  return `${s.allClasses ? 'all' : 'sem'}:${s.excludedCourses.slice().sort().join(',')}`;
}

async function teachesSomething(s: Settings): Promise<boolean> {
  const key = `${ROLE_KEY}:${s.allClasses ? 'all' : 'sem'}`;
  try {
    const c = JSON.parse(readSession(key) || 'null') as { v?: unknown; t?: unknown } | null;
    if (c && typeof c.t === 'number' && Date.now() - c.t < ROLE_TTL_MS && (c.v === 0 || c.v === 1)) return c.v === 1;
  } catch {
    /* bad cache entry: ask Canvas */
  }
  const { items } = await canvasGetAll<CanvasCourse>(
    '/api/v1/courses?enrollment_state=active&include[]=term&per_page=100',
    4
  );
  const now = new Date();
  const yes = items.some((c) => isShownCourse(c, now, s.allClasses));
  writeSession(key, JSON.stringify({ v: yes ? 1 : 0, t: Date.now() }));
  return yes;
}

function cachedBadge(s: Settings): number | null {
  try {
    const raw = readSession(BADGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { n?: unknown; t?: unknown; k?: unknown };
    if (typeof v.n === 'number' && typeof v.t === 'number' && v.k === filterKey(s) && Date.now() - v.t < BADGE_TTL_MS)
      return v.n;
  } catch {
    /* ignore a bad cache entry */
  }
  return null;
}

function sendBadge(n: number | null): void {
  try {
    void chrome.runtime.sendMessage({ type: 'badge', count: n ?? 0 }).catch(() => undefined);
  } catch {
    /* extension was reloaded; ignore */
  }
}

/* 1.5: Canvas's school logo at the top of the right sidebar can be hidden in
   Settings, so My Classes sits at the top (Jason, Dec 2). Comes back at once
   when the setting is turned on or RJ Tasks is switched off. */
const LOGO_CLASS = 'rjtt-no-logo';
export function applyLogo(show: boolean, off: boolean): void {
  if (!document.getElementById('rjtt-logo-style')) {
    const st = document.createElement('style');
    st.id = 'rjtt-logo-style';
    st.textContent = `html.${LOGO_CLASS} #right-side .ic-sidebar-logo { display: none !important; }`;
    (document.head || document.documentElement).appendChild(st);
  }
  document.documentElement.classList.toggle(LOGO_CLASS, !show && !off);
}

export async function start(): Promise<{ panel: Panel; card: SidebarCard | null } | null> {
  if (!onAllowedOrigin() || window.top !== window) return null;
  // Student View isn't a teacher's view, and the button would cover Leave Student View.
  if (isStudentView()) return null;
  await loadOwner();
  let settings = await loadSettings();
  // 1.6: RJ Tasks' own words in the teacher's language (Canvas's by default).
  const langFor = (s: Settings) => resolveLang(s.uiLanguage, document.documentElement.lang);
  startOnCanvas(langFor(settings));
  try {
    // 1.6.1 speed: save only when it changed, not on every page.
    const lang = document.documentElement.lang || '';
    void chrome.storage.local.get('canvas_lang').then((had) => {
      if (had.canvas_lang !== lang) void chrome.storage.local.set({ canvas_lang: lang });
    });
  } catch {
    /* extension reloaded: nothing to save */
  }
  try {
    if (!(await teachesSomething(settings))) return null;
  } catch {
    return null; // signed out, or Canvas unreachable
  }

  const path = window.location.pathname;
  const courseId = courseIdFromPath(path);
  let isOffNow = false;
  applyLogo(settings.showSchoolLogo, false);
  const loader = new Loader();
  let card: SidebarCard | null = null;
  let dash: DashCards | null = null;
  let look: CardLook | null = null;
  let widgets: Widgets | null = null;

  const setBadge = (n: number | null) => {
    panel.setBadge(n);
    sendBadge(n);
    if (n !== null) writeSession(BADGE_KEY, JSON.stringify({ n, t: Date.now(), k: filterKey(settings) }));
  };

  const panel = new Panel({
    settings,
    loader,
    currentCourseId: courseId,
    showButton: false,
    openSettings: () => {
      try {
        void chrome.runtime.sendMessage({ type: 'open-settings' }).catch(() => undefined);
      } catch {
        /* ignore */
      }
    },
    onClosed: () => card?.focusLast(),
    onDataChanged: () => {
      card?.refresh();
      dash?.refresh();
      widgets?.refresh();
    },
  });
  document.documentElement.appendChild(panel.host);

  // The sidebar card, on the Dashboard and on home pages of this semester's classes.
  const kind = cardKind(path);

  // 1.5: counts and due next on each class card on the Dashboard.
  if (kind === 'dashboard') {
    dash = new DashCards({
      loader,
      settings,
      onOpen: (tab, id) => void panel.openAt(tab, id),
    });
    dash.start();
    look = new CardLook(settings);
    look.start();
    widgets = new Widgets({ loader, settings, onOpen: (tab) => void panel.openAt(tab, 'all') });
    widgets.start();
  }
  if (kind) {
    let wanted = kind === 'dashboard';
    if (kind === 'course') {
      try {
        const shown = await loader.courses(settings.excludedCourses, settings.allClasses);
        wanted = shown.some((c) => c.id === courseId);
      } catch {
        wanted = false;
      }
    }
    if (wanted && kind === 'course') moveTodoUp(document);
    const slot = wanted ? cardSlot(document, kind) : null;
    if (slot) {
      const c = new SidebarCard({
        loader,
        settings,
        courseId: kind === 'course' ? courseId : null,
        onOpen: (tab) => void panel.openAt(tab, kind === 'course' ? courseId! : 'all'),
        onSettings: () => {
          try {
            void chrome.runtime.sendMessage({ type: 'open-settings' }).catch(() => undefined);
          } catch {
            /* ignore */
          }
        },
        onGradeCount: kind === 'dashboard' ? (n) => setBadge(n) : undefined,
      });
      card = c;
      slot.parent.insertBefore(c.host, slot.before);
      void c.load();

      // Canvas fills the Dashboard sidebar after the page loads, replacing
      // what's in it. Put the card back (above To Do) whenever that happens.
      const side = slot.parent;
      const watchRoot = side.parentElement ?? side;
      let queued = false;
      const keepInPlace = () => {
        queued = false;
        if (kind === 'course') moveTodoUp(document);
        const now = cardSlot(document, kind);
        if (!now) return placeButton();
        if (!inSlot(c.host, now)) {
          now.parent.insertBefore(c.host, now.before);
          c.refocusAfterMove();
        }
        placeButton();
      };
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(keepInPlace);
      }).observe(watchRoot, { childList: true, subtree: true });
      // Canvas hides its sidebar in narrow windows: show the button then.
      try {
        new ResizeObserver(() => placeButton()).observe(c.host);
      } catch {
        /* older browser: the resize listener below covers it */
      }
    }
  }

  // The floating button: wherever the card isn't showing (other pages, or a
  // window too narrow for Canvas to show its sidebar).
  const placeButton = () => {
    if (card && isShown(card.host)) return panel.setLauncherVisible(false);
    if (card) return panel.setLauncherVisible(true);
    if (isGradingPage(path)) return panel.setLauncherVisible(settings.buttonOnGradingPages);
    panel.setLauncherVisible(settings.buttonElsewhere);
  };
  placeButton();
  let t: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(t);
    t = window.setTimeout(placeButton, 200);
  });

  onSettingsChanged((s) => {
    startOnCanvas(langFor(s));
    const reload = filterKey(s) !== filterKey(settings) || s.missingThreshold !== settings.missingThreshold;
    settings = s;
    panel.updateSettings(s);
    if (reload) clearCardCache();
    card?.updateSettings(s); // reloads only if something it shows changed
    dash?.updateSettings(s);
    applyLogo(s.showSchoolLogo, isOffNow);
    look?.updateSettings(s);
    widgets?.updateSettings(s);
    if (reload) showCachedBadge();
    placeButton();
  });

  // Toolbar and button badge: this semester's to-grade count. Only the
  // Dashboard card (or the panel's To grade view) works it out; other pages
  // reuse that number for 5 minutes and otherwise ask Canvas for nothing.
  function showCachedBadge(): void {
    const cached = cachedBadge(settings);
    panel.setBadge(cached);
    sendBadge(cached);
  }
  showCachedBadge();
  panel.onGradeTotal = (n) => setBadge(n);

  // The popup's on/off switch: hide everything at once, or bring it back.
  const applyOff = (off: boolean) => {
    for (const host of [panel.host, card?.host]) {
      if (!host) continue;
      if (off) host.style.setProperty('display', 'none', 'important');
      else host.style.removeProperty('display');
    }
    dash?.setOff(off);
    isOffNow = off;
    applyLogo(settings.showSchoolLogo, off);
    look?.setOff(off);
    widgets?.setOff(off);
    if (!off) {
      placeButton();
      showCachedBadge();
    }
  };
  onOffChanged(applyOff);
  if (await isOff()) applyOff(true); // turned off while this was starting
  return { panel, card };
}

/* Nothing starts while it's turned off; turning it on starts it on this page. */
export async function boot(): Promise<void> {
  let started = false;
  const go = () => {
    if (started) return;
    started = true;
    void start();
  };
  onOffChanged((off) => {
    if (!off) go();
  });
  if (!(await isOff())) go();
}

if (typeof chrome !== 'undefined' && chrome.runtime?.id) void boot();
