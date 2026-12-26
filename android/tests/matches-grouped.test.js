// Schedule grouping by competition (Shihab 2026-12-24 ~01:04
// Dhaka): consecutive same competition one box, icon left,
// name+country, date/time left, teams stacked, score/W/bell.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const app = fs.readFileSync('src/app.js', 'utf8');
const css = fs.readFileSync('src/anifam-final.css', 'utf8');
const mobileCss = fs.readFileSync('src/mobile.css', 'utf8');

test('matches grouped by consecutive competition', () => {
  assert.match(app, /function groupedMatchesHtml\(rows, focus\)/);
  assert.match(app, /const lastG = groups\[groups\.length - 1\]/);
  assert.match(app, /if \(lastG && lastG\.key === k\) lastG\.rows\.push\(m\)/);
  assert.match(app, /groupedMatchesHtml\(shown, reg\.focus\)/);
  assert.doesNotMatch(app, /rows\.map\(subMatchRowHtml\)\.join\(''\)\);\n  \}\n  el\.innerHTML/);
});
test('group head icon left name country', () => {
  assert.match(app, /score-comp-group-head/);
  assert.match(app, /leagueIconHtml\(g\.league\)/);
  assert.match(app, /g\.league\.country/);
  assert.match(css, /\.score-comp-group-head\{display:flex;align-items:center/);
});
test('row date left stacked teams score result bell', () => {
  assert.match(app, /score-grouped-when/);
  assert.match(app, /score-grouped-teams/);
  assert.match(app, /score-grouped-score/);
  assert.match(app, /score-grouped-result/);
  assert.match(app, /scoreMatchBellHtml\(it\)/);
  assert.match(app, /\{ id: teamId, name \}/);
});
test('league icon not huge on mobile', () => {
  assert.match(mobileCss, /html\.mobile \.score-league-icon \.score-crest \{ width: 26px/);
  assert.match(mobileCss, /html\.mobile \.score-meta-league \.score-crest \{ width: 18px/);
  assert.match(mobileCss, /score-comp-group-head \.score-league-icon \.score-crest \{ width: 34px/);
});
