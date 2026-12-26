// Resume instant (Shihab 2026-12-23): long minimize -> black
// screen -> Home load. Process kill makes reopen a cold boot, so
// the page/state must restore from storage and the boot skeleton
// must paint before external CSS/JS arrive.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const mobile = read('src/mobile.js');
const html = read('src/index.html');
const mainKt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');

test('boot skeleton CSS is inline critical, scripts deferred', () => {
  assert.match(html, /Critical boot skeleton/);
  assert.match(html, /html\.mobile \.m-boot\{position:fixed/);
  // Critical path only (startup speed 2026-12-26): anifam-final,
  // multiview and updater load at idle via __loadScriptOnce.
  for (const f of ['shell.js','player.js','app.js','mobile.js']) {
    assert.match(html, new RegExp('<script defer src="' + f.replace('.','\\.') + '"></script>'));
  }
  for (const f of ['anifam-final.js','multiview.js','updater.js']) {
    assert.doesNotMatch(html, new RegExp('<script defer src="' + f.replace('.','\\.') + '"></script>'));
    assert.match(html, new RegExp("__loadScriptOnce\\('" + f.replace('.','\\.') + "'\\)"));
  }
});

test('session snapshot saved on hide and restored on cold boot', () => {
  assert.match(mobile, /vertex\.session\.v1/);
  assert.match(mobile, /pagehide', function \(\) \{ saveSession\(true\); \}/);
  assert.match(mobile, /document\.hidden\) saveSession\(true\)/);
  assert.match(mobile, /VertexNav\.goTab\(snap\.tab\)/);
  assert.match(mobile, /restoredTab !== 'home'\) setTimeout\(dropBoot, 350\)/);
});

test('home payload cached and painted before fetch on cold boot', () => {
  assert.match(app, /vertex\.homeCache\.v1/);
  assert.match(app, /paintHomeCache\(src\)/);
  assert.match(app, /saveHomeCache\(src\)/);
  assert.match(app, /payload\.length < 1500000/);
});

test('no forced hardware layer; held last frame covers resume', () => {
  // Superseded 2026-12-24: the hardware layer texture died with
  // the surface on minimize and the whole page re-rastered over
  // black. See tests/resume-no-black.test.js.
  assert.match(mainKt, /LAYER_TYPE_NONE/);
  assert.doesNotMatch(mainKt, /LAYER_TYPE_HARDWARE/);
});
