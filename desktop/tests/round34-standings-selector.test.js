// Round 34 (v2.0.10 local): Standings selector box at the top
// of the Standings tab — All competitions dropdown with every
// club/national competition + icon, select filters the table
// boxes, All shows all boxes.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\r\n/g, '\n');
const js = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');

test('selector box sits above the standings boxes', () => {
  const sel = js.indexOf('score-standings-selector-card');
  const boxes = js.indexOf("'<div data-team-standings>'");
  assert.ok(sel > 0 && boxes > sel, 'selector before boxes');
  assert.match(js, /data-standings-selector/);
  assert.match(css, /\.score-sub-card\.score-standings-selector-card/);
  assert.match(css, /\[data-comp-standings\]\[hidden\] \{ display: none; \}/);
});

test('dropdown lists All + every competition with icon', () => {
  assert.match(js, /function bindStandingsSelector\(root, competitions\)/);
  assert.match(js, /'All competitions'/);
  assert.match(js, /comps\.map\(\(c\) => compRow\(String\(c\.id\), iconOf\(c\), c\.name\)\)/);
  assert.match(js, /scoreLeagueBadgeHtml\(\s*\{ name: c\.name, country: c\.country \|\| '', logo: c\.logo \|\| '' \}\)/);
  // Deduped by id, club and national alike (no name whitelist).
  assert.match(js, /seen\.has\(String\(c\.id\)\)/);
  assert.doesNotMatch(js, /bindStandingsSelector[\s\S]{0,400}LaLiga/);
});

test('select filters boxes, All shows all', () => {
  assert.match(js, /function applyStandingsFilter\(root, selected\)/);
  assert.match(js, /box\.hidden = selected !== 'all'/);
  assert.match(js, /data-standings-comp/);
  assert.match(js, /host\.dataset\.selected = row\.getAttribute\('data-standings-comp'\)/);
  // Bound on team paint and rebuilt from arrived boxes.
  assert.match(js, /bindStandingsSelector\(root, competitions\);/);
  assert.match(js, /boxes\.map\(\(b\) => b\.competition\)/);
});

test('popup opens/closes like Matches filter (Esc, backdrop)', () => {
  assert.match(js, /aria-haspopup="dialog" aria-expanded="false" '\s*\+ 'aria-label="Competition: '/);
  assert.match(js, /e\.key === 'Escape'\) \{ e\.preventDefault\(\); closeComp\(\); compBtn\.focus\(\); \}/);
});
