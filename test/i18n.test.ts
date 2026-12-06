// @vitest-environment jsdom
/* 1.6: language choice. */
import { TABLES, resolveLang, startOnCanvas, startOnPage, tr, watchLang } from '../src/lib/i18n';
import { titleIsName } from '../src/data/checkup';
import { clean } from '../src/lib/settings';

describe('language choice', () => {
  it('follows Canvas, but never picks Latin on its own', () => {
    expect(resolveLang('auto', 'es-MX')).toBe('es');
    expect(resolveLang('auto', 'zh-Hans')).toBe('zh');
    expect(resolveLang('auto', 'la')).toBe('en');
    expect(resolveLang('la', 'es')).toBe('la');
    expect(resolveLang('en', 'fr')).toBe('en');
  });
  it('is saved as one of the known choices', () => {
    expect(clean({ uiLanguage: 'fr' }).uiLanguage).toBe('fr');
    expect(clean({ uiLanguage: 'de' }).uiLanguage).toBe('auto');
    expect(clean({}).uiLanguage).toBe('auto');
  });
});

describe('tr', () => {
  it('translates teacher phrases and shapes with numbers', () => {
    expect(tr('Full view', 'es')).toBe('Vista completa');
    expect(tr('15 submissions to grade in 4 assignments. Oldest first.', 'fr')).toBe(
      '15 remise(s) à corriger dans 4 devoir(s). Les plus anciennes d’abord.'
    );
    expect(tr('ALGEBRA 1 · 7 to grade · waiting 12 days', 'es')).toBe('ALGEBRA 1 · 7 por calificar · esperando 12 día(s)');
    expect(tr('1 assignment with blank grades · 1 assignment not posted · 1 student under 60%', 'zh')).toBe(
      '1 项作业有空白成绩 · 1 项作业未发布 · 1 名学生低于 60%'
    );
    expect(tr('Monday, Dec 7, White Day: 2 assignments, a test or big project', 'es')).toBe(
      'lunes, 7 dic, Día Blanco: 2 tarea(s), un examen o proyecto grande'
    );
  });
  it('keeps assignment names in check-up details', () => {
    expect(tr("Project proposal. Students can't reach it from Modules. RJ Baseline 1: every assignment in a module.", 'es')).toBe(
      'Project proposal. Los estudiantes no pueden llegar a ella desde Módulos. RJ Baseline 1: cada tarea en un módulo.'
    );
  });
  it('says on and off as a switch, not a place', () => {
    expect(tr('on', 'es')).toBe('activado');
    expect(tr('off', 'fr')).toBe('désactivé');
  });
  it('has every phrase in every language', () => {
    const es = Object.keys(TABLES.es.strings);
    for (const l of ['fr', 'zh', 'la'] as const) expect(Object.keys(TABLES[l].strings)).toEqual(es);
  });
});

describe('check-up titles', () => {
  it('translates our own titles but never assignment or group names', () => {
    expect(titleIsName('missing_policy')).toBe(false);
    expect(titleIsName('not_in_module')).toBe(false);
    expect(titleIsName('no_due_date')).toBe(true);
    expect(titleIsName('duplicate_name')).toBe(true);
  });
});

describe('shadow roots', () => {
  afterEach(() => {
    startOnCanvas('en');
    document.body.innerHTML = '';
  });
  it('translates a registered root, skips names, and switches back to English', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = '<p>My Classes</p><a translate="no">Quiz</a><span data-rj-wd="3">W</span>';
    watchLang(root);
    expect(root.querySelector('p')?.textContent).toBe('My Classes'); // English: nothing runs
    startOnCanvas('es');
    expect(root.querySelector('p')?.textContent).toBe('Mis clases');
    expect(root.querySelector('a')?.textContent).toBe('Quiz');
    expect(root.querySelector('span')?.textContent).toBe('X');
    expect(host.getAttribute('lang')).toBe('es');
    startOnCanvas('en');
    expect(root.querySelector('p')?.textContent).toBe('My Classes');
    expect(host.hasAttribute('lang')).toBe(false);
  });
  it('translates the Settings page', () => {
    document.body.innerHTML = '<main><legend>Language</legend></main>';
    startOnPage('zh', document.body);
    expect(document.querySelector('legend')?.textContent).toBe('语言');
    startOnPage('en', document.body);
  });
});

/* 1.6.1 speed: dark.js carries its own small copy of the dark-bar words. */
import { BAR_PHRASES, BAR_TEXT, barLang, barText } from '../src/lib/i18n/darkBar';
import { TABLES as ALL_TABLES, resolveLang as resolveAll } from '../src/lib/i18n';

describe('dark-mode bar phrases (dark.js copy)', () => {
  it('match the main language tables exactly', () => {
    for (const lang of ['es', 'fr', 'zh', 'la'] as const)
      for (const p of BAR_PHRASES) expect(BAR_TEXT[lang][p]).toBe(ALL_TABLES[lang].strings[p]);
  });
  it('pick the language the same way as the main engine', () => {
    for (const choice of [undefined, 'auto', 'en', 'es', 'fr', 'zh', 'la', 'xx'])
      for (const locale of [null, '', 'en', 'es-MX', 'fr-CA', 'zh-Hans', 'zh_TW', 'de'])
        expect(barLang(choice, locale)).toBe(resolveAll(choice, locale));
  });
  it('English stays English', () => {
    expect(barText('en', 'Report it')).toBe('Report it');
  });
});
