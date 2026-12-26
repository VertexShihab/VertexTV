// Portrait player under the status bar (2026-12-26, v1.1.34
// screenshot): enableEdgeToEdge() draws the WebView behind the
// status bar, it does not pad content below it. Removing the
// watch page's env(safe-area-inset-top) (the v1.1.34 "black
// gap" change) slid the player under the Android control
// panel. Restore the exact v1.1.31/v1.1.32 behaviour: black
// status strip above the player, sticky slot parked at the
// inset, strip travelling with it while scrolling.
// Run: node --test tests/watch-player-top.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const css = read('src/mobile.css');
const main = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');

test('watch player below status bar, v1.1.32 inset restored', () => {
  // Native side is edge-to-edge: content draws behind the bars,
  // so the page itself must reserve the top inset.
  assert.match(main, /enableEdgeToEdge\(\)/);
  // Black status strip above the player, theme colour below it.
  assert.match(css, /body\.watch-mode \.wp \{\s*padding-top: env\(safe-area-inset-top, 0px\);\s*background: linear-gradient\(180deg,\s*#000 0, #000 env\(safe-area-inset-top, 0px\),\s*var\(--bg\) env\(safe-area-inset-top, 0px\)\);\s*\}/);
  // Sticky player parks under the status bar, strip travels.
  assert.match(css, /body\.watch-mode \.wp-slot \{ top: env\(safe-area-inset-top, 0px\); \}/);
  assert.match(css, /body\.watch-mode \.wp-slot::before \{[^}]*top: calc\(-1 \* env\(safe-area-inset-top, 0px\)\);[^}]*height: env\(safe-area-inset-top, 0px\);[^}]*background: #000;/);
});
