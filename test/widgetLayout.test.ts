/* 1.10 (Kayden Teves, form #96 on the student form): arrange and pack the
   Dashboard widgets. Same rules as RJ Tasks for Students 2.10. */
import { columnCount, dropOn, moveWidget, rowSpan, toggleWide, wideSet, widgetOrder } from '../src/lib/widgetLayout';
import { DEFAULTS, clean } from '../src/lib/settings';
import { Widgets, layoutOnly } from '../src/ui/widgets';
import { WidgetId } from '../src/lib/widgetList';

const ALL: WidgetId[] = ['quiz', 'forecast', 'averages', 'missing', 'unposted'];

describe('widget order', () => {
  it('keeps the usual order when nothing is saved', () => {
    expect(widgetOrder(undefined)).toEqual(ALL);
    expect(DEFAULTS.widgetOrder).toEqual(ALL);
    expect(clean({}).widgetOrder).toEqual(ALL);
    expect(clean({}).widgetWide).toEqual([]);
  });

  it('drops unknown or repeated ids and adds missing ones at the end', () => {
    expect(widgetOrder(['missing', 'bogus', 'missing', 'quiz', 7])).toEqual(['missing', 'quiz', 'forecast', 'averages', 'unposted']);
    expect(wideSet(['averages', 'x', 'averages'])).toEqual(['averages']);
    expect(clean({ widgetOrder: ['unposted'], widgetWide: ['quiz', '<img>'] })).toMatchObject({
      widgetOrder: ['unposted', 'quiz', 'forecast', 'averages', 'missing'],
      widgetWide: ['quiz'],
    });
  });

  it('drops a widget onto another', () => {
    expect(dropOn(ALL, 'quiz', 'averages')).toEqual(['forecast', 'averages', 'quiz', 'missing', 'unposted']);
    expect(dropOn(ALL, 'unposted', 'forecast')).toEqual(['quiz', 'unposted', 'forecast', 'averages', 'missing']);
    expect(dropOn(ALL, 'quiz', 'quiz')).toBe(ALL);
  });

  it('moves among the widgets showing, skipping hidden ones', () => {
    const showing: WidgetId[] = ['quiz', 'missing'];
    expect(moveWidget(ALL, 'quiz', 1, showing)).toEqual(['forecast', 'averages', 'missing', 'quiz', 'unposted']);
    expect(moveWidget(ALL, 'quiz', -1, showing)).toBe(ALL);
    expect(moveWidget(ALL, 'unposted', 1)).toBe(ALL);
  });

  it('toggles Wide', () => {
    expect(toggleWide([], 'quiz')).toEqual(['quiz']);
    expect(toggleWide(['quiz', 'missing'], 'quiz')).toEqual(['missing']);
  });

  it('packs in short rows', () => {
    expect(rowSpan(0)).toBe(4);
    expect(rowSpan(100)).toBe(29);
    expect(columnCount('266px 266px 266px')).toBe(3);
    expect(columnCount('')).toBe(1);
  });

  it('treats an order or Wide change as layout only', () => {
    const a = { ...DEFAULTS };
    expect(layoutOnly(a, { ...a, widgetOrder: ['missing', ...ALL.filter((x) => x !== 'missing')], widgetWide: ['quiz'] })).toBe(true);
    expect(layoutOnly(a, { ...a, lookAhead: 14 })).toBe(false);
  });
});

describe('Arrange widgets on the row', () => {
  const saved: unknown[] = [];
  const made: Widgets[] = [];
  // Each test's row watches the page; turn it off so the next test's row is alone.
  afterEach(() => made.splice(0).forEach((w) => w.setOff(true)));
  beforeEach(() => {
    saved.length = 0;
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: { sync: { set: async (v: unknown) => void saved.push(v), get: async () => ({}) }, onChanged: { addListener() {} } },
    };
    document.body.innerHTML = '<div id="DashboardCard_Container"><div class="ic-DashboardCard__box"></div></div>';
  });

  function make(order: WidgetId[] = ALL) {
    const loader = { courses: () => new Promise(() => {}) } as never; // never loads: boxes stay "Loading…"
    const w = new Widgets({ loader, settings: { ...DEFAULTS, widgetsOn: true, widgetOrder: order }, onOpen: () => {} });
    w.start();
    made.push(w);
    const root = document.getElementById('rjtt-widgets')!.shadowRoot!;
    return { w, root };
  }
  const ids = (root: ShadowRoot) => [...root.querySelectorAll('.row > .w')].map((b) => b.getAttribute('data-widget'));

  it("shows the widgets in the teacher's order with an Arrange widgets link", () => {
    const { root } = make(['missing', 'quiz', 'forecast', 'averages', 'unposted']);
    expect(ids(root)).toEqual(['missing', 'quiz', 'forecast', 'averages', 'unposted']);
    expect(root.querySelector('.tools button')?.textContent).toBe('Arrange widgets');
    expect(root.querySelector('.w')?.getAttribute('data-band')).toBe('0');
  });

  it('moves a widget with its arrow, saves the order, and Done leaves arrange mode', async () => {
    const { root } = make();
    (root.querySelector('.tools button') as HTMLButtonElement).click();
    expect(root.querySelector('.row')!.classList.contains('arranging')).toBe(true);
    expect(root.querySelectorAll('.arr').length).toBe(5);
    const first = root.querySelector('.w[data-widget="quiz"] .arr')!;
    expect((first.querySelector('button[aria-label="Move Quiz check earlier"]') as HTMLButtonElement).disabled).toBe(true);
    (first.querySelector('button[aria-label="Move Quiz check later"]') as HTMLButtonElement).click();
    expect(ids(root)).toEqual(['forecast', 'quiz', 'averages', 'missing', 'unposted']);
    await Promise.resolve();
    expect((saved[0] as { settings: { widgetOrder: string[] } }).settings.widgetOrder).toEqual(['forecast', 'quiz', 'averages', 'missing', 'unposted']);
    const done = [...root.querySelectorAll('.tools button')].find((b) => b.textContent === 'Done') as HTMLButtonElement;
    done.click();
    expect(root.querySelectorAll('.arr').length).toBe(0);
  });

  it('Wide and Reset are saved too, and Escape closes arrange mode', async () => {
    const { root } = make(['unposted', 'quiz', 'forecast', 'averages', 'missing']);
    (root.querySelector('.tools button') as HTMLButtonElement).click();
    const wide = [...root.querySelectorAll('.w[data-widget="averages"] .arr button')].find((b) => b.textContent === 'Wide') as HTMLButtonElement;
    wide.click();
    await Promise.resolve();
    expect((saved[saved.length - 1] as { settings: { widgetWide: string[] } }).settings.widgetWide).toEqual(['averages']);
    const reset = [...root.querySelectorAll('.tools button')].find((b) => b.textContent === 'Reset') as HTMLButtonElement;
    reset.click();
    await Promise.resolve();
    expect(ids(root)).toEqual(ALL);
    expect((saved[saved.length - 1] as { settings: { widgetWide: string[] } }).settings.widgetWide).toEqual([]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(root.querySelector('.row')!.classList.contains('arranging')).toBe(false);
  });
});
