// Round 13 pitch formation view (2026-12-23, user Sofascore
// screenshots): match page only, away top half / home bottom
// half, photo circles by formation line, captain (c), rating
// chip on the photo, coach + Substitutions below. No Sofascore
// sidebar/other-match list style anywhere.
// Run: node --test tests/round13-pitch.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const css = read('src/anifam-final.css');
const rust = read('src-tauri/src/sofascore.rs');

test('rust: player photo, captain, coach from event manager', () => {
  assert.match(rust, /img\.sofascore\.com\/api\/v1\/player\/\{id\}\/image/);
  assert.match(rust, /"captain": entry\.get\("captain"\)/);
  assert.match(rust, /manager\("homeTeam"\)/);
  assert.match(rust, /manager\("awayTeam"\)/);
  assert.match(rust, /supportStaff/); // fallback only
  assert.match(rust, /event\/\{id\}\/lineups/);
  // Direct API calls, no website: website Cloudflare check
  // cannot appear; 403 errors into ESPN/last-good fallback.
  assert.doesNotMatch(rust, /sofascore\.com\/football|sofascore\.com\/match/);
  assert.match(rust, /never loads the Sofascore website/);
});

test('pitch: away top, home bottom, centre line and circle', () => {
  assert.match(app, /pitchSideHtml\(lineups\.away, it\.f\.t2, 'away', marks\.away\)/);
  assert.match(app, /pitchSideHtml\(lineups\.home, it\.f\.t1, 'home', marks\.home\)/);
  assert.match(app, /pitch-line halfway/);
  assert.match(app, /pitch-circle/);
  assert.match(app, /const top0 = half === 'away' \? 5 : 55/);
  assert.match(app, /const span = 40/); // centre gap: forwards never touch
  assert.match(app, /half === 'away' \? rows : rows\.slice\(\)\.reverse\(\)/);
  assert.match(css, /\.score-pitch\{[^}]*height:780px/);
  assert.match(css, /\.pitch-circle\{/);
});

test('formation lines place the XI; fallback groups by position', () => {
  assert.match(app, /const counts = \[1\]\.concat\(lines\)/);
  assert.match(app, /counts\.reduce\(\(a, b\) => a \+ b, 0\) === xi\.length/);
  assert.match(app, /byPos = \{ G: \[\], D: \[\], M: \[\], F: \[\] \}/);
  // Mock formations provable in the harness.
  assert.match(app, /formation: '4-3-3', coach: 'Carlo Ancelotti'/);
  assert.match(app, /formation: '4-2-3-1', coach: 'Hans-Dieter Flick'/);
});

test('photo circle, initials fallback, captain, rating corner', () => {
  assert.match(app, /function playerPhotoHtml\(pl, cls\)/);
  assert.match(app, /player-initials/);
  assert.match(app, /onerror="this\.remove\(\)"/); // failed photo -> initials
  assert.match(app, /pl\.captain \? ' \(c\)' : ''/);
  assert.match(app, /pitch-rating/);
  assert.match(css, /\.player-photo\.pitch\{width:40px;height:40px/);
  assert.match(css, /\.pitch-rating\{position:absolute;right:-16px;bottom:-5px/);
});

test('coach + Substitutions below pitch, events/stats kept', () => {
  assert.match(app, /lineup-coach/);
  assert.match(app, />Coach<\/span>/);
  assert.match(app, /Substitutions<\/div>/);
  assert.match(app, /score-subs-grid/);
  const paint = app.slice(app.indexOf('function paintScoreDetail'),
    app.indexOf('function loadScoreDetail'));
  assert.ok(paint.indexOf('score-events') < paint.indexOf('scoreLineupsHtml'));
  assert.ok(paint.indexOf('scoreLineupsHtml') < paint.indexOf('score-stats'));
});

test('spacing: wide lines spread, labels narrower than the gap', () => {
  assert.match(app, /row\.length >= 5 \? 80 : row\.length === 4 \? 72/);
  assert.match(css, /\.pitch-player\{[^}]*width:104px/);
  assert.match(css, /\.pitch-name\{max-width:102px/);
  // Corner team/formation labels inset from the pitch edge
  // (user 2026-12-23: team labels further right, free space
  // on the left and also on the right; both labels match).
  assert.match(css, /\.pitch-team\{position:absolute;left:60px;max-width:calc\(100% - 120px\)/);
});
