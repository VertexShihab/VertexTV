// Round 13 subs detail + Scores search bar (2026-12-23):
// every sub name, sub in/out minute + pairing, goal/assist/card
// badges on the photo in pitch AND subs list; dedicated
// Sofascore search bar always visible in Scores at header level,
// titlebar search stays global. No duplicate Scores search box.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const css = read('src/anifam-final.css');
const html = read('src/index.html');
const rust = read('src-tauri/src/sofascore.rs');

test('rust incidents carry player ids for exact matching', () => {
  assert.match(rust, /fn player_id/);
  assert.match(rust, /"playerId": player_id/);
  assert.match(rust, /"assistId": assist_id/);
  assert.match(rust, /player_id\(inc\.get\("playerIn"\)\)/);
  assert.match(rust, /player_id\(inc\.get\("playerOut"\)\)/);
});

test('marks: goals assists cards sub pairing by id then name', () => {
  assert.match(app, /function playerMarks\(events, it\)/);
  assert.match(app, /function markFor\(entries, pl\)/);
  assert.match(app, /markNameMatch\(e\.name, pl\.shortName\)/);
  assert.match(app, /on\.subIn = \{ minute: min, forName: ev\.assist/);
  assert.match(app, /off\.subOut = \{ minute: min, forName: ev\.player/);
  assert.match(app, /scorer\.ownGoals\.push/);
  assert.match(app, /assister\.assists\.push/);
});

test('badges on photo in pitch and subs, sub minute lines', () => {
  assert.match(app, /function playerBadgesHtml\(mark\)/);
  assert.match(app, /player-badge goal/);
  assert.match(app, /player-badge assist/);
  assert.match(app, /player-badge booked yellow/);
  assert.match(app, /player-badge booked red/);
  // pitch + subs both render badges
  assert.equal((app.match(/\+ playerBadgesHtml\(mark\)/g) || []).length, 2);
  assert.match(app, /pitch-subline/);
  assert.match(app, /'On ' \+ mark\.subIn\.minute/);
  assert.match(app, /Off ' \+ esc\(mark\.subOut\.minute\)/);
  assert.match(app, /started \? 'Unused' : ''/);
  assert.match(css, /\.player-badge\.assist\{background:#2563eb/);
  // mock: sub comes on 64' and assists the 71' goal
  assert.match(app, /player: 'Brahim Diaz', assist: 'Rodrygo'/);
  assert.match(app, /player: 'Kylian Mbappe', assist: 'Brahim Diaz'/);
});

test('one dedicated Sofascore search bar, always in Scores header', () => {
  assert.equal((html.match(/id="scoreSearchInput"/g) || []).length, 1);
  assert.match(html, /score-toolbar score-headbar/);
  assert.match(html, /placeholder="Team, player, competition or country…"/);
  // header sits outside list/match/sub views -> always visible
  const head = html.indexOf('score-headbar');
  assert.ok(head < html.indexOf('id="scoreListView"'));
  assert.ok(head < html.indexOf('id="scoreMatchView"'));
  assert.ok(head < html.indexOf('id="scoreSubView"'));
  assert.match(app, /openScoreSearch\(q\)/);
});
