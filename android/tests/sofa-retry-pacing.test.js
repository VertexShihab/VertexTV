// Sofascore blocked refresh + permanent 403 prevention
// (Shihab 2026-12-23 ~23:59): Retry now button clears the
// breaker once; request volume paced/coalesced/cached so the
// block does not recur.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const app = fs.readFileSync('src/app.js', 'utf8');
const html = fs.readFileSync('src/index.html', 'utf8');
const rust = fs.readFileSync('src-tauri/src/sofascore.rs', 'utf8');
const lib = fs.readFileSync('src-tauri/src/lib.rs', 'utf8');

test('Retry now button exists, shown only when blocked', () => {
  assert.match(html, /id="scoreRetryNow"[^>]*>Retry now</);
  assert.match(app, /challenge\|cooling down/);
  assert.match(app, /scoreRetryNow\.addEventListener\('click', retrySofascoreNow\)/);
});
test('retry clears breaker, keeps caches, guarded 120s', () => {
  assert.match(app, /invoke\('reset_sofascore_breaker'/);
  assert.match(app, /sofaCooldownUntil = 0/);
  assert.match(app, /120000 - \(Date\.now\(\) - sofaRetryLastAt\)/);
  assert.match(rust, /pub fn reset_sofascore_breaker/);
  assert.match(rust, /manual_reset_allowed/);
  assert.match(lib, /reset_sofascore_breaker/);
});
test('all Sofascore GETs paced + coalesced by URL cache', () => {
  assert.match(rust, /const PACE: Duration = Duration::from_millis\(120\)/);
  assert.match(rust, /pace_lane\(priority\)\.await/);
  assert.match(rust, /url_cache_get\(url\)/);
  assert.match(rust, /url_cache_put\(url, &value\)/);
  assert.match(rust, /scheduled-events[\s\S]{0,500}6 \* 60 \* 60/);
});
test('volume cuts: no date prefetch, 180s poll, search 3+ chars', () => {
  assert.doesNotMatch(app, /^\s*prefetchScoreDates\(offset\);/m);
  assert.match(app, /scoresLoadedAt >= 180000/);
  assert.match(app, /if \(q\.length < 3\) return;/);
});

test('403 drastic cuts 2026-12-24', () => {
  assert.match(rust, /SCHED_CATEGORY_IDS/);
  assert.match(rust, /sched_disk_read/);
  assert.match(rust, /sofascore_breaker\.txt/);
  assert.match(rust, /CHALLENGE_COOLDOWN: Duration = Duration::from_secs\(15 \* 60\)/);
  assert.doesNotMatch(rust, /sport\/football\/scheduled-events\/\{dashed\}"/);
  assert.match(app, /Stagger cricket 3 s/);
});
