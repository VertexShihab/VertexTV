// Featured card fixed size (Shihab 2026-12-24 ~01:31 Dhaka:
// card grew/shrank per slide). Mobile height is pinned at
// 248px; title/meta/button zones are fixed so no slide content
// (long title, long league, missing meta, upcoming pill vs
// Watch Now) can resize the card. Skeleton + boot match.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mcss = read('src/mobile.css');
const html = read('src/index.html');

test('mobile featured card height is pinned, not content-driven', () => {
  assert.match(mcss, /html\.mobile \.featured \{\s*\n\s*height: 248px; min-height: 248px; max-height: 248px;/);
  assert.doesNotMatch(mcss, /html\.mobile \.featured \{\s*\n\s*height: auto/);
});

test('title zone reserves two lines and clamps', () => {
  assert.match(mcss, /html\.mobile \.featured-info h1 \{[^}]*min-height: calc\(26px \* 1\.18 \* 2\)/s);
  assert.match(mcss, /html\.mobile \.featured-info h1 \{[^}]*-webkit-line-clamp: 2/s);
});

test('meta row and meta line are single fixed lines', () => {
  assert.match(mcss, /html\.mobile \.featured-meta \{\s*\n\s*margin-bottom: 14px; flex-wrap: nowrap; overflow: hidden;/);
  assert.match(mcss, /html\.mobile \.featured-info p \{[^}]*height: 21px;[^}]*white-space: nowrap/s);
  assert.match(mcss, /html\.mobile \.featured-info p\[hidden\] \{ display: block; visibility: hidden; \}/);
});

test('button row fixed whether Watch Now or countdown pill', () => {
  assert.match(mcss, /html\.mobile \.featured \.btns \{[^}]*min-height: 70px;/s);
  assert.match(mcss, /html\.mobile \.featured-in \{\s*\n\s*display: flex; flex-direction: column; flex: 1;/);
});

test('skeleton and boot featured match the fixed height', () => {
  assert.match(mcss, /html\.mobile \.sk-featured \{ height: 248px; min-height: 248px;/);
  assert.match(mcss, /html\.mobile \.m-boot-featured \{\s*\n\s*flex: none; height: 248px; min-height: 248px;/);
  assert.match(html, /html\.mobile \.m-boot-featured\{flex:none;height:248px;min-height:248px;/);
});
