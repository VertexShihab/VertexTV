'use strict';
// Shihab 2026-12-25 ~01:49 video: in-app mini (PiP) close /
// expand taps also clicked the match card UNDER the mini —
// close opened the match below, expand did too. Root cause:
// chrome buttons activate on pointerdown (press-first), so
// close hides / expand moves the box before the finger lifts;
// the compatibility click is then hit-tested against the card
// now under the finger. The old click swallow sat on
// playerRoot and only matched clicks still landing on a
// player button, so it never saw that click.
// Also ordered: mini close top-right, like system PiP.
// System PiP checked: controls are native RemoteAction/system
// chrome, touches never reach the page — no tap-through there.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mobile = read('src/mobile.js');
const html = read('src/index.html');
const css = read('src/styles.css');
const pmCss = read('src/player-mobile.css');
const kt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');

test('press-first click swallowed at window, wherever it lands', () => {
  // Press point recorded at activation time.
  assert.match(mobile, /pressPoint = \{ x: e\.clientX \|\| 0, y: e\.clientY \|\| 0 \};/);
  // Window capture (not playerRoot): after close/expand the
  // click target is the card below, outside the player root.
  assert.match(mobile, /window\.addEventListener\('click', function \(e\) \{\s*\n\s*if \(pressActivating \|\| !pressPoint\) return;/);
  // Same tap only: soon + same spot; later real taps untouched.
  assert.match(mobile, /Date\.now\(\) - pressActivatedAt > 700/);
  assert.match(mobile, /Math\.hypot\(dx, dy\) > 48/);
  assert.match(mobile, /pressPoint = null;\s*\n\s*e\.preventDefault\(\);\s*\n\s*e\.stopPropagation\(\);/);
  // Mini close/expand/play are press-first buttons.
  assert.match(mobile, /#p-mini-play, #p-mini-restore, '\s*\+\s*\n\s*'#p-mini-close/);
  // The old root-only swallow is gone (it could not see the
  // click that landed on the card below).
  assert.doesNotMatch(mobile, /playerRoot\.addEventListener\('click', function \(e\) \{\s*\n\s*if \(pressActivating\) return;/);
});

test('mini close top-right over picture, mini only', () => {
  const barStart = html.indexOf('id="p-mini-bar"');
  const bar = html.slice(barStart, html.indexOf('</div>', barStart));
  assert.doesNotMatch(bar, /p-mini-close/, 'close not in bottom bar');
  assert.match(html, /<button id="p-mini-close" class="pbtn p-btn p-mini-close"/);
  assert.match(css, /\.p-mini-close \{\s*\n\s*position: absolute; top: 6px; right: 6px;/);
  assert.match(css, /#player-root\.mini \.p-mini-close \{ display: flex; \}/);
  assert.match(css, /\.p-mini-close \{[\s\S]*?display: none;/);
  // Phone tap target 44px.
  assert.match(pmCss, /\.p-mini-close \{ width: 44px; height: 44px; top: 4px; right: 4px; \}/);
  // Fully transparent (Shihab 2026-12-25), incl. hover/active;
  // white X keeps a drop shadow for bright video.
  assert.match(css, /\.p-mini-close \{[\s\S]*?background: transparent; color: #fff;/);
  assert.match(css, /\.p-mini-close:hover, \.p-mini-close:active \{ background: transparent; \}/);
  assert.match(css, /\.p-mini-close svg \{ filter: drop-shadow/);
  assert.doesNotMatch(css, /\.p-mini-close \{[\s\S]*?background: rgba\(6, 4, 8/);
});

test('system PiP: native chrome only, no page tap-through', () => {
  // Only pause/play RemoteAction; close/expand are system X /
  // expand. Native touches never reach the WebView page.
  assert.doesNotMatch(kt, /ic_pip_close|ACTION_PIP_CLOSE/);
  assert.match(kt, /setActions\(listOf\(/);
});
