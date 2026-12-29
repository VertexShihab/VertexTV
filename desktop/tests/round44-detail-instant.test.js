// Round 44 (v2.0.10 local): Sofascore detail instant —
// cache-first paint (memory + disk), hover/pointerdown
// prefetch, one paced parallel wave in Rust, skeleton partial
// paint. Live probe 2026-12-26 (VM, api.sofascore1.com):
// team core sequential+double-pace 12.3 s vs one paced wave
// 3.6 s; match detail wave 3.7 s.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8')
  .replace(/\r\n/g, '\n');
const js = read('src/app.js');
const rs = read('src-tauri/src/sofascore.rs');
const main = read('src-tauri/src/main.rs');

test('rust team detail: one paced wave, no double pace sleep', () => {
  assert.match(rs, /let \(next, last, players, tournaments\) = tokio::join!\(/);
  const teamFn = rs.slice(rs.indexOf('pub async fn get_sofascore_team('),
    rs.indexOf('pub fn normalize_team_competitions'));
  assert.doesNotMatch(teamFn, /sleep\(Duration::from_millis\(400\)\)/,
    'get_json pace is the only gate');
  assert.match(teamFn, /JoinSet/, 'lineups in one wave');
});

test('rust match detail: h2h joins first wave with known team ids', () => {
  assert.match(rs, /home_id: Option<Value>/);
  assert.match(rs, /let \(incidents, statistics, lineups, event, summary, page0\) = tokio::join!\(/);
  assert.match(js, /homeId: teams\.home && teams\.home\.id/);
});

test('pace stays 400ms on mirror host (no burst)', () => {
  assert.match(rs, /const PACE: Duration = Duration::from_millis\(400\);/);
  assert.match(rs, /const SOFASCORE_API_BASE: &str = "https:\/\/api\.sofascore1\.com";/);
});

test('disk cache-first commands registered, no network', () => {
  for (const cmd of ['get_sofascore_match_detail_cached',
    'get_sofascore_team_cached', 'get_sofascore_player_cached']) {
    assert.match(rs, new RegExp('pub fn ' + cmd));
    assert.match(main, new RegExp('sofascore::' + cmd));
    assert.match(js, new RegExp("case '" + cmd + "'"));
  }
  assert.match(rs, /write_extra_cache\(&state\.cache_dir, &format!\("detail-\{id\}"\), &detail\)/);
});

test('frontend cache-first paint + TTL + tab guard', () => {
  assert.match(js, /const SCORE_DETAIL_TTL = 5 \* 60 \* 1000;/);
  assert.match(js, /function scoreEntityOpen\(kind, id, paint, onError\)/);
  assert.match(js, /scoreEntityOpen\('team', id, paintTeam, onTeamError\)/);
  assert.match(js, /scoreEntityOpen\('player', id, paintPlayer, onPlayerError\)/);
  assert.match(js, /getAttribute\('data-score-tab'\) === 'details'/);
});

test('hover intent + pointerdown prefetch, one at a time', () => {
  assert.match(js, /function bindScorePrefetch\(el, fn\)/);
  assert.match(js, /timer = setTimeout\(fn, 250\);/);
  assert.match(js, /el\.addEventListener\('pointerdown', fn\);/);
  assert.match(js, /let scorePrefetchBusy = false;/);
  assert.match(js, /bindScorePrefetch\(row, \(\) => prefetchScoreDetail\(it\)\)/);
  assert.match(js, /prefetchScoreEntity\('team', el\.getAttribute\('data-team-id'\)\)/);
  assert.match(js, /prefetchScoreEntity\('player', el\.getAttribute\('data-player-id'\)\)/);
});

test('skeleton partial paint for detail loading', () => {
  assert.match(js, /function scoreDetailSkeleton\(\)/);
  assert.match(js, /panel\.innerHTML = scoreDetailSkeleton\(\);/);
  assert.match(js, /skel skel-card/);
});

test('version 2.0.20 stamps', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2.0.20"/);
  assert.match(read('src/index.html'), /2.0.20/);
});
