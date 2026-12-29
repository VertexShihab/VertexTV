// Round 33 (v2.0.10 local): IPTV Option A (Android mirror) —
// playlists compact cards at the very top, URL one truncated
// line, old page option buttons/heads removed, top-right 3-dot
// dropdown carries New custom/M3U/Xtream + Custom playlists,
// every existing action preserved (no dead controls).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\r\n/g, '\n');
const js = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const conf = JSON.parse(fs.readFileSync(path.join(root, 'src-tauri/tauri.conf.json'), 'utf8').replace(/\r\n/g, '\n'));

test('version 2.0.20 stamps', () => { assert.equal(conf.version, '2.0.20'); });

test('3-dot menu top-right carries all four options', () => {
  assert.match(html, /id="iptvMenuWrap"/);
  assert.match(html, /id="btnIptvMenu"[^>]*aria-label="Playlist options"[^>]*aria-haspopup="menu"/);
  for (const id of ['btnCustomNew', 'btnIptvAddM3u', 'btnIptvAddXtream', 'btnIptvCustomShow']) {
    assert.match(html, new RegExp('id="' + id + '" class="btn[^"]*iptv-menu-item[^"]*"'), id);
  }
  // Menu sits in the head, before the playlist body in the DOM.
  assert.ok(html.indexOf('iptvMenuWrap') < html.indexOf('iptvListBody'));
});

test('old page options removed: no inline New row, playlists head hidden', () => {
  const list = html.slice(html.indexOf('id="iptvList"'), html.indexOf('id="iptvFormM3u"'));
  assert.doesNotMatch(list, /class="iptv-actions">\s*<button id="btnCustomNew"/);
  assert.match(list, /iptv-sec-head iptv-playlists-head/);
  assert.match(css, /#iptvList \.iptv-playlists-head \{ display: none; \}/);
  assert.match(html, /id="iptvCustomSec"/);
  assert.match(css, /#iptvCustomSec \{ order: 5; display: none; \}/);
  assert.match(css, /#iptvCustomSec\.open \{ display: block; \}/);
});

test('playlists at very top, custom below via flex order', () => {
  assert.match(css, /#iptvList \{ display: flex; flex-direction: column; \}/);
  assert.match(css, /#iptvListBody \{ order: 2; \}/);
  assert.match(css, /#iptvRestore \{ order: 3; \}/);
  assert.match(css, /#iptvEmpty \{ order: 4; \}/);
});

test('compact cards, URL one truncated line, buttons in thirds', () => {
  assert.match(css, /#iptvListBody \{\n  display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  assert.match(css, /#iptvList \.iptv-row-sub \{[^}]*white-space: nowrap; overflow: hidden; text-overflow: ellipsis;/s);
  assert.match(css, /\.iptv-row-btns \{ display: flex; gap: 10px; width: 100%;/);
  assert.match(css, /\.iptv-row-btns \.iptv-row-btn \{ flex: 1 1 0;/);
  assert.match(js, /<span class="iptv-row-btns">/);
});

test('menu wiring: toggle, outside/Esc close, custom toggle, no dead', () => {
  assert.match(js, /function closeIptvMenu\(\)/);
  assert.match(js, /\$\('btnIptvMenu'\)\.addEventListener\('click'/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /e\.target\.closest\('#iptvMenuWrap'\)/);
  assert.match(js, /e\.key === 'Escape'\) closeIptvMenu\(\)/);
  assert.match(js, /\$\('btnIptvCustomShow'\)\.addEventListener\('click'/);
  assert.match(js, /sec\.classList\.toggle\('open'\)/);
  // Existing actions keep their wiring.
  for (const id of ['btnCustomNew', 'btnCustomEmptyNew', 'btnIptvAddM3u', 'btnIptvAddXtream', 'btnIptvEmptyM3u', 'btnIptvEmptyXtream']) {
    assert.match(js, new RegExp("\\$\\('" + id + "'\\)\\.addEventListener"), id);
  }
  for (const attr of ['data-iptv-edit', 'data-iptv-refresh', 'data-iptv-delete']) {
    assert.ok(js.includes(attr), attr);
  }
});
