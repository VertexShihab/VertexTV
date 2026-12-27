// Round 22 (v2.0.10 local): drastic Sofascore 403 reduction.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8').replace(/\r\n/g, '\n'));

test('version 2.0.15 stamps', () => { assert.equal(conf.version, '2.0.15'); });

test('dead whole-sport never called, 21 essential club+national incl India/Bangladesh', () => {
  assert.doesNotMatch(rs, /sport\/football\/scheduled-events/);
  const m = rs.match(/SCHED_CATEGORY_IDS: &\[i64\] = &\[([^\]]+)\]/);
  const ids = m[1].split(',').map((x) => x.trim()).filter(Boolean).map(Number);
  assert.equal(ids.length, 21);
  assert.ok(ids.includes(352) && ids.includes(1088), 'India+Bangladesh kept');
  assert.match(rs, /Semaphore::new\(1\)/);
});

test('persistent 6h sched cache, 400ms pace, long URL TTLs', () => {
  assert.match(rs, /SCHED_TTL: Duration = Duration::from_secs\(6 \* 60 \* 60\)/);
  assert.match(rs, /fn sched_disk_read/);
  assert.match(rs, /fn sched_disk_write/);
  assert.match(rs, /sofascore_sched_\{date\}\.json/);
  assert.match(rs, /const PACE: Duration = Duration::from_millis\(400\);/);
  assert.match(rs, /Duration::from_secs\(6 \* 60 \* 60\)/);
});

test('breaker 15min persisted across restart, retry keeps cache', () => {
  assert.match(rs, /CHALLENGE_COOLDOWN: Duration = Duration::from_secs\(15 \* 60\)/);
  assert.match(rs, /sofascore_breaker\.txt/);
  assert.match(rs, /fn init_breaker_dir/);
  assert.ok((rs.match(/init_breaker_dir\(&state\.cache_dir\)/g) || []).length >= 10);
  assert.doesNotMatch(app, /scoreDateCache\.clear\(\);\s*cricketCache\.clear/);
  assert.match(app, /120000 - \(Date\.now\(\) - sofaRetryLastAt\)/);
});

test('cricket staggered, poll slower, team fanout caps', () => {
  assert.match(app, /function staggerCricket\(\)/);
  assert.match(app, /\}, 20000\);/);
  assert.match(app, />= 180000\) loadScores\(true\);/);
  // Round25: standings fan-out is one dedicated paced Rust
  // command for every competition, no six-box cap.
  assert.match(app, /invoke\('get_sofascore_team_standings'/);
  assert.match(rs, /DETAIL_TTL: Duration = Duration::from_secs\(120\)/);
});

test('search close X exists and closes; header search kept on PC', () => {
  assert.match(html, /id="scoreSearchClear"/);
  assert.match(app, /function closeScoreSearch\(\)/);
  assert.match(html, /id="globalSearchInput"/);
});
