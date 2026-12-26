// Player Option C centre buttons + double-tap seek (Shihab
// 2026-12-24 ~01:59 Dhaka): minimal floating icons, no
// background; right double-tap +10 s, left double-tap -10 s,
// double-tap NEVER toggles portrait/fullscreen on mobile.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const js = read('src/player.js');
const css = read('src/player-mobile.css');

test('mobile dblclick seeks by half and returns before fullscreen', () => {
  const at = js.indexOf("els.root.addEventListener('dblclick'");
  assert.ok(at > 0);
  const block = js.slice(at, at + 1600);
  const mobile = block.indexOf('if (P._isMobile())');
  const seek = block.indexOf('P.nudge(mx < 0.5 ? -10 : 10)');
  const fsToggle = block.indexOf('P._toggleFullscreen()');
  assert.ok(mobile > 0 && seek > mobile, 'mobile branch seeks -/+10 by half');
  assert.ok(fsToggle > seek, 'desktop fullscreen toggle is after the mobile return');
  assert.match(block.slice(mobile, fsToggle), /return;\s*\}/);
});

test('option C: no background, big icons, wide spacing (fullscreen)', () => {
  assert.match(css, /centre transport: Option C minimal floating/);
  assert.match(css, /#p-fwd10 \{\s*\n\s*position: absolute;[^}]*background: transparent;[^}]*box-shadow: none;/s);
  assert.match(css, /#p-play svg \{ width: 44px; height: 44px; filter: drop-shadow/);
  assert.match(css, /#p-fwd10 svg \{ width: 40px; height: 40px; filter: drop-shadow/);
  assert.match(css, /#p-back10 \{ left: calc\(50% - 147px\); \}/);
  assert.match(css, /#p-fwd10 \{ left: calc\(50% \+ 89px\); \}/);
});

test('option C portrait: 40/38px icons, centres at +/-100px', () => {
  assert.match(css, /#p-play svg \{ width: 40px; height: 40px; \}/);
  assert.match(css, /#p-fwd10 svg \{ width: 38px; height: 38px; \}/);
  assert.match(css, /#p-back10 \{ left: calc\(50% - 126px\); \}/);
  assert.match(css, /#p-fwd10 \{ left: calc\(50% \+ 74px\); \}/);
});
