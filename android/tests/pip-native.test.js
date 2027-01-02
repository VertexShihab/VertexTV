'use strict';
// Shihab 2026-12-24 ~23:35: YouTube-style native PiP. Minimize
// -> PiP, fullscreen back -> portrait. 2026-12-25 bugs: portrait
// back exited to launcher (now Home + in-app mini), PiP window
// black with back button (watch-slot ancestor hidden + WebView
// paused), wrong frame then black on expand (stale resume
// overlay). Option A picked ~23:53:
// close top + fullscreen middle are system PiP chrome on tap,
// single pause/play action bottom-centre, pinch resize.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mobile = read('src/mobile.js');
const player = read('src/player.js');
const css = read('src/mobile.css');
const kt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');
const manifest = read('src-tauri/gen/android/app/src/main/AndroidManifest.xml');

test('back ladder: fullscreen->portrait, portrait->Home+mini', () => {
  const fsExit = mobile.indexOf("fsRoot.classList.contains('m-native-fs')");
  const homeMini = mobile.indexOf("clickSideTab('home')", fsExit);
  assert.ok(fsExit > 0 && homeMini > fsExit,
    'fullscreen back must land on portrait first');
  // Portrait back must NOT enter system PiP (launcher behind it
  // read as leaving the app); it goes Home with the mini player.
  assert.doesNotMatch(mobile, /VertexNative\.enterPip\(\)/);
  assert.match(mobile, /!pipRoot\.classList\.contains\('mini'\)/);
  assert.match(mobile, /window\.VertexPlayer\.ctx/);
  assert.match(mobile, /window\.VertexPlayer\.enterMini/);
});

test('minimize: onUserLeaveHint + auto-enter while match open', () => {
  assert.match(kt, /override fun onUserLeaveHint\(\) \{\s*\/\/[^\n]*\n(?:.*\n)*?\s*if \(pipActive\) enterPipNow\(\)/);
  assert.match(kt, /setAutoEnterEnabled\(pipActive\)/);
  assert.match(manifest, /android:supportsPictureInPicture="true"/);
});

test('Option A: single pause action, system close/expand, pinch resize', () => {
  assert.match(kt, /R\.drawable\.ic_pip_pause, "Pause"/);
  assert.match(kt, /R\.drawable\.ic_pip_play, "Play"/);
  // No close/fullscreen RemoteAction: those are the system PiP
  // chrome (X top-right, expand middle) in his screenshot; a
  // second action would pull pause off bottom-centre.
  assert.doesNotMatch(kt, /ic_pip_close|ACTION_PIP_CLOSE/);
  const actions = kt.match(/pipAction\(/g) || [];
  assert.equal(actions.length, 3); // definition + pause + play
  // Pinch zoom in/out resize + smooth shrink from the video rect.
  assert.match(kt, /setSeamlessResizeEnabled\(true\)/);
  assert.match(kt, /setSourceRectHint/);
  // System X / drag-dismiss stops playback; expand (resume) does not.
  assert.match(kt, /if \(!activityResumed && !isInPictureInPictureMode && pipActive\)/);
  assert.match(kt, /__vertexPipClose[\s\S]*?pauseTimers\(\)/);
});

test('JS state sync: open ctx incl. mini, close clears', () => {
  // Mini included: minimize from the in-app mini (portrait back
  // landing) must still shrink to system PiP.
  assert.match(player, /const active = !els\.root\.hidden && !P\._mvAdopted && !!P\.ctx;/);
  assert.match(player, /window\.VertexNative\.setPipState\(\s*active, playing, l, t, rgt, b, vw2, vh2\)/);
  assert.match(player, /getBoundingClientRect\(\)[\s\S]*?devicePixelRatio/);
  assert.match(player, /window\.__vertexPipToggle = function \(\) \{ P\._toggle\(\); \}/);
  assert.match(player, /window\.__vertexPipClose = function \(\) \{[\s\S]*?P\.close\(\);/);
});

test('PiP window shows video alone, never black', () => {
  assert.match(css, /body\.pip-mode #player-root \{/);
  assert.match(css, /body\.pip-mode #player-root \.player-shell > \*:not\(video\) \{\s*display: none !important;/);
  assert.match(player, /document\.body\.classList\.toggle\('pip-mode', !!on\)/);
  // Root lives in the watch slot inside .app-main: display:none
  // on the ancestor hid the video (black PiP). Visibility only,
  // video re-shown — back button/chrome stay hidden.
  assert.doesNotMatch(css, /body\.pip-mode \.app-main[^}]*display: none/);
  assert.match(css, /body\.pip-mode \* \{ visibility: hidden !important; \}/);
  assert.match(css, /body\.pip-mode #player-root video \{\s*visibility: visible !important;/);
  // Mini inline position must not offset the PiP window.
  assert.match(css, /body\.pip-mode #player-root \{[\s\S]*?transform: none !important;/);
});

test('PiP keeps WebView playing, expand shows no stale frame', () => {
  // Wry onPause pauses the WebView: in PiP it must be skipped.
  assert.match(kt, /override fun onPause\(\) \{[\s\S]*?if \(isInPictureInPictureMode\) \{[\s\S]*?mainWebView\?\.onResume\(\)\s*return/);
  // Expand after PiP: no held-frame overlay (wrong frame->black).
  assert.match(kt, /pipExitPending = true/);
  assert.match(kt, /if \(pipExitPending \|\| wasInPip\) \{[\s\S]*?removeResumeOverlay\(\)/);
  // Stale source rect cropped the transition: rect change
  // refreshes PiP params, JS re-syncs on resize.
  assert.match(kt, /!inPip && rect != null && rect != pipSourceRect/);
  assert.match(player, /addEventListener\('resize'[\s\S]*?P\._syncPip\(\); \/\/ source rect/);
});

test('PiP size/crash/lag: no rect feedback, real aspect, 720 cap', () => {
  // In PiP the rect is the window itself: never feed it back.
  assert.match(player, /if \(!P\._pipMode\) \{[\s\S]*?getBoundingClientRect\(\)/);
  assert.match(player, /key === P\._pipSyncKey/); // bridge dedupe
  assert.match(kt, /val inPip = .*isInPictureInPictureMode/);
  assert.match(kt, /left\.coerceIn\(0, w\)/); // hint clamped in-window
  // Window aspect = real video size, clamped to Android range.
  assert.match(player, /els\.video\.videoWidth/);
  assert.match(kt, /Rational\(pipVideoWidth, pipVideoHeight\)/);
  assert.match(kt, /ratio > 2\.39/);
  // Lag: Auto caps 720p in PiP like mini; chrome paint skipped.
  assert.match(player, /__vertexPipMode[\s\S]*?_applyMiniQualityCap\(\)/);
  assert.match(player, /if \(!P\.mini && !P\._pipMode && !\(P\._isMobile\(\) && !P\._fsOn\)\) \{\s*P\._schedulePaintTime/);
  const pm = read('src/player-mobile.css');
  assert.match(pm, /body\.pip-mode \*:not\(video\) \{\s*animation: none !important;/);
});
