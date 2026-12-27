// VertexTV round59 — PC maximise must never mean fullscreen.
// User report 2026-12-27: from the watch-page position, maximise
// jumped the video straight into fullscreen; with the window
// already maximised, watch opened looking fullscreen too.
// Root: app.js routed the title-bar maximise button AND title-bar
// double-click to VertexPlayer.toggleFullscreen() whenever
// isPlayerOpen() — and the watch slot counts as open. On the watch
// page the deep drag region also stayed, so double-click fired
// native maximise + JS fullscreen together.
// Run: node --test tests/round59-maximize-not-fullscreen.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const appJs = read('src/app.js');
const playerJs = read('src/player.js');

function sliceBetween(src, start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, `marker present: ${start}`);
  const b = src.indexOf(end, a);
  assert.ok(b > a, `end marker present: ${end}`);
  // Strip comments: history notes may name the old routing; only
  // executable code is asserted.
  return src.slice(a, b).replace(/\/\/[^\n]*/g, '');
}

test('title-bar maximise button always toggles window maximise, never fullscreen', () => {
  const handler = sliceBetween(appJs, 'els.tbWinMax.onclick', 'els.tbWinClose.onclick');
  assert.match(handler, /w\.toggleMaximize\(\)/);
  assert.doesNotMatch(handler, /toggleFullscreen/);
  assert.doesNotMatch(handler, /isPlayerOpen/);
});

test('title-bar double-click maximises (native deep region or JS), never fullscreen', () => {
  const handler = sliceBetween(appJs, "els.topbar.addEventListener('dblclick'", '\n}\n\nfunction saveFavs');
  assert.doesNotMatch(handler, /toggleFullscreen/);
  assert.doesNotMatch(handler, /isPlayerOpen/);
  // Deep drag region present (watch page): native maximise owns it,
  // JS must not double-toggle.
  assert.match(handler, /getAttribute\('data-tauri-drag-region'\) === 'deep'\) return/);
  // Detached player mode (region removed by shell.js): JS toggles.
  assert.match(handler, /w\.toggleMaximize\(\)/);
});

test('watch-slot attach clears a stale fullscreen flag', () => {
  const attach = sliceBetween(appJs, 'function attachPlayerToWatch()', 'function detachPlayerRoot()');
  assert.match(attach, /P\._fsOn && document\.fullscreenElement !== root/);
  assert.match(attach, /P\._fsOn = false/);
  // Real fullscreen root is still left untouched.
  assert.match(attach, /if \(document\.fullscreenElement === root\) return;/);
});

test('fullscreen entries that remain: F key, player button, centre double-click, F11', () => {
  assert.match(playerJs, /els\.fullBtn\.onclick = \(\) => P\._toggleFullscreen\(\)/);
  assert.match(appJs, /e\.key === 'F11'/);
  assert.match(appJs, /w\.setFullscreen\(!fs\)/);
});
