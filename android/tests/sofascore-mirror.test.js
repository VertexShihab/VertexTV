// VertexTV: Sofascore mirror host (2026-12-26, Shihab order,
// PC v0.4.48 moto). api.sofascore.com frequently 403s; the
// official app's mirror api.sofascore1.com answers the same
// /api/v1 paths 200 (probed live 2026-12-26: live, category
// scheduled, search, team/player, event detail, standings,
// top-players, cricket categories; browser UA too, CORS *).
// No website load: hidden www.sofascore.com session removed.
// Pace/cache/breaker/fallback unchanged.
// Run: node --test tests/sofascore-mirror.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const sofa = read('src-tauri/src/sofascore.rs');
const lib = read('src-tauri/src/lib.rs');
const ktDir = 'src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/';
const main = read(ktDir + 'MainActivity.kt');
const notify = read(ktDir + 'ScoreNotify.kt');

test('Rust: mirror base const, every API path through it', () => {
  assert.match(sofa,
    /const SOFASCORE_API_BASE: &str = "https:\/\/api\.sofascore1\.com";/);
  // No hardcoded old-host API URL left (comments may name it).
  assert.doesNotMatch(sofa, /"https:\/\/api\.sofascore\.com/);
  assert.doesNotMatch(sofa, /https:\/\/www\.sofascore\.com/);
  for (const frag of ['/sport/football/events/live',
    '/category/{category_id}/scheduled-events/{dashed}',
    '/event/{id}/incidents', '/event/{id}/statistics',
    '/event/{id}/lineups', '/event/{id}/h2h',
    '/search/all?q={encoded}&page=0',
    '/unique-tournament/{ut}', '/team/{id}', '/player/{id}',
    '/unique-tournament/{ut}/season/{season_id}/standings/total',
    '/unique-tournament/{ut}/season/{season_id}/top-players/overall',
    '/category/{id}/unique-tournaments',
    '/sport/cricket/categories',
    '/category/{cid}/scheduled-events/{dashed}']) {
    assert.ok(sofa.includes('{SOFASCORE_API_BASE}/api/v1' + frag),
      'mirror path missing: ' + frag);
  }
  // Image host unchanged, PC same.
  assert.match(sofa, /https:\/\/img\.sofascore\.com\/api\/v1\/team/);
  // Plain app UA, never a browser, no fake same-origin headers.
  assert.match(sofa, /"User-Agent", "VertexTV Android"/);
  assert.doesNotMatch(sofa, /Chrome\/131/);
  assert.doesNotMatch(sofa, /Sec-Fetch-Site", "same-origin/);
});

test('Rust: pace/cache/breaker/fallback kept', () => {
  assert.match(sofa, /pace_lane\(priority\)\.await/); // bulk 120ms + detail 25ms lane
  assert.match(sofa, /url_cache_get\(url\)/);
  assert.match(sofa, /breaker_trip\(\)/);
  assert.match(sofa, /breaker_open\(\)/);
  assert.match(sofa, /fn finish_scores\(/);
  for (const fn of ['ingest_sofascore_scores', 'ingest_sofascore_detail',
    'ingest_sofascore_search', 'ingest_sofascore_team',
    'ingest_sofascore_player', 'ingest_sofascore_table']) {
    assert.match(lib, new RegExp('sofascore::' + fn + ','));
  }
});

test('JS: mirror direct fetch only, no web session', () => {
  assert.match(app,
    /SOFA_API = 'https:\/\/api\.sofascore1\.com\/api\/v1'/);
  assert.doesNotMatch(app, /https:\/\/api\.sofascore\.com/);
  assert.doesNotMatch(app, /loadUrl|sofaBridge|__vertexSofaResult/);
  assert.doesNotMatch(app, /VertexNative\.sofaFetch/);
  assert.match(app, /await fetch\(SOFA_API \+ path/);
  assert.match(app, /credentials: 'omit'/);
  // Budget + cooldown kept: 10-min scheduled cache, 5-min cooldown.
  assert.match(app, /10 \* 60000/);
  assert.match(app, /sofaCooldownUntil = Date\.now\(\) \+ 5 \* 60000/);
  // Rust stays primary; sofaWebview kept unused.
  assert.match(app, /false && SOFA_WEBVIEW_CMDS\.has\(cmd\)/);
  // Notification-tap lookup still uses sofaFetch.
  assert.match(app, /sofaFetch\('\/event\/' \+ encodeURIComponent\(id\)\)/);
});

test('Kotlin: notify on mirror, hidden session gone', () => {
  assert.equal((notify.match(/https:\/\/api\.sofascore1\.com\/api\/v1\//g)
    || []).length, 3);
  assert.doesNotMatch(notify, /https:\/\/api\.sofascore\.com/);
  assert.doesNotMatch(main, /SofaSession|sofaFetch/);
  assert.equal(fs.existsSync(path.join(__dirname, '..',
    ktDir + 'SofaSession.kt')), false);
});
