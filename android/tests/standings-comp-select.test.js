// Shihab 2026-12-24 ~19:51 Dhaka: Standings all-competitions
// select box (club + national), pick UCL/LaLiga/Copa etc.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const app = fs.readFileSync('src/app.js', 'utf8');
const rust = fs.readFileSync('src-tauri/src/sofascore.rs', 'utf8');

test('standings panel is a select box, not stacked tables', () => {
  assert.match(app, /data-standings-key/);
  assert.match(app, /function renderStandingsPanel/);
  assert.match(app, /data-standings-comp/);
  assert.match(app, /bindStandingsPanels\(root\)/);
  // Only the selected competition table renders below the box.
  assert.match(app, /const c = list\[reg\.sel\] \|\| list\[0\]/);
  assert.doesNotMatch(app, /return list\.map\(\(c\) => \{\s*const rows = asArray\(c\.rows\);/);
});

test('every competition in the data is selectable with icon+season', () => {
  assert.match(app, /list\.map\(\(item, i\) =>/);
  assert.match(app, /leagueIconHtml\(\{ name: item\.league/);
  assert.match(app, /score-comp-row-sub/);
  assert.match(app, /Change competition/);
});

test('club and national both come from unique-tournaments', () => {
  assert.match(rust, /unique-tournaments/);
  assert.match(rust, /all_standings/);
  // Same team page path for club and national teams.
  assert.match(app, /competitionsStandingsHtml\(res\.competitions, teamId\)/);
});
