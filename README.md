# RJ Tasks for Teachers

A Microsoft Edge extension for Regis Jesuit teachers that answers one question inside Canvas: **what needs my attention across my classes?**

It's the teacher companion to [RJ Tasks for Students](https://rjedtech.github.io/rj-tasks-site/). It is **read-only**: it never creates, changes or deletes anything in Canvas. It works only on `rjhs.instructure.com`, and student information never leaves the teacher's browser.

Homepage, install steps and privacy policy: <https://rjedtech.github.io/rj-tasks-for-teachers/>

## What teachers see

A **My Classes** card sits in Canvas's own right sidebar: on the Dashboard it covers all your classes, and on a class's home page it covers that class. Each section opens the full panel with four tabs. On other Canvas pages (or when the window is too narrow for Canvas's sidebar) a **My Classes** button in the corner opens the same panel.

By default it only reads **this semester's academic classes**: courses in RJ's current *1st Semester* or *2nd Semester* term, which are the classes under Academic Courses. PD courses, RaiderQuest, clubs, templates and sandboxes are left out. Settings has a switch to include every course you teach.

| Tab | What it does |
|---|---|
| **To grade** | Every assignment with submissions waiting, oldest wait first, across all sections. It shows late, resubmitted and quiz answers to review. One click opens SpeedGrader. |
| **Check-up** | The **RJ Baseline** (every assignment in a module, missing policy on, a graded item every week, grading kept current) plus setup slips: no due date or one outside the semester, unpublished work that's due, open/lock dates around the due date, rubric totals that don't match the points, group weights that don't add up or are switched off, 0% groups, 0-point work, work set not to count, points typos, duplicate names, weekend and 12:00 AM due times. Each item links to the fix (and to the PD how-to where there is one) and has **Ignore**. Every check can be turned off in Settings. **Links students can't open** (1.8): see below. |
| **Students** | Students with at least N missing assignments this grading period (N is 3 by default). It counts Canvas's Missing flag plus any 0 entered for online work that was never turned in, since Canvas drops the flag once a grade is typed. Names stay hidden until **Show names** is clicked, and hide again when the panel closes, in case the screen is projected. **Copy list** gives plain text for an email. Email (1.8 work, ships in 1.7.0): an Email button on each student opens a new Outlook message to that student listing their own missing work; By assignment lists everyone missing each assignment with "Email the N" (students in BCC). Addresses come only from Canvas (email, else login); RJ Tasks never sends email. |
| **Red and White days** | Under the card's heading on school days: "Today is a Red Day" (today only; the days alternate). Each day in the Week strip and the Week tab is labeled too. The year's days ship inside the extension (`src/lib/rjDays.ts`), taken from myRJ's RED DAY and WHITE DAY calendars, so nothing is fetched. Exam days, breaks and retreats show no color. Can be turned off in Settings. Refresh the table each summer with `tools/rj-days/`. |
| **Grades due** | Under the card's heading: when this grading period ends (the 3rd and 6th also say they end the semester) and when its grades are due in myRJ (10 a.m. the Wednesday after the next grading period starts). After it ends, it counts down to the due date, in red the last week. From the seniors' last day to graduation it also reminds teachers to report any failing senior. The dates ship inside the extension (`src/lib/rjGrading.ts`), read from myRJ's School Days calendar; nothing is fetched. Can be turned off in Settings. |
| **Class cards** | On the Dashboard in Card View, under each of this semester's class cards: submissions waiting to be graded, students with the Settings number of missing assignments or more, the class average and how many are under 60%, and Due next (with how many have turned it in when it's due in the next 2 days). Clicking a count opens the full view at that tab for that class. Counts only, never names. Can be turned off in Settings. |
| **Card look** | Card size (Canvas's, Large, Extra large), card style (flat, Raised, 3D) and the curated card themes from RJ Tasks for Students, each tested for contrast in light and dark mode. Frame only: never anything a teacher publishes. |
| **Widgets** | A row below the class cards: To grade, Before grades are due, Students to check on, Grading coming in. Each can be turned off. Counts only. |
| **Grades** | A fifth view. Before grades are due: blank grades on past-due work, grades not posted to students, students under 60%. Class snapshot: average and A–F spread (by section when there are several), students not in Canvas for 7+ days, and how many have turned in work due in the next 2 days. Recent results: graded work from the last 14 days (average, median, share under 70%) with the hardest questions from Canvas's classic-quiz statistics and links to the quiz statistics. Optional (1.7, off by default, Settings > Markup on papers): Markup not opened yet, the students who haven't opened the SpeedGrader markup on uploads graded in the last 14 days (Canvas shares this for markup only, not comments, rubrics or grades). Names only after Show names. |
| **Page background** | Soft white, warm paper or cool gray behind Canvas pages (the same tested tints as RJ Tasks for Students). Quizzes, SpeedGrader and the Gradebook stay white. |
| **Look ahead** | 7 days, 2 weeks or a month for Week, Grading coming in and Due next. |
| **Countdown** | Class days left before the next break, as Red and White days. |
| **Week** | **Grading coming in**: a 14-day chart of about how many submissions land on you each day (class size × due dates, leaving out work Canvas grades for you), so you can plan grading time. Below it, what's due from your classes each of the next 7 days, with a ★ on tests and big projects (5% or more of the class grade, the same days students see starred). Canvas doesn't let teachers see other teachers' courses, so this covers your classes only. |

### Links students can't open (1.8)

Teachers can't test their own links, because teacher laptops use a different, looser filter than student laptops. Ed Tech checks student filtering every school morning and publishes the results as a status list: the Canvas page `student-link-status` in the Regis Jesuit Professional Development course. This Check-up rule reads that list and tells each teacher which of their links won't work for students, why, and what to do.

- **What's checked:** outside links in assignment instructions (published; due from today through the look-ahead, or the whole course if chosen in Settings, plus undated ones), in published pages in Modules, and in links added to Modules. Canvas, Canvas Studio, RJ's own site and w3.org are skipped.
- **Not checked in v1:** announcements, discussion posts and replies, quiz questions, and the syllabus. (A graded discussion's or quiz's own instructions are checked, because Canvas stores them with the assignment.)
- **How a link is matched:** a YouTube link by its 11-character video id (playlists and channels are "Not checked yet"); then the longest "urls" prefix (host without `www.` plus path); then the host exactly, then without `www.`. No match is **Not checked yet**, never "fine".
- **What the teacher sees:** one item per link per class: Blocked on school laptops, This link doesn't work for anyone, Some students can't open this, Not checked yet, or Opened by Ed Tech (for 14 days after Ed Tech opens it). Each item shows where the link appears (each place a Canvas link) with its due date, sorted soonest due first. Items also show Ed Tech's reason and fix, an approved alternative or a replacement address (as text to copy, never a link), and two ways to ask Ed Tech to open it, under the request text (class, where it appears, due date, link): **I need this now: Teams Jason** opens a Teams chat to Jason Beyer with the request written out, and **Not urgent: email Ed Tech** opens an email to Ed Tech's request address (checked every school morning). Both only open a draft; the teacher sends it. A request Ed Tech already has shows its state instead. Links that load are counted, not listed.
- **Freshness and errors:** "Status list updated <date>." A list more than 4 days old says results may be out of date. If the page can't be read (not enrolled, page missing, bad markers or JSON), one line says "Link status isn't available right now," linked to the PD course.
- The sidebar card counts these too, but to keep the Dashboard light it doesn't open page bodies, so its count can be lower than the full view's.

The list's format is a contract with Ed Tech. See `src/data/links.ts` and the fixture in `tools/mock-canvas/server.py`.

Settings lets each teacher reorder the four views, choose which appear on the sidebar card, hide the card's summary, and turn individual checks off. The card, panel and settings link to the **Regis Jesuit Professional Development** course in Canvas for questions.

**On/off switch:** at the top of the toolbar popup. Off hides the card, the My Classes button and dark mode right away, with no reload, puts OFF on the toolbar icon, and nothing runs on new pages until it's turned back on. Settings are kept. It's paused, not uninstalled.

The card and button only appear for people who teach or TA a class this semester. The button stays out of SpeedGrader and the Gradebook unless turned on in Settings. The sidebar card never shows student names, only counts.

## Security and privacy design

See [SECURITY.md](SECURITY.md). In short:

- The only browser permission is `storage`.
- Outside addresses (1.8) are shown as text, never as links. Ed Tech's status list is read as text and validated field by field. The content script runs on `https://rjhs.instructure.com/*` only, top frame only.
- **GET only.** `src/lib/canvasApi.ts` is the only code that touches the network. It can send only GET requests, and only to a short list of Canvas API endpoints.
- The panel lives in a **closed shadow root** and is built only from text nodes, so a student name or assignment title can never run as code.
- No third-party runtime code at all, no remote code, no analytics. Nothing about students is written to storage.
- `tools/check-build.js` fails the build if any of this regresses.

## For maintainers

```bash
npm ci --ignore-scripts
npm test                    # unit tests (TZ=America/Denver)
npm run typecheck
npm run build               # -> build/
node tools/check-build.js build
```

End-to-end test in real Chromium against a fake teacher Canvas (made-up names, no real data):

```bash
cd tools/mock-canvas && openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem \
  -days 30 -subj "/CN=rjhs.instructure.com" -addext "subjectAltName=DNS:rjhs.instructure.com"
python3 -I server.py 8444 &
cd ../.. && E2E=1 node tools/build.js && node tools/e2e/run.js build-e2e e2e-shots
```

`GET /__link_status?mode=ok|stale|broken|missing` on the mock switches Ed Tech's status page for the link checks.

The e2e build differs from the shipped build in one way: its shadow root is open, so the test can look inside the panel.

| Path | What |
|---|---|
| `src/lib/canvasApi.ts` | The only network code. GET only, endpoint allowlist. |
| `src/data/checkup.ts` | Check-up rules. Each one is narrow on purpose. |
| `src/data/links.ts`, `src/ui/linksView.ts` | Links students can't open: link extraction, Ed Tech's status list, matching, and the Check-up section. |
| `src/data/grading.ts`, `students.ts`, `week.ts` | The other three tabs, as pure functions. |
| `src/data/dueNext.ts`, `src/ui/dashCards.ts` | Counts and Due next on each Dashboard class card. |
| `src/lib/rjGrading.ts` | Grading periods and grades-due dates (refresh each summer from myRJ). |
| `src/ui/dom.ts` | The only way the extension creates DOM: text only, no event attributes, links to RJ Canvas only. |
| `src/ui/panel.ts`, `views.ts` | Button, panel and tab rendering. |
| `docs/` | The public homepage (GitHub Pages). |

## License

MIT, © Regis Jesuit High School. See [LICENSE](LICENSE). Not affiliated with Instructure.
