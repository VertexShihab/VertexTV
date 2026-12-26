// Round 37: pitch left/right correctness (2026-12-24).
// Live probe: Sofascore lineups carry NO coordinates (entry keys
// jerseyNumber/player/position/shirtNumber/statistics/
// substitute/teamId) and list each line right-to-left: Real
// Madrid XI order was RB Alexander-Arnold ... LB Carreras,
// RW Diaz, CAM Guler, LW Vinicius. Own CSS pitch, Sofascore
// formation + order + photos/ratings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(__dirname, '..', 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const rust = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');

test('home mirrored, away kept: RB/RW on correct viewer side', () => {
  assert.match(app, /if \(half === 'home'\) x = 100 - x;/);
  assert.doesNotMatch(app, /if \(half === 'away'\) x = 100 - x;/);
  assert.match(app, /right-to-left \(RB first, LB/);
  // Starters pitch is home orientation: lines reversed too.
  assert.match(app, /\.slice\(\)\.reverse\(\);/);
  // Rust keeps first-seen slot order for starters.
  assert.match(rust, /slot_idx/);
});

test('own pitch drawn in CSS, no Sofascore pitch image', () => {
  assert.match(css, /\.score-pitch\{[^}]*background:linear-gradient/);
  assert.match(app, /pitch-line halfway/);
  assert.doesNotMatch(app + rust, /sofascore[^\s'"]*pitch|pitch[^\s'"]*\.png/);
});

test('common formations: rows fit, no overlap at 760x780', () => {
  const formations = ['4-3-3','4-2-3-1','3-5-2','3-4-3','5-3-2',
    '4-4-2','4-1-4-1','3-4-2-1','4-1-2-1-2','5-4-1'];
  for (const f of formations) {
    const lines = f.split('-').map(Number);
    assert.equal(1 + lines.reduce((a, b) => a + b, 0), 11, f);
    const rows = lines.length + 1;
    const dy = (40 / (rows - 1)) / 100 * 780; // span 40%
    assert.ok(dy >= 62, f + ' row gap ' + dy);
    const widest = Math.max(...lines);
    const spread = widest >= 5 ? 80 : widest === 4 ? 72 : 56;
    const dx = widest > 1 ? spread / (widest - 1) / 100 * 760 : 760;
    assert.ok(dx > 104, f + ' col gap ' + dx); // player width
  }
  assert.match(app, /const top0 = half === 'away' \? 5 : 55;/);
  assert.match(app, /const span = 40;/);
});

test('subs stay off pitch, marks on pitch/subs', () => {
  assert.match(app, /filter\(\(pl\) => !pl\.substitute\)/);
  assert.match(app, /filter\(\(pl\) => pl\.substitute\)/);
  assert.match(app, /pitch-subline/);
});
