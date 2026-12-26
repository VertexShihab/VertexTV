// Option B corners approved Shihab voice 2026-12-23 ~22:17 Dhaka:
// chapna boxes whole app, header source box same.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const mobileCss = fs.readFileSync('src/mobile.css', 'utf8');
const playerCss = fs.readFileSync('src/player-mobile.css', 'utf8');

test('box 10, tab track 12 / tab 9, chips 10 tokens', () => {
  assert.match(mobileCss, /--m-radius: 10px;/);
  assert.match(mobileCss, /--m-tab-track: 12px;/);
  assert.match(mobileCss, /--m-tab: 9px;/);
  assert.match(mobileCss, /--m-chip: 10px;/);
  assert.doesNotMatch(mobileCss, /--m-radius: 18px;/);
});

test('header source box chapna 10, not pill', () => {
  assert.match(mobileCss, /\.m-source-box \{[^}]*border-radius: 10px;/s);
  assert.doesNotMatch(mobileCss, /\.m-source-box \{[^}]*border-radius: 999px;/s);
});

test('chips, tabbar and score boxes use Option B radii', () => {
  assert.match(mobileCss, /html\.mobile \.chip \{[^}]*border-radius: var\(--m-chip\);/s);
  assert.match(mobileCss, /html\.mobile \.score-chip \{[^}]*border-radius: var\(--m-chip\);/s);
  assert.match(mobileCss, /html\.mobile \.score-tabbar,[^}]*border-radius: var\(--m-tab-track\);/s);
  assert.match(mobileCss, /html\.mobile \.score-tab,[^}]*border-radius: var\(--m-tab\);/s);
  assert.match(mobileCss, /html\.mobile \.score-box,[^}]*border-radius: var\(--m-radius\);/s);
  assert.match(mobileCss, /html\.mobile \.featured \{[^}]*border-radius: 10px;/s);
  assert.match(mobileCss, /html\.mobile \.event-row \{[^}]*border-radius: 10px;/s);
});

test('watch/player boxes 10, sheets 12 top', () => {
  assert.match(playerCss, /\.wp-rec,[\s\S]*?border-radius: 10px;/);
  assert.doesNotMatch(playerCss, /border-radius: 22px 22px 0 0;/);
  assert.match(playerCss, /border-radius: 12px 12px 0 0;/);
});
