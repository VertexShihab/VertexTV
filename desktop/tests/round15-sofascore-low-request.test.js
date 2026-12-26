// Round 15 (v0.4.35): Sofascore proper fix — one whole-sport
// scheduled-events call filtered client-side, 10-min cache,
// category burst only on non-challenge failure at 2-wide,
// 5-min challenge cooldown. Fallback is a safety net, not
// the everyday path.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');

test('dead whole-sport never called, curated live filter, 6h cache (round22)', () => {
  assert.doesNotMatch(rs, /sport\/football\/scheduled-events/);
  assert.match(rs, /fn curated_only/);
  assert.match(rs, /SCHED_TTL: Duration = Duration::from_secs\(6 \* 60 \* 60\)/);
});

test('essential categories only, 1-wide (round22)', () => {
  assert.match(rs, /Semaphore::new\(1\)/);
  assert.match(rs, /SCHED_CATEGORY_IDS\.contains\(id\)/);
});

test('15-min cooldown, api host, plain app UA (no browser identity)', () => {
  assert.match(rs, /CHALLENGE_COOLDOWN: Duration = Duration::from_secs\(15 \* 60\)/);
  // Official Sofascore Android app host list includes api.sofascore1.com;
  // api.sofascore.com returns 403 Forbidden while the mirror returns 200
  // for the same /api/v1 paths (probed 2026-12-25).
  assert.match(rs, /const SOFASCORE_API_BASE: &str = "https:\/\/api\.sofascore1\.com";/);
  assert.match(rs, /"User-Agent", "VertexTV Windows"/);
  assert.doesNotMatch(rs, /www\.sofascore\.com/);
  assert.doesNotMatch(rs, /\.header\("Referer"|\.header\("Origin"|\.header\("Sec-Fetch/);
  assert.ok((rs.match(/\{SOFASCORE_API_BASE\}\/api\/v1/g) || []).length >= 20);
  assert.doesNotMatch(rs, /https:\/\/api\.sofascore\.com\/api\/v1/);
});

test('category-burst result cached 10 min (whole-sport 404s on api host)', () => {
  // Probed 2026-12-23: api host whole-sport scheduled = 404,
  // per-category = 200. Without caching the burst result every
  // 45s poll re-bursts 29 categories (~2,400 req/hour).
  assert.match(rs, /ok_categories\.len\(\) == SCHED_CATEGORY_IDS\.len\(\)[\s\S]{0,160}sched_disk_write/);
});

test('desktop-only Sofascore features intact', () => {
  for (const name of ['search', 'standings', 'team', 'player', 'h2h', 'lineups']) {
    assert.match(rs.toLowerCase(), new RegExp(name), name);
  }
});
