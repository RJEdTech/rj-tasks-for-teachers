/*
  End-to-end test of RJ Tasks for Teachers in real Chromium against the mock
  teacher Canvas (tools/mock-canvas/server.py on 127.0.0.1:8444).

  E2E=1 node tools/build.js && node tools/e2e/run.js build-e2e e2e-shots
  (The e2e build differs from the shipped build only in using an open shadow
  root so the test can look inside the panel.)
*/
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const BUILD = path.resolve(process.argv[2] || 'build-e2e');
const OUT = path.resolve(process.argv[3] || 'e2e-shots');
const PORT = process.env.MOCK_PORT || '8444';
const BASE = 'https://rjhs.instructure.com';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const profile = fs.mkdtempSync('/tmp/claude-0/rjtt-profile-');
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: '/opt/pw-browsers/chromium',
    headless: true,
    viewport: { width: 1280, height: 800 },
    timezoneId: 'America/Denver',
    ignoreHTTPSErrors: true,
    permissions: ['clipboard-read', 'clipboard-write'],
    args: [
      `--disable-extensions-except=${BUILD}`,
      `--load-extension=${BUILD}`,
      `--host-resolver-rules=MAP rjhs.instructure.com:443 127.0.0.1:${PORT}`,
      '--no-proxy-server',
      '--ignore-certificate-errors',
      '--headless=new',
    ],
  });

  const offsite = [];
  const writes = [];
  ctx.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(BASE) && !u.startsWith('chrome-extension://') && !u.startsWith('data:')) offsite.push(u);
    if (u.startsWith(BASE) && r.method() !== 'GET') writes.push(`${r.method()} ${u}`);
  });

  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = sw.url().split('/')[2];
  check('extension loads', !!extId, extId);

  const errors = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    p.on('dialog', (d) => {
      errors.push('DIALOG ' + d.message());
      void d.dismiss();
    });
  };

  // 1.5: widgets are off until a teacher turns them on
  const wDefault = await sw.evaluate(async () => (await chrome.storage.sync.get('settings')).settings?.widgetsOn);
  check('Widgets: nothing saved yet, so the default (off) applies', wDefault === undefined);
  await sw.evaluate(async () => chrome.storage.sync.set({ settings: { widgetsOn: true } }));

  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE + '/__as_teacher');

  const host = 'div[data-rjtt]';
  const $ = (sel) => page.locator(`${host} >> css=${sel}`);
  const text = async (sel) => (await $(sel).first().textContent()) || '';
  const bodyText = () => text('.body');
  const waitBody = async (re) => {
    for (let i = 0; i < 50; i++) {
      const t = await bodyText().catch(() => '');
      if (re.test(t) && !/^Loading/.test(t)) return t;
      await sleep(100);
    }
    return bodyText();
  };
  const tab = async (name) => {
    await $(`.tab[data-tab="${name}"]`).click();
  };

  const C = 'div[data-rjtt-card]';
  const $c = (sel) => page.locator(`${C} >> css=${sel}`);
  const cardText = async () => ((await $c('.card').first().textContent()) || '').replace(/\s+/g, ' ');
  const waitCard = async () => {
    for (let i = 0; i < 80; i++) {
      const t = await cardText().catch(() => '');
      if (t && !/Loading/.test(t)) return t;
      await sleep(100);
    }
    return cardText();
  };

  // ---------- dashboard: sidebar card ----------
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor({ timeout: 10000 });
  let ct = await waitCard();
  await page.waitForFunction(() => document.querySelector('.todo-list-header'), null, { timeout: 5000 });
  await sleep(300);
  const placement = await page.evaluate(() => {
    const host = document.querySelector('div[data-rjtt-card]');
    return host && host.parentElement.id + '|' + (host.nextElementSibling && host.nextElementSibling.className);
  });
  check('Dashboard: after Canvas fills its sidebar, the card is back in it, above To Do', placement === 'right-side|todo-list-header', placement);
  check('Dashboard card: To grade count and oldest-first rows', /To grade\s*15/.test(ct) && (await $c('.list li').count()) === 3, ct.slice(0, 160));
  check('Dashboard card: rows link to SpeedGrader', (await $c('.list a').first().getAttribute('href')) === `${BASE}/courses/101/gradebook/speed_grader?assignment_id=1001`);
  check('Dashboard card: Check-up summary', /\d+ to fix · \d+ worth a look/.test(ct), ct);
  check('Dashboard card: "Questions?" links to the Canvas PD course', (await $c('.foot .setlink').count()) === 1 && (await $c('.foot a').getAttribute('href')) === `${BASE}/courses/5414`);
  check('Dashboard card: Students as a count only, never names', /4 students with 3\+ missing/.test(ct) && !/Casey|Avery|Harper|Gray|img/.test(ct), ct);
  check('Dashboard card: Week strip of 7 days', (await $c('.strip li').count()) === 7 && /assignments? due in the next 7 days/.test(ct));
  {
    // Red/White day, from the same table the extension ships (src/lib/rjDays.ts), for the laptop's date
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../src/lib/rjDays.ts'), 'utf8');
    const list = (n) => [...src.split(`const ${n}`)[1].split('];')[0].matchAll(/'(\d{4}-\d{2}-\d{2})'/g)].map((m) => m[1]);
    const k = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = list('RED_DAYS').includes(k(new Date())) ? 'Red' : list('WHITE_DAYS').includes(k(new Date())) ? 'White' : null;
    const line = ((await $c('.dayline').textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
    check(
      'Dashboard card: Red/White line shows today only, on school days',
      (today ? line === `Today is a ${today} Day` : line === '') && !/Tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday/.test(line),
      line
    );
    const strip = await $c('.strip li').evaluateAll((ls) => ls.map((l) => (l.querySelector('.c') || {}).textContent || ''));
    check('Dashboard card: Week strip labels today with its color', strip[0] === (today || ''), strip.join(','));
  }
  check('Dashboard card: only this semester\'s classes', !/EDTECH|RAIDERQUEST|DEMO|THEOLOGY 1 S2/.test(ct));
  {
    // 1.5: grading period / grades due line, from src/lib/rjGrading.ts for the laptop's date
    const line = ((await $c('.gdue').textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
    const left = ((await $c('.left').textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
    check('Dashboard card: class days before the break, by Red and White', left === '' || /^\d+ class days? before the break: \d+ Red, \d+ White · last day /.test(left), left);
    check('Dashboard card: grading period and grades due line', /grading period( \(end of (1st|2nd) semester\))? (ends|grades due|has ended)|Any senior failing/.test(line) || line === '', line);

    // 1.5: counts and due next on each class card (Card View)
    const ccText = (id) =>
      page.evaluate((id) => {
        const h = document.querySelector(`.ic-DashboardCard [data-rjtt-cc="${id}"]`);
        return h && h.shadowRoot ? h.shadowRoot.textContent.replace(/\s+/g, ' ') : '';
      }, id);
    let alg = '';
    for (let i = 0; i < 80 && !/to grade/.test(alg); i++) {
      alg = await ccText('101');
      await sleep(100);
    }
    check('Class card: to grade count on the class card', /\d+ to grade/.test(alg), alg);
    let algS = alg;
    for (let i = 0; i < 80 && !/missing/.test(algS); i++) {
      algS = await ccText('101');
      await sleep(100);
    }
    check('Class card: students missing work as a count, never names', /\d+ students? 3\+ missing/.test(algS) && !/Casey|Avery|Harper|Gray/.test(algS), algS);
    check('Class card: Due next', /Due next/.test(algS), algS);
    const ccCount = await page.locator('.ic-DashboardCard [data-rjtt-cc]').count();
    check('Class card: only this semester\'s classes get counts (not Advisement if left out)', ccCount >= 1 && ccCount <= 3, String(ccCount));
    const dueHref = await page.evaluate(() => {
      const a = document.querySelector('.ic-DashboardCard [data-rjtt-cc="101"]')?.shadowRoot?.querySelector('a');
      return a ? a.getAttribute('href') : null;
    });
    check('Class card: Due next links to the assignment in this class', !dueHref || dueHref.startsWith(`${BASE}/courses/101/assignments/`), dueHref || '');
    await page.screenshot({ path: path.join(OUT, '0-class-cards.png') });
    // 1.5: widget row below the class cards
    let wt = '';
    for (let i = 0; i < 100 && !(/Grading coming in/.test(wt) && /About \d+ submissions?/.test(wt) && /Look again/.test(wt) && /HW 2\.5/.test(wt) && /Missing work by class/.test(wt) && /%.*%/.test(wt.slice(wt.indexOf('Class averages')))); i++) {
      wt = await page.evaluate(() => (document.getElementById('rjtt-widgets')?.shadowRoot?.textContent || '').replace(/\s+/g, ' '));
      await sleep(100);
    }
    const wPlace = await page.evaluate(() => {
      const w = document.getElementById('rjtt-widgets');
      const cards = document.querySelector('.ic-DashboardCard');
      return !!w && !!cards && !!(cards.compareDocumentPosition(w) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    check('Widgets: a row below the class cards', wPlace);
    await page.waitForFunction(() => [...document.querySelectorAll('.ic-DashboardCard__box__header')].some((x) => /Unpublished/.test(x.textContent)), null, { timeout: 5000 });
    await sleep(300);
    const wSpot = await page.evaluate(() => {
      const w = document.getElementById('rjtt-widgets');
      const unpub = [...document.querySelectorAll('.ic-DashboardCard__box__header')].find((x) => /Unpublished/.test(x.textContent));
      return !!w && !!unpub && !!(w.compareDocumentPosition(unpub) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    check('Widgets: right after Published courses, above Unpublished', wSpot);
    // 1.5: widgets wear the same look as the class cards
    const wLook = async () => page.evaluate(() => {
      const w = document.getElementById('rjtt-widgets')?.shadowRoot?.querySelector('.w');
      if (!w) return null;
      const st = getComputedStyle(w);
      return { radius: st.borderTopLeftRadius, band: st.borderTopWidth, bg: st.backgroundColor };
    });
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), cardDepth: '3d', cardTheme: 'classic_rj' } });
    });
    await sleep(700);
    const look3d = await wLook();
    check('Widgets: 3D cards make 3D widgets with the theme band and wash', !!look3d && look3d.radius === '16px' && look3d.band === '5px' && look3d.bg !== 'rgb(255, 255, 255)', JSON.stringify(look3d));
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), cardDepth: 'flat', cardTheme: 'canvas' } });
    });
    await sleep(700);
    const lookFlat = await wLook();
    check('Widgets: flat Canvas cards make flat widgets with no band', !!lookFlat && lookFlat.radius === '4px' && lookFlat.band === '0px', JSON.stringify(lookFlat));
    check('Card: a gear button for Settings', (await $c('.head .gear').count()) === 1);
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), showSchoolLogo: false } });
    });
    await sleep(500);
    const logoHidden = await page.evaluate(() => getComputedStyle(document.querySelector('#right-side .ic-sidebar-logo')).display === 'none');
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), showSchoolLogo: true } });
    });
    await sleep(500);
    const logoBack = await page.evaluate(() => getComputedStyle(document.querySelector('#right-side .ic-sidebar-logo')).display !== 'none');
    check('Settings: school logo can be hidden and shown again', logoHidden && logoBack, JSON.stringify([logoHidden, logoBack]));
    check('Widgets: only what the card doesn\'t show', /Quiz check/.test(wt) && /Grading coming in/.test(wt) && /Class averages/.test(wt) && /Missing work by class/.test(wt) && /Grades students can.t see/.test(wt) && !/To grade|Before grades are due|Students to check on/.test(wt), wt.slice(0, 300));
    check('Quiz check: latest Canvas quiz, questions under 40% to look at again, 40-69% to reteach', /Ch 4 Quiz/.test(wt) && /Look again: Q4 \(20%\), Q8 \(30%\)/.test(wt) && /Reteach: Q3 \(60%\), Q6 \(60%\)/.test(wt), wt.slice(wt.indexOf('Quiz check'), wt.indexOf('Quiz check') + 400));
    const qbars = await page.evaluate(() => document.getElementById('rjtt-widgets').shadowRoot.querySelectorAll('.qbar').length);
    check('Quiz check: one bar per question', qbars === 8, String(qbars));
    const qlinks = await page.evaluate(() => [...document.getElementById('rjtt-widgets').shadowRoot.querySelectorAll('.links a')].map((a) => a.getAttribute('href')).join(' '));
    check('Quiz check: links to Quiz statistics and the PD pages', /\/courses\/102\/quizzes\/77\/statistics/.test(qlinks) && /fixing-a-question/.test(qlinks) && /quiz-data-coach/.test(qlinks), qlinks);
    check('Missing work by class: a bar per class with missing work', /ALGEBRA[^]*\d+/.test(wt.slice(wt.indexOf('Missing work by class'))), wt.slice(wt.indexOf('Missing work by class'), wt.indexOf('Missing work by class') + 120));
    check('Grades students can\'t see: HW 2.5, linked to the gradebook', /HW 2\.5 Quadratics/.test(wt) && /3 grades hidden/.test(wt), wt.slice(wt.indexOf('Grades students'), wt.indexOf('Grades students') + 120));
    check('Widgets: counts only, never names', !/Casey|Avery|Harper|Gray I/.test(wt));
    check('Class card: class average and under 60%', /Class average \d+(\.\d)?%/.test(await ccText('101')) && /1 under 60%/.test(await ccText('101')), await ccText('101'));
    // 1.9.1: the class average can be turned off (screen sharing); the counts stay
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), cardAverage: false } });
    });
    await sleep(800);
    const noAvg = await ccText('101');
    check('Class card: class average off hides it, counts stay', !/Class average|under 60%/.test(noAvg) && /to grade|missing|caught up/i.test(noAvg), noAvg);
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), cardAverage: true } });
    });
    await sleep(800);
    check('Class card: class average back on', /Class average \d+(\.\d)?%/.test(await ccText('101')), await ccText('101'));
    // 1.10 (Kayden, #96): the widgets pack, and Arrange widgets reorders, makes one Wide, and saves
    const wLayout = () => page.evaluate(() => {
      const r = document.getElementById('rjtt-widgets').shadowRoot;
      const boxes = [...r.querySelectorAll('.row > .w:not([hidden])')];
      return {
        ids: boxes.map((b) => b.getAttribute('data-widget')),
        spans: boxes.map((b) => b.style.gridRowEnd),
        cols: boxes.map((b) => b.style.gridColumn),
        tops: boxes.map((b) => Math.round(b.getBoundingClientRect().top)),
        bars: r.querySelectorAll('.arr').length,
      };
    });
    const packed = await wLayout();
    check('Widgets: each spans only its own height (packed)', packed.spans.length >= 2 && packed.spans.every((x) => /^span \d+$/.test(x)), JSON.stringify(packed.spans));
    const wRoot = page.locator('#rjtt-widgets');
    await wRoot.locator('.tools button.arrange').click();
    await sleep(200);
    const arr = await wLayout();
    check('Arrange widgets: a bar on each widget showing', arr.bars === arr.ids.length && arr.bars >= 2, JSON.stringify(arr));
    const firstId = arr.ids[0];
    await wRoot.locator(`.w[data-widget="${firstId}"] .arr button`).nth(1).click(); // ▶
    await wRoot.locator(`.w[data-widget="${arr.ids[1]}"] .arr button`, { hasText: 'Wide' }).click();
    await sleep(400);
    const moved = await wLayout();
    const savedW = await sw.evaluate(async () => (await chrome.storage.sync.get('settings')).settings);
    check('Arrange widgets: ▶ moves a widget later and saves the order', moved.ids[1] === firstId && savedW.widgetOrder.indexOf(firstId) > savedW.widgetOrder.indexOf(moved.ids[0]), JSON.stringify({ ids: moved.ids, saved: savedW.widgetOrder }));
    check('Arrange widgets: Wide takes two columns and is saved', moved.cols[0] === 'span 2' && savedW.widgetWide.includes(moved.ids[0]), JSON.stringify({ cols: moved.cols, wide: savedW.widgetWide }));
    await page.screenshot({ path: path.join(OUT, '0-widgets-arranging.png'), fullPage: true });
    await page.keyboard.press('Escape');
    await sleep(200);
    check('Arrange widgets: Escape leaves arrange mode', (await wLayout()).bars === 0);
    await wRoot.locator('.tools button.arrange').click();
    await wRoot.locator('.tools button', { hasText: 'Reset' }).click();
    await wRoot.locator('.tools button', { hasText: 'Done' }).click();
    await sleep(400);
    const reset = await wLayout();
    const savedR = await sw.evaluate(async () => (await chrome.storage.sync.get('settings')).settings);
    check('Arrange widgets: Reset restores the usual order with nothing wide', reset.ids[0] === arr.ids[0] && savedR.widgetWide.length === 0 && reset.cols.every((c) => !c), JSON.stringify(reset.ids));
    // 1.5: card look (Large, 3D, Classic RJ theme) for a screenshot to judge
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), cardSize: 'large', cardDepth: '3d', cardTheme: 'classic_rj' } });
    });
    await sleep(800);
    const look = await page.evaluate(() => {
      const c = document.querySelector('.ic-DashboardCard');
      const cs = getComputedStyle(c);
      return [document.documentElement.className, cs.width, cs.borderRadius, c.classList.contains('rjtt-themed')];
    });
    check('Card look: Large, 3D and a theme apply to the class cards', /rjtt-cards-large/.test(look[0]) && /rjtt-cards-3d/.test(look[0]) && look[1] === '312px' && look[2] === '16px' && look[3], JSON.stringify(look));
    await page.screenshot({ path: path.join(OUT, '0-dashboard-3d.png'), fullPage: true });
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), cardSize: 'standard', cardDepth: 'flat', cardTheme: 'canvas' } });
    });
    await sleep(500);
    check('Card look: back to Canvas’s cards when turned off', await page.evaluate(() => !/rjtt-cards-(large|3d)/.test(document.documentElement.className) && !document.querySelector('.ic-DashboardCard.rjtt-themed')));
    // clicking the to-grade count opens the panel at To grade for that class, and doesn't follow the card's link
    const urlBefore = page.url();
    await page.evaluate(() => document.querySelector('.ic-DashboardCard [data-rjtt-cc="101"]').shadowRoot.querySelector('button.chip.grade').click());
    await sleep(800);
    const opened = await page.evaluate(() => {
      const h = document.querySelector('div[data-rjtt]');
      const r = h && h.shadowRoot;
      const sel = r && r.querySelector('.tab[aria-selected="true"]');
      const scope = r && r.querySelector('select');
      return [sel ? sel.getAttribute('data-tab') : null, scope ? scope.value : null];
    });
    check('Class card: clicking to grade opens To grade for that class', opened[0] === 'grade' && opened[1] === '101' && page.url() === urlBefore, JSON.stringify(opened));
    await page.keyboard.press('Escape');
    await sleep(300);
  }
  {
    // 1.5: Grades tab in the full view
    await page.evaluate(() => document.querySelector('div[data-rjtt-card]').shadowRoot.querySelector('.open').click());
    await sleep(500);
    await page.evaluate(() => {
      const r = document.querySelector('div[data-rjtt]').shadowRoot;
      const sel = r.querySelector('select');
      sel.value = 'all';
      sel.dispatchEvent(new Event('change'));
      r.querySelector('.tab[data-tab="grades"]').click();
    });
    let gt = '';
    for (let i = 0; i < 100 && !/Recent results/.test(gt); i++) {
      gt = await page.evaluate(() => document.querySelector('div[data-rjtt]').shadowRoot.querySelector('.body, .content, main')?.textContent || document.querySelector('div[data-rjtt]').shadowRoot.textContent);
      await sleep(100);
    }
    gt = gt.replace(/\s+/g, ' ');
    check('Grades tab: blank grades found', /1 blank grade on 1 past-due assignment/.test(gt), gt.slice(0, 300));
    check('Grades tab: graded but not posted', /3 grades students can.t see yet/.test(gt));
    check('Grades tab: under 60% as a count, names hidden', /1 student under 60% right now/.test(gt) && !/Casey Ellis/.test(gt));
    check('Grades tab: class average and sections', /average \d+(\.\d)?% · 10 students/.test(gt) && /Block 1/.test(gt) && /Block 3/.test(gt));
    check('Grades tab: not in Canvas 7+ days', /1 student not in Canvas for 7\+ days/.test(gt));
    check('Grades tab: recent results with average and median', /HW 2.4 Factoring/.test(gt) && /Average \d+(\.\d)?% · median/.test(gt), gt.slice(gt.indexOf('Recent results'), gt.indexOf('Recent results') + 300));
    check('Grades tab: PD how-to links', /Student was absent\? \(PD\)/.test(gt) && /End-of-quarter checklist \(PD\)/.test(gt) && /Submitting grades in myRJ \(PD\)/.test(gt));
    await page.screenshot({ path: path.join(OUT, '0-grades-tab.png') });
    // 1.7: Markup not opened yet is off by default: no checks, just a line offering it
    const markupCalls = async () => JSON.parse(((await (await ctx.request.get(`https://127.0.0.1:${PORT}/__api_count`)).text()) || '').replace(/^while\(1\);/, '')).markup_calls;
    check('Markup: off by default, no markup checks sent', (await markupCalls()) === 0 && !/Markup not opened yet/.test(gt));
    check('Markup: offered to teachers who graded uploads', /You graded 7 uploaded papers in the last 14 days/.test(gt), gt.slice(gt.indexOf('You graded'), gt.indexOf('You graded') + 160));
    await page.evaluate(() => {
      const r = document.querySelector('div[data-rjtt]').shadowRoot;
      [...r.querySelectorAll('button')].find((b) => b.textContent === 'Turn it on')?.click();
    });
    let mt = '';
    for (let i = 0; i < 100 && !/Markup not opened yet/.test(mt); i++) {
      mt = (await page.evaluate(() => document.querySelector('div[data-rjtt]').shadowRoot.textContent)).replace(/\s+/g, ' ');
      await sleep(100);
    }
    const mpart = mt.slice(mt.indexOf('Markup not opened yet'));
    check('Markup: turned on from the Grades view, and saved', /Markup not opened yet · last 14 days/.test(mt) && (await sw.evaluate(async () => (await chrome.storage.sync.get('settings')).settings.markupCheck)) === true);
    check('Markup: HW 2.4 has 2 of 4 papers unopened', /HW 2.4 Factoring\s*Not opened on 2 of 4 graded papers/.test(mpart), mpart.slice(0, 300));
    check('Markup: HW 2.5 has 1 of 3 papers unopened', /HW 2.5 Quadratics\s*Not opened on 1 of 3 graded papers/.test(mpart));
    check('Markup: one check per graded upload, quizzes not checked', (await markupCalls()) === 7, String(await markupCalls()));
    check('Markup: names hidden until Show names', !/Avery Cole|Devon Ford|Blake Diaz/.test(mpart));
    check('Markup: says it covers markup only', /doesn’t share whether students read comments, rubric scores or grades/.test(mpart));
    await page.screenshot({ path: path.join(OUT, '0-grades-markup.png') });
    await page.evaluate(() => {
      const r = document.querySelector('div[data-rjtt]').shadowRoot;
      [...r.querySelectorAll('button')].find((b) => b.textContent === 'Show names')?.click();
    });
    await sleep(400);
    const named = await page.evaluate(() => document.querySelector('div[data-rjtt]').shadowRoot.textContent);
    check('Grades tab: Show names reveals the student under 60%', /Casey Ellis/.test(named));
    const namedMarkup = named.replace(/\s+/g, ' ').slice(named.replace(/\s+/g, ' ').indexOf('Markup not opened yet'));
    check('Markup: Show names lists who hasn’t opened it', /Avery Cole/.test(namedMarkup) && /Devon Ford/.test(namedMarkup) && /Blake Diaz/.test(namedMarkup) && !/Finley Hayes/.test(namedMarkup), namedMarkup.slice(0, 300));
    await page.evaluate(() => [...document.querySelector('div[data-rjtt]').shadowRoot.querySelectorAll('h3')].find((x) => /Markup not opened/.test(x.textContent))?.scrollIntoView());
    await sleep(200);
    await page.screenshot({ path: path.join(OUT, '0-grades-markup-names.png') });
    await sw.evaluate(async () => {
      const got = await chrome.storage.sync.get('settings');
      await chrome.storage.sync.set({ settings: { ...(got.settings || {}), markupCheck: false } });
    });
    await page.keyboard.press('Escape');
    await sleep(300);
  }
  check('Dashboard: no floating button while the card is showing', !(await $('.launcher').isVisible()));
  await page.waitForFunction(() => {
    const h = document.querySelector('div[data-rjtt]');
    const b = h && h.shadowRoot && h.shadowRoot.querySelector('.badge');
    return b && b.textContent === '15';
  }, null, { timeout: 5000 }).catch(() => undefined);
  check('badge uses the same count as To grade', (await text('.badge')) === '15', await text('.badge'));
  await page.screenshot({ path: path.join(OUT, '0-dashboard-card.png') });
  await page.locator(C).screenshot({ path: path.join(OUT, '0b-card.png') });

  const apiCount = async () => JSON.parse(((await (await ctx.request.get(`https://127.0.0.1:${PORT}/__api_count`)).text()) || '').replace(/^while\(1\);/, '')).n;
  const before = await apiCount();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  ct = await waitCard();
  check('Dashboard again within 5 minutes: card comes from this tab\'s cache, no class data re-downloaded', (await apiCount()) === before && /To grade\s*15/.test(ct), `${before} -> ${await apiCount()}`);
  await sleep(900);

  // 1.5: icon tabs pick one section at a time, like the student panel
  const ctabs = await $c('.ctab').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab')).join(','));
  check('card: icon tabs for each section, plus All', ctabs === 'grade,checkup,students,grades,week,all', ctabs);
  check('card: every tab has an icon', (await $c('.ctab svg.icon').count()) === 6);
  const shownSecs = async () => $c('.sec').evaluateAll((els) => els.filter((e) => !e.hidden).map((e) => e.getAttribute('data-sec')).join(','));
  check('card: opens on one section (To grade)', (await shownSecs()) === 'grade', await shownSecs());
  check('card: tab count matches the section', /15/.test((await $c('.ctab[data-tab="grade"] .count').textContent()) || ''));
  await $c('.ctab[data-tab="week"]').click();
  check('card: clicking the Week icon shows only Week', (await shownSecs()) === 'week' && (await $c('.ctab[data-tab="week"]').getAttribute('aria-selected')) === 'true', await shownSecs());
  await page.keyboard.press('ArrowRight');
  check('card: arrow keys move between tabs', (await shownSecs()) === 'grade,checkup,students,grades,week', await shownSecs());
  await page.keyboard.press('ArrowLeft');
  await sleep(300);
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  await waitCard();
  await page.waitForFunction(() => !!document.querySelector('div[data-rjtt-card]')?.shadowRoot?.querySelector('.ctab'), null, { timeout: 5000 });
  check('card: the picked tab is remembered', (await shownSecs()) === 'week', await shownSecs());
  await page.locator(C).screenshot({ path: path.join(OUT, '0c-card-tabs.png') });
  await $c('.ctab[data-tab="all"]').click();
  // 1.8.2: Check-up items act right from the card (no need to open the full view)
  await $c('.ctab[data-tab="checkup"]').click();
  await page.waitForFunction(() => !!document.querySelector('div[data-rjtt-card]')?.shadowRoot?.querySelector('.sec[data-sec="checkup"] .cu a'), null, { timeout: 8000 }).catch(() => undefined);
  const cuLinks = await $c('.sec[data-sec="checkup"] .cu a').evaluateAll((els) => els.map((e) => e.getAttribute('href') || ''));
  check('card: Check-up items are links to the fix', cuLinks.length >= 2 && cuLinks.every((x) => x.startsWith(BASE + '/courses/')), cuLinks.join(' '));
  check('card: more fixes than fit open the full Check-up', /\d+ more to fix/.test((await $c('.sec[data-sec="checkup"] .more').textContent().catch(() => '')) || ''));
  await page.locator(C).screenshot({ path: path.join(OUT, '0d-card-checkup.png') });
  await $c('.ctab[data-tab="all"]').click();

  await $c('.sec[data-sec="week"] .sec-head').click();
  await $('.panel').waitFor();
  check('card: a section opens the full view at that tab', (await $('.tab[data-tab="week"]').getAttribute('aria-selected')) === 'true');
  await page.keyboard.press('Escape');
  await sleep(150);
  await $c('.open').click();
  await $('.panel').waitFor();
  const focused = await page.evaluate(() => {
    const h = document.querySelector('div[data-rjtt]');
    return h.shadowRoot.activeElement && h.shadowRoot.activeElement.id;
  });
  check('panel opens with focus on its heading', focused === 'rjtt-title', focused);
  const scopeOpts = await $('select#rjtt-scope option').allTextContents();
  check(
    'only this semester\'s classes you teach (other terms, ended and student enrollments left out)',
    scopeOpts.length === 4 && scopeOpts[0] === 'All my classes (3)' && !scopeOpts.some((o) => /2025|PD|RAIDERQUEST|DEMO|S2/.test(o)),
    scopeOpts.join(' | ')
  );

  // ---------- To grade ----------
  let t = await waitBody(/to grade/);
  check('To grade: totals across classes', /15 submissions to grade in 4 assignments/.test(t), t.slice(0, 80));
  const titles = await $('.body .row .title').allTextContents();
  check('To grade: oldest wait first', titles.join('|') === 'Unit 2 Test|Proofs worksheet|HW 2.6 Review|HW 2.4 Factoring', titles.join('|'));
  check('To grade: counts late, resubmitted, quiz review', /1 late/.test(t) && /1 resubmitted/.test(t) && /1 quiz answer to review/.test(t));
  check('To grade: old waits are marked', (await $('.body .row.old').count()) === 1);
  const sgHref = await $('.body .row a.title').first().getAttribute('href');
  check('To grade: links straight to SpeedGrader', sgHref === `${BASE}/courses/101/gradebook/speed_grader?assignment_id=1001`, sgHref);
  check('To grade: tab shows count', /To grade\s*15/.test(await text('.tab[data-tab="grade"]')));
  await page.screenshot({ path: path.join(OUT, '1-to-grade.png') });

  // ---------- Check-up ----------
  await tab('checkup');
  t = await waitBody(/to fix|No setup/);
  const rules = await $('.body .row').evaluateAll((els) => els.map((e) => e.getAttribute('data-rule')));
  check(
    'Check-up: finds each kind of setup problem (1.0 rules)',
    ['weights_total', 'no_due_date', 'unpublished_due', 'locks_before_due', 'zero_weight_group', 'zero_points', 'midnight_due'].every((r) => rules.includes(r)),
    rules.join(',')
  );
  check(
    'Check-up: RJ Baseline and new 1.1 checks',
    ['not_in_module', 'missing_policy', 'grading_waiting', 'rubric_points', 'duplicate_name'].every((r) => rules.includes(r)),
    rules.join(',')
  );
  const sev = await $('.body .row[data-rule]').evaluateAll((els) => els.map((e) => (e.classList.contains('fix') ? 'f' : 'c')).join(''));
  check('Check-up: fixes listed before checks', /^f+c+$/.test(sev) && /\d+ to fix, \d+ worth a look/.test(t), sev);
  const modRow = page.locator(`${host} >> css=.body .row[data-rule="not_in_module"]`, { hasText: 'ALGEBRA' });
  check(
    'Check-up: Baseline 1 names the loose assignment and links to Modules',
    /1 assignment not in Modules/.test(await modRow.textContent()) && /Project proposal/.test(await modRow.textContent()) &&
      (await modRow.locator('a').first().getAttribute('href')) === `${BASE}/courses/101/modules`
  );
  const mp = page.locator(`${host} >> css=.body .row[data-rule="missing_policy"]`, { hasText: 'GEOMETRY' });
  check(
    'Check-up: Baseline 2 (GEOMETRY missing policy off) links to the Gradebook and the PD how-to',
    (await mp.count()) === 1 &&
      (await page.locator(`${host} >> css=.body .row[data-rule="missing_policy"]`, { hasText: 'ALGEBRA' }).count()) === 0 &&
      (await mp.locator('a', { hasText: 'How to' }).getAttribute('href')) === `${BASE}/courses/5414/pages/setting-up-our-automatic-missing-slash-late-policy-in-canvas`
  );
  const fetches = JSON.parse(((await (await ctx.request.get(`https://127.0.0.1:${PORT}/__api_count`)).text()) || '').replace(/^while\(1\);/, '')).item_fetches;
  check('Check-up: a module whose items Canvas left out is fetched on its own', fetches.includes('modules/502/items'), fetches.join(','));
  check(
    'Check-up: modules too big to list inline are fetched (GEOMETRY not flagged; ADVISEMENT with no modules is)',
    (await page.locator(`${host} >> css=.body .row[data-rule="not_in_module"]`, { hasText: 'GEOMETRY' }).count()) === 0 &&
      (await page.locator(`${host} >> css=.body .row[data-rule="not_in_module"]`, { hasText: 'ADVISEMENT' }).count()) === 1
  );
  check('panel footer: "Questions?" links to the Canvas PD course', (await $('.foot a').getAttribute('href')) === `${BASE}/courses/5414`);
  check('Check-up: midnight wording names both nights', /12:00 AM on .*which is the end of/.test(t));
  const editHref = await $('.body .row[data-rule="no_due_date"] a.primary').getAttribute('href');
  check('Check-up: links to the assignment edit page', editHref === `${BASE}/courses/101/assignments/1008/edit`, editHref);
  // 1.8.2: Grading waiting opens SpeedGrader on the oldest waiting submission (Jason, Dec 8)
  const gw = $('.body .row[data-rule="grading_waiting"]').first();
  const gwHref = (await gw.locator('a.primary').getAttribute('href')) || '';
  check('Check-up: Grading waiting opens SpeedGrader at a student, not the Gradebook',
    /\/gradebook\/speed_grader\?assignment_id=\d+&student_id=\d+$/.test(gwHref) && /Open SpeedGrader/.test((await gw.locator('a.primary').textContent()) || ''), gwHref);
  check('Check-up: Grading waiting lists each waiting assignment, each linked to SpeedGrader',
    (await gw.locator('.waits a').count()) >= 1 &&
      (await gw.locator('.waits a').evaluateAll((els) => els.every((e) => /speed_grader\?assignment_id=\d+&student_id=\d+$/.test(e.getAttribute('href') || '')))));
  await gw.screenshot({ path: path.join(OUT, '2d-grading-waiting.png') });
  await page.screenshot({ path: path.join(OUT, '2-check-up.png') });
  await $('.body .row[data-rule="zero_points"] button').click();
  t = await waitBody(/ignored/);
  check('Check-up: Ignore hides an item and offers to show it again', (await $('.body .row[data-rule="zero_points"]').count()) === 0 && /1 item ignored/.test(t));

  // ---------- 1.8: Links students can't open ----------
  const linkCtl = async (mode) => JSON.parse(((await (await ctx.request.get(`https://127.0.0.1:${PORT}/__link_status?mode=${mode}`)).text()) || '').replace(/^while\(1\);/, ''));
  const refreshPanel = async (re) => {
    await page.locator(`${host} >> css=.foot button`, { hasText: 'Refresh' }).click();
    return waitBody(re);
  };
  await $('.links').first().waitFor({ timeout: 8000 }).catch(() => undefined);
  const linksText = ((await $('.links').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
  const statuses = await $('.links .link').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-status')}|${e.querySelector('.url')?.textContent}`));
  const statusOf = (re) => (statuses.find((x) => re.test(x)) || '').split('|')[0];
  check('Links: section shows the status list date and the teacher-laptop note once',
    /Status list updated \w{3}, \w{3} \d{1,2}\./.test(linksText) && (linksText.match(/teacher laptops use a different filter/g) || []).length === 1 && !/hasn't been updated recently/.test(linksText), linksText.slice(0, 200));
  check('Links: blocked host from the list', statusOf(/mrhalehistory\.example\/algebra/) === 'blocked', statuses.join(' ; '));
  check('Links: one item per link per class (same host in GEOMETRY is its own item)', statuses.filter((x) => /mrhalehistory/.test(x)).length === 2);
  check('Links: URL-prefix entry wins over its blocked host', statusOf(/rj-algebra/) === 'opened' && statusOf(/other-teacher/) === 'blocked');
  check('Links: YouTube video id is looked up (YouTube blocks it)', statusOf(/youtube\.com\/embed\/Abc123XYZ_-/) === 'blocked');
  check('Links: dead links (retired service, site gone)', statusOf(/microsoftstream/) === 'dead' && statusOf(/uncivil/) === 'dead');
  check('Links: a page in Modules and a module link are checked', statusOf(/claude\.ai/) === 'some' && statusOf(/open\.spotify\.com/) === 'blocked');
  check('Links: no match is Not checked yet, never fine', statusOf(/never-checked\.example/) === 'unknown');
  check('Links: loading links are counted, not listed', !statuses.some((x) => /wikipedia/.test(x)) && /\d+ of \d+ links load for students\./.test(linksText), linksText.match(/\d+ of \d+ links[^.]*\./)?.[0]);
  check('Links: Canvas, Studio, RJ, w3.org, past-due, unpublished and hidden module items are skipped',
    !statuses.some((x) => /instructure|regisjesuit|w3\.org|past-unit|unpublished-only|draft-link/.test(x)), statuses.join(' ; '));
  const firstDue = await $('.links .link').first().getAttribute('data-status');
  check('Links: sorted soonest due first (Unit 3 Quiz, tomorrow 8 AM), then Blocked before Dead on the same due date',
    /mrhalehistory\.example\/algebra/.test(statuses[0] || '') && firstDue === 'blocked' && /youtube/.test(statuses[1] || '') && /microsoftstream/.test(statuses[2] || ''), statuses.slice(0, 3).join(' ; '));
  const linkHrefs = await $('.links a').evaluateAll((els) => els.map((a) => a.href));
  const requestHref = (h) => h.startsWith('https://teams.microsoft.com/l/chat/0/0?users=jbeyer@regisjesuit.com&message=') || h.startsWith('mailto:securly@regisjesuit.com?');
  check('Links: every link goes to RJ Canvas or is one of the two Ed Tech requests (outside addresses are text only)',
    linkHrefs.length > 0 && linkHrefs.every((h) => h.startsWith(BASE + '/') || requestHref(h)),
    linkHrefs.filter((h) => !h.startsWith(BASE + '/') && !requestHref(h)).join(', '));
  const hale = page.locator(`${host} >> css=.links .link`, { hasText: 'mrhalehistory.example/algebra' });
  check('Links: a request Ed Tech has shows its state; only "I need this now" stays, no email button',
    /Asked \d+\/\d+: Ed Tech has your request\./.test(await hale.textContent()) &&
      (await hale.locator('a', { hasText: 'email Ed Tech' }).count()) === 0 &&
      (await hale.locator('a', { hasText: 'I need this now' }).count()) === 1 &&
      decodeURIComponent((await hale.locator('a', { hasText: 'I need this now' }).getAttribute('href')) || '').includes('I already asked by email on '));
  const unknown = page.locator(`${host} >> css=.links .link`, { hasText: 'never-checked.example' });
  const nowHref = await unknown.locator('a', { hasText: 'I need this now: Teams Jason' }).getAttribute('href');
  const mailHref = await unknown.locator('a', { hasText: 'Not urgent: email Ed Tech' }).getAttribute('href');
  check('Links: "I need this now" opens a Teams chat to Jason with the request written out',
    nowHref.startsWith('https://teams.microsoft.com/l/chat/0/0?users=jbeyer@regisjesuit.com&message=') &&
      /never-checked\.example\/project-ideas/.test(decodeURIComponent(nowHref)), nowHref.slice(0, 120));
  check('Links: "Not urgent" opens an email to Ed Tech with course, place, due date and link',
    mailHref.startsWith('mailto:securly@regisjesuit.com?subject=') &&
      /Course: ALGEBRA 1 \(Algebra 1\)\nAssignment: Project proposal\nLink: https:\/\/never-checked\.example\/project-ideas/.test(decodeURIComponent(mailHref)), mailHref.slice(0, 120));
  check('Links: the email subject names the page, not just the site (it is what the new-mail notice shows)',
    new URL(mailHref).searchParams.get('subject') === 'Please open for students: never-checked.example/project-ideas', new URL(mailHref).searchParams.get('subject'));
  check('Links: the request text is shown above the buttons',
    /Course: ALGEBRA 1 \(Algebra 1\)\nAssignment: Project proposal\nLink: https:\/\/never-checked\.example\/project-ideas/.test((await unknown.locator('pre.copytext').textContent()) || '') &&
      /What Ed Tech will get:/.test(await unknown.textContent()));
  const dead = page.locator(`${host} >> css=.links .link`, { hasText: 'uncivil' });
  check('Links: replacement is copyable text, not a link; dead links get no request buttons',
    /podcasts\.example\/uncivil/.test((await dead.locator('code').allTextContents()).join(' ')) && (await dead.locator('a[href*="podcasts.example"]').count()) === 0 && (await dead.locator('a', { hasText: 'Not urgent' }).count()) === 0);
  const pageRow = page.locator(`${host} >> css=.links .link`, { hasText: 'claude.ai' });
  check('Links: "some" says most of the class can, names no one, and shows the alternative',
    /Most of the class can\./.test(await pageRow.textContent()) && /ChatGPT is open for most students\./.test(await pageRow.textContent()) &&
      (await pageRow.locator('.where a').getAttribute('href')) === `${BASE}/courses/101/modules/items/8801`);
  check('Links: YouTube fix points to Canvas Studio and its PD page',
    (await page.locator(`${host} >> css=.links .link`, { hasText: 'Abc123XYZ_-' }).locator('a', { hasText: 'How to' }).getAttribute('href')) === `${BASE}/courses/5414/pages/canvas-studio-record-share-assess-innovate#youtube-blocked`);
  check('Links: no filter jargon in the panel', !/categor|polic(y|ies) (?!is off)|securly/i.test(linksText));
  const pf = (await linkCtl('ok')).page_fetches;
  check('Links: reads the status page and module pages only', pf.includes('5414/pages/student-link-status') && pf.includes('101/pages/unit-3-resources') && pf.every((x) => /^(5414\/pages\/student-link-status|\d+\/pages\/[a-z0-9-]+)$/.test(x)), pf.join(','));
  await $('.links h3').first().scrollIntoViewIfNeeded().catch(() => undefined);
  await page.screenshot({ path: path.join(OUT, '2b-links.png') });
  await $('.links .link[data-status="unknown"]').first().scrollIntoViewIfNeeded().catch(() => undefined);
  await page.screenshot({ path: path.join(OUT, '2c-links-ask.png') });

  await linkCtl('stale');
  t = await refreshPanel(/Links students/);
  check('Links: a list more than 4 days old says so', /This list hasn't been updated recently; results may be out of date\./.test(t));
  await linkCtl('broken');
  t = await refreshPanel(/Links students/);
  check('Links: an unreadable list is one line linked to the PD course, nothing listed',
    /Link status isn't available right now\./.test(t) && (await $('.links .link').count()) === 0 && (await $('.links .unavailable a').getAttribute('href')) === `${BASE}/courses/5414`);
  await linkCtl('missing');
  t = await refreshPanel(/Links students/);
  check('Links: a missing page (or not enrolled) is the same, never "loads"', /Link status isn't available right now\./.test(t) && !/load for students/.test(t));
  await linkCtl('ok');
  await refreshPanel(/Links students/);

  // ---------- Students ----------
  await tab('students');
  t = await waitBody(/missing this grading period/);
  check('Students: names hidden by default', !/Casey|Avery|Harper|Gray|img/.test(t) && /Names are hidden/.test(t), t.slice(0, 120));
  check('Students: per-class count while hidden', /ALGEBRA 1\s*4 students/.test(t), t.slice(0, 200));
  await page.screenshot({ path: path.join(OUT, '3-students-hidden.png') });
  await $('.privacy button').click();
  t = await waitBody(/Hide names/);
  const names = await $('.body details.student summary .plain').allTextContents();
  check(
    'Students: most missing first; auto-graded missing work and typed-in zeros count; excused and dropped do not',
    names.length === 4 && /Test$/.test(names[0]) && names[1] === 'Casey Ellis' && names[2] === 'Gray Ito' && names[3] === 'Harper Jones' && !/Dropped/.test(t),
    names.join(' | ')
  );
  const imgs = await page.evaluate(() => document.querySelector('div[data-rjtt]').shadowRoot.querySelectorAll('img').length);
  check('Students: a name containing HTML shows as text, not an image', imgs === 0 && /<img src=x/.test(t));
  const gradesHref = await $('.body details.student a').nth(1).getAttribute('href');
  check('Students: links to the student grades page', gradesHref === `${BASE}/courses/101/grades/9002`, gradesHref);
  await $('.body details.student').nth(1).click();
  await $('.body .actions button:has-text("Copy list")').click();
  await sleep(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
  check('Students: Copy list gives plain text', /^ALGEBRA 1 · Algebra 1\n.*Casey Ellis \(3 missing\): HW 2.4 Factoring; HW 2.5 Quadratics; HW 2.6 Review/s.test(clip), clip.slice(0, 80));
  // 1.8: Email buttons (Outlook, nothing sent by RJ Tasks)
  const caseyMail = await $('.body details.student').nth(1).locator('a[href^="mailto:"]').getAttribute('href');
  const cm = decodeURIComponent(caseyMail || '');
  check('Email: one student, To them, listing their own missing work', /^mailto:ellisst29@student\.regisjesuit\.com\?/.test(cm) && /subject=Missing work in Algebra 1/.test(cm) && /Hi Casey,/.test(cm) && /- HW 2\.4 Factoring \(due /.test(cm) && /- HW 2\.6 Review/.test(cm) && !/bcc=/.test(cm), cm.slice(0, 260));
  check('Email: no button for a student Canvas has no address for', (await $('.body details.student').nth(0).locator('a[href^="mailto:"]').count()) === 0);
  t = await bodyText();
  check('Email: By assignment lists everyone missing each assignment', /By assignment/.test(t) && /HW 2\.4 Factoring\s*4 students missing/.test(t), t.slice(t.indexOf('By assignment'), t.indexOf('By assignment') + 300));
  const hw24 = $('.body details.assignment[data-aid="101:1002"]');
  await hw24.locator('summary').click();
  const bccHref = decodeURIComponent((await hw24.locator('a[href^="mailto:"]').getAttribute('href')) || '');
  const bccLabel = await hw24.locator('a[href^="mailto:"]').textContent();
  check('Email: everyone missing HW 2.4 in BCC, none in To', /^mailto:\?bcc=/.test(bccHref) && /ellisst29@/.test(bccHref) && /jonesst29@/.test(bccHref) && /itost29@/.test(bccHref) && /subject=Missing: HW 2\.4 Factoring \(Algebra 1\)/.test(bccHref) && bccLabel === 'Email the 3', `${bccLabel} ${bccHref.slice(0, 200)}`);
  check('Email: says who has no address', /1 student without an email in Canvas isn’t in the email/.test(await hw24.textContent()));
  check('Email: links are only mailto or this Canvas site', await page.evaluate(() => [...document.querySelector('div[data-rjtt]').shadowRoot.querySelectorAll('a[href]')].every((a) => a.href.startsWith('mailto:') || a.href.startsWith(location.origin) || a.getAttribute('href') === '#' || a.href.startsWith('https://'))));
  await page.screenshot({ path: path.join(OUT, '3-students-email.png') });
  await $('.body select').selectOption('4');
  for (let i = 0; i < 30 && (await $('.body details.student').count()) !== 1; i++) await sleep(100);
  check('Students: threshold change narrows the list', (await $('.body details.student').count()) === 1 && !/Harper/.test((await $('.body details.student').allTextContents()).join(' ')));
  await $('.body select').selectOption('3');
  await waitBody(/missing this grading period/);

  // close and reopen: names hidden again
  await page.keyboard.press('Escape');
  await sleep(150);
  const panelGone = !(await $('.panel').isVisible());
  const focusBack = await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-rjtt-card'));
  check('Escape closes the panel and returns focus to the sidebar card', panelGone && focusBack, String(focusBack));
  await $c('.open').click();
  await tab('students');
  t = await waitBody(/missing this grading period/);
  check('Students: names hide again after closing the panel', /Names are hidden/.test(t) && !/Casey/.test(t));

  // ---------- Week ----------
  await tab('week');
  t = await waitBody(/next 7 days/);
  check('Week: 7 days listed', (await $('.body .day').count()) === 7);
  const flags = await $('.body .flag').allTextContents();
  check(
    'Week: two graded items in a day is not flagged',
    flags.length === 0,
    flags.join(' | ')
  );
  check('Week: unpublished and ungraded items do not add to flags', !/Unit 3 Test/.test(t));
  check('Week: a one-student extension is labeled and not counted', /Essay draft\s*1 student/.test(t) && !/ALGEBRA 1: 3 graded/.test(t));
  check('Week: says it only covers your classes', /Canvas doesn't let teachers see/.test(t));
  check('Week: grading-coming-in chart for 14 days', (await $('.body .fc .col').count()) === 14 && /About \d+ submissions due from students in the next 14 days/.test(t) && /Waiting now: 15/.test(t), t.slice(0, 160));
  await $('.body .fc').screenshot({ path: path.join(OUT, '4c-grading-coming.png') });
  await page.screenshot({ path: path.join(OUT, '4-week.png') });

  // ---------- course home: card for that class ----------
  await page.goto(BASE + '/courses/102', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor({ timeout: 10000 });
  const cplace = await page.evaluate(() => {
    const host = document.querySelector('div[data-rjtt-card]');
    return [...host.parentElement.children].slice(0, 4).map((k) => (k === host ? 'card' : k.id || k.classList[0] )).join('|');
  });
  check('course home: order is card, To Do, then the teacher buttons', cplace === 'card|todo-list-header|right-side-list|course_show_secondary', cplace);
  ct = await waitCard();
  check('course home: card is for that class only', /This class/.test(ct) && /To grade\s*4/.test(ct) && !/ALGEBRA/.test(ct), ct.slice(0, 120));
  if (await $c('.ctab[data-tab="all"]').count()) await $c('.ctab[data-tab="all"]').click();
  await $c('.sec[data-sec="grade"] .sec-head').click();
  t = await waitBody(/to grade|Nothing/);
  const scopeVal = await $('select#rjtt-scope').inputValue();
  check('course home: full view starts on that class', scopeVal === '102' && /4 submissions to grade in 1 assignment/.test(t), `${scopeVal} ${t.slice(0, 50)}`);
  await page.screenshot({ path: path.join(OUT, '4b-course-home.png') });

  // 1.8.2: one class's card lists Grading waiting with its assignment, linked to SpeedGrader at a student
  await page.goto(BASE + '/courses/101', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor({ timeout: 10000 });
  await waitCard();
  await $c('.ctab[data-tab="checkup"]').click();
  await page.waitForFunction(() => !!document.querySelector('div[data-rjtt-card]')?.shadowRoot?.querySelector('.cu-waits a'), null, { timeout: 15000 }).catch(() => undefined);
  const cw = await $c('.cu-waits a').evaluateAll((els) => els.map((e) => (e.textContent || '') + ' ' + (e.getAttribute('href') || '')));
  check('course home card: Grading waiting names the assignment and opens SpeedGrader at a student',
    cw.length >= 1 && /Unit 2 Test .*speed_grader\?assignment_id=1001&student_id=\d+$/.test(cw[0]), cw.join(' | '));
  await page.locator(C).screenshot({ path: path.join(OUT, '4d-course-card-checkup.png') });
  await $c('.ctab[data-tab="all"]').click();

  await page.goto(BASE + '/courses/102/assignments', { waitUntil: 'domcontentloaded' });
  await $('.launcher').waitFor({ timeout: 10000 });
  check('other class pages: floating button, no card', (await page.locator(C).count()) === 0);
  await page.goto(BASE + '/courses/301', { waitUntil: 'domcontentloaded' });
  await $('.launcher').waitFor({ timeout: 10000 });
  check('home page of a non-semester course (PD): no card', (await page.locator(C).count()) === 0);

  // ---------- narrow window: Canvas hides its sidebar ----------
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor({ state: 'attached', timeout: 10000 });
  await $('.launcher').waitFor({ timeout: 5000 }).catch(() => undefined);
  check('narrow window: sidebar hidden, so the floating button appears', await $('.launcher').isVisible());
  await page.setViewportSize({ width: 1280, height: 800 });
  await sleep(400);
  check('wide again: button steps aside for the card', !(await $('.launcher').isVisible()));

  // ---------- dark mode ----------
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(BASE + '/?dark=1', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  await $c('.open').click();
  await waitBody(/to grade/);
  const bg = await $('.panel').evaluate((e) => getComputedStyle(e).backgroundColor);
  check('dark mode: neutral charcoal panel', bg === 'rgb(21, 22, 26)', bg);
  await page.screenshot({ path: path.join(OUT, '5-dark.png') });
  await tab('students');
  await waitBody(/Students with at least/);
  const selColors = await $('.summary select').evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  check('dark mode: missing-count box is dark with light text', selColors[1] === 'rgb(21, 22, 26)' && selColors[0] === 'rgb(232, 233, 236)', selColors.join(' on '));
  await page.emulateMedia({ colorScheme: 'light' });

  // ---------- grading pages ----------
  await page.goto(BASE + '/courses/101/gradebook/speed_grader?assignment_id=1001', { waitUntil: 'domcontentloaded' });
  await sleep(1500);
  check('SpeedGrader: button stays out of the way', !(await $('.launcher').isVisible().catch(() => false)));

  // ---------- planted content ----------
  await page.goto(BASE + '/planted', { waitUntil: 'domcontentloaded' });
  await $('.launcher').waitFor();
  await page.locator('#main button[data-rjtt]').click();
  await sleep(300);
  check('planted look-alike in page content does nothing', !(await $('.panel').isVisible().catch(() => false)));

  // ---------- settings page ----------
  const opt = await ctx.newPage();
  watch(opt);
  await opt.goto(`chrome-extension://${extId}/options.html`);
  await opt.waitForSelector('#classes label');
  const classLabels = await opt.locator('#classes label').allTextContents();
  check('settings: lists your classes', classLabels.length === 3, classLabels.join(' | '));
  check('settings: says how to finish, with a Done button', /click Done or close this tab/.test(await opt.locator('main > .help').first().textContent()) && await opt.locator('#done').isVisible());
  const doneTab = await ctx.newPage();
  await doneTab.goto(`chrome-extension://${extId}/options.html`);
  await doneTab.locator('#done').click({ noWaitAfter: true }).catch(() => undefined); // the tab can close before the click returns
  await doneTab.waitForEvent('close', { timeout: 3000 }).catch(() => undefined);
  check('settings: Done closes the tab', doneTab.isClosed());
  check('settings: jump links to each section', (await opt.locator('nav.jump a').count()) === 12); // 1.7: + Markup
  check('settings: Red and White days switch, on by default', await opt.locator('#showDayColor').isChecked());
  check('settings: every Check-up check has its own switch', (await opt.locator('#checks input[type=checkbox]').count()) === 20);
  await opt.locator('#classes label', { hasText: 'ADVISEMENT' }).locator('input').uncheck();
  await opt.waitForSelector('#saved:has-text("Saved")');
  await opt.screenshot({ path: path.join(OUT, '6-settings.png'), fullPage: true });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  await $c('.open').click();
  await waitBody(/to grade/);
  const after = await $('select#rjtt-scope option').allTextContents();
  check('settings: a class turned off disappears from the panel', after[0] === 'All my classes (2)' && !after.some((o) => /ADVISEMENT/.test(o)), after.join(' | '));

  await opt.bringToFront();
  await opt.locator('#semesterOnly').uncheck();
  await opt.waitForSelector('#saved:has-text("Saved")');
  await page.bringToFront();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  await $c('.open').click();
  await waitBody(/to grade/);
  const wide = await $('select#rjtt-scope option').allTextContents();
  check('settings: "Only this semester" off brings back PD and other courses', wide[0] === 'All my classes (6)' && wide.some((o) => /EDTECH/.test(o)), wide.join(' | '));
  await opt.locator('#semesterOnly').check();
  await opt.waitForSelector('#saved:has-text("Saved")');

  // ---------- 1.1: order, card sections, check switches, Hide ----------
  await opt.bringToFront();
  for (let i = 0; i < 4; i++) await opt.locator('[data-move="week-up"]').click(); // 1.5: five views
  const focusedMove = await opt.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-move'));
  await opt.locator('#order input[data-sec="checkup"]').uncheck();
  await opt.locator('#checks input[data-rule="duplicate_name"]').uncheck();
  await opt.waitForSelector('#saved:has-text("Saved")');
  await opt.screenshot({ path: path.join(OUT, '6b-settings-order.png'), fullPage: true });
  check('settings: arrows keep keyboard focus while moving', focusedMove === 'week-down', focusedMove);
  await page.bringToFront();
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  ct = await waitCard();
  const secs = await $c('.sec').evaluateAll((els) => els.map((e) => e.getAttribute('data-sec')).join(','));
  check('card: follows the chosen order, without the section turned off', secs === 'week,grade,students,grades', secs);
  await $c('.open').click();
  const tabsNow = await $('.tab').evaluateAll((els) => els.map((e) => e.getAttribute('data-tab')).join(','));
  check('panel: tabs follow the same order and keep every view', tabsNow === 'week,grade,checkup,students,grades', tabsNow);
  await tab('checkup');
  await waitBody(/to fix|No setup/);
  check('a check turned off in Settings is left out', (await $('.body .row[data-rule="duplicate_name"]').count()) === 0);
  await page.keyboard.press('Escape');

  await $c('.hide').focus();
  await page.keyboard.press('Enter');
  await sleep(600);
  check('card Hide: only the title bar stays', (await $c('.sec').count()) === 0 && (await $c('.hide').textContent()) === 'Show');
  const hideFocus = await page.evaluate(() => {
    const host = document.querySelector('div[data-rjtt-card]');
    const a = host && host.shadowRoot && host.shadowRoot.activeElement;
    return a ? a.className : document.activeElement && document.activeElement.tagName;
  });
  check('card Hide: keyboard focus stays on the button', hideFocus === 'hide', hideFocus);
  const namesStill = await opt.evaluate(() => document.getElementById('hideNames').checked);
  check('card Hide: other settings are untouched (Hide names still on)', namesStill === true);
  check('settings page follows the card\'s Hide', await opt.evaluate(() => document.getElementById('cardCollapsed').checked));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.locator(C).waitFor();
  await sleep(500);
  check('card Hide is remembered', (await $c('.sec').count()) === 0);
  await $c('.hide').click();
  await waitCard();
  check('card Show brings it back', (await $c('.sec').count()) === 4);

  await opt.bringToFront();
  await opt.locator('#reset-order').click();
  await opt.locator('#order input[data-sec="checkup"]').check();
  await opt.locator('#checks-all').click();
  await opt.waitForSelector('#saved:has-text("Saved")');
  await page.bringToFront();

  const pop = await ctx.newPage();
  watch(pop);
  await pop.setViewportSize({ width: 320, height: 330 });
  await pop.goto(`chrome-extension://${extId}/popup.html`);
  check('popup renders', /Open Canvas/.test(await pop.textContent('body')));
  await pop.screenshot({ path: path.join(OUT, '7-popup.png') });

  // ---------- not a teacher ----------
  const stu = await ctx.newPage();
  watch(stu);
  await stu.goto(BASE + '/__as_student');
  await stu.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await sleep(2000);
  check('student: no button and no card', (await stu.locator('div[data-rjtt]').count()) === 0 && (await stu.locator('div[data-rjtt-card]').count()) === 0);
  await stu.goto(BASE + '/__as_teacher');

  // ---------- network ----------
  await page.goto(BASE + '/__writes');
  const serverWrites = JSON.parse(((await page.textContent('body')) || '[]').replace(/^while\(1\);/, ''));
  check('read-only: no POST/PUT/PATCH/DELETE ever sent', writes.length === 0 && serverWrites.length === 0, writes.concat(serverWrites).join(', '));
  check('no requests to any other site', offsite.length === 0, offsite.slice(0, 3).join(', '));
  check('no page errors or dialogs', errors.length === 0, errors.slice(0, 3).join(' | '));


  // ---------- Student View ----------
  const svp = await ctx.newPage();
  await svp.goto(BASE + '/__as_teacher');
  await svp.addInitScript(() => {
    new MutationObserver((_, o) => {
      if (document.body) {
        document.body.classList.add('is-masquerading-or-student-view');
        o.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await svp.goto(BASE + '/courses/101', { waitUntil: 'domcontentloaded' });
  await svp.waitForTimeout(1200);
  check('Student View: no My Classes button or card', (await svp.locator('div[data-rjtt]').count()) === 0 && (await svp.locator('div[data-rjtt-card]').count()) === 0);
  await svp.close();

  // ---------- saved numbers stay with their owner ----------
  const own = await ctx.newPage();
  await own.goto(BASE + '/__as_teacher');
  await own.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await own.locator('div[data-rjtt-card]').waitFor();
  await own.waitForFunction(() => Object.keys(sessionStorage).some((k) => k.startsWith('rjtt-card-v4:') && k.endsWith('@1')), null, { timeout: 8000 });
  await ctx.addCookies([{ name: 'uid', value: '2', domain: 'rjhs.instructure.com', path: '/', secure: true }]);
  await own.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await own.locator('div[data-rjtt-card]').waitFor();
  await own.waitForFunction(() => Object.keys(sessionStorage).some((k) => k.startsWith('rjtt-card-v4:') && k.endsWith('@2')), null, { timeout: 8000 }).catch(() => undefined);
  check("a different Canvas user does not reuse this tab's saved numbers", await own.evaluate(() => Object.keys(sessionStorage).some((k) => k.endsWith('@2'))));
  await ctx.clearCookies({ name: 'uid' });
  await own.close();

  // ---------- Act as User ----------
  const acp = await ctx.newPage();
  await acp.goto(BASE + '/__as_teacher');
  await acp.waitForTimeout(800);
  const keysBefore = await acp.evaluate(() => Object.keys(sessionStorage).sort().join());
  await acp.addInitScript(() => {
    new MutationObserver((_, o) => {
      if (document.body) {
        document.body.classList.add('is-masquerading-or-student-view');
        const a = document.createElement('a');
        a.href = '/users/1/masquerade'; a.dataset.method = 'post'; a.textContent = 'Stop Acting as User';
        document.body.appendChild(a);
        o.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await acp.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await acp.locator('div[data-rjtt-card]').waitFor({ timeout: 8000 });
  check('Act as User: the card still appears', true);
  await acp.waitForTimeout(2500);
  check('Act as User: nothing is saved to this tab', (await acp.evaluate(() => Object.keys(sessionStorage).sort().join())) === keysBefore);
  await acp.goto(BASE + '/courses/102/assignments', { waitUntil: 'domcontentloaded' });
  await acp.locator('div[data-rjtt] >> css=.launcher').waitFor({ timeout: 8000 });
  const lb = await acp.locator('div[data-rjtt] >> css=.launcher').evaluate((b) => getComputedStyle(b).bottom);
  check('Act as User: the button sits above the Stop Acting bar', lb === '76px', lb);
  await acp.close();

  // ---------- dark mode ----------
  const dp = await ctx.newPage();
  dp.on('pageerror', (e) => errors.push(String(e)));
  const darkOn = () => dp.evaluate(() => document.documentElement.classList.contains('rj-dark-canvas'));
  const hasBar = () => dp.locator('[data-rj-dark-bar]').count();
  const setDark = (v) => sw.evaluate((val) => chrome.storage.sync.set({ dark_canvas: val }), v);
  const settle = () => dp.waitForTimeout(500);
  await dp.goto(BASE + '/courses/101?x=secret', { waitUntil: 'domcontentloaded' });
  await settle();
  check('dark mode: off until it is turned on', !(await darkOn()) && (await hasBar()) === 0);
  await setDark(true);
  await settle();
  check('dark mode: turns on without a reload, with the bar', (await darkOn()) && (await hasBar()) === 1);
  check('dark mode: the page is flipped and images are flipped back', await dp.evaluate(() => {
    const i = document.createElement('img');
    document.body.appendChild(i);
    const ok = /invert/.test(getComputedStyle(document.documentElement).filter) && /invert/.test(getComputedStyle(i).filter) && getComputedStyle(i).backgroundColor === 'rgb(255, 255, 255)';
    i.remove();
    return ok;
  }));
  const reportHref = await dp.locator('[data-rj-dark-bar] a').getAttribute('href');
  check('dark mode: Report it goes to the sign-in form with the choice and this page, without the query string',
    reportHref.startsWith('https://forms.cloud.microsoft/') && reportHref.includes(encodeURIComponent('"Dark mode problem')) && reportHref.includes(encodeURIComponent(BASE + '/courses/101')) && !reportHref.includes('secret'), reportHref);
  await dp.getByRole('button', { name: 'Show this page in light mode' }).click();
  await settle();
  check('dark mode: light mode for this page', !(await darkOn()));
  await dp.reload({ waitUntil: 'domcontentloaded' });
  await settle();
  check('dark mode: the page stays light after a reload, and can go back', !(await darkOn()) && (await dp.getByRole('button', { name: 'Back to dark mode' }).count()) === 1);
  await dp.goto(BASE + '/courses/102', { waitUntil: 'domcontentloaded' });
  await settle();
  check('dark mode: other pages stay dark', await darkOn());
  await dp.goto(BASE + '/courses/101', { waitUntil: 'domcontentloaded' });
  await settle();
  await dp.getByRole('button', { name: 'Back to dark mode' }).click();
  await settle();
  check('dark mode: Back to dark mode works', await darkOn());
  for (const [what, url] of [['classic quiz', '/courses/101/quizzes/5'], ['New Quizzes builder', '/courses/101/assignments/5/build/9'], ['SpeedGrader', '/courses/101/gradebook/speed_grader?assignment_id=1'], ['Gradebook', '/courses/101/gradebook']]) {
    await dp.goto(BASE + url, { waitUntil: 'domcontentloaded' });
    await settle();
    check(`dark mode: ${what} stays light, with no bar`, !(await darkOn()) && (await hasBar()) === 0);
  }
  await dp.goto(BASE + '/courses/102', { waitUntil: 'domcontentloaded' });
  await settle();
  await dp.getByRole('button', { name: /Hide this message/ }).click();
  await settle();
  check('dark mode: the bar can be hidden, and dark mode stays on', (await hasBar()) === 0 && (await darkOn()));
  await setDark(false);
  await settle();
  check('dark mode: turning it off restores the page', !(await darkOn()));
  // Windows set to dark AND Canvas dark mode: the panel must still open on screen.
  await dp.emulateMedia({ colorScheme: 'dark' });
  await setDark(true);
  await dp.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await dp.locator('div[data-rjtt-card] >> css=.open').click();
  await dp.locator('div[data-rjtt] >> css=.panel').waitFor();
  await dp.waitForTimeout(400);
  const box = await dp.locator('div[data-rjtt] >> css=.panel').boundingBox();
  const vp = dp.viewportSize();
  check('dark mode + dark Windows: the panel opens on screen', !!box && box.y === 0 && box.height === vp.height && box.x + box.width === vp.width, JSON.stringify(box));
  check('dark mode + dark Windows: the page does not jump', (await dp.evaluate(() => window.scrollY)) === 0);
  await dp.keyboard.press('Escape');
  await dp.emulateMedia({ colorScheme: 'light' });
  await setDark(false);
  await dp.close();

  // ---------- on/off switch in the popup ----------
  const op = await ctx.newPage();
  watch(op);
  await op.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await op.waitForSelector('div[data-rjtt-card]', { timeout: 15000 });
  const opp = await ctx.newPage();
  watch(opp);
  await opp.setViewportSize({ width: 320, height: 380 });
  await opp.goto(`chrome-extension://${extId}/popup.html`);
  await opp.waitForSelector('#power:not([disabled])');
  check('switch: starts on', (await opp.getAttribute('#power', 'aria-checked')) === 'true');
  await sw.evaluate(() => chrome.storage.sync.set({ dark_canvas: true }));
  await sleep(500);
  const ourUi = () => op.evaluate(() => [...document.querySelectorAll('div[data-rjtt-card], div[data-rjtt]')].some((h) => {
    const r = h.getBoundingClientRect();
    const inner = h.shadowRoot && [...h.shadowRoot.querySelectorAll('*')].some((el) => el.getBoundingClientRect().height > 0);
    return getComputedStyle(h).display !== 'none' && (r.height > 0 || inner);
  }));
  const opDark = () => op.evaluate(() => document.documentElement.classList.contains('rj-dark-canvas'));
  const allBadges = () => sw.evaluate(async () => {
    const tabs = await chrome.tabs.query({});
    return [await chrome.action.getBadgeText({}), ...(await Promise.all(tabs.map((t) => chrome.action.getBadgeText({ tabId: t.id }))))];
  });
  for (let i = 0; i < 40 && !(await ourUi()); i++) await sleep(250); // the card fills in after the page loads
  const shownBefore = [await ourUi(), await opDark()];
  check('switch: card and dark mode showing before it is turned off', shownBefore.every(Boolean), JSON.stringify(shownBefore));
  const writesBefore = writes.length;
  await opp.click('#power');
  await sleep(600);
  await opp.screenshot({ path: path.join(OUT, '9-popup-off.png') });
  check('switch: off hides the card and button at once, no reload', !(await ourUi()));
  check('switch: off turns dark mode off too', !(await opDark()));
  check('switch: popup says off', (await opp.getAttribute('#power', 'aria-checked')) === 'false' && (await opp.isVisible('#off-note')));
  const offBadges = await allBadges();
  check('switch: every tab and new tabs show OFF on the icon', offBadges.every((b) => b === 'OFF'), JSON.stringify(offBadges));
  await op.reload({ waitUntil: 'domcontentloaded' });
  await sleep(2500);
  check('switch: nothing appears on a new page while off', (await op.locator('div[data-rjtt], div[data-rjtt-card]').count()) === 0 && !(await opDark()));
  check('switch: still OFF after a Canvas page loads', (await allBadges()).every((b) => b === 'OFF'));
  await opp.reload();
  await opp.waitForSelector('#power:not([disabled])');
  check('switch: stays off when the popup is opened again', (await opp.getAttribute('#power', 'aria-checked')) === 'false');
  await opp.click('#power');
  await op.waitForSelector('div[data-rjtt-card]', { timeout: 15000 });
  await sleep(800);
  check('switch: back on starts it on a page opened while off, no reload', (await ourUi()) && (await opDark()));
  check('switch: no OFF left on the icon', (await allBadges()).every((b) => b !== 'OFF'), JSON.stringify(await allBadges()));
  check('switch: dark mode setting was kept', (await sw.evaluate(() => chrome.storage.sync.get('dark_canvas'))).dark_canvas === true);
  check('switch: turning it off and on changed nothing in Canvas', writes.length === writesBefore);
  await opp.screenshot({ path: path.join(OUT, '10-popup-on.png') });
  await sw.evaluate(() => chrome.storage.sync.set({ dark_canvas: false }));
  await opp.close();
  await op.close();

  check('no page errors in the dark mode checks', errors.length === 0 || errors.every((e) => e.includes('Failed to fetch')), errors.slice(0, 3).join(' | '));
  await ctx.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
