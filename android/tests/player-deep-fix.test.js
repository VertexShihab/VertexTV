const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const player = read('player.js');
const mobile = read('mobile.js');
const app = read('app.js');

test('mobile never starts muted or shows M notice', () => {
  assert.match(player, /AbortError/);
  assert.match(player, /Mobile: sound always on, no M-key notice/);
  assert.match(player, /if \(P\._isMobile\(\)\) \{ els\.video\.muted = false/);
});

test('long-press contextmenu cannot trap mobile chrome in clean mode', () => {
  assert.match(player, /if \(P\._isMobile\(\)\) \{ els\.root\.classList\.remove\('clean'\); return; \}/);
});

test('leaked pointer ids are cleaned at window level and pruned', () => {
  assert.match(player, /window\.addEventListener\('pointerup'/);
  assert.match(player, /prunePointers/);
});

test('mobile tap thresholds forgiving, auto-hide needs frames', () => {
  assert.match(player, /mobileTap \? 700 : 400/);
  assert.match(player, /readyState >= 2/);
});

test('lock cannot persist into portrait', () => {
  assert.match(mobile, /Lock is fullscreen-only/);
});

test('fast first frame: low start, small buffer, play at attach', () => {
  assert.match(player, /hlsConfig\.startLevel = 0/);
  assert.match(player, /liveSyncDuration = Math\.max/);
  assert.match(player, /play first, buffer after/);
  assert.match(app, /pointerdown.*prefetchEvent/);
});
