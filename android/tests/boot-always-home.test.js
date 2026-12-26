'use strict';
// Shihab 2026-12-24 ~18:48: fresh open landed on Scores, not
// Home (v1.1.21). The 30-minute time-only restore gate could not
// tell a fresh icon tap / first open after install from a
// minimize. Native now reports cold launch (savedInstanceState
// == null = brand-new task); JS restores only on a system
// recreation after process death during a recent minimize.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mobile = read('src/mobile.js');
const mainKt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');
const html = read('src/index.html');

test('native: cold launch = savedInstanceState null, exposed to JS', () => {
  assert.match(mainKt, /coldLaunch = savedInstanceState == null/);
  assert.match(mainKt, /fun isColdLaunch\(\): Boolean = coldLaunch/);
});

test('JS: cold launch drops snapshot and stays Home, gate before goTab', () => {
  const gate = mobile.indexOf('if (coldLaunch) return;');
  const go = mobile.indexOf('window.VertexNav.goTab(snap.tab)');
  assert.ok(gate > 0 && go > gate, 'cold gate must run before any tab restore');
  assert.match(mobile, /window\.VertexNative\.isColdLaunch\(\) === false/);
  // Snapshot consumed once even on cold boot, so it cannot
  // hijack a later launch either.
  const remove = mobile.indexOf('localStorage.removeItem(SESSION_KEY)');
  assert.ok(remove > 0 && remove < gate);
});

test('restore window is recent-only: 5 minutes, not 30', () => {
  assert.match(mobile, /Date\.now\(\) - \(snap\.ts \|\| 0\) > 5 \* 60 \* 1000/);
  assert.doesNotMatch(mobile, /30 \* 60 \* 1000/);
});

test('hide/pagehide force-save so ts is the minimize moment', () => {
  assert.match(mobile, /function saveSession\(force\)/);
  assert.match(mobile, /if \(!force && stable === lastSessionJson\) return;/);
  assert.match(mobile, /document\.hidden\) saveSession\(true\)/);
  assert.match(mobile, /pagehide', function \(\) \{ saveSession\(true\); \}/);
});

test('HTML default active tab is Home', () => {
  assert.match(html, /class="side-item active" data-tab="home"/);
});
