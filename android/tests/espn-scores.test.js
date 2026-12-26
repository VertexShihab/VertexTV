// VertexTV — ESPN Scores (Android parity port, 2026-12-10).
// Run: node --test tests/espn-scores.test.js
// Source-level assertions (same style as other guard tests):
// the fallback chain and date strip are wiring inside app.js,
// exercised end-to-end only in the real shell / mock harness.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const html = read('src/index.html');
const css = read('src/styles.css');
const main = read('src-tauri/src/lib.rs'); // Android: handler in lib.rs
const espn = read('src-tauri/src/espn.rs');
const fotmob = read('src-tauri/src/fotmob.rs');

test('Rust: ESPN + dormant FotMob commands registered', () => {
  assert.match(main, /mod espn;/);
  assert.match(main, /mod fotmob;/);
  assert.match(main, /espn::get_espn_scores,/);
  assert.match(main, /espn::get_espn_scores_cached,/);
  assert.match(main, /fotmob::get_fotmob_scores,/);
  // Open ESPN scoreboard endpoint, 39 curated leagues.
  assert.match(espn, /site\.api\.espn\.com\/apis\/site\/v2\/sports\/soccer\/\{slug\}\/scoreboard\?dates=\{date\}/);
  const leagues = espn.match(/^ {4}\(\s*"[a-z0-9_.]+"/gm) || [];
  assert.equal(leagues.length, 39);
  assert.match(espn, /"uefa\.champions", "Champions League"/);
  assert.match(espn, /"eng\.1", "Premier League"/);
  assert.match(espn, /"arg\.1", "Liga Profesional", "Argentina"/);
  // Live minute + logo normalization.
  assert.match(espn, /displayClock/);
  assert.match(espn, /"logo": field\("logo"\)/);
  assert.match(espn, /"shortName": field\("abbreviation"\)/);
  // FotMob stays dormant: 401 documented, no token forging, and
  // the frontend never calls it.
  assert.match(fotmob, /HTTP 401/);
  assert.doesNotMatch(app, /get_fotmob_scores/);
});

test('fallback order: today fresh Sofa/Livescore/ESPN, then caches', () => {
  const sc = app.slice(app.indexOf('async function loadScores'),
    app.indexOf('// Poll live scores'));
  const steps = [
    "['get_sofascore_scores',\n        { date: scoresDateKey(0), allowCache: false }, 'sofascore']",
    "['get_livescore_scores',\n        { date: scoresDateKey(0), allowCache: false }, 'livescore']",
    "['get_espn_scores',\n        { date: scoresDateKey(0), allowCache: false }, 'espn']",
    "['get_sofascore_scores_cached',",
    "['get_livescore_scores_cached',",
    "['get_espn_scores_cached',",
    "['get_sofascore_scores',\n        { date: scoresDateKey(offset), allowCache: true }, 'sofascore']",
    "['get_livescore_scores',\n        { date: scoresDateKey(offset), allowCache: true }, 'livescore']",
    "['get_espn_scores',\n        { date: scoresDateKey(offset), allowCache: true }, 'espn']",
  ].map((step) => sc.indexOf(step));
  assert.ok(steps.every((i) => i >= 0), 'all chain steps present: ' + steps);
  assert.deepEqual([...steps].sort((a, b) => a - b), steps,
    'today Sofascore -> Livescore -> ESPN -> cached Sofa/Livescore/ESPN; '
    + 'other dates Sofascore -> Livescore -> ESPN (cache allowed)');
  // No removed-source scores fallback anywhere.
  assert.doesNotMatch(app, /get_scores|vertexSport/);
  // Empty today refresh never blanks; empty other date replaces.
  assert.match(sc, /if \(data\.length \|\| !state\.scoresData \|\| offset !== 0\)/);
  // Source labels follow the rows shown, caches named honestly.
  assert.match(app, /sofascore: 'Sofascore', livescore: 'Livescore', espn: 'ESPN'/);
  assert.match(app, /'sofascore-cache': 'cached Sofascore'/);
  assert.match(app, /'livescore-cache': 'cached Livescore'/);
  assert.match(app, /'espn-cache': 'cached ESPN'/);
});

test('date strip -3..+7, filter chips, source-independent', () => {
  assert.match(app, /for \(let offset = -3; offset <= 7; offset\+\+\)/);
  assert.match(html, /id="scoreDateStrip"/);
  for (const f of ['live', 'all', 'football', 'favourites']) {
    assert.ok(html.includes(`data-score-filter="${f}"`), f);
  }
  assert.match(app, /scoreFilter: 'live'/);
  assert.ok(!html.includes('data-score-filter="cricket"'), 'no cricket chip');
  // No source guard on Scores.
  const sc = app.slice(app.indexOf('async function loadScores'),
    app.indexOf('// --- IPTV (v0.3.3)'));
  assert.doesNotMatch(sc, /src !== state\.source/);
  assert.doesNotMatch(app, /state\.tab === 'highlights' \|\| state\.tab === 'scores'\) \? 'home'/);
  // Watch joins the ACTIVE source's live pool and resolves against it.
  assert.match(app, /invoke\('get_live_events', \{ force: !!force, source: src \}\)/);
  assert.match(app, /playEventFastest\(ev, state\.source\)/);
  // 45 s poll while visible.
  assert.match(app, /state\.tab !== 'scores' \|\| document\.hidden/);
  assert.match(app, /Date\.now\(\) - state\.scoresLoadedAt >= 45000\) loadScores\(true\);/);
});

test('render: league groups, fixed badge/crest colour, minute, logo fallback', () => {
  assert.match(app, /FIXED_FALLBACK_BG/);
  assert.doesNotMatch(app, /crestHue/);
  assert.match(app, /scoreClassify/);
  assert.match(app, /'LIVE' \+ \(clock \? ' · ' \+ clock : ''\)/);
  assert.match(app, /onerror="this\.remove\(\)"/);
  assert.match(css, /\.score-date\.on \{ background: var\(--brand\)/);
  assert.match(css, /\.score-chip\.live\.on \{ background: var\(--live\)/);
  // Light-theme text on theme tokens, never hard-coded pale.
  assert.match(css, /\.score-league-name \{[^}]*color: var\(--text\)/);
  assert.match(css, /\.score-teams \.team-name \{[^}]*color: var\(--text\)/);
  assert.match(css, /:root\[data-theme="light"\] \.score-status\.ht/);
});

test('mock harness: Sofascore + ESPN fixtures + fallback switches', () => {
  assert.match(app, /case 'get_sofascore_scores': \{/);
  assert.match(app, /case 'get_sofascore_match_detail': \{/);
  assert.match(app, /sofascoreId: id/);
  assert.match(app, /mockSofascoreFail/);
  assert.match(app, /case 'get_sofascore_scores_cached': \{/);
  assert.match(app, /case 'get_livescore_scores': \{/);
  assert.match(app, /case 'get_livescore_scores_cached': \{/);
  assert.match(app, /mockLivescoreFail/);
  assert.match(app, /case 'get_espn_scores': \{/);
  assert.match(app, /case 'get_espn_scores_cached': \{/);
  assert.match(app, /mockEspnFail/);
  assert.match(app, /Cached United/);
});
