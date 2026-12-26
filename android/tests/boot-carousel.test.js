// Boot flicker + featured/trending motion (Shihab 2026-12-23 video).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const mobile = read('src/mobile.js');
const mcss = read('src/mobile.css');
const html = read('src/index.html');
const colors = read('src-tauri/gen/android/app/src/main/res/values/colors.xml');
const mainKt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');

test('one boot skeleton until real home content, with fallback', () => {
  assert.match(mobile, /homeReady/);
  assert.match(mobile, /MutationObserver/);
  assert.match(mobile, /6000/);
  assert.doesNotMatch(mobile, /if \(boot\) boot\.remove\(\);/);
  assert.match(mcss, /\.m-boot\.m-boot-done \{ opacity: 0/);
});

test('splash, webview and first-paint bg all match app --bg #0c0a0e', () => {
  assert.match(colors, /splash_bg">#FF0C0A0E</);
  assert.match(mainKt, /Color\.rgb\(12, 10, 14\)/);
  assert.match(html, /html \{ background: #0c0a0e; \}/);
});

test('featured slide moves on a two-panel track, no fade/blank frame', () => {
  const fn = app.slice(app.indexOf('function featuredCarousel'), app.indexOf('function renderEvents'));
  assert.match(fn, /animating/);
  assert.match(fn, /featured-track/);
  assert.match(fn, /track\.animate/);
  assert.doesNotMatch(fn, /style.opacity/);
  assert.match(mcss, /\.featured-in \{ animation: none; \}/);
  assert.match(mcss, /html\.mobile \.featured-track \{[^}]*will-change: transform;/);
});

test('trending mandatory snap + drag settle to nearest card', () => {
  assert.match(mcss, /\.score-trending-row \{[^}]*scroll-snap-type: x mandatory/);
  assert.match(mcss, /scroll-snap-stop: always/);
  assert.match(app, /scrollTo\(\{ left: best, behavior: 'smooth' \}\)/);
});
