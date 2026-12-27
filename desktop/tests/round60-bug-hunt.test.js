// VertexTV round60 — PC bug hunt fixes (mock live-use, 2026-12-27).
// Run: node --test tests/round60-bug-hunt.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const appJs = read('src/app.js');
const html = read('src/index.html');
const finalJs = read('src/anifam-final.js');

test('channels drill-in is a nav place; topbar Back returns to grid', () => {
  assert.match(appJs, /const drill = value !== 'all'/);
  assert.match(appJs, /pushNav\(viewEntry\('channels'\), \{ skipCapture: true \}\)/);
  assert.match(appJs, /if \(a\.tab === 'channels'\)/);
  assert.match(appJs, /broadcaster: state\.channelBroadcaster/);
  assert.match(appJs, /state\.channelBroadcaster = ui\.broadcaster \|\| null/);
});

test('count labels follow filters', () => {
  assert.match(appJs, /state\.scoresShownCount = items\.length/);
  assert.match(appJs, /shown \+ ' of ' \+ total/);
  assert.match(appJs, /highlight\$\{n === 1 \? '' : 's'\}/);
});

test('channels search empty wording differs from empty category', () => {
  assert.match(appJs, /No channels match/);
  assert.match(appJs, /Channels not available!/);
});

test('shortcuts list: no duplicate Ctrl+1-5, Favourites Ctrl+6 present', () => {
  assert.doesNotMatch(html, /Go to section/);
  assert.match(html, /<b>Favourites<\/b><\/span><span class="stg-ctl"><span class="stg-kbd">Ctrl\+6<\/span>/);
  const page = html.slice(html.indexOf('data-page="shortcuts"'));
  assert.equal((page.match(/Ctrl\+1/g) || []).length, 1);
});

test('single error state: IPTV empty hidden on failure, highlights status cleared', () => {
  assert.match(appJs, /state\.iptvLoadFailed = true/);
  assert.match(appJs, /\|\| !!state\.iptvLoadFailed/);
  assert.match(appJs, /els\.hlStatus\.textContent = ''; \/\/ error card/);
});

test('diagnostics grammar singular/plural', () => {
  assert.match(finalJs, /c\.errors === 1 \? ' error' : ' errors'/);
  assert.match(finalJs, /counts\.attempts === 1 \? ' playback attempt\.'/);
});

const playerJs = read('src/player.js');
const css = read('src/styles.css');

test('player Esc yields to top layers (search/source/settings/field)', () => {
  assert.match(playerJs, /#searchform\.open, #sourceMenu:not\(\.hidden\)/);
  assert.match(playerJs, /isSettingsOpen/);
  assert.match(playerJs, /\['INPUT', 'TEXTAREA', 'SELECT'\]\.includes/);
});

test('quality badge clickable, dropdown list not clipped at 3 rows', () => {
  assert.match(css, /#player-root \.quality-badge \{\n  position: absolute; bottom: 102px; right: 20px; z-index: 6;\n  pointer-events: auto;/);
  assert.match(css, /\.pm-list \{\n  margin-top: calc\(var\(--pm-u\) \* 1\);\n  max-height: min\(calc\(var\(--pm-u\) \* 26\), 42cqh\);/);
});

test('mouse Follow click does not leave Space armed; FASTEST explained', () => {
  assert.match(appJs, /if \(e\.detail === 0\) \{\n        const again = els\.watchActions/);
  assert.match(appJs, /title="Fastest playable-proven server">FASTEST/);
});

test('cached home refresh failure hides loading status (no stuck line)', () => {
  assert.match(appJs, /els\.homeStatus\.classList\.add\('hidden'\);\n      if \(!quiet\) toast\(`Could not refresh/);
});
