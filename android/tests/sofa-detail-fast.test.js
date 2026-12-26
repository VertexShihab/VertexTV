// VertexTV: Scores detail speed (Shihab 2026-12-26: match/
// team/player pages slow vs Sofascore app instant). Core
// payload paints after one parallel wave, full payload
// merges behind it; detail GETs use a 25 ms priority pace
// lane instead of queueing behind the bulk Scores burst;
// pointerdown prefetches; reopen paints from memory cache.
// Run: node --test tests/sofa-detail-fast.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const sofa = read('src-tauri/src/sofascore.rs');

test('Rust: detail priority pace lane, bulk pace unchanged', () => {
  assert.match(sofa, /const PACE: Duration = Duration::from_millis\(120\);/);
  assert.match(sofa, /const PACE_PRIO: Duration = Duration::from_millis\(25\);/);
  assert.match(sofa, /async fn get_json_prio\(/);
  // Breaker still guards both lanes (checked in get_json_lane).
  assert.match(sofa, /async fn get_json_lane\([\s\S]*?breaker_open\(\)/);
});

test('Rust: fast core skips the sequential extra waves', () => {
  for (const cmd of ['get_sofascore_match_detail',
    'get_sofascore_team', 'get_sofascore_player']) {
    assert.match(sofa, new RegExp(
      'pub async fn ' + cmd + '\\([\\s\\S]*?fast: Option<bool>'));
  }
  // Partial payloads are flagged and never poison the caches.
  assert.equal((sofa.match(/out\["partial"\] = json!\(true\);/g) || []).length, 2);
  assert.match(sofa, /detail\["partial"\] = json!\(true\);/);
  assert.match(sofa, /if fast \{ None \} else \{ primary_id \}/);
});

test('Rust: last pages 0+1 parallel, next stays sequential', () => {
  assert.match(sofa, /let last0_url = format!\("\{base\}\/events\/last\/0"\);/);
  assert.match(sofa, /tokio::join!\(\s*get_json_prio\(client, &last0_url\),\s*get_json_prio\(client, &last1_url\)/);
});

test('JS: core paints first, full merges keeping tab/scroll', () => {
  assert.match(app, /function openScoreSubFast\(opts\)/);
  assert.match(app, /invoke\(cmd, \{ id, fast: true \}\)/);
  assert.match(app, /function paintScoreSub\(keep\)/);
  assert.match(app, /keepTab !== 'details'/);
  // Partial tabs say Loading, never a false "not available".
  assert.match(app, /res && res\.partial \? partialNote/);
});

test('JS: memory cache instant reopen + pointerdown prefetch', () => {
  assert.match(app, /const scoreTeamCache = new Map\(\)/);
  assert.match(app, /const scorePlayerCache = new Map\(\)/);
  assert.match(app, /SCORE_SUB_FRESH_MS = 120000/);
  assert.match(app, /function prefetchScoreDetail\(it\)/);
  assert.match(app, /function prefetchScoreTeam\(id\)/);
  assert.match(app, /function prefetchScorePlayer\(id\)/);
  assert.match(app, /addEventListener\('pointerdown', \(\) => prefetchScoreDetail\(it\)\)/);
  // Cold match open paints core (fast) before full/H2H.
  assert.match(app, /invoke\('get_sofascore_match_detail', \{ id, fast: true \}\)/);
});
