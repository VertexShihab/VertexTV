// VertexTV — Home design G+F tests (user pick 2026-12-09:
// greeting + live cards + league sections with
// Champions League, La Liga, Premier League, Ligue 1 on top).
// Run: node --test tests/home-redesign.test.js   (no deps)
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');

// Evaluate the real ordering helpers out of app.js (pure except
// orderLeagueGroups reading state.statusFilter).
const start = app.indexOf('function greetingForHour');
const end = app.indexOf('// Hero live cards:');
assert.ok(start >= 0 && end > start, 'home helpers present');
const sandbox = { state: { statusFilter: 'live' } };
vm.createContext(sandbox);
vm.runInContext(app.slice(start, end), sandbox);
const { greetingForHour, leagueRank, orderLeagueGroups, sortHomeEvents } = sandbox;

test('greeting by hour', () => {
  assert.equal(greetingForHour(9), 'Good morning');
  assert.equal(greetingForHour(15), 'Good afternoon');
  assert.equal(greetingForHour(20), 'Good evening');
  assert.equal(greetingForHour(2), 'Good night');
});

test('top leagues/events rank first in priority order', () => {
  assert.ok(leagueRank('FIFA World Cup') < leagueRank('UEFA Champions League'));
  assert.ok(leagueRank('UEFA Champions League') < leagueRank('Premier League'));
  assert.ok(leagueRank('Premier League') < leagueRank('LaLiga'));
  assert.ok(leagueRank('LaLiga') < leagueRank('Serie A'));
  assert.ok(leagueRank('Serie A') < leagueRank('Bundesliga'));
  assert.ok(leagueRank('Bundesliga') < leagueRank('Ligue 1'));
  assert.ok(leagueRank('Ligue 1') < leagueRank('UEFA Europa League'));
  assert.ok(leagueRank('ICC World Cup') < leagueRank('Indian Premier League'));
  assert.ok(leagueRank('Indian Premier League') < leagueRank('Bangladesh Premier League'));
  // Variants must not steal a top rank by substring.
  assert.ok(leagueRank('AFC Champions League') > leagueRank('UEFA Champions League'));
  assert.ok(leagueRank('World Cup Qualifiers') > leagueRank('FIFA World Cup'));
  assert.equal(leagueRank(''), 100);
  assert.equal(leagueRank('Some Local League'), 100);
});

test('home matches: top league first, then kickoff, any source order', () => {
  const ev = (id, tourn, ts) => ({ id, tournament: { name: tourn }, start_timestamp: ts });
  const live = sortHomeEvents([
    ev('a', 'Some Local League', 100), ev('b', 'LaLiga', 300),
    ev('c', 'UEFA Champions League', 200), ev('d', 'Premier League', 150),
    ev('e', 'LaLiga', 250),
  ], 'live').map((x) => x.id);
  assert.deepEqual(Array.from(live), ['c', 'd', 'e', 'b', 'a']);
  const upcoming = sortHomeEvents([
    ev('a', 'Ligue 1', 100), ev('b', 'FIFA World Cup', 900),
  ], 'upcoming').map((x) => x.id);
  assert.deepEqual(Array.from(upcoming), ['b', 'a']);
});

test('sections: ranked leagues first, then rest by count', () => {
  const g = (name, n) => ({ name, items: Array.from({ length: n }, () => ({ status: 'live' })) });
  const ordered = orderLeagueGroups([
    g('Local League', 9), g('Ligue 1', 1), g('Premier League', 2),
    g('Bundesliga', 3), g('LaLiga', 1), g('UEFA Champions League', 1),
    g('Serie A', 1), g('FIFA World Cup', 1),
  ]).map((x) => x.name);
  assert.deepEqual(Array.from(ordered), [
    'FIFA World Cup', 'UEFA Champions League', 'Premier League',
    'LaLiga', 'Serie A', 'Bundesliga', 'Ligue 1', 'Local League',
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
