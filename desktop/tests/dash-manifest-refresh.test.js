// Regression: dash.js dynamic-manifest refresh (Willow/FanCode/live DASH
// stall after the initial MPD window ran out).
//
// dash.js starts its ManifestUpdater timer only on the native video
// 'play' event (PlaybackController PLAYBACK_STARTED). Attach calls
// v.play() before dash.js attaches its video listeners, so the event can
// be missed; without it the MPD never refreshes and a live DASH stream
// freezes after its first window/Period. The player and multi-view tiles
// replay 'play' once when playback starts and once after the stream
// initializes.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('player _attachDash replays play once playback starts', () => {
  const player = read('src/player.js');
  assert.match(player, /player\.initialize\(v, url, false\);/);
  assert.match(player, /const kickDashStarted = \(\) => \{[\s\S]{0,220}v\.dispatchEvent\(new Event\('play'\)\)/);
  assert.match(player, /v\.addEventListener\('playing', kickDashStarted, \{ once: true \}\);/);
  assert.match(player, /setTimeout\(kickDashStarted, 250\);/);
  assert.match(player, /if \(gen !== P\._gen \|\| P\.dash !== player\) return;/);
});

test('desktop idle-preloads dash.js after hls (Android parity)', () => {
  const html = read('src/index.html');
  assert.match(html, /function preload\(\) \{[\s\S]{0,500}load\('hls'\)[\s\S]{0,500}setTimeout\(function \(\) \{ load\('dash'\)\.catch\(function \(\) \{\}\); \}, 8000\);/);
});

test('multi-view DASH tiles replay play once playback starts', () => {
  const mv = read('src/multiview.js');
  assert.match(mv, /player\.initialize\(v, url, false\);/);
  assert.match(mv, /var kickDashStarted = function \(\) \{[\s\S]{0,220}v\.dispatchEvent\(new Event\('play'\)\)/);
  assert.match(mv, /v\.addEventListener\('playing', kickDashStarted, \{ once: true \}\);/);
  assert.match(mv, /setTimeout\(kickDashStarted, 250\);/);
  assert.match(mv, /if \(gen !== tile\.gen\) return;/);
});
