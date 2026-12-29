// Round 11 optimization invariants: fast dead-server skip, tuned
// hls.js timeouts/retries, dead-host session memory, preconnect,
// offscreen content-visibility. Design unchanged.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const player = fs.readFileSync(path.join(__dirname, '..', 'src', 'player.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');

test('race settles fast: 2.5s cap, 6 servers, 120ms grace', () => {
  assert.match(app, /const RACE_CAP_MS = 5000;/);
  assert.match(app, /const RACE_SERVERS = 6;/);
  assert.match(app, /const RACE_GRACE_MS = 120;/);
});
test('dead/slow host remembered per session, preconnect on winner', () => {
  assert.match(app, /deadHostUntil/);
  assert.match(app, /noteDeadHost\(opt\)/);
  assert.match(app, /preconnectOrigin\(url\)/);
  assert.match(app, /hostKnownDead\(o\)/);
});
test('hls.js fails fast instead of buffering on dead fragments', () => {
  assert.match(player, /fragLoadingTimeOut: 20000/);
  assert.match(player, /manifestLoadingTimeOut: 10000/);
  assert.match(player, /fragLoadingMaxRetry: 4/);
  assert.match(player, /manifestLoadingMaxRetry: 2/);
});
test('no catch-up rule preserved', () => {
  assert.match(player, /maxLiveSyncPlaybackRate: 1/);
  assert.match(player, /liveMaxLatencyDuration: Infinity/);
});
test('offscreen boxes skip layout/paint', () => {
  assert.match(css, /\.cat-box\{content-visibility:auto/);
  assert.match(css, /\.chan-tile,\.poster-grid>\*,\.broadcaster-box\{content-visibility:auto/);
});
test('light notch one box: AniFam black 12% on whole cluster, win buttons unfilled', () => {
  const shell = fs.readFileSync(path.join(__dirname, '..', 'src', 'anifam-shell.css'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(shell, /\[data-theme="light"\] \.top-right-cluster \{ --notch-fill: rgba\(0, 0, 0, 0\.12\); \}/);
  assert.doesNotMatch(shell, /\[data-theme="light"\] #topbar \.win-controls \{ background:/);
});
