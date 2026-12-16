import { FEEDBACK_FORM_URL, HOMEPAGE_URL, PD_URL } from '../lib/constants';
import { RULE_INFO } from '../data/checkup';
import { loadKnownCourses, loadSettings, onSettingsChanged, saveSettings, Settings, Section, SECTIONS } from '../lib/settings';
import { h, clear } from '../ui/dom';
import { DARK_KEY } from '../dark';
import { THEMES, THEME_IDS, ThemeId } from '../lib/themes';
import { PAGE_BG_KEY, TINTS } from '../lib/pageTint';
import { WIDGETS } from '../lib/widgetList';
import { LANG_NAMES, LangChoice, htmlLang, resolveLang, startOnPage } from '../lib/i18n';

/* 1.6: Canvas's language, saved by the content script ("Follow Canvas"). */
let canvasLang = '';
const LANG_CHOICES: LangChoice[] = ['auto', 'en', 'es', 'fr', 'zh', 'la'];
const LANG_HINT: Partial<Record<LangChoice, string>> = {
  auto: 'Uses the language you picked in Canvas (Account, Settings, Language). Latin is never picked for you.',
  la: 'For practice: Latin, as RJ teaches it.',
};

function applyLang(): void {
  startOnPage(resolveLang(settings.uiLanguage, canvasLang));
}

function renderLang(): void {
  const box = document.getElementById('langList');
  if (!box) return;
  clear(box);
  for (const c of LANG_CHOICES) {
    const input = h('input', { type: 'radio', name: 'uiLanguage', value: c }) as HTMLInputElement;
    input.checked = settings.uiLanguage === c;
    input.addEventListener('change', () => void save({ ...settings, uiLanguage: c }).then(applyLang));
    const native = c === 'auto' ? 'Follow Canvas' : LANG_NAMES[c];
    box.append(
      h(
        'label',
        { class: 'lang' },
        input,
        ' ',
        h('span', {},
          c === 'auto' ? h('span', {}, native) : h('span', { translate: 'no', lang: htmlLang(c) }, native),
          c !== 'auto' && c !== 'en' ? h('span', { class: 'draft' }, 'Draft') : null,
          LANG_HINT[c] ? h('span', { class: 'help block' }, LANG_HINT[c]!) : null
        )
      )
    );
  }
}

let settings: Settings;
const saved = document.getElementById('saved')!;

document.getElementById('done')!.addEventListener('click', () => window.close());

async function save(next: Settings): Promise<void> {
  settings = next;
  try {
    await saveSettings(settings);
    saved.textContent = 'Saved.';
  } catch {
    saved.textContent = "Couldn't save. Try again.";
  }
  window.setTimeout(() => (saved.textContent = ''), 2500);
}

async function init(): Promise<void> {
  settings = await loadSettings();
  try {
    canvasLang = String((await chrome.storage.local.get('canvas_lang')).canvas_lang || '');
  } catch {
    canvasLang = '';
  }
  renderLang();
  applyLang();

  const th = document.getElementById('threshold')!;
  for (const n of [1, 2, 3, 4, 5]) {
    const input = h('input', { type: 'radio', name: 'threshold', value: n }) as HTMLInputElement;
    input.checked = settings.missingThreshold === n;
    input.addEventListener('change', () => void save({ ...settings, missingThreshold: n }));
    th.append(h('label', {}, input, h('span', {}, `${n} or more missing${n === 3 ? ' (recommended)' : ''}`)));
  }

  const markup = document.getElementById('markupCheck') as HTMLInputElement;
  markup.checked = settings.markupCheck;
  markup.addEventListener('change', () => void save({ ...settings, markupCheck: markup.checked }));
  const hide = document.getElementById('hideNames') as HTMLInputElement;
  hide.checked = settings.hideNames;
  hide.addEventListener('change', () => void save({ ...settings, hideNames: hide.checked }));

  const btn = document.getElementById('buttonOnGradingPages') as HTMLInputElement;
  btn.checked = settings.buttonOnGradingPages;
  btn.addEventListener('change', () => void save({ ...settings, buttonOnGradingPages: btn.checked }));

  const sem = document.getElementById('semesterOnly') as HTMLInputElement;
  sem.checked = !settings.allClasses;
  sem.addEventListener('change', () => void save({ ...settings, allClasses: !sem.checked }));

  const logo = document.getElementById('showSchoolLogo') as HTMLInputElement;
  logo.checked = settings.showSchoolLogo;
  logo.addEventListener('change', () => void save({ ...settings, showSchoolLogo: logo.checked }));

  const elsewhere = document.getElementById('buttonElsewhere') as HTMLInputElement;
  elsewhere.checked = settings.buttonElsewhere;
  elsewhere.addEventListener('change', () => void save({ ...settings, buttonElsewhere: elsewhere.checked }));

  const days = document.getElementById('showDayColor') as HTMLInputElement;
  days.checked = settings.showDayColor;
  days.addEventListener('change', () => void save({ ...settings, showDayColor: days.checked }));

  const spirit = document.getElementById('showSpiritDays') as HTMLInputElement;
  spirit.checked = settings.showSpiritDays;
  spirit.addEventListener('change', () => void save({ ...settings, showSpiritDays: spirit.checked }));

  const left = document.getElementById('showCountdown') as HTMLInputElement;
  left.checked = settings.showCountdown;
  left.addEventListener('change', () => void save({ ...settings, showCountdown: left.checked }));

  const due = document.getElementById('showGradesDue') as HTMLInputElement;
  due.checked = settings.showGradesDue;
  due.addEventListener('change', () => void save({ ...settings, showGradesDue: due.checked }));

  const wOn = document.getElementById('widgetsOn') as HTMLInputElement;
  wOn.checked = settings.widgetsOn;
  wOn.addEventListener('change', () => void save({ ...settings, widgetsOn: wOn.checked }).then(renderWidgets));
  renderWidgets();

  // 1.8: Links students can't open
  const linksScope = document.getElementById('linksScope') as HTMLSelectElement;
  linksScope.value = settings.linksWholeCourse ? 'course' : 'ahead';
  linksScope.addEventListener('change', () => void save({ ...settings, linksWholeCourse: linksScope.value === 'course' }));

  const ahead = document.getElementById('lookAhead') as HTMLSelectElement;
  ahead.value = String(settings.lookAhead);
  ahead.addEventListener('change', () => void save({ ...settings, lookAhead: Number(ahead.value) as Settings['lookAhead'] }));

  const counts = document.getElementById('cardCounts') as HTMLInputElement;
  counts.checked = settings.cardCounts;
  counts.addEventListener('change', () => void save({ ...settings, cardCounts: counts.checked }));

  const avg = document.getElementById('cardAverage') as HTMLInputElement;
  avg.checked = settings.cardAverage;
  avg.addEventListener('change', () => void save({ ...settings, cardAverage: avg.checked }));

  const dark = document.getElementById('darkCanvas') as HTMLInputElement;
  chrome.storage.sync.get(DARK_KEY, (r) => (dark.checked = r[DARK_KEY] === true));
  dark.addEventListener('change', () => {
    chrome.storage.sync.set({ [DARK_KEY]: dark.checked }, () => {
      saved.textContent = chrome.runtime.lastError ? "Couldn't save. Try again." : 'Saved.';
      window.setTimeout(() => (saved.textContent = ''), 2500);
    });
  });

  renderLook();
  chrome.storage.sync.get(PAGE_BG_KEY, (r) => {
    pageBg = typeof r[PAGE_BG_KEY] === 'string' ? r[PAGE_BG_KEY] : 'white';
    renderLook();
  });
  renderOrder();

  const collapsed = document.getElementById('cardCollapsed') as HTMLInputElement;
  collapsed.checked = settings.cardCollapsed;
  collapsed.addEventListener('change', () => void save({ ...settings, cardCollapsed: collapsed.checked }));

  renderChecks();
  document.getElementById('checks-all')!.addEventListener('click', () => {
    void save({ ...settings, checksOff: [] }).then(renderChecks);
  });
  (document.getElementById('pd') as HTMLAnchorElement).href = PD_URL;
  document.getElementById('reset-order')!.addEventListener('click', () => {
    void save({ ...settings, sectionOrder: [...SECTIONS] }).then(() => {
      renderOrder();
      announce('Order reset: To grade, Check-up, Students, Grades, Week.');
    });
  });

  const box = document.getElementById('classes')!;
  const known = await loadKnownCourses();
  clear(box);
  if (!known.length) {
    box.append(h('p', { class: 'help' }, 'Open Canvas and click My Classes once, and your classes will show up here. (After changing “Only this semester’s classes,” open My Classes again to refresh this list.)'));
  }
  for (const c of known) {
    const input = h('input', { type: 'checkbox', 'data-course': c.id }) as HTMLInputElement;
    input.checked = !settings.excludedCourses.includes(c.id);
    input.addEventListener('change', () => {
      const ex = new Set(settings.excludedCourses);
      if (input.checked) ex.delete(c.id);
      else ex.add(c.id);
      void save({ ...settings, excludedCourses: [...ex] });
    });
    box.append(h('label', {}, input, h('span', {}, c.code === c.name ? c.name : `${c.code} · ${c.name}`)));
  }

  if (FEEDBACK_FORM_URL) {
    (document.getElementById('feedback') as HTMLAnchorElement).href = FEEDBACK_FORM_URL;
    document.getElementById('feedback-box')!.hidden = false;
  }
  (document.getElementById('homepage') as HTMLAnchorElement).href = HOMEPAGE_URL;

  // Settings can change elsewhere (the card's Hide button, another window):
  // keep every control in step, so a later save here can't undo them.
  onSettingsChanged((s) => {
    settings = s;
    const set = (id: string, v: boolean) => ((document.getElementById(id) as HTMLInputElement).checked = v);
    set('hideNames', s.hideNames);
    set('markupCheck', s.markupCheck);
    set('buttonOnGradingPages', s.buttonOnGradingPages);
    set('buttonElsewhere', s.buttonElsewhere);
    set('semesterOnly', !s.allClasses);
    set('cardCollapsed', s.cardCollapsed);
    set('showDayColor', s.showDayColor);
    set('showGradesDue', s.showGradesDue);
    set('showCountdown', s.showCountdown);
    set('showSpiritDays', s.showSpiritDays);
    set('showSchoolLogo', s.showSchoolLogo);
    set('cardCounts', s.cardCounts);
    set('cardAverage', s.cardAverage);
    renderLook();
    renderLang();
    applyLang();
    (document.getElementById('lookAhead') as HTMLSelectElement).value = String(s.lookAhead);
    (document.getElementById('linksScope') as HTMLSelectElement).value = s.linksWholeCourse ? 'course' : 'ahead';
    set('widgetsOn', s.widgetsOn);
    renderWidgets();
    document.querySelectorAll<HTMLInputElement>('#threshold input').forEach((r) => (r.checked = Number(r.value) === s.missingThreshold));
    document.querySelectorAll<HTMLInputElement>('#classes input[data-course]').forEach((c) => (c.checked = !s.excludedCourses.includes(c.dataset.course!)));
    const active = document.activeElement as HTMLElement | null;
    const move = active?.getAttribute('data-move');
    const rule = active?.getAttribute('data-rule');
    const sec = active?.getAttribute('data-sec');
    renderOrder();
    renderChecks();
    // keep keyboard focus where it was
    const again = move
      ? document.querySelector<HTMLElement>(`[data-move="${move}"]`)
      : rule
        ? document.querySelector<HTMLElement>(`#checks [data-rule="${rule}"]`)
        : sec
          ? document.querySelector<HTMLElement>(`#order [data-sec="${sec}"]`)
          : null;
    if (again && !(again as HTMLButtonElement).disabled) again.focus();
  });
}

/* Every Check-up rule as a checkbox, in three groups. */
function renderChecks(): void {
  const box = document.getElementById('checks')!;
  clear(box);
  const groups: Array<[string, string]> = [
    ['baseline', 'RJ Baseline'],
    ['fix', 'Setup problems (to fix)'],
    ['check', 'Worth a look'],
  ];
  for (const [g, title] of groups) {
    const part = h('div', { class: 'group', role: 'group', 'aria-label': title }, h('p', { class: 'gtitle' }, title));
    for (const r of RULE_INFO.filter((x) => x.group === g)) {
      const cb = h('input', { type: 'checkbox', 'data-rule': r.rule }) as HTMLInputElement;
      cb.checked = !settings.checksOff.includes(r.rule);
      cb.addEventListener('change', () => {
        const off = new Set(settings.checksOff);
        if (cb.checked) off.delete(r.rule);
        else off.add(r.rule);
        void save({ ...settings, checksOff: RULE_INFO.map((x) => x.rule).filter((x) => off.has(x)) });
      });
      part.append(h('label', {}, cb, h('span', {}, r.label)));
    }
    box.append(part);
  }
}

const LABELS: Record<Section, string> = { grade: 'To grade', checkup: 'Check-up', students: 'Students', grades: 'Grades', week: 'Week' };

function announce(msg: string): void {
  const el = document.getElementById('order-status')!;
  el.textContent = '';
  window.setTimeout(() => (el.textContent = msg), 50);
}

/* Each section: a checkbox (on the sidebar card or not) and Move up / Move
   down buttons. Buttons rather than drag and drop, so it works from the
   keyboard; focus stays on the button that was pressed. */
function renderOrder(focus?: { id: Section; dir: 'up' | 'down' }): void {
  const list = document.getElementById('order')!;
  clear(list);
  const order = settings.sectionOrder;
  order.forEach((id, i) => {
    const cb = h('input', { type: 'checkbox', 'data-sec': id }) as HTMLInputElement;
    cb.checked = !settings.cardHidden.includes(id);
    cb.addEventListener('change', () => {
      const hidden = new Set(settings.cardHidden);
      if (cb.checked) hidden.delete(id);
      else hidden.add(id);
      void save({ ...settings, cardHidden: SECTIONS.filter((x) => hidden.has(x)) });
    });
    const move = (dir: 'up' | 'down') => {
      const j = dir === 'up' ? i - 1 : i + 1;
      if (j < 0 || j >= order.length) return;
      const next = [...order];
      [next[i], next[j]] = [next[j], next[i]];
      void save({ ...settings, sectionOrder: next });
      renderOrder({ id, dir });
      announce(`${LABELS[id]} is now number ${j + 1} of ${order.length}.`);
    };
    const up = h('button', { type: 'button', class: 'arrow', 'aria-label': `Move ${LABELS[id]} up`, disabled: i === 0, 'data-move': `${id}-up` }, '↑');
    const down = h('button', { type: 'button', class: 'arrow', 'aria-label': `Move ${LABELS[id]} down`, disabled: i === order.length - 1, 'data-move': `${id}-down` }, '↓');
    up.addEventListener('click', () => move('up'));
    down.addEventListener('click', () => move('down'));
    list.append(h('li', {}, h('div', { class: 'orow' }, h('label', {}, cb, h('span', {}, LABELS[id])), h('span', { class: 'arrows' }, up, down))));
  });
  if (focus) {
    const want = list.querySelector(`[data-move="${focus.id}-${focus.dir}"]`) as HTMLButtonElement | null;
    const other = list.querySelector(`[data-move="${focus.id}-${focus.dir === 'up' ? 'down' : 'up'}"]`) as HTMLButtonElement | null;
    (want && !want.disabled ? want : other)?.focus();
  }
}

void init();

/* One switch per widget, under "Widgets below the class cards". */
function renderWidgets(): void {
  const box = document.getElementById('widgets');
  if (!box) return;
  clear(box);
  for (const w of WIDGETS) {
    const cb = h('input', { type: 'checkbox', 'data-widget': w.id }) as HTMLInputElement;
    cb.checked = !settings.widgetsOff.includes(w.id);
    cb.disabled = !settings.widgetsOn;
    cb.addEventListener('change', () => {
      const off = new Set(settings.widgetsOff);
      if (cb.checked) off.delete(w.id);
      else off.add(w.id);
      void save({ ...settings, widgetsOff: [...off] });
    });
    box.append(h('label', {}, cb, h('span', {}, w.label)));
  }
}

/* ---------- Make it yours (1.5): picture choices, like RJ Tasks for Students ---------- */
let pageBg = 'white';

/* One radio group of tiles; arrow keys move between them, like any radio group. */
function tiles<T extends string>(boxId: string, name: string, items: Array<{ id: T; label: string; hint?: string; art: HTMLElement }>, current: T, choose: (id: T) => void): void {
  const box = document.getElementById(boxId);
  if (!box) return;
  const had = document.activeElement?.getAttribute('data-pick');
  clear(box);
  for (const it of items) {
    const input = h('input', { type: 'radio', name, value: it.id, class: 'sr-only', 'data-pick': `${name}:${it.id}` }) as HTMLInputElement;
    input.checked = it.id === current;
    input.addEventListener('change', () => input.checked && choose(it.id));
    box.append(h('label', { class: `tile${it.id === current ? ' on' : ''}`, title: it.hint ?? it.label }, input, it.art, h('span', { class: 'tile-name' }, it.label), it.hint ? h('span', { class: 'tile-hint' }, it.hint) : null));
  }
  if (had) (box.querySelector(`[data-pick="${had}"]`) as HTMLElement | null)?.focus();
}

function swatchArt(colors: string[]): HTMLElement {
  const art = h('span', { class: 'art sw', 'aria-hidden': 'true' });
  const list = colors.length ? colors.slice(0, 6) : ['#0b6e4f', '#1d4ed8', '#7a1f2b', '#b45309', '#6d28d9', '#0f766e'];
  for (const c of list) {
    const s = h('span', { class: 'chip' });
    s.style.background = c;
    art.append(s);
  }
  if (!colors.length) art.classList.add('canvas');
  return art;
}

function cardArt(kind: string): HTMLElement {
  const art = h('span', { class: `art mini ${kind}`, 'aria-hidden': 'true' }, h('span', { class: 'mc' }, h('span', { class: 'mh' })));
  return art;
}

function renderLook(): void {
  if (!settings) return;
  tiles('themeTiles', 'theme', THEME_IDS.map((id) => ({ id, label: THEMES[id].name, hint: THEMES[id].hint, art: swatchArt(THEMES[id].swatches) })), settings.cardTheme, (id: ThemeId) => void save({ ...settings, cardTheme: id }).then(renderLook));
  tiles('sizeTiles', 'size', [
    { id: 'standard' as const, label: 'Canvas’s size', art: cardArt('s1') },
    { id: 'large' as const, label: 'Large', art: cardArt('s2') },
    { id: 'xlarge' as const, label: 'Extra large', art: cardArt('s3') },
  ], settings.cardSize, (id) => void save({ ...settings, cardSize: id }).then(renderLook));
  tiles('depthTiles', 'depth', [
    { id: 'flat' as const, label: 'Flat', hint: 'Canvas’s own cards', art: cardArt('flat') },
    { id: 'raised' as const, label: 'Raised', hint: 'Rounded, soft shadow', art: cardArt('raised') },
    { id: '3d' as const, label: '3D', hint: 'Deeper shadow, lifts when you point at it', art: cardArt('deep') },
  ], settings.cardDepth, (id) => void save({ ...settings, cardDepth: id }).then(renderLook));
  tiles('bgTiles', 'bg', TINTS.map((t) => {
    const art = h('span', { class: 'art bg', 'aria-hidden': 'true' }, h('span', { class: 'bgline' }), h('span', { class: 'bgline short' }));
    art.style.background = t.color;
    return { id: t.id, label: t.name, art };
  }), pageBg, (id) => {
    pageBg = id;
    chrome.storage.sync.set({ [PAGE_BG_KEY]: id }, () => {
      saved.textContent = chrome.runtime.lastError ? "Couldn't save. Try again." : 'Saved.';
      window.setTimeout(() => (saved.textContent = ''), 2500);
      renderLook();
    });
  });
}
