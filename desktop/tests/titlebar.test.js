// VertexTV — title bar tests. Slice 3A (2026-12-22) replaced design
// B with AniFam's integrated bar: nav arrows, expanding search, and
// the 142x32 notch with the theme toggle in the profile-avatar slot
// (user: profile nai, theme ta ekhane add kore felo).
// Run: node --test tests/titlebar.test.js   (no deps)
//
// Static checks over the real src/index.html + src/styles.css:
// layout structure, no-drag coverage (AniFam lesson: a drag region
// must never eat button/search clicks), player-mode slim variant,
// both-theme glass tokens, and zero emoji in the bar markup.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\r\n/g, '\n');
const shellCss = fs.readFileSync(path.join(root, 'src/anifam-shell.css'), 'utf8').replace(/\r\n/g, '\n');
const shellJs = fs.readFileSync(path.join(root, 'src/shell.js'), 'utf8').replace(/\r\n/g, '\n');
const appJs = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const caps = fs.readFileSync(path.join(root, 'src-tauri/capabilities/default.json'), 'utf8').replace(/\r\n/g, '\n');

const barStart = html.indexOf('<header id="topbar"');
const barEnd = html.indexOf('</header>', barStart);
assert.ok(barStart >= 0 && barEnd > barStart, 'topbar header present');
const bar = html.slice(barStart, barEnd);

test('AniFam structure: nav arrows, expanding search, notch with theme in profile slot', () => {
  const order = ['btnSidebarToggle', 'tb-nav', 'btnBack', 'btnForward', 'btnRefresh',
    'searchform', 'searchToggle', 'globalSearchInput', 'searchClose',
    'top-right-cluster', 'btnTheme', 'cluster-sep', 'tb-win-min', 'tb-win-max', 'tb-win-close'];
  let last = -1;
  for (const id of order) {
    const i = bar.indexOf(id);
    assert.ok(i > last, `${id} present in left-to-right order in title bar`);
    last = i;
  }
  assert.equal(html.indexOf('content-nav'), -1, 'no content-nav row');
  const main = html.slice(html.indexOf('<main id="main">'));
  assert.equal(main.indexOf('id="btnBack"'), -1, 'nav not in content area');
  // Exactly one theme toggle, inside the notch, no profile anywhere.
  assert.equal(html.split('id="btnTheme"').length - 1, 1, 'one theme toggle');
  assert.doesNotMatch(bar.replace(/<!--[\s\S]*?-->/g, ''), /account|avatar|profile/i, 'no profile in the bar');
  assert.match(bar, /<header id="topbar" data-tauri-drag-region="deep">/);
  assert.match(html, /class="side-brand" id="sideBrand"[^>]*data-tauri-drag-region="deep"/);
  // Notch geometry (AniFam styles-glass.css).
  assert.match(shellCss, /\.top-right-cluster \{[^}]*width: 142px; height: 32px;[^}]*padding: 3px 3px 0 8px;[^}]*border-radius: 0 0 0 14px;/s);
  assert.match(shellCss, /--notch-fill: rgba\(0, 0, 0, 0\.42\);/);
  // Light fill is AniFam's black 12% on the WHOLE notch (theme
  // included); the window buttons carry no fill of their own, so
  // the cluster is one box, not theme-outside + grey win box
  // (user 2026-12-29).
  assert.match(shellCss, /:root\[data-theme="light"\] \.top-right-cluster \{ --notch-fill: rgba\(0, 0, 0, 0\.12\); \}/);
  assert.doesNotMatch(shellCss, /\[data-theme="light"\] #topbar \.win-controls \{ background:/);
  assert.match(shellCss, /#topbar \.win-controls, \.win-controls \{[^}]*background: transparent;/s);
  assert.match(shellCss, /\.top-right-cluster::before \{[^}]*left: -8px;[^}]*radial-gradient\(circle at 0 100%, transparent 7\.75px, var\(--notch-fill\) 8\.25px\)/s);
  assert.match(shellCss, /#topbar \{[^}]*padding: 0 154px 0 16px;/);
  // Theme slot: 30x24 r8, 16px glyph, 65ms, no press scale.
  assert.match(shellCss, /\.top-right-cluster \.theme-slot, #btnTheme \{[^}]*width: 30px; height: 24px;[^}]*border-radius: 8px;/s);
  assert.match(shellCss, /\.top-right-cluster \.theme-slot:active \{ background: var\(--ov-3\); transform: none; \}/);
  assert.match(appJs, /Theme: \$\{resolved\} \(click or Ctrl\+D for/);
  // Window buttons 30x24 r7, hit area to edges, close reds.
  assert.match(shellCss, /\.top-right-cluster \.win-btn \{[^}]*width: 30px; height: 24px;[^}]*border-radius: 7px;/s);
  assert.match(shellCss, /\.top-right-cluster \.win-btn::after \{[^}]*top: -3px; bottom: -5px;/s);
  assert.match(shellCss, /\.top-right-cluster \.win-btn\.close::after \{ right: -3px; \}/);
  assert.match(shellCss, /\.win-btn\.close:hover \{ background: #e81123;/);
  assert.match(shellCss, /\.win-btn\.close:active \{ background: #b80f1d;/);
  // AniFam winGlyph geometry in app.js.
  assert.match(appJs, /M1 6h10/);
  assert.match(appJs, /<rect x="1" y="1" width="10" height="10" rx="2"\/>/);
  assert.match(appJs, /M1 1l10 10M11 1L1 11/);
  // Nav arrows/refresh: 34 round, hover, active scale, disabled.
  assert.match(shellCss, /\.icon-btn, \.tb-btn \{[^}]*width: 34px; height: 34px;[^}]*border-radius: 50%;/s);
  assert.match(shellCss, /\.icon-btn:active, \.tb-btn:active \{ transform: scale\(0\.9\); \}/);
  assert.match(shellCss, /\.icon-btn:disabled, \.tb-btn:disabled \{ opacity: 0\.35;/);
  // Scroll frost.
  assert.match(shellCss, /#topbar::before \{[^}]*transition: opacity 240ms[^}]*blur\(24px\) saturate\(1\.4\)/s);
  assert.match(shellCss, /#topbar\.lifted::before \{ opacity: 1; \}/);
  assert.match(appJs, /classList\.toggle\('lifted', els\.mainScroll\.scrollTop > 6\)/);
  // Brand drag guard.
  assert.match(shellJs, /Math\.hypot\(e\.clientX - brandDown\[0\], e\.clientY - brandDown\[1\]\) > 5/);
});

test('back, forward and refresh all kept, SVG only, zero emoji in the bar', () => {
  for (const id of ['btnBack', 'btnForward', 'btnRefresh']) {
    const m = html.match(new RegExp(`<button id="${id}"[\\s\\S]*?</button>`));
    assert.ok(m, `${id} button present`);
    assert.match(m[0], /<svg /, `${id} carries an SVG icon`);
  }
  assert.doesNotMatch(bar, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u, 'no emoji in title bar markup');
});

test('every interactive child is no-drag (clicks cannot be eaten by dragging)', () => {
  const interactive = bar.match(/<(?:button|input|form)\b[^>]*>/g) || [];
  assert.ok(interactive.length >= 10, 'all bar controls found');
  for (const tag of interactive) {
    assert.match(tag, /data-tauri-drag-region="false"/, `no-drag on ${tag.slice(0, 60)}`);
  }
  assert.match(bar, /<form id="searchform"[^>]*data-tauri-drag-region="false"/,
    'whole expanding search form is no-drag');
  assert.match(bar, /id="globalSearchResults"[^>]*data-tauri-drag-region="false"/,
    'suggest dropdown is no-drag');
  assert.match(shellCss, /#topbar button, #topbar input, #topbar form, #topbar a \{ -webkit-app-region: no-drag; \}/);
  assert.match(shellCss, /#searchform \{[^}]*-webkit-app-region: no-drag;/s);
});

test('expanding search + suggest dropdown (AniFam values)', () => {
  assert.match(shellCss, /#searchform \{[^}]*width: 34px; height: 34px;[^}]*border-radius: 50%;[^}]*transition: width 240ms/s);
  assert.match(shellCss, /#searchform\.open \{[^}]*width: 300px; max-width: 34vw; height: 42px;[^}]*border-radius: 21px;[^}]*background: rgba\(255, 255, 255, 0\.09\);/s);
  assert.match(shellCss, /:root\[data-theme="light"\] #searchform\.open \{[^}]*background: var\(--ov-1\); border-color: var\(--line\);/s);
  assert.match(shellCss, /:root\[data-theme="light"\] #searchform\.open:focus-within \{[^}]*border-color: var\(--accent-edge\);/s);
  assert.match(shellCss, /#globalSearchInput \{[^}]*font-size: 15px;[^}]*transition: opacity 160ms var\(--ease\) 60ms/s);
  assert.match(shellCss, /#searchform\.open \.search-close \{ width: 28px;/);
  assert.match(shellCss, /#globalSearchResults, \.tb-search-results \{[^}]*top: 48px;[^}]*max-height: 384px;[^}]*background: var\(--bg-2\); border: 1px solid var\(--line-2\); border-radius: var\(--r\);/s);
  assert.match(shellCss, /\.gs-row \{[^}]*display: flex; gap: 10px; padding: 8px 10px;/s);
  assert.match(shellCss, /\.gs-art \{[^}]*width: 32px; height: 46px;/s);
  assert.match(shellCss, /\.gs-row:hover, \.gs-row\.active \{ background: var\(--ov-1\); \}/);
  // Recents + keyboard layering in app.js.
  assert.match(appJs, /vertex\.recent-searches/);
  assert.match(appJs, /renderRecentSearches/);
  assert.match(appJs, /Recent searches/);
  assert.match(appJs, /ArrowDown/);
  assert.match(appJs, /openSearchBar\(\);/);
});

test('match kebab at card right edge (hero + league rows)', () => {
  // User order 2026-12-09: kebab further right. Hero slot eats
  // card padding; event-row grid has no spare column after it.
  assert.match(css, /\.hero-top \.card-kebab-slot \{ margin-left: auto; margin-right: -14px;/);
  assert.match(css, /\.event-row \{[^}]*grid-template-columns: 118px minmax\(0, 1fr\) auto 150px 30px;/s);
  assert.match(css, /\.event-row \{[^}]*padding: 14px 0 14px 2px;/s);
});

test('player mode: 40px slim bar, notch stays, nav + search hide', () => {
  assert.match(css, /body\.player-mode #topbar \{ flex: 0 0 40px; height: 40px;/);
  assert.match(shellCss, /body\.player-mode #topbar \.tb-nav,\s*\nbody\.player-mode #topbar #searchform \{ display: none; \}/);
  // Theme stays in the notch with the window controls in player mode.
  assert.match(shellCss, /body\.player-mode #topbar #btnTheme \{ display: grid; \}/);
});

test('F11 toggles native window fullscreen, stacks over player fullscreen', () => {
  assert.match(appJs, /e\.key === 'F11'/);
  assert.match(appJs, /w\.setFullscreen\(!fs\)/);
  // Slice 3B (AniFam layering): F11 never exits element fullscreen
  // first — window and element fullscreen unwind independently.
  const f11 = appJs.slice(appJs.indexOf("e.key === 'F11'"),
    appJs.indexOf("e.key === 'k'"));
  assert.doesNotMatch(f11, /exitFullscreen/);
  // Pure over player: F11 notifies the player to hide app chrome;
  // Esc restore lives in player.js and keeps the player open.
  assert.match(f11, /P\.setWindowFullscreen\(!fs\)/);
  const playerJs = fs.readFileSync(path.join(root, 'src/player.js'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(playerJs, /else if \(P\._winFs && !P\._fsOn\) P\._exitWindowFullscreen\(\);/);
  assert.match(playerJs, /requestFullscreen/);
  assert.match(caps, /core:window:allow-set-fullscreen/);
  assert.match(caps, /core:window:allow-is-fullscreen/);
});
