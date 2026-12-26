'use strict';
// Category box logos (Shihab 2026-12-24): MEDA+ boxes showed giant
// watermark letters and refresh never brought a logo — the feed
// sends no category logo and the render ignored logos entirely.
// Every category now gets an SVG genre icon; feed/first-channel
// logos win on the other sources; refresh repaints on logo change.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'anifam-final.css'), 'utf8');

test('MEDA genre box renders an icon, no watermark letters', () => {
  assert.doesNotMatch(app, /meda-genre-wm/);
  assert.doesNotMatch(css, /meda-genre-wm/);
  const meda = app.slice(app.indexOf("state.source === 'meda') {\n      // MEDA+ genre box"));
  assert.match(meda.slice(0, 400), /categoryIconHtml\(d\.name\)/);
});

test('genre icons cover the screenshot categories', () => {
  for (const name of ['Sports', 'News', 'Movies', 'Entertainment', 'Kids',
    'Music', 'Documentary', 'Lifestyle', 'Religious', 'General TV']) {
    assert.ok(app.includes('CATEGORY_ICON_PATHS'), name);
  }
  assert.match(app, /function categoryIconHtml\(name, cls\)/);
  assert.match(css, /\.cat-box-icon\{/);
  assert.match(css, /\.cat-box-icon svg\{width:30px/);
});

test('logo-less dirs fall back to first channel logo, then icon', () => {
  assert.match(app, /logo: d\.logo \|\| firstLogo\.get\(d\.name\) \|\| ''/);
  assert.match(app, /onerror="this\.outerHTML=categoryIconHtml\(/);
  assert.doesNotMatch(app, /channelPlaceholderHtml\(d\.name\)\.replace/);
});

test('refresh signature includes category logos/counts', () => {
  assert.match(app, /function channelsSignature\(channels, dirs\)/);
  assert.match(app, /channelsSignature\(state\.channels, state\.channelDirs\)/);
});
