// VertexTV — Home design G+F tests (user pick 2026-12-09:
// greeting + live glass colour cards + league sections).
// Ordering tiers updated round 24 (2026-12-24): World Cup / major
// national, UCL, top-5 leagues, Europa/Conference, cups, BPL/ISL.
// Run: node --test tests/home-redesign.test.js   (no deps)
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\r\n/g, '\n');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');

// Evaluate the real ordering helpers out of app.js (pure except
// orderLeagueGroups reading state.statusFilter).
const start = app.indexOf('function greetingForHour');
const end = app.indexOf('// Glass colour per league');
assert.ok(start >= 0 && end > start, 'home helpers present');
const sandbox = { state: { statusFilter: 'live' } };
vm.createContext(sandbox);
vm.runInContext(app.slice(start, end), sandbox);
const { greetingForHour, leagueRank, orderLeagueGroups } = sandbox;

test('greeting by hour', () => {
  assert.equal(greetingForHour(9), 'Good morning');
  assert.equal(greetingForHour(15), 'Good afternoon');
  assert.equal(greetingForHour(20), 'Good evening');
  assert.equal(greetingForHour(2), 'Good night');
});

test('top leagues rank first in user order', () => {
  assert.equal(leagueRank('FIFA World Cup'), 0);
  assert.equal(leagueRank('UEFA Euro 2028'), 10);
  assert.equal(leagueRank('UEFA Champions League'), 20);
  assert.equal(leagueRank('Champions League'), 20);
  assert.equal(leagueRank('Premier League'), 30);
  assert.equal(leagueRank('La Liga'), 31);
  assert.equal(leagueRank('Serie A'), 32);
  assert.equal(leagueRank('Bundesliga'), 33);
  assert.equal(leagueRank('Ligue 1'), 34);
  assert.equal(leagueRank(''), 100);
});

test('sections: UCL, top-5 in order, then rest by count', () => {
  const g = (name, n) => ({ name, items: Array.from({ length: n }, () => ({ status: 'live' })) });
  const ordered = orderLeagueGroups([
    g('Serie A', 9), g('Ligue 1', 1), g('Premier League', 2),
    g('Bundesliga', 3), g('La Liga', 1), g('UEFA Champions League', 1),
  ]).map((x) => x.name);
  const orderedList = Array.from(ordered);
  assert.deepEqual(orderedList, [
    'UEFA Champions League', 'Premier League', 'La Liga',
    'Serie A', 'Bundesliga', 'Ligue 1',
  ]);
});

test('greeting markup above chips, hero + glass CSS both themes', () => {
  const home = html.slice(html.indexOf('id="view-home"'));
  assert.ok(home.indexOf('id="homeGreeting"') < home.indexOf('id="sportChips"'),
    'greeting above sport chips');
  assert.match(css, /\.hero-row \{[^}]*grid-template-columns: repeat\(3,/s);
  // No backdrop blur on hero cards (scroll perf 2026-12-09): the
  // tint gradient is ~90% opaque over the solid page background,
  // so the blur was invisible and only cost a backdrop readback
  // per scroll frame. Glass stays on the floating layer.
  assert.doesNotMatch(css, /\.hero-card \{[^}]*backdrop-filter:\s*blur/s);
  assert.match(css, /:root\[data-theme="light"\] \.hero-card/);
  assert.match(app, /homeHeroPick\(list\)/);
  assert.match(app, /orderLeagueGroups\(\[\.\.\.groups\.values\(\)\]\)/);
});
