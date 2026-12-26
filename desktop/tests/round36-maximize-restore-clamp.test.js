// Round 36: maximise/restore sideways jump (user video
// 2026-12-24). Restored window sat partly off the left edge, so
// the sidebar was cut and maximising moved the whole layout.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const main = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/src/main.rs'), 'utf8').replace(/\r\n/g, '\n');

test('restore transition clamps rect fully on-screen', () => {
  assert.match(main, /fn clamp_after_restore/);
  assert.match(main, /was_maximized && !maximized/);
  assert.match(main, /was_fullscreen && !fullscreen/);
  assert.match(main, /clamp_after_restore\(window\);\s*\n\s*remember_window/);
});

test('saved window state stores clamped rect, not raw off-screen', () => {
  const remember = main.slice(main.indexOf('fn remember_window'));
  assert.match(remember, /clamp_window_rect\(/);
});

test('off-left restore rect regression cases in Rust tests', () => {
  assert.match(main, /clamp_window_rect\(-352, 0, 1920, 1080/);
  assert.match(main, /clamp_window_rect\(-200, 40, 1360, 860/);
});
