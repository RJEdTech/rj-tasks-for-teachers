/*
  1.6.1 speed: the dark-mode bar's few words in each language.

  dark.js runs on every Canvas page before it paints. In 1.6.0 it imported the
  whole translation engine and all four language tables (about 227 KB) just
  for these phrases. This small copy keeps it light; test/i18n.test.ts checks
  that every phrase here still matches the main tables, so they can't drift.
*/
export type BarLang = 'en' | 'es' | 'fr' | 'zh' | 'la';

export const BAR_PHRASES = [
  'This page is in light mode.',
  'Something hard to read?',
  'Back to dark mode',
  'Show this page in light mode',
  'Report it',
  'Hide this message for now',
] as const;
export type BarPhrase = (typeof BAR_PHRASES)[number];

export const BAR_TEXT: Record<Exclude<BarLang, 'en'>, Record<BarPhrase, string>> = {
  es: {
    'This page is in light mode.': 'Esta página está en modo claro.',
    'Something hard to read?': '¿Algo difícil de leer?',
    'Back to dark mode': 'Volver al modo oscuro',
    'Show this page in light mode': 'Mostrar esta página en modo claro',
    'Report it': 'Reportarlo',
    'Hide this message for now': 'Ocultar este mensaje por ahora',
  },
  fr: {
    'This page is in light mode.': 'Cette page est en mode clair.',
    'Something hard to read?': 'Quelque chose de difficile à lire ?',
    'Back to dark mode': 'Revenir au mode sombre',
    'Show this page in light mode': 'Afficher cette page en mode clair',
    'Report it': 'Le signaler',
    'Hide this message for now': 'Masquer ce message pour l’instant',
  },
  zh: {
    'This page is in light mode.': '此页面为浅色模式。',
    'Something hard to read?': '有内容难以阅读？',
    'Back to dark mode': '切回深色模式',
    'Show this page in light mode': '用浅色模式显示此页',
    'Report it': '报告',
    'Hide this message for now': '暂时隐藏此消息',
  },
  la: {
    'This page is in light mode.': 'Haec pagina in modo claro est.',
    'Something hard to read?': 'Aliquid difficile lectu?',
    'Back to dark mode': 'Redi ad modum obscurum',
    'Show this page in light mode': 'Ostende hanc paginam in modo claro',
    'Report it': 'Nuntia',
    'Hide this message for now': 'Hunc nuntium nunc cela',
  },
};

/* Same rule as resolveLang() in ./index.ts. */
export function barLang(choice: unknown, canvasLocale?: string | null): BarLang {
  if (choice === 'en' || choice === 'es' || choice === 'fr' || choice === 'zh' || choice === 'la') return choice;
  const c = (canvasLocale || '').toLowerCase();
  if (c.startsWith('es')) return 'es';
  if (c.startsWith('fr')) return 'fr';
  if (c.startsWith('zh')) return 'zh';
  return 'en';
}

export function barText(lang: BarLang, phrase: BarPhrase): string {
  return lang === 'en' ? phrase : BAR_TEXT[lang][phrase];
}

export const BAR_HTML_LANG: Record<BarLang, string> = { en: 'en', es: 'es', fr: 'fr', zh: 'zh-Hans', la: 'la' };
