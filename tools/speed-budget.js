/*
  RJ Tasks for Teachers speed budget (1.6.1). Jason, Dec 6, 2026: "I don't
  want to get to a point where it takes so long to load RJ Tasks and it
  breaks Edge."

  node tools/speed-budget.js build

  Fails if a built file grows past its limit. content.js and dark.js load on
  every Canvas page a teacher opens, so they have the tightest limits.
  Raising a limit should be a decision, not an accident: say why in the
  commit.
*/
const fs = require('fs');
const path = require('path');

const dir = path.resolve(process.argv[2] || 'build');

// KB. Measured Dec 6, 2026 (1.6.1): content 454, dark 10, background 2,
// options 268, popup 238, page.css 7. 1.7.0: content 480.
// 1.8.0 (Links students can't open): content 538 = about 20 KB for the check
// and 38 KB for its es/fr/zh/la draft text (i18n/contentOnly.ts, which only
// content.js loads). Jason chose to raise the limit 500 -> 560 (Dec 7, 2026).
const LIMITS = {
  'content.js': 560, // every Canvas page
  'dark.js': 24, // every Canvas page, before it paints
  'background.js': 16,
  'options.js': 300,
  'popup.js': 270,
  'page.css': 16,
};

const problems = [];
for (const [file, limit] of Object.entries(LIMITS)) {
  const p = path.join(dir, file);
  if (!fs.existsSync(p)) {
    problems.push(`${file} is missing from the build`);
    continue;
  }
  const kb = Math.round(fs.statSync(p).size / 1024);
  const ok = kb <= limit;
  console.log(`${ok ? 'ok  ' : 'OVER'} ${file}: ${kb} KB (limit ${limit} KB)`);
  if (!ok) problems.push(`${file} is ${kb} KB, over its ${limit} KB limit`);
}
if (problems.length) {
  console.error('\nSpeed budget failed:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('\nSpeed budget passed.');
