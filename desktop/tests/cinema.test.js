// VertexTV — cinema mode (AniFam theatre port) tests.
// Run: node --test tests/cinema.test.js   (no deps)
// Spec: icon-only button bottom-right before Mini (aspect, cinema,
// mini, fullscreen), tooltip Cinema mode (T) / Default view (T),
// toast on toggle, T toggles, Esc exits cinema before closing the
// player, green glyph when on, player full width with title/meta/
// actions/servers left and Schedule right below, no DOM reparent
// of the video, preference persisted.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8').replace(/\r\n/g, '\n');

function makeEl(tag) {
  const listeners = {};
  const el = {
    tagName: (tag || 'DIV').toUpperCase(),
    hidden: false, textContent: '', innerHTML: '', value: '', dataset: {},
    className: '', children: [], _listeners: listeners, _attrs: {},
    classList: {
      _s: new Set(),
      add(...c) { c.forEach((x) => this._s.add(x)); },
      remove(...c) { c.forEach((x) => this._s.delete(x)); },
      toggle(c, f) {
        if (f === undefined) f = !this._s.has(c);
        if (f) this._s.add(c); else this._s.delete(c);
        return f;
      },
      contains(c) { return this._s.has(c); },
    },
    style: {},
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    appendChild(child) { this.children.push(child); return child; },
    replaceChildren() { this.children = []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    removeAttribute() {}, offsetWidth: 0, offsetHeight: 0,
    getBoundingClientRect() { return { width: 1600, height: 900, left: 0, top: 0, right: 1600, bottom: 900 }; },
    contains() { return false; },
    closest() { return null; },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    load() {}, canPlayType() { return ''; },
  };
  return el;
}

function loadPlayer(seedPrefs) {
  const video = makeEl('video');
  video.currentTime = 100; video.readyState = 4; video.paused = false;
  video.ended = false; video.playbackRate = 1; video.muted = false;
  video.volume = 0.5; video.duration = NaN; video.videoWidth = 0; video.videoHeight = 0;
  video.buffered = { length: 0, start: () => 0, end: () => 0 };
  video.seekable = { length: 0, start: () => 0, end: () => 0 };
  const els = {};
  const shell = makeEl();
  const root = makeEl(); root.hidden = false;
  root.querySelector = () => shell;
  const body = makeEl('body');
  const store = new Map();
  if (seedPrefs) store.set('vertex.player.prefs', JSON.stringify(seedPrefs));
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
  const docListeners = {};
  const sandbox = {
    console, setTimeout: unrefTimeout, clearTimeout, setInterval: unrefInterval, clearInterval,
    addEventListener() {}, removeEventListener() {},
    performance: { now: () => Date.now() },
    requestAnimationFrame: () => 1,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    navigator: {},
    document: {
      documentElement: { dataset: {} }, body, fullscreenElement: null, hidden: false,
      activeElement: { tagName: 'BODY' },
      createElement: (tag) => makeEl(tag),
      getElementById: (id) => {
        if (id === 'video') return video;
        if (id === 'player-root') return root;
        if (!els[id]) els[id] = makeEl();
        return els[id];
      },
      addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
      removeEventListener() {},
      querySelector() { return null; }, exitFullscreen: undefined,
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src('player.js'), sandbox, { filename: 'player.js' });
  const key = (code) => (docListeners.keydown || []).forEach((fn) => fn({
    code, target: { tagName: 'BODY' }, preventDefault() {},
  }));
  const prefs = () => JSON.parse(store.get('vertex.player.prefs') || '{}');
  return { P: sandbox.VertexPlayer, video, root, body, els, key, prefs, store };
}

test('button: bottom-right before Mini, icon-only, AniFam tooltip', () => {
  const html = src('index.html');
  const bottom = html.slice(html.indexOf('player-bottom'), html.indexOf('p-mini-bar'));
  const order = ['id="p-aspect"', 'id="p-cinema"', 'id="p-mini"', 'id="p-full"'];
  for (let i = 1; i < order.length; i++) {
    assert.ok(bottom.indexOf(order[i - 1]) < bottom.indexOf(order[i]),
      order[i] + ' after ' + order[i - 1]);
  }
  assert.equal((html.match(/id="p-cinema"/g) || []).length, 1, 'exactly one cinema button');
  assert.match(bottom, /id="p-cinema"[^>]*aria-label="Cinema mode"[^>]*aria-pressed="false"[^>]*title="Cinema mode \(T\)"><\/button>/,
    'icon-only (empty) button, AniFam tooltip/aria');
  const js = src('player.js');
  assert.match(js, /const CINEMA_SVG[\s\S]*?<rect x="2" y="6" width="20" height="12" rx="2"\/>/,
    'AniFam CINEMA_SVG glyph verbatim');
});

test('css: cinema grid, explicit button order, green when on', () => {
  const css = src('watch.css');
  assert.match(css, /@media \(min-width: 1241px\) \{[\s\S]*?body\.cinema \.wp \{ display: grid; grid-template-columns: minmax\(0,1fr\) 392px;/);
  assert.match(css, /body\.cinema \.wp \{[^}]*grid-template-rows: auto auto auto auto 1fr;/,
    'servers row absorbs schedule-span slack; title/meta/actions rows never stretch apart');
  assert.match(css, /body\.cinema \.wp-main \{ display: contents; \}/,
    'display:contents breakout, no reparent');
  assert.match(css, /body\.cinema \.wp-slot \{ grid-column: 1 \/ -1; grid-row: 1; width: min\(100%, calc\(\(100vh - var\(--topbar-h\) - 40px\) \* 16 \/ 9\)\); margin: 0 auto; \}/,
    'player full width, wide 16/9 height cap');
  assert.match(css, /body\.cinema \.wp-title \{ grid-column: 1; grid-row: 2; \}/);
  assert.match(css, /body\.cinema \.wp-meta \{ grid-column: 1; grid-row: 3; \}/);
  assert.match(css, /body\.cinema \.wp-actions \{ grid-column: 1; grid-row: 4; \}/);
  assert.match(css, /body\.cinema \.wp-episodes-host \{ grid-column: 1; grid-row: 5; \}/,
    'servers panel left below');
  assert.match(css, /body\.cinema \.wp-side \{ grid-column: 2; grid-row: 2 \/ span 4; width: auto; \}/,
    'schedule right below');
  for (const [id, n] of [['p-play', 1], ['p-back10', 2], ['p-fwd10', 3], ['p-aspect', 6],
    ['p-cinema', 7], ['p-mini', 8], ['p-full', 9]]) {
    assert.match(css, new RegExp('#player-root \\.controls #' + id + ' \\{ order: ' + n + '; \\}'),
      'explicit order for ' + id);
  }
  assert.match(css, /#player-root \.controls \.vol-wrap \{ order: 4; \}/);
  assert.match(css, /#player-root \.controls \.grow \{ order: 5; \}/);
  assert.match(css, /#player-root \.controls #p-cinema\.on \{ color: var\(--green\); \}/,
    'green glyph when on');
  assert.match(src('styles.css'), /--green: #22c55e;/, 'bright green pinned over video');
});

test('toggle never reparents the video (stream state stays)', () => {
  const js = src('player.js');
  const toggle = js.slice(js.indexOf('P._toggleCinema'), js.indexOf('P._toggleCinema') + 400);
  assert.doesNotMatch(toggle, /appendChild|insertBefore|removeChild|replaceChildren/,
    'body class + paint + toast only');
});

test('persisted on: body class, green-on state, Default view tooltip', () => {
  const h = loadPlayer({ cinema: true });
  assert.equal(h.P.cinema, true);
  assert.equal(h.body.classList.contains('cinema'), true, 'painted at wire, before open');
  const btn = h.els['p-cinema'];
  assert.equal(btn.classList.contains('on'), true);
  assert.equal(btn.title, 'Default view (T)');
  assert.equal(btn.getAttribute('aria-label'), 'Default view');
  assert.equal(btn.getAttribute('aria-pressed'), 'true');
  assert.match(btn.innerHTML, /<rect x="2" y="6" width="20" height="12"/);
});

test('click + T toggle with toast, preference saved both ways', () => {
  const h = loadPlayer(null);
  assert.equal(h.P.cinema, false);
  assert.equal(h.els['p-cinema'].title, 'Cinema mode (T)');
  h.els['p-cinema'].onclick();
  assert.equal(h.P.cinema, true);
  assert.equal(h.body.classList.contains('cinema'), true);
  assert.equal(h.els['p-toast'].textContent, 'Cinema mode');
  assert.equal(h.prefs().cinema, true, 'persisted on');
  h.key('KeyT');
  assert.equal(h.P.cinema, false);
  assert.equal(h.body.classList.contains('cinema'), false);
  assert.equal(h.els['p-toast'].textContent, 'Default view');
  assert.equal(h.els['p-cinema'].title, 'Cinema mode (T)');
  assert.equal(h.prefs().cinema, false, 'persisted off');
  // Reload with the saved preference: cinema comes back on its own.
  const h2 = loadPlayer({ cinema: h.prefs().cinema });
  assert.equal(h2.P.cinema, false);
  const h3 = loadPlayer({ cinema: true });
  assert.equal(h3.P.cinema, true);
});

test('Esc exits cinema, not the player; next Esc closes', () => {
  const h = loadPlayer({ cinema: true });
  let closed = 0;
  h.P.close = () => { closed++; };
  h.key('Escape');
  assert.equal(h.P.cinema, false, 'first Esc leaves cinema');
  assert.equal(closed, 0, 'player stays open');
  assert.equal(h.els['p-toast'].textContent, 'Default view');
  h.key('Escape');
  assert.equal(closed, 1, 'second Esc closes the player');
});

test('mini: T does not toggle, Esc restores mini before cinema', () => {
  const h = loadPlayer({ cinema: true });
  h.P.mini = true;
  h.key('KeyT');
  assert.equal(h.P.cinema, true, 'T ignored in mini (AniFam)');
  let exitedMini = 0;
  h.P._exitMini = () => { exitedMini++; h.P.mini = false; };
  h.key('Escape');
  assert.equal(exitedMini, 1, 'Esc restores mini first');
  assert.equal(h.P.cinema, true, 'cinema still on after mini restore');
  h.key('Escape');
  assert.equal(h.P.cinema, false, 'next Esc exits cinema');
});

test('shortcuts help names the real T / Esc behaviour', () => {
  const js = src('player.js');
  assert.match(js, /\['T', 'Cinema \/ default view'\]/);
  assert.match(js, /\['Esc', 'Close settings, restore mini, exit cinema, then player'\]/);
  assert.doesNotMatch(js, /_showTimeOverlay/, 'old T time overlay removed');
});
