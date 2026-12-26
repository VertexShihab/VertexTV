// Minimize -> immediate reopen black screen (Shihab video
// 2026-12-24): process/page survive, WebView surface does not,
// so the dark window background showed ~1.5s while the page
// re-rastered. Fix: hold the last composited frame over the
// window on resume until the first real frame is ready, and
// drop the forced whole-page hardware layer.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mainKt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');

test('last frame captured on pause before the webview pauses', () => {
  const pause = mainKt.slice(mainKt.indexOf('override fun onPause()'));
  assert.ok(pause.indexOf('captureLastFrame()') < pause.indexOf('super.onPause()'));
  assert.match(mainKt, /PixelCopy\.request\(/);
  assert.match(mainKt, /Build\.VERSION\.SDK_INT >= 26/);
  // Half-size bitmap: quarter memory, memory-only snapshot.
  assert.match(mainKt, /Bitmap\.createBitmap\(maxOf\(1, w \/ 2\), maxOf\(1, h \/ 2\)/);
});

test('resume holds the frame until the first real frame, then drops it', () => {
  const resume = mainKt.slice(mainKt.indexOf('override fun onResume()'));
  assert.ok(resume.indexOf('super.onResume()') < resume.indexOf('showResumeOverlay()'));
  assert.match(mainKt, /postVisualStateCallback\(/);
  assert.match(mainKt, /postOnAnimation \{ removeResumeOverlay\(\) \}/);
  assert.match(mainKt, /webView\.postInvalidateOnAnimation\(\)/);
  // Overlay never eats touches and can never trap the app.
  assert.match(mainKt, /isClickable = false/);
  assert.match(mainKt, /postDelayed\(removeOverlayRunnable, 2500\)/);
});

test('no forced whole-page hardware layer', () => {
  assert.match(mainKt, /setLayerType\(View\.LAYER_TYPE_NONE, null\)/);
  assert.doesNotMatch(mainKt, /LAYER_TYPE_HARDWARE/);
});
