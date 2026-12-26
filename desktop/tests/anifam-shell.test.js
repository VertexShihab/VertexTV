// VertexTV — AniFam shell port regression tests (2026-12-22).
// Direction: AniFam v2.3.53 is the reference shell, VertexTV latest
// (5 sources) is the target. Static checks over the shell layer:
// tokens/geometry, settings popup sheet, presets/fonts, shortcuts,
// drag-lock, and that identity + sources are untouched.
// Run: node --test tests/anifam-shell.test.js   (no deps)
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const html = read('src/index.html');
const shellCss = read('src/anifam-shell.css');
const shellJs = read('src/shell.js');
const conf = JSON.parse(read('src-tauri/tauri.conf.json'));

test('identity unchanged, own dev port (AniFam owns 1420)', () => {
  assert.equal(conf.identifier, 'tv.vertex.desktop');
  assert.equal(conf.productName, 'VertexTV');
  assert.equal(conf.build.devUrl, 'http://localhost:1437');
  assert.match(html, /<title>VertexTV<\/title>/);
  // v2.0.3 AniFam-shell release: every stamp agrees.
  assert.equal(conf.version, '2.0.3');
  assert.match(read('src-tauri/Cargo.toml'), /^version = "2\.0\.3"$/m);
  assert.match(read('src-tauri/Cargo.lock'), /name = "vertextv"\nversion = "2\.0\.3"/);
  assert.match(html, /id="sideVersion">2\.0\.3</);
  assert.match(html, /id="aboutVersion">2\.0\.3</);
  assert.doesNotMatch(read('src/app.js'), /0\.4\.28/);
});

test('all 5 sources still in the switcher, old sources absent', () => {
  for (const src of ['crexify', 'maxliv', 'playz', 'meda', 'livxow']) {
    assert.match(html, new RegExp(`data-source="${src}"`), src);
  }
  assert.doesNotMatch(html, /data-source="(vertex|durbar)"/);
});

test('AniFam shell geometry: 208 sidebar, 68 rail, 56 topbar, backdrop', () => {
  assert.match(shellCss, /#sidebar \{\s*\n\s*width: 208px;/);
  assert.match(shellCss, /body\.sidebar-collapsed #sidebar \{ width: 68px;/);
  assert.match(shellCss, /--topbar-h: 56px;/);
  assert.match(shellCss, /#bg-art \{/);
  assert.match(html, /id="bg-art"/);
  assert.match(html, /class="side-brand" id="sideBrand"/);
  assert.match(html, /id="btnCollapse"/);
  assert.match(shellCss, /grid-template-areas: "sidebar topbar" "sidebar main";/);
});

test('AniFam tokens + fonts bundled locally', () => {
  assert.match(shellCss, /--bg: #0c0a0e;/);
  assert.match(shellCss, /--accent: #ff3048;/);
  assert.match(shellCss, /:root\[data-theme="light"\] \{[^}]*--bg: #f6f4f8;/s);
  for (const f of ['dm-sans.woff2', 'inter-Regular.woff2', 'space-grotesk.woff2']) {
    assert.ok(fs.existsSync(path.join(root, 'src/assets/fonts', f)), f);
  }
  assert.match(shellCss, /font-family: var\(--app-font/);
});

test('settings is a popup sheet with presets + font picker', () => {
  assert.match(html, /id="settingsBackdrop"/);
  assert.match(html, /id="presetGrid"/);
  assert.match(html, /id="fontGrid"/);
  assert.match(shellCss, /#view-settings \{\s*\n\s*position: fixed;/);
  assert.match(shellJs, /openSettings/);
  assert.match(shellJs, /vertex\.theme-preset/);
  assert.match(shellJs, /vertex\.font/);
  const presets = shellJs.match(/"id": "[a-z0-9-]+"/g) || [];
  assert.ok(presets.length >= 15, `15 AniFam presets, got ${presets.length}`);
  for (const id of ['poster', 'crimson', 'ocean', 'apple-music', 'graphite']) {
    assert.match(shellJs, new RegExp(`"id": "${id}"`), id);
  }
  for (const id of ['dm-sans', 'inter', 'poppins', 'space-grotesk']) {
    assert.match(shellJs, new RegExp(`id: '${id}'`), id);
  }
});

test('AniFam shortcuts + drag-lock wired', () => {
  assert.match(shellJs, /k === 'b'/);
  assert.match(shellJs, /k === ','/);
  assert.match(shellJs, /k === 'd'/);
  assert.match(shellJs, /k === 'k'/);
  assert.match(shellJs, /TAB_KEYS/);
  assert.match(shellJs, /'contextmenu', 'dragstart', 'selectstart', 'dragover', 'drop'/);
  assert.match(shellJs, /el\.scrollLeft = 0/);
  assert.match(shellCss, /overscroll-behavior: contain; touch-action: pan-y;/);
});

test('player chrome follows AniFam, aspect never opens settings', () => {
  const stylesCss = read('src/styles.css');
  assert.match(stylesCss, /\.seek-fill \{[\s\S]*?background: var\(--accent\);/);
  assert.match(stylesCss, /\.pbtn \{\s*\n\s*width: 36px; height: 36px;/);
  assert.doesNotMatch(shellCss, /\.p-btn \{\s*\n\s*width:|\.p-seek|\.p-sheet \{/, 'player overrides live in styles.css now');
  // Player bar trims to 40px; brand row must trim with it or the
  // fixed player clips the logo (measured 2026-12-22).
  assert.match(shellCss, /body\.player-mode \.side-brand \{ height: 40px; \}/);
  assert.match(shellCss, /body\.player-mode #player-root \{ top: 40px; \}/);
  const player = read('src/player.js');
  assert.match(player, /_cycleAspect/);
  assert.match(player, /P\._toast\('Aspect ' \+ next, 1400, 'aspect'\)/);
});

test('no emoji in shell layer', () => {
  assert.doesNotMatch(shellCss + shellJs, /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u);
});

test('slice 3A settings sheet: AniFam geometry, nav, search, controls', () => {
  // Sheet geometry + material.
  assert.match(shellCss, /\.stg-overlay \{[^}]*top: var\(--topbar-h, 56px\);[^}]*padding: 0 32px 20px;/s);
  assert.match(shellCss, /\.stg-scrim, \.settings-backdrop \{[^}]*background: rgba\(0, 0, 0, 0\.45\);/s);
  assert.match(shellCss, /grid-template: "nav head" 56px "nav body" minmax\(0, 1fr\) \/ 248px minmax\(0, 1fr\);/);
  assert.match(shellCss, /width: min\(1020px, 100%\); height: min\(760px, 100%\);/);
  assert.match(shellCss, /background: color-mix\(in srgb, var\(--bg\) 92%, transparent\);/);
  assert.match(shellCss, /:root\[data-theme="light"\] #view-settings\.stg \{[^}]*color-mix\(in srgb, var\(--bg\) 94%, transparent\)/s);
  assert.match(shellCss, /backdrop-filter: blur\(28px\) saturate\(1\.1\);/);
  assert.match(shellCss, /transform: translateY\(14px\);[^}]*transition: opacity 160ms linear, transform 160ms/s);
  assert.match(shellCss, /\.stg-overlay\.open #view-settings\.stg-sheet \{ opacity: 1; transform: translateY\(0\); \}/);
  // Nav rows 36 r9, groups, sub-rows with current value.
  assert.match(shellCss, /\.stg-nav-row \{[^}]*height: 36px;[^}]*border-radius: 9px;/s);
  assert.match(shellCss, /\.stg-nav-row\.on \.stg-nav-ico \{[^}]*color: var\(--stg-mark\);/s);
  assert.match(html, /stg-nav-group">Playback</);
  assert.match(html, /stg-nav-group">Look</);
  assert.match(html, /stg-nav-group">App</);
  assert.match(html, /data-cat="themes"[^>]*>[\s\S]*?id="navPresetValue"/);
  assert.match(html, /data-cat="fonts"[^>]*>[\s\S]*?id="navFontValue"/);
  // Search box + slash hint + clear + count + empty.
  assert.match(html, /id="settingsSearchInput"/);
  assert.match(html, /id="settingsSearchKey"[^>]*>\/</);
  assert.match(html, /id="settingsSearchClear"/);
  assert.match(html, /id="settingsSearchCount" aria-live="polite"/);
  assert.match(html, /id="settingsEmpty"/);
  assert.match(shellJs, /oneSpelling/);
  assert.match(shellJs, /replace\(\/colour\/g, 'color'\)/);
  // Breadcrumb + page head + cards/rows/column.
  assert.match(html, /stg-crumb-root">Settings</);
  assert.match(html, /id="settingsCrumb"/);
  assert.match(shellCss, /\.stg-column \{[^}]*width: min\(760px, calc\(100% - 48px\)\);/s);
  assert.match(shellCss, /\.stg-card \{[^}]*padding: 4px 20px;[^}]*border-radius: 16px;/s);
  assert.match(shellCss, /\.stg-row \{[^}]*min-height: 60px;/s);
  assert.match(shellCss, /\.stg-section-head h3 \{[^}]*font-size: 15px;/s);
  // Narrow mode.
  assert.match(shellCss, /@media \(max-width: 859px\)/);
  assert.match(shellCss, /data-mode="narrow-list"/);
  assert.match(shellJs, /narrowPage/);
  // Controls: toggle, segmented, custom dropdown (no native select UI).
  assert.match(shellCss, /\.stg-sw \.track \{[^}]*width: 44px; height: 26px;/s);
  assert.match(shellCss, /--stg-mark: #8191dc;/);
  assert.match(shellCss, /--stg-mark: #5566b8;/);
  assert.match(shellCss, /\.stg-seg \{[^}]*width: 210px;[^}]*padding: 3px; border-radius: 10px; background: var\(--ov-1\);/s);
  assert.match(shellCss, /\.stg-seg \.pf-seg-btn \{[^}]*min-height: 30px;[^}]*border-radius: 7px;[^}]*font-size: 13px;/s);
  assert.match(shellCss, /\.stg-seg \.pf-seg-btn\.on \{ background: var\(--solid\); color: var\(--solid-ink\);/);
  assert.match(shellCss, /\.stg-dd-btn \{[^}]*min-width: 150px; height: 36px;[^}]*border-radius: 10px; background: var\(--ov-1\);/s);
  assert.match(shellCss, /\.stg-dd-menu \{[^}]*padding: 5px;[^}]*border-radius: 12px;/s);
  assert.match(shellCss, /\.stg \.pf-dd-item \{[^}]*padding: 9px 10px;[^}]*border-radius: 8px;/s);
  assert.match(shellJs, /enhanceDropdown/);
  assert.match(shellJs, /aria-haspopup', 'listbox'/);
  // Every existing control kept its id.
  for (const id of ['qualityPref', 'bufferPref', 'forceLow', 'favTeamNotify',
    'proxyEnabled', 'proxyKind', 'proxyHost', 'proxyPort', 'proxyUsername',
    'proxyPassword', 'proxySave', 'highlightCacheInfo', 'highlightCacheClear',
    'backupExport', 'backupImport', 'backupFile', 'updateCheckBtn',
    'themeAutoBtn', 'themeDarkBtn', 'themeLightBtn', 'sourcePref',
    'reduceMotion', 'collapseSidebar', 'resetSettingsBtn', 'resetModal']) {
    assert.match(html, new RegExp(`id="${id}"`), id);
  }
  // Accent picker: modes, 8 swatches, custom well, manual clears preset.
  assert.match(shellJs, /Art tint \(auto\)/);
  assert.match(shellJs, /VertexTV red/);
  assert.match(shellJs, /vertex\.accent-mode/);
  assert.match(shellCss, /\.ac-sw \{[^}]*width: 30px; height: 30px;/s);
  assert.match(shellCss, /\.ac-sw\.on \{ box-shadow: 0 0 0 2px var\(--card\), 0 0 0 4px var\(--sw/);
  // Theme preference: auto default, OS follow, switching suppression.
  assert.match(html, /dataset\.themePref/);
  assert.match(shellJs, /prefers-color-scheme: light/);
  assert.match(shellJs, /theme-switching/);
  assert.match(shellCss, /html\.theme-switching \*/);
  // No fake Windows toggles (no Rust autostart/tray backend).
  assert.doesNotMatch(html, /Start with Windows|Close to tray/);
});

test('settings sheet survives tab switching (watch -> home -> settings)', () => {
  const appJs = read('src/app.js');
  // switchTab must not hide the popup sheet; the overlay owns it.
  assert.match(appJs, /prevTab !== 'settings'.*tab !== 'settings'/s); // settings sheet never hidden by tab switch
  // openSettings also unhides the sheet defensively.
  assert.match(shellJs, /overlay\.classList\.remove\('hidden'\);\n    sheet\.classList\.remove\('hidden'\);/);
});
