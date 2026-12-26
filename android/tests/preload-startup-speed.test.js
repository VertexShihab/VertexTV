// Preload scroll lock + startup speed (Shihab 2026-12-26):
// scrolling during preload revealed the page below; source
// apps open instant while ours waited on script parse + feed;
// Sofascore first tap waited on the category burst.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('src/index.html');
const app = read('src/app.js');
const mobile = read('src/mobile.js');
const css = read('src/mobile.css');

test('preload overlay locks scroll, page locked until drop', () => {
  assert.match(html, /classList\.add\('m-booting'\)/);
  assert.match(html, /\.m-boot\{[^}]*touch-action:none/);
  assert.match(html, /\.m-boot\{[^}]*overflow:hidden/);
  assert.match(css, /html\.mobile\.m-booting \.app-main \{ overflow: hidden; \}/);
  assert.match(css, /\.m-boot \{[^}]*touch-action: none;/);
  assert.match(mobile, /classList\.remove\('m-booting'\)/);
});

test('events fetch starts in head, consumed once by loadEvents', () => {
  assert.match(html, /__vertexEarlyEvents/);
  assert.match(html, /invoke\('get_live_events'/);
  assert.match(app, /early\.source === src && early\.promise/);
  assert.match(app, /window\.__vertexEarlyEvents = null/);
});

test('non-critical scripts lazy, on-demand loaders wired', () => {
  assert.match(html, /requestIdleCallback\(lazy/);
  assert.match(app, /__loadScriptOnce\('multiview\.js'\)/);
  assert.match(app, /__loadScriptOnce\('updater\.js'\)/);
});

test('sofascore today warmed at idle after home load, once', () => {
  assert.match(app, /function warmSofascoreToday\(\)/);
  assert.match(app, /if \(sofaWarmed \|\| MOCK\) return;/);
  assert.match(app, /warmSofascoreToday\(\);/);
});
