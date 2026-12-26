// Pull to refresh, whole app (Shihab 2026-12-24, Sofascore video):
// drag down from the top refreshes the current page with a spinner,
// without fighting normal scroll, horizontal shelves or the player.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const mobile = read('src/mobile.js');
const app = read('src/app.js');
const css = read('src/mobile.css');

test('gesture arms only at the top, vertical pull, past threshold', () => {
  assert.match(mobile, /if \(scroller\.scrollTop > 0\) return;/);
  assert.match(mobile, /Math\.abs\(dx\) > dy \* 0\.7/);
  assert.match(mobile, /st\.dy < 64/);
  assert.match(mobile, /ptrSet\(68, true\)/);
  // Attached to the main scroller and the Favourites page.
  assert.match(mobile, /ptrAttach\(document\.querySelector\('\.app-main'\)/);
  assert.match(mobile, /ptrAttach\(favPage/);
});

test('player/watch/settings surfaces never pull', () => {
  assert.match(mobile, /classList\.contains\('watch-mode'\)/);
  assert.match(mobile, /classList\.contains\('player-mode'\)/);
  assert.match(mobile, /settingsOpen\(\) \|\| moreOpen\(\)/);
  assert.match(mobile, /__vertexPlayerLocked/);
});

test('refresh is current-page only, scores keeps pacing path', () => {
  assert.match(app, /window\.__vertexPullRefresh = async function/);
  assert.match(app, /state\.tab === 'scores'\) await loadScores\(true\)/);
  assert.match(app, /state\.tab === 'channels'.*loadChannels\(true, true\)/s);
  assert.match(app, /state\.tab === 'highlights'\) await loadHighlights\(true, true\)/);
  assert.match(app, /state\.tab === 'iptv'\) \{\s+await loadIptvPlaylists\(\)/);
  assert.match(app, /await loadEvents\(true, true\)/);
  // One pull at a time.
  assert.match(app, /if \(pullRefreshing\) return false;/);
});

test('spinner styled, accent when ready/spinning', () => {
  assert.match(css, /\.m-ptr \{/);
  assert.match(css, /\.m-ptr-ready \.m-ptr-spin \{ border-top-color: var\(--accent\); \}/);
  assert.match(css, /@keyframes m-ptr-rot/);
});
