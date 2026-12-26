// VertexTV — server list anti-flicker (Shihab 2026-12-24, all
// sources): while Watch is open the server rows never move or
// rebuild as ping probes land; ms/offline badges update in
// place, FASTEST appears only from the race-completion flag,
// and failover ranking is internal. Behavioural coverage lives
// in watch.test.js (frozen order) + health/player.recovery
// (resort no-reorder, failover by score); this file pins the
// no-rebuild invariants in source.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');

test('probe paint never rebuilds the settings sheet or server pop', () => {
  const player = src('player.js');
  const probe = player.slice(player.indexOf('P.probeUpdate = function'),
    player.indexOf('P._probePaintMenu = function'));
  assert.match(probe, /_probePaintMenu\(\)/);
  assert.doesNotMatch(probe, /_renderMenu/);
  const paint = player.slice(player.indexOf('P._probePaintMenu = function'),
    player.indexOf('/* ------------------------------ open / close'));
  assert.doesNotMatch(paint, /innerHTML\s*=/, 'in-place text/class only');
  assert.match(paint, /opt-desc/);
  assert.match(paint, /pm-fastest/);
});

test('race-done resort does not sort or rebuild', () => {
  const player = src('player.js');
  const resort = player.slice(player.indexOf('P.resortStreams = function'),
    player.indexOf('// Public server switch'));
  assert.doesNotMatch(resort, /\.sort\(/);
  assert.doesNotMatch(resort, /_renderMenu/);
  assert.match(resort, /_notifyStreamsChanged\('resort'\)/);
  // Failover picks by internal score, excluding current/tried.
  const next = player.slice(player.indexOf('P._nextAvailableStream = function'),
    player.indexOf('P.resortStreams = function'));
  assert.match(next, /_streamScore/);
  assert.match(next, /i === fromIndex/);
});

test('watch panel: frozen order + in-place badge paint', () => {
  const app = src('app.js');
  assert.match(app, /serverOrderFrozen/);
  assert.match(app, /function watchFrozenOrder/);
  const grid = app.slice(app.indexOf('function paintWatchServerGrid()'),
    app.indexOf('// --- schedule'));
  assert.match(grid, /watchFrozenOrder\(streams\)/);
  assert.match(grid, /sameRows/, 'existing rows reused');
  assert.match(grid, /eprow-badges/, 'only badge strip touched');
  // FASTEST only from completion flag, never partial latencies.
  const fastest = app.slice(app.indexOf('function watchFastestIndex'),
    app.indexOf('// Display order only'));
  assert.match(fastest, /s\.fastest/);
  assert.doesNotMatch(fastest, /latencyMs < streams/);
  // Explicit sort tap is the only re-rank.
  assert.match(app, /serverOrderDirty = true; \/\/ explicit tap/);
});

test('empty desc/badge slots exist for in-place fill, CSS-hidden', () => {
  const player = src('player.js');
  assert.match(player, /<span class="opt-desc">' \+ escHtml\(desc \|\| ''\)/);
  assert.match(player, /<span class="pm-fastest">' \+ escHtml\(badge \|\| ''\)/);
  assert.match(src('styles.css'), /\.pm-fastest:empty[^{]*\{ display: none; \}/);
});

test('available count never flips servers/available per probe', () => {
  // Shihab 2026-12-25: rows stable but the "N available" number
  // flickered — app.js rewrote "N servers" on every probe paint
  // because the mobile enhancer had renamed it "N available",
  // and the enhancer renamed it back. The paint guard must
  // accept the mobile form as already painted.
  const app = src('app.js');
  const grid = app.slice(app.indexOf('function paintWatchServerGrid()'),
    app.indexOf('// --- schedule'));
  assert.match(grid, /mobileText = text\.replace\(\/ servers\?\\b\/, ' available'\)/);
  assert.match(grid, /count\.textContent !== text && count\.textContent !== mobileText/);
});

test('mobile enhancer syncs visible ping in place, diff-guarded', () => {
  const player = src('player.js');
  const enh = player.slice(player.indexOf('const mEnhanceServers'),
    player.indexOf('const mEnhanceSchedule'));
  assert.doesNotMatch(enh, /if \(row\.dataset\.mSrv\) return;/,
    'no processed-row early return: in-place badge updates must sync');
  assert.match(enh, /m-ping/);
  assert.match(enh, /pingEl\.textContent !== ping/);
});
