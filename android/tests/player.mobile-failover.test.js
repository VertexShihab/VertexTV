// VertexTV Android v1.1.3: smaller player buttons, MEDA+-style
// auto next-server + plain error overlay (static contract checks;
// behaviour is covered by player.recovery / player.watchdog suites).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('mobile player buttons are smaller, hit areas stay usable', () => {
  const css = read('src/player-mobile.css');
  assert.match(css, /\.player-top-actions \.pbtn svg,\s*\nhtml\.mobile\[data-theme\] \.controls \.pbtn svg \{ width: 19px/);
  assert.match(css, /#p-play \{\s*\n\s*width: 52px/);
  assert.match(css, /#p-play svg \{ width: 28px/);
  assert.match(css, /width: 42px;\s*\n\s*height: 42px;/); // portrait play
  assert.match(css, /\.m-lock-btn svg \{\s*\n\s*width: 19px/);
});

test('auto next-server: toast, failed marking, mobile stall failover', () => {
  const js = read('src/player.js');
  assert.match(js, /Server failed — trying next server/);
  assert.match(js, /_markServerFailed/);
  assert.match(js, /stream\._failed = true/);
  assert.match(js, /P\._isMobile\(\) && !P\._framedThisLoad\(\) && P\.ctx/); // frameless-only direct failover
  assert.match(js, /P\._isMobile\(\) \? \(P\._recoverSince \? 8000 : 10000\)/);
});

test('plain error overlay + Desktop loading stage texts kept', () => {
  const js = read('src/player.js');
  const html = read('src/index.html');
  assert.match(js, /Couldn't connect to any stream\./);
  assert.match(js, /Resolving…/);
  assert.doesNotMatch(js, /Streams usually take a few seconds to start/);
  assert.match(js, /Choose another server/);
  assert.match(html, />Retry<\/button>/);
  assert.match(html, />Choose another server<\/button>/);
  assert.doesNotMatch(html, /Retry this stream|Switch server</);
});
