const fs = require('fs');
const assert = require('assert');
const html = fs.readFileSync('src/index.html', 'utf8');
const css = fs.readFileSync('src/mobile.css', 'utf8');
const desk = fs.readFileSync('src/styles.css', 'utf8');
const js = fs.readFileSync('src/app.js', 'utf8');
const mobileJs = fs.readFileSync('src/mobile.js', 'utf8');

// 3-dot menu at the top carries every moved option, same button ids.
assert.ok(html.includes('id="btnIptvMenu"'), 'kebab button present');
assert.ok(html.includes('aria-label="Playlist options"'), 'kebab labelled');
for (const id of ['btnCustomNew', 'btnIptvAddM3u', 'btnIptvAddXtream', 'btnIptvCustomShow']) {
  assert.ok(html.includes(`id="${id}"`), id + ' in menu');
}
assert.ok(html.indexOf('id="iptvMenu"') < html.indexOf('id="iptvListBody"'),
  'menu above playlist cards');
assert.ok(!html.includes('<div class="iptv-actions">\n            <button id="btnCustomNew"'),
  'no New buttons row on the page');
assert.ok(html.includes('id="iptvCustomSec"'), 'custom section wrapped');
assert.ok(html.includes('iptv-playlists-head'), 'playlists head marked for mobile hide');

// Mobile: playlists first, custom behind menu, section heads gone.
assert.match(css, /html\.mobile #iptvListBody \{ order: 2; \}/, 'cards at top');
assert.match(css, /html\.mobile #iptvCustomSec \{ order: 5; display: none; \}/,
  'custom section hidden until menu opens it');
assert.match(css, /html\.mobile #iptvCustomSec\.open \{ display: block; \}/);
assert.match(css, /html\.mobile \.iptv-playlists-head \{ display: none; \}/);
assert.match(css, /html\.mobile \.iptv-menu-wrap\.open \.iptv-menu \{ display: flex; \}/,
  'dropdown opens');
assert.match(css, /html\.mobile \.iptv-menu-custom \{ display: flex; \}/,
  'Custom playlists item visible on mobile');

// Compact card + URL one truncated line, never vertical.
assert.match(css, /html\.mobile \.iptv-row \{\n  flex-direction: column;/,
  'card stacks main over buttons');
assert.match(css, /html\.mobile \.iptv-row-sub \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;[^}]*word-break: normal;/s,
  'URL/sub one truncated line');
assert.match(css, /html\.mobile \.iptv-row-btns \{ display: flex; gap: 10px; width: 100%; \}/);
assert.match(css, /html\.mobile \.iptv-row-btns \.iptv-row-btn \{ flex: 1 1 0;/,
  'Edit/Refresh/Delete in thirds');
assert.ok(js.includes('iptv-row-url'), 'URL line marked');
assert.ok(js.includes('class="iptv-row-btns"'), 'buttons wrapped');

// Menu wiring: toggle, outside/Escape close, custom toggle, back close.
assert.ok(js.includes("$('btnIptvMenu').addEventListener('click'"), 'kebab toggles');
assert.ok(js.includes("$('btnIptvCustomShow').addEventListener('click'"),
  'custom item wired');
assert.ok(js.includes("sec.classList.toggle('open')"), 'custom section toggles');
assert.ok(mobileJs.includes("document.querySelector('.iptv-menu-wrap.open')"),
  'Android back closes menu first');

// Desktop unchanged: inline buttons, no kebab, custom section on page.
assert.match(desk, /\.iptv-menu-btn \{ display: none; \}/, 'no kebab on desktop');
assert.match(desk, /\.iptv-menu \{ display: flex; gap: 10px; flex-wrap: wrap; \}/,
  'desktop inline action row');
assert.match(desk, /\.iptv-menu-plus, \.iptv-menu-custom \{ display: none; \}/);
assert.match(desk, /\.iptv-row-btns \{ display: contents; \}/,
  'desktop card row unchanged');

console.log('iptv-option-a ok');
