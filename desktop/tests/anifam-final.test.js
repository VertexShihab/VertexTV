// VertexTV — AniFam final slice 3B (backdrop/tint/accent, motion,
// feedback, gamepad, shortcuts, icons, cards,
// virtual list, diagnostics). Values are AniFam v2.3.53 exact.
// Run: node --test tests/anifam-final.test.js   (no deps)
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const html = read('src/index.html');
const app = read('src/app.js');
const shell = read('src/shell.js');
const css = read('src/anifam-final.css');
const js = read('src/anifam-final.js');
const styles = read('src/styles.css');

/* Load anifam-final.js in a vm with a minimal DOM stub; boot is
   deferred (readyState 'loading'), pure helpers stay reachable. */
function loadVaf() {
  const style = {
    _p: {},
    setProperty(k, v) { this._p[k] = v; },
    removeProperty(k) { delete this._p[k]; },
    getPropertyValue(k) { return this._p[k] || ''; },
  };
  const elStub = () => ({
    dataset: {}, style: { ...style, _p: {} },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null, appendChild(c) { return c; },
    querySelectorAll: () => [], querySelector: () => null,
    addEventListener() {}, remove() {},
  });
  const documentStub = {
    readyState: 'loading',
    documentElement: { dataset: { theme: 'dark' }, style },
    body: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
    addEventListener() {}, getElementById: () => null,
    querySelectorAll: () => [], querySelector: () => null,
    createElement: elStub,
  };
  const sandbox = {
    console: { error() {}, warn() {}, log() {} },
    document: documentStub,
    navigator: { userAgent: 'test', platform: 'test', language: 'en', onLine: true },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: clearTimeout,
    URL, Blob: class {}, Image: class {},
    MutationObserver: class { observe() {} },
    KeyboardEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } },
    Element: class {},
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1', overflowY: 'visible' }),
  };
  sandbox.window = sandbox;
  sandbox.window.addEventListener = () => {};
  sandbox.window.matchMedia = () => ({ matches: false, addEventListener() {} });
  sandbox.window.innerWidth = 1280;
  sandbox.window.innerHeight = 800;
  vm.createContext(sandbox);
  vm.runInContext(js, sandbox);
  return sandbox.window.VertexAniFam;
}

test('final slice files are linked after shell, backdrop layers + net chip + modal root exist', () => {
  assert.match(html, /<link rel="stylesheet" href="anifam-final\.css">/);
  assert.ok(html.indexOf('anifam-shell.css') < html.indexOf('anifam-final.css'));
  assert.ok(html.indexOf('src="shell.js"') < html.indexOf('src="anifam-final.js"'));
  assert.match(html, /<div id="bg-art" aria-hidden="true"><div class="bg-layer"><\/div><div class="bg-layer"><\/div><div id="bg-scrim">/);
  assert.match(html, /<span id="netChip" class="net" hidden>Offline<\/span>/);
  assert.match(html, /<div id="modal-root" hidden><\/div>/);
  assert.match(html, /<div id="toast-stack" aria-live="polite"><\/div>/);
});

test('backdrop: two crossfading layers, blur90 saturate1.35 dim.5 scale1.12, 1.4s fade, 90s drift', () => {
  assert.match(css, /#bg-art \.bg-layer \{[^}]*filter: blur\(90px\) saturate\(1\.35\) brightness\(var\(--bg-dim, 0\.5\)\);/s);
  assert.match(css, /transform: scale\(1\.12\);/);
  assert.match(css, /transition: opacity 1\.4s cubic-bezier\(0\.42, 0, 0\.58, 1\);/);
  assert.match(css, /animation: bg-drift 90s ease-in-out infinite alternate;/);
  assert.match(css, /to \{ transform: scale\(1\.18\) translate\(-1\.5%, 1%\) rotate\(0\.6deg\); \}/);
  assert.match(css, /:root\[data-theme="light"\] #bg-art \.bg-layer \{[^}]*blur\(90px\) saturate\(1\.15\) brightness\(1\)/s);
  assert.match(css, /--tint: #0c0a0e;/);
  assert.match(js, /setAttribute\('data-tinted', '1'\)/);
  assert.match(js, /setProperty\('--tint-rgb'/);
  assert.match(js, /setProperty\('--bg-dim'/);
});

test('light pastel tint mixes are the AniFam round-96 values', () => {
  assert.match(css, /--bg: color-mix\(in srgb, rgb\(var\(--tint-rgb\)\) 13%, #f6f4f8\);/);
  assert.match(css, /--bg-2: color-mix\(in srgb, rgb\(var\(--tint-rgb\)\) 14%, #edeaf0\);/);
  assert.match(css, /--card: color-mix\(in srgb, rgb\(var\(--tint-rgb\)\) 10%, #fcfbfd\);/);
  assert.match(css, /--raised: color-mix\(in srgb, rgb\(var\(--tint-rgb\)\) 12%, #efedf2\);/);
  assert.match(css, /120% 90% at 50% 22%/);
});

test('accent derivation: dark dim/edge .18/.35, light contrast-darkens to 4.5:1, dim/edge .10/.45', () => {
  const v = loadVaf();
  const dark = v.deriveAccentVars([255, 122, 0], 'dark');
  assert.equal(dark['--accent'], '#ff7a00');
  assert.equal(dark['--accent-soft'], '#ff7a00');
  assert.match(dark['--accent-dim'], /0\.18\)$/);
  assert.match(dark['--accent-edge'], /0\.35\)$/);
  const light = v.deriveAccentVars([255, 214, 64], 'light');
  assert.notEqual(light['--accent'], '#ffd640'); // darkened for contrast
  assert.match(light['--accent-dim'], /0\.1\)$/);
  assert.match(light['--accent-edge'], /0\.45\)$/);
  assert.match(js, /contrast\(accent, \[255, 255, 255\]\) < 4\.5/);
  assert.match(js, /mixRgb\(accent, \[0, 0, 0\], 0\.07\)/);
  assert.match(js, /max < 56 \|\| min > 232 \|\| max - min < 24/);
});

test('accent modes wire to the slice-3A picker; art derives from context, preset wins', () => {
  assert.match(shell, /window\.VertexAniFam\.paintAccent\(preset\.accent\)/);
  assert.match(shell, /window\.VertexAniFam\.paintAccent\(\)/);
  assert.match(js, /vertex\.accent-mode/);
  assert.match(js, /vertex\.accent-custom/);
  assert.match(js, /vertex\.theme-preset/);
  assert.match(app, /setHomeArtContext\(hero\)/);
  assert.match(app, /setWatchArtContext\(play\)/);
  assert.match(app, /restoreBrowseArtContext\(\)/);
  assert.match(app, /leagueColour\(league\)/);
});

test('motion: page-enter 320ms, arrive 559ms/45.5ms stagger cap 14, reduced motion/transparency/contrast', () => {
  assert.match(css, /\.page-enter \{ animation: page-enter 320ms cubic-bezier\(0\.215, 0\.61, 0\.355, 1\) both; \}/);
  assert.match(css, /animation: arrive-card 559ms cubic-bezier\(0\.23, 1, 0\.32, 1\) both;/);
  assert.match(css, /animation-delay: calc\(var\(--arrive-i, 0\) \* 45\.5ms\);/);
  assert.match(js, /tagged < 14/); // round26 scan cap, same 14
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /body\.reduce-motion \.page-enter/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\)/);
  assert.match(css, /@media \(prefers-contrast: more\)/);
  assert.match(css, /body\.is-scrolling #bg-art \.bg-layer,/);
  assert.match(app, /v\.pageEnter\(sec\)/);
});

test('selection is accent-based; focus-visible exempts text fields', () => {
  assert.match(css, /::selection \{ background: color-mix\(in srgb, var\(--accent\) 50%, transparent\); \}/);
  assert.match(css, /:root\[data-theme="light"\] ::selection \{ background: Highlight; color: HighlightText; \}/);
  assert.match(css, /:focus-visible \{ outline: 2px solid var\(--accent-soft\); outline-offset: 2px; \}/);
  assert.match(css, /textarea:focus-visible \{ outline: none; \}/);
});

test('toast stack: new node each, bottom24 centre, raised/line-2/r8, 3400ms; calls migrated', () => {
  assert.match(css, /#toast-stack \{[^}]*bottom: 24px;[^}]*left: 50%;/s);
  assert.match(css, /\.toast \{[^}]*background: var\(--raised\);[^}]*border: 1px solid var\(--line-2\);[^}]*padding: 12px 16px;[^}]*border-radius: var\(--r\);/s);
  assert.match(js, /ms \|\| 3400/);
  assert.match(app, /if \(v\) \{ v\.toast\(msg, ms\); return; \}/);
  assert.match(shell, /window\.VertexAniFam\.toast\(msg\)/);
  assert.match(read('src/multiview.js'), /window\.VertexAniFam\.toast\(msg\)/);
});

test('generic modal: z200, rgba(6,6,10,.8), pad24, 430/680/360, bg-2 r14, title20/sub13, field/form-error', () => {
  assert.match(css, /#modal-root \{ position: fixed; inset: 0; z-index: 200; \}/);
  assert.match(css, /\.modal-backdrop, \.stg-modal-backdrop \{[^}]*background: rgba\(6, 6, 10, 0\.8\); padding: 24px;/s);
  assert.match(css, /\.modal, \.stg-modal \{[^}]*width: min\(430px, 100%\);/s);
  assert.match(css, /\.modal\.wide \{ width: min\(680px, 100%\); \}/);
  assert.match(css, /\.modal\.small/);
  assert.match(css, /width: min\(360px, 100%\)/);
  assert.match(css, /\.m-title, \.stg-modal-title \{[^}]*font-size: 20px;/s);
  assert.match(css, /\.m-sub, \.stg-modal-sub \{[^}]*font-size: 13px;/s);
  assert.match(css, /\.flabel/);
  assert.match(css, /\.fhint/);
  assert.match(css, /\.form-error/);
  assert.match(html, /id="resetModal" class="stg-modal-backdrop modal-backdrop"/);
  assert.match(read('src/updater.js'), /upd-backdrop modal-backdrop/);
  assert.match(app, /pl-picker-backdrop modal-backdrop/);
});

test('anchored menu: right-align clamp12, max-height viewport-24, drag-lock, mi-ico32, popover 210/6/r8', () => {
  assert.match(js, /Math\.max\(12, Math\.min\(r\.right - width, window\.innerWidth - width - 12\)\)/);
  assert.match(js, /menu\.style\.maxHeight = Math\.max\(160, window\.innerHeight - 24\) \+ 'px'/);
  assert.match(js, /menu\.style\.overflowX = 'hidden'/);
  assert.match(js, /overscrollBehavior = 'contain'/);
  assert.match(css, /\.popover, \.card-menu, \.source-menu \{[^}]*min-width: 210px; padding: 6px;[^}]*border-radius: var\(--r\);/s);
  assert.match(css, /\.mi-ico, \.card-menu-ico \{[^}]*width: 32px; height: 32px;[^}]*border-radius: var\(--r-sm\);/s);
  assert.match(css, /\.menu-item\.danger/);
  assert.match(app, /card-menu popover hidden/);
});

test('quiet/plain empty, error/offline state, net chip, skeletons, loader, img fade', () => {
  assert.match(css, /\.quiet-empty p \{[^}]*max-width: 380px;/s);
  assert.match(css, /\.quiet-empty h2 \{[^}]*font-size: 20px;[^}]*font-weight: 700;/s);
  assert.match(css, /\.empty \{[^}]*padding: 60px var\(--gutter\);[^}]*max-width: 480px;/s);
  assert.match(css, /\.state-icon \{[^}]*width: 56px; height: 56px;/s);
  assert.match(css, /\.state h2 \{[^}]*font-size: 20px;[^}]*font-weight: 800;/s);
  assert.match(css, /\.state p \{[^}]*max-width: 440px;/s);
  assert.match(css, /\.state-retry \{[^}]*min-height: 44px;/s);
  assert.match(js, /RETRY_STEPS = \[10, 30, 60, 120\]/);
  assert.match(js, /Retrying…/);
  assert.match(css, /\.net-chip, \.net \{[^}]*font-size: 11px; font-weight: 700; padding: 4px 12px;/s);
  assert.match(css, /animation: sk-breathe 1\.5s ease-in-out infinite;/);
  assert.match(js, /route === 'home'/);
  assert.match(js, /route === 'channels'/); // round10 layout-matched
  assert.match(js, /route === 'scores'/);
  assert.match(css, /\.loader::before \{[^}]*width: 28px; height: 28px;[^}]*border-top-color: var\(--accent\);[^}]*animation: spin 900ms linear infinite;/s);
  assert.match(css, /img\.img-fade \{ opacity: 0;/);
  assert.match(css, /\.img-broken \{ background: var\(--raised\); \}/);
  assert.match(js, /img\.complete && img\.naturalWidth/);
  assert.match(app, /mockFail=home\|channels\|highlights\|scores\|iptv/);
  assert.match(app, /feedError\(els\.homeError/);
  assert.match(app, /feedError\(els\.scoreError/);
});

test('gamepad: spatial focus ring, repeat 350/120, deadzone .35/.25, contexts, zero cost without pad', () => {
  assert.match(css, /\.gp-focus \{[^}]*outline: 3px solid var\(--accent\) !important;[^}]*outline-offset: 3px;/s);
  assert.match(css, /box-shadow: 0 0 0 6px var\(--accent-dim\), 0 10px 28px rgba\(0, 0, 0, 0\.35\) !important;/);
  assert.match(js, /REPEAT_DELAY = 350, REPEAT_EVERY = 120, STICK_ON = 0\.35, STICK_OFF = 0\.25/);
  assert.match(js, /gamepadconnected', gpStart/);
  assert.match(js, /gpCycleNav\(-1\)/);
  assert.match(js, /playerPrev/);
  assert.match(app, /playerExtra:/);
  assert.match(app, /_cycleAspect\(1\)/);
  assert.match(js, /Math\.hypot\(e\.clientX - gpLastMouse\.x, e\.clientY - gpLastMouse\.y\) > 4/);
});

test('shortcuts: Ctrl+W dialog>settings>mini/watch, Esc stack, nav tooltip hints', () => {
  assert.match(app, /e\.key === 'w' \|\| e\.key === 'W'/);
  assert.match(app, /if \(closeTopDialog\(\)\) return;\s*if \(settingsIsOpen\(\)\)/);
  assert.match(app, /Esc: popover > dialog > settings > suggest > search > field >/);
  assert.match(html, /title="Home \(Ctrl\+1\)"/);
  assert.match(html, /title="Scores \(Ctrl\+5\)"/);
  assert.match(html, /title="Back \(Alt\+Left\)"/);
  assert.match(html, /data-search="export logs diagnostics/);
});

test('icon system: 24 grid, stroke 1.75, currentColor, size tokens, no emoji in final layer', () => {
  const v = loadVaf();
  const svg = v.icon('play', 20);
  assert.match(svg, /viewBox="0 0 24 24" width="20" height="20"/);
  assert.match(svg, /stroke="currentColor" stroke-width="1\.75"/);
  assert.deepEqual({ ...v.ICON_SIZES },
    { chrome: 12, check: 14, meta: 16, nav: 18, player: 20, skip: 22, empty: 24, emptyLarge: 28, playBig: 34 });
  assert.doesNotMatch(js + css, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});

test('cards/shelves/buttons exact; virtual list threshold80 overscan700 keyed, focus kept', () => {
  assert.match(css, /box-shadow: 0 10px 28px rgba\(0, 0, 0, 0\.38\);/);
  assert.match(css, /transform: scale\(1\.06\); filter: brightness\(0\.72\);/);
  assert.match(css, /\.card:active img, \.hero-card:active img, \.event-row:active img \{ transform: scale\(1\.01\); \}/);
  assert.match(css, /\.card \.name, \.hl-card \.name \{ font-size: 14\.5px; letter-spacing: -0\.1px; \}/);
  assert.match(css, /\.row-items, \.shelf \{[^}]*gap: 12px;[^}]*padding-bottom: 16px;/s);
  assert.match(css, /\.section h2, \.sec-head h2 \{ font-size: 24px; font-weight: 800;/);
  assert.match(css, /\.btn\.small \{ padding: 6px 12px; font-size: 12\.5px; border-radius: var\(--r-sm\); \}/);
  assert.match(css, /\.btn\.danger:hover \{ background: rgba\(255, 128, 135, 0\.16\); \}/);
  assert.match(css, /\.btn\.wide \{ width: 100%; \}/);
  assert.match(js, /threshold \|\| 80/);
  assert.match(js, /overscan \|\| 700/);
  assert.match(js, /Focused row is never removed/);
  assert.match(app, /eps\.length > 80/);
  assert.match(app, /createVirtualList\(\{/);
});

test('diagnostics: caps 120/40/24/600, sanitised allowlist, counts row, no secrets', () => {
  assert.match(js, /MAX_ERRORS = 120, MAX_ATTEMPTS = 40, MAX_ATTEMPT_EVENTS = 24, MAX_TEXT = 600/);
  assert.match(html, /id="exportLogsBtn"/);
  assert.match(html, /id="exportLogsStatus"/);
  assert.match(app, /startPlaybackAttempt\(\{/);
  assert.match(app, /markPlaybackPlaying\(diagAttemptId\)/);
  assert.match(app, /failPlayback\(diagAttemptId/);
  const v = loadVaf();
  const dirty = 'GET https://example.com/stream.m3u8?token=abc123&x=1 '
    + 'Authorization: Bearer secrettokenvalue password=hunter2 '
    + 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturepart';
  const clean = v.sanitizeText(dirty);
  assert.doesNotMatch(clean, /abc123|secrettokenvalue|hunter2|eyJhbGci/);
  assert.doesNotMatch(clean, /\?token/);
  const obj = v.sanitizeValue({ title: 'Match', token: 'abc', nested: { password: 'x', ok: 1 } });
  assert.equal(obj.title, 'Match');
  assert.equal(obj.token, undefined);
  assert.equal(obj.nested.password, undefined);
  assert.equal(obj.nested.ok, 1);
  for (let i = 0; i < 130; i++) v.logError('test', 'error ' + i);
  assert.equal(v.diagnosticsCounts().errors, 120);
  const id = v.startPlaybackAttempt({ kind: 'match', title: 'A vs B', url: 'https://x.test/a?sig=1' });
  v.notePlayback(id, 'open', {});
  v.markPlaybackPlaying(id);
  const report = v.buildLogReport({ appVersion: '2.0.17', settings: { theme: 'dark' } });
  assert.match(report, /VertexTV diagnostics log/);
  assert.match(report, /App version: 2.0.17/);
  assert.doesNotMatch(report, /sig=1/);
  assert.match(v.logFileName(new Date(2026, 11, 22, 23, 5, 9)), /^vertextv-log-20261222-230509\.log$/);
});

test('scrollbar conflict NOT flipped: VertexTV scrollbars stay hidden, no AniFam 11px bars', () => {
  assert.match(styles, /\* \{ scrollbar-width: none; \}/);
  assert.match(styles, /\*::-webkit-scrollbar \{ display: none; \}/);
  assert.doesNotMatch(css, /scrollbar-width: thin|::-webkit-scrollbar \{ width: 11px/);
});

test('version stays 2.0.17, five sources only, no Durbar/Vertex source revived', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2.0.17"/);
  const sources = [...html.matchAll(/data-source="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sources, ['crexify', 'maxliv', 'playz', 'meda', 'livxow']);
});
