'use strict';
// Shihab 2026-12-25 ~02:27: in-app mini single tap paused /
// resumed the video — pause must be ONLY the play button;
// a tap on the picture expands (YouTube mini). The in-app
// mini was also laggy while system PiP was smooth: 1080p
// decoded into a 320px box, hidden chrome painted 4x/s,
// wake/idle churn, big shadow + rounded clip repaint.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const player = read('src/player.js');
const pmCss = read('src/player-mobile.css');

test('mini picture tap expands, never pauses; button only', () => {
  assert.match(player, /if \(P\.mini\) \{ P\._exitMini\(\); return; \}/);
  assert.doesNotMatch(player, /if \(P\.mini\) \{ P\._toggle\(\); return; \}/);
  // Play button is the pause/resume route.
  assert.match(player, /els\.miniPlay\.onclick = \(\) => P\._toggle\(\);/);
  // Expand is immediate on pointerup, no double-tap wait.
  assert.match(player, /if \(P\.mini\) \{ handleVideoClick\(pos\); return; \} \/\/ expand at once/);
  // A habitual second tap right after expand cannot seek/toggle.
  assert.match(player, /P\._miniExpandAt = Date\.now\(\);/);
  assert.match(player, /Date\.now\(\) - P\._miniExpandAt < 400/);
});

test('mini auto quality caps at 480p/1200kbps, expand restores capped Auto', () => {
  assert.match(player, /P\._applyMiniQualityCap = function/);
  assert.match(player, /P\._miniCapLevel\(480, 1200\)/);
  assert.match(player, /P\.hls\.autoLevelCapping = \(stall >= 0 && stall < cap\) \? stall : cap;/);
  assert.match(player, /Math\.min\(1200, P\._dashCapKbps/);
  assert.match(player, /maxBitrate: \{ video: -1 \}/);
  // Manual pick untouched; enter/exit/close/new-stream hooks.
  assert.match(player, /P\.qualityPick != null \|\| P\.qualityPref !== 'auto'\) return;/);
  assert.match(player, /els\.miniBar\.hidden = false;\s*\n\s*P\._applyMiniQualityCap\(\);/);
  assert.match(player, /P\._miniExpandAt = Date\.now\(\);[^\n]*\n\s*P\._liftMiniQualityCap\(\);/);
  assert.match(player, /if \(P\.mini \|\| P\._pipMode\) P\._applyMiniQualityCap\(\);/);
  // Stall-cap lift must not uncap the mini.
  assert.match(player, /if \(P\._isMobile\(\)\) P\._applyMobileQualityCap\(\);/);
});

test('mini skips hidden-chrome paints and wake churn', () => {
  assert.match(player, /if \(!P\.mini && !P\._pipMode && !\(P\._isMobile\(\) && !P\._fsOn\)\) \{\s*\n\s*P\._schedulePaintTime\(\);/);
  assert.match(player, /v\.addEventListener\('progress', \(\) => \{ if \(!P\.mini && !P\._pipMode && !\(P\._isMobile\(\) && !P\._fsOn\)\) P\._paintBuffer\(\); \}\);/);
  assert.match(player, /if \(P\.mini && !miniDrag\) return;/);
  assert.match(player, /Mini has no chrome to hide[\s\S]*?if \(P\.mini\) \{/);
});

test('mobile mini compositor cost cut', () => {
  assert.match(pmCss, /#player-root\.mini,\s*\nhtml\.mobile\[data-theme\] #player-root\.watch-page\.mini \{[\s\S]*?border-radius: 10px;[\s\S]*?box-shadow: 0 6px 18px/);
  assert.doesNotMatch(pmCss, /#player-root\.mini[\s\S]{0,400}box-shadow: 0 18px 44px/);
  assert.match(pmCss, /#player-root\.mini\.dragging \{ will-change: transform; \}/);
  assert.match(pmCss, /#player-root\.mini #video \{ transition: none; \}/);
});
