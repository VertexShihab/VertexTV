// Featured carousel smooth slide (Shihab 2026-12-26 video):
// old single-panel fade left a blank card + ghost text between
// matches. Outgoing/incoming panels now share one track.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const css = read('src/anifam-final.css');
const mcss = read('src/mobile.css');
const fn = app.slice(app.indexOf('function featuredCarousel'),
  app.indexOf('function renderEvents'));

test('two panels on one track, moved together, no opacity fade', () => {
  assert.match(fn, /track\.className = 'featured-track'/);
  assert.match(fn, /if \(dir > 0\) track\.appendChild\(incoming\);/);
  assert.match(fn, /else track\.insertBefore\(incoming, old\);/);
  assert.match(fn, /track\.animate\(/);
  assert.match(fn, /cubic-bezier\(0\.3,0\.7,0\.3,1\)/);
  assert.doesNotMatch(fn, /style.opacity/);
  assert.doesNotMatch(fn, /setTimeout\(\(\) => \{\s*paint\(\);/);
});

test('cleanup removes outgoing panel and resets track', () => {
  assert.match(fn, /if \(old\.parentNode\) old\.remove\(\);/);
  assert.match(fn, /track\.style\.transform = '';/);
  assert.match(fn, /anim\.onfinish = finish;/);
  assert.match(fn, /setTimeout\(finish, duration \+ 120\);/);
});

test('swipe continues from finger offset, flick changes slide', () => {
  assert.match(fn, /go\(index \+ 1, endDx\)/);
  assert.match(fn, /go\(index - 1, endDx\)/);
  assert.match(fn, /Math\.abs\(endVx\) > 0\.35/);
  assert.match(fn, /calc\(-100% \+ ' \+ from \+ 'px\)/);
  // Snap-back animates on the same track instead of jumping.
  assert.match(fn, /duration: 260/);
});

test('current panel marked so live meta patch hits the new slide', () => {
  assert.match(fn, /panel\.dataset\.featCurrent = '1';/);
  assert.match(app, /featured-info\[data-feat-current="1"\] \.featured-meta-line/);
  assert.match(fn, /old\.setAttribute\('aria-hidden', 'true'\)/);
});

test('track CSS: full-width panels, button row travels with panel', () => {
  assert.match(css, /\.featured-track\{position:absolute;inset:0;z-index:1;display:flex;will-change:transform\}/);
  assert.match(css, /\.featured-track>\.featured-info\{position:relative;flex:0 0 100%;width:100%;max-width:none;box-sizing:border-box\}/);
  assert.match(css, /\.featured-track \.featured-in\{animation:none;max-width:720px\}/);
  assert.match(mcss, /html\.mobile \.featured-track > \.featured-info \{ flex: 0 0 100%; width: 100%; \}/);
  assert.doesNotMatch(mcss, /html\.mobile \.featured-info \{ transition:/);
});

test('reduced motion / no WAAPI still paints instantly', () => {
  assert.match(fn, /if \(reduced \|\| !root\.isConnected \|\| !current \|\| !track\.animate\) \{ paint\(\); return; \}/);
});
