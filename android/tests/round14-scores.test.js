// VertexTV round 14 (v0.4.33): Scores load-failure fix (Android port).
// Run: node --test tests/round14-scores.test.js
//
// 2026-12-23 evidence: Sofascore answered HTTP 403
// {"error":{"code":403,"reason":"challenge"}} (VM re-probe; the
// user's PC Scores page was empty the same way), ESPN's curated
// leagues had ~0 events that day, cached Sofascore was never
// asked, and the error card painted over a duplicate
// "No live scores right now" quiet-empty. Livescore's public
// date endpoint answered 200 (28 stages / 71 events).
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const anifam = read('src/anifam-final.js');
const main = read('src-tauri/src/lib.rs'); // Android: handler in lib.rs
const sofa = read('src-tauri/src/sofascore.rs');
const live = read('src-tauri/src/livescore.rs');
const espn = read('src-tauri/src/espn.rs');

test('Rust: Livescore module + commands registered, probed endpoint', () => {
  assert.match(main, /mod livescore;/);
  assert.match(main, /livescore::get_livescore_scores,/);
  assert.match(main, /livescore::get_livescore_scores_cached,/);
  assert.match(live,
    /prod-public-api\.livescore\.com\/v1\/api\/app\/date\/soccer\/\{date\}\/6\?countryCode=BD&locale=en/);
  // Crest host verified 200; relative Img only, initials fallback.
  assert.match(live, /lsm-static-prod\.livescore\.com\/medium\//);
  assert.match(live, /img\.contains\(":\/\/"\)/);
  // Same normalized shape + per-date last-good + mem/single-flight.
  assert.match(live, /"livescoreId"/);
  assert.match(live, /livescore_scores_\{date\}\.json/);
  assert.match(live, /fn flight_lock/);
  assert.match(live, /allow_cache/);
  // Eps mapping incl. postponed / after-penalties / HT / minute.
  for (const eps of ['"NS"', '"FT"', '"HT"', '"AP"', '"AET"']) {
    assert.ok(live.includes(eps), eps);
  }
  assert.match(live, /starts_with\("postp"\)/);
  // Esd is expressed at UTC+6 (the /6 path segment).
  assert.match(live, /\+06:00/);
});

test('Rust: Sofascore challenge breaker + two-request fetch (no category burst)', () => {
  assert.match(sofa, /CHALLENGE_COOLDOWN: Duration = Duration::from_secs\(5 \* 60\)/);
  assert.match(sofa, /fn breaker_blocked/);
  assert.match(sofa, /fn is_challenge\(status: u16, body: &str\)/);
  // Gate inside get_json: no network while cooling down.
  const getJson = sofa.slice(sofa.indexOf('async fn get_json'),
    sofa.indexOf('/// Memory cache:'));
  assert.match(getJson, /breaker_open\(\)/);
  assert.match(getJson, /cooling down, retry in/);
  assert.match(getJson, /breaker_trip\(\)/);
  assert.match(getJson, /Accept-Language/);
  // Two-request fetch: whole-sport scheduled-events (30-min
  // memory cache) + live; per-category burst only as a
  // non-challenge fallback at 2-wide. 29 category calls per
  // 45 s poll (~2,400/hr) is what tripped the 403 challenge.
  const fetch = sofa.slice(sofa.indexOf('async fn fetch_sofascore_scores'),
    sofa.indexOf('/// Detail memory cache'));
  assert.match(fetch, /sport\/football\/scheduled-events\//);
  assert.match(sofa, /SCHED_TTL: Duration = Duration::from_secs\(30 \* 60\)/);
  assert.match(fetch, /is_challenge_error\(&e\)/);
  assert.match(fetch, /Semaphore::new\(2\)/);
  assert.doesNotMatch(fetch, /Semaphore::new\([48]\)/);
  assert.ok(fetch.indexOf('sport/football/scheduled-events')
      < fetch.indexOf('Semaphore::new(2)'),
    'whole-sport call runs before any category fallback');
  // 2026-12-23 phone verdict: fake same-origin headers + no UA
  // got challenged; Rust fallback now sends a real Android UA
  // and no contradictory headers (WebView fetch is primary).
  assert.match(getJson, /"User-Agent"/);
  assert.doesNotMatch(getJson, /Sec-Fetch-Site/);
});

test('ESPN: verified extra slugs added (gre/rsa/sco.2/ksa)', () => {
  for (const slug of ['gre.1', 'rsa.1', 'sco.2', 'ksa.1']) {
    assert.ok(espn.includes(`"${slug}"`), slug);
  }
});

test('frontend: single error state, no duplicate quiet-empty', () => {
  assert.match(app, /scoresLoadFailed: false/);
  assert.match(app,
    /state\.scoresLoadFailed = offset === 0 && !state\.scoresData\.length;/);
  const render = app.slice(app.indexOf('function renderScores()'),
    app.indexOf('// --- match page'));
  assert.match(render,
    /if \(!total && state\.scoresLoadFailed && !data\.length/);
  assert.match(render, /never paint the quiet-empty/);
  // The quiet-empty itself still exists for honest empty states.
  assert.match(render, /No scores right now\./);
});

test('frontend: auto-retry backoff persists across repaints', () => {
  assert.match(anifam, /RETRY_STEPS = \[10, 30, 60, 120\]/);
  assert.match(anifam, /retryStepByHost = new WeakMap\(\)/);
  assert.match(anifam, /retryStepByHost\.set\(opts\.host, step\)/);
  // Manual retry resets the step (the user's own click).
  assert.match(anifam, /step = 0;\s*\n\s*if \(opts\.host\) retryStepByHost\.set\(opts\.host, 0\);/);
});

test('frontend: Livescore rows get the honest detail note', () => {
  assert.match(app, /Livescore row — no lineups or ratings/);
  assert.match(app, /mockLivescoreFail/);
  assert.match(app, /livescoreId: id/);
});

