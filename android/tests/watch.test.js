// VertexTV — AniFam watch page (slice 2) tests.
// REFERENCE AniFam v2.3.53 watch.js/styles-watch.css -> VertexTV:
// slot + title/meta/pills, Servers panel (= episodes), Schedule
// (= Recommended), mini on navigate-away, captured-source schedule.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('watch.css carries the AniFam exact geometry', () => {
  const css = src('watch.css');
  assert.match(css, /body\.watch-mode #main \{ max-width: none;/,
    'watch breaks the 1180 cap');
  assert.match(css, /\.wp \{\n  display: flex;\n  gap: 28px;[\s\S]*?padding: 20px var\(--gutter\) 36px;/);
  assert.match(css, /\.wp-main \{ flex: 1; min-width: 0; \}/);
  assert.match(css, /\.wp-side \{\n  width: 392px;\n  flex: none;\n  position: sticky;\n  top: 20px;\n  max-height: calc\(100vh - var\(--topbar-h\) - 40px\);/);
  assert.match(css, /@media \(max-width: 1240px\) \{[\s\S]*?\.wp \{ flex-direction: column; \}/);
  assert.match(css, /@media \(max-width: 640px\) \{\n  \.wp \{ padding: 16px 16px 32px; gap: 20px; \}/);
  assert.match(css, /\.wp-slot \{[\s\S]*?aspect-ratio: 16 \/ 9;[\s\S]*?border-radius: var\(--r-lg\);/);
  assert.match(css, /#player-root\.watch-page \{\n  position: absolute;\n  inset: 0;\n  z-index: 2;[\s\S]*?border: 1px solid rgb\(255 255 255 \/ 0\.14\);/);
  assert.match(css, /#player-root\.watch-page:fullscreen \{[\s\S]*?border: 0;\n  border-radius: 0;/);
  assert.match(css, /\.wp-title \{\n  font-size: 22px;\n  font-weight: 800;\n  letter-spacing: -0\.2px;[\s\S]*?margin: 20px 0 6px;/);
  assert.match(css, /\.wp-pill \{[\s\S]*?gap: 7px;\n  padding: 9px 16px;\n  border-radius: 999px;[\s\S]*?font-size: 13px;\n  font-weight: 600;/);
  assert.match(css, /\.wp-episodes-host \{ margin-top: 20px; \}/);
  assert.match(css, /backdrop-filter: blur\(28px\) saturate\(1\.35\);/);
  assert.match(css, /body\.is-scrolling \.wp-panel \{\n  backdrop-filter: none;/);
  assert.match(css, /\.wp-ep-panel \.an-search \{\n  width: 196px; height: 38px;/);
  assert.match(css, /\.wp-ep-panel \.an-eps \{\n  display: grid;\n  grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);\n  gap: 10px;\n  margin-top: 10px;/);
  assert.match(css, /@media \(max-width: 900px\) \{\n  \.wp-ep-panel \.an-eps \{ grid-template-columns: 1fr; \}/);
  assert.match(css, /\.wp-ep-panel \.eprow \{[\s\S]*?min-height: 58px;\n  padding: 9px 10px;\n  border-radius: 14px;\n  gap: 11px;/);
  assert.match(css, /\.wp-ep-panel \.eprow-thumb \{\n  width: 44px; height: 44px;[\s\S]*?border-radius: 8px;/);
  assert.match(css, /\.wp-ep-panel \.eprow\.current \{\n  border-color: var\(--accent-edge\);\n  background: var\(--accent-dim\);/);
  assert.match(css, /\.wp-chips \{ display: flex; gap: 8px; margin-bottom: 18px;/);
  assert.match(css, /\.wp-chip \{\n  padding: 7px 14px;\n  border-radius: 8px;[\s\S]*?font-size: 13px;\n  font-weight: 600;/);
  assert.match(css, /\.wp-rec \{[\s\S]*?content-visibility: auto;[\s\S]*?gap: 14px;[\s\S]*?margin: 0 0 16px;/);
  assert.match(css, /\.wp-rec-thumb \{\n  width: 168px;\n  height: 94px;/);
  assert.match(css, /\.wp-rec-title \{[\s\S]*?font-size: 14\.5px;\n  font-weight: 600;\n  line-height: 1\.35;/);
  assert.match(css, /\.wp-mini-copy strong \{ font-size: 17px; font-weight: 750;/);
});

test('index.html ships the watch section and loads watch.css last', () => {
  const html = src('index.html');
  assert.match(html, /<link rel="stylesheet" href="anifam-shell\.css">\n<link rel="stylesheet" href="watch\.css">/);
  for (const id of ['view-watch', 'watchPage', 'watchSlot', 'watchTitle',
    'watchMeta', 'watchActions', 'watchServersHost', 'watchScheduleHost',
    'watchMiniPlaceholder', 'watchMiniRestore']) {
    assert.ok(html.includes('id="' + id + '"'), id + ' present');
  }
  assert.match(html, /Playing in the mini player/);
  assert.match(html, />Back to player</);
});

// --- app helpers in a stub DOM (same shape as nav.test.js) -------------------

class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this.classList = {
      _s: new Set(),
      add: (...c) => c.forEach((x) => this.classList._s.add(x)),
      remove: (...c) => c.forEach((x) => this.classList._s.delete(x)),
      toggle: (c, f) => {
        if (f === undefined) f = !this.classList._s.has(c);
        if (f) this.classList._s.add(c); else this.classList._s.delete(c);
        return f;
      },
      contains: (c) => this.classList._s.has(c),
    };
    this._listeners = {};
    this._qs = {};
    this.textContent = '';
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.scrollTop = 0;
    this.offsetWidth = 0;
    this.offsetHeight = 0;
  }
  appendChild(child) { this.children.push(child); child.parentNode = this; return child; }
  insertBefore(child) { this.children.push(child); child.parentNode = this; return child; }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  removeEventListener() {}
  setAttribute(k, v) { this.dataset[k] = v; }
  getAttribute() { return null; }
  querySelector(sel) {
    if (!this._qs[sel]) this._qs[sel] = new El('div');
    return this._qs[sel];
  }
  querySelectorAll() { return []; }
  closest() { return null; }
  focus() {}
  blur() {}
  select() {}
  getBoundingClientRect() { return { top: 0, bottom: 100, width: 100, height: 100 }; }
  scrollIntoView() {}
}

function loadApp() {
  const byId = {};
  const mainScroll = new El('div');
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
  const player = {
    ctx: null, mini: false, menuOpen: false, openCount: 0, _open: false,
    open(ctx) { this.ctx = { ...ctx }; this._open = true; this.mini = false; this.openCount++; },
    close() {
      if (!this._open) return;
      this._open = false; this.mini = false;
      if (this.onClose) this.onClose();
    },
    isPlayerOpen() { return this._open && !this.mini; },
    _enterMini() { this.mini = true; if (this.onEnterMini) this.onEnterMini(); },
    _exitMini() { this.mini = false; if (this.onExitMini) this.onExitMini(); },
    enterMini() { this._enterMini(); },
    exitMini() { this._exitMini(); },
    closeMenu() { this.menuOpen = false; },
    setQualityPref() {},
    resortStreams() {},
  };
  const storage = new Map();
  const sandbox = {
    console,
    setTimeout: unrefTimeout, clearTimeout,
    setInterval: unrefInterval, clearInterval,
    requestAnimationFrame: (fn) => unrefTimeout(fn, 0),
    performance: { now: () => Date.now() },
    URLSearchParams,
    location: { search: '' },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    navigator: {},
    innerHeight: 800,
    VertexPlayer: player,
    MultiView: { add: () => false, isOpen: () => false, close() {} },
    Updater: { check: () => Promise.resolve(null), init() {} },
    addEventListener() {},
    removeEventListener() {},
    document: {
      documentElement: { dataset: { theme: 'dark' } },
      body: new El('body'),
      hidden: false,
      fullscreenElement: null,
      getElementById(id) {
        if (!byId[id]) byId[id] = new El('div');
        return byId[id];
      },
      createElement: (tag) => new El(tag),
      createDocumentFragment() {
        const f = new El('fragment');
        f._isFragment = true;
        return f;
      },
      querySelector(sel) {
        if (sel === '.app-main') return mainScroll;
        return new El('div');
      },
      querySelectorAll() { return []; },
      addEventListener() {},
      removeEventListener() {},
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src('app.js'), sandbox, { filename: 'app.js' });
  if (byId.globalSearchResults) byId.globalSearchResults.classList.add('hidden');
  return { sandbox, player, byId, mainScroll, W: sandbox.VertexWatch, F: sandbox.VertexFeatures, nav: sandbox.VertexNav };
}

test('server order: fastest / quality / name / search filter', async () => {
  const { W } = loadApp();
  await sleep(10);
  const streams = [
    { label: 'SKY SPORTS FHD', latencyMs: 300, health: 'online', available: true },
    { label: 'WILLOW HD', latencyMs: 90, health: 'online', available: true, fastest: true },
    { label: 'DEAD 1080p', latencyMs: 40, health: 'offline', available: true },
    { label: 'TOKENLESS', latencyMs: null, health: 'offline', available: false },
    { label: 'UNMEASURED 720p', latencyMs: null, health: 'unknown', available: true },
  ];
  assert.deepEqual([...W.serverOrder(streams, 'fastest', '')], [1, 0, 4, 2, 3],
    'measured first, unmeasured, offline, unavailable last');
  assert.deepEqual([...W.serverOrder(streams, 'quality', '')], [0, 2, 1, 4, 3],
    '1080s first (latency tie-break), then 720s, then unknown');
  assert.deepEqual([...W.serverOrder(streams, 'name', '')], [2, 0, 3, 4, 1]);
  assert.deepEqual([...W.serverOrder(streams, 'fastest', 'sky')], [0]);
  assert.equal(W.fastestIndex(streams), 1);
  assert.equal(W.streamQuality(streams[0]).plate, 'FHD');
  assert.equal(W.streamQuality(streams[1]).plate, 'HD');
  assert.equal(W.streamQuality({ label: 'X 2160p' }).plate, '4K');
  assert.equal(W.streamQuality({ label: 'Plain' }).plate, '');
});

test('server list anti-flicker: order frozen, ms in place, no live FASTEST hop', async () => {
  const { W, byId } = loadApp();
  await sleep(10);
  const streams = [
    { label: 'Link 1', sub: '', available: true, health: 'unknown', latencyMs: null, pingMs: null },
    { label: 'Link 2', sub: '', available: true, health: 'unknown', latencyMs: null, pingMs: null },
    { label: 'Link 3', sub: '', available: true, health: 'unknown', latencyMs: null, pingMs: null },
  ];
  const session = W.session();
  session.play = { key: 'ev:flicker', streams, index: 0 };
  session.serverSort = 'fastest';
  session.serverQuery = '';
  session.serverOrderDirty = true;
  session.serversBuiltFor = 'ev:flicker';
  const host = byId.watchServersHost;
  const grid = host.querySelector('[data-watch-server-grid]');
  const labels = () => [...grid.innerHTML.matchAll(/eprow-title">([^<]+)</g)].map((m) => m[1]);
  W.paintServerGrid();
  assert.deepEqual(labels(), ['Link 1', 'Link 2', 'Link 3'], 'feed order at open');
  // Probes land out of order: Link 3 fastest, then Link 2, Link 1 slow.
  Object.assign(streams[2], { health: 'online', latencyMs: 120, pingMs: 80 });
  W.paintServerGrid();
  assert.deepEqual(labels(), ['Link 1', 'Link 2', 'Link 3'], 'row does not jump on first probe');
  assert.match(grid.innerHTML, /80ms/, 'ms badge lands in place');
  assert.doesNotMatch(grid.innerHTML, /FASTEST/, 'no FASTEST badge from partial results');
  Object.assign(streams[1], { health: 'online', latencyMs: 300, pingMs: 210 });
  Object.assign(streams[0], { health: 'online', latencyMs: 900, pingMs: 700 });
  W.paintServerGrid();
  assert.deepEqual(labels(), ['Link 1', 'Link 2', 'Link 3'], 'order still frozen after all probes');
  assert.match(grid.innerHTML, /700ms/);
  assert.match(grid.innerHTML, /210ms/);
  // Race completion flag: badge appears once, order still frozen.
  streams[2].fastest = true;
  W.paintServerGrid();
  assert.deepEqual(labels(), ['Link 1', 'Link 2', 'Link 3']);
  assert.match(grid.innerHTML, /FASTEST/);
  // Explicit sort tap is the only re-rank.
  session.serverOrderDirty = true;
  W.paintServerGrid();
  assert.deepEqual(labels(), ['Link 3', 'Link 2', 'Link 1'], 'explicit sort re-ranks once');
});

test('schedule items: chip filter, order, cap 30, current snapshot kept', async () => {
  const { W } = loadApp();
  await sleep(10);
  const ev = (id, status, ts) => ({ id, status, start_timestamp: ts, streams: [] });
  const events = {
    live: [ev('l2', 'live', 200), ev('l1', 'live', 100)],
    upcoming: Array.from({ length: 40 }, (_, i) => ev('u' + i, 'upcoming', 1000 + i)),
    ended: [ev('e1', 'ended', 50), ev('e2', 'ended', 80)],
  };
  const all = W.scheduleItems(events, 'all', null, null);
  assert.equal(all.length, 30, 'capped at 30');
  assert.deepEqual([...all.slice(0, 2)].map((r) => r.ev.id), ['l1', 'l2'],
    'live first by kickoff');
  const live = W.scheduleItems(events, 'live', null, null);
  assert.deepEqual([...live].map((r) => r.ev.id), ['l1', 'l2']);
  const up = W.scheduleItems(events, 'upcoming', null, null);
  assert.ok(up.every((r) => r.bucket === 'upcoming'));
  // Current match left the feed: snapshot row prepended + marked.
  const snap = ev('gone', 'live', 90);
  const withCurrent = W.scheduleItems(events, 'all', 'gone', snap);
  assert.equal(withCurrent[0].ev.id, 'gone');
  assert.equal(withCurrent[0].current, true);
  assert.equal(withCurrent.length, 30);
  // Current outside the cap is still included.
  const capped = W.scheduleItems(events, 'all', 'u39', ev('u39', 'upcoming', 1039));
  assert.ok(capped.some((r) => r.ev.id === 'u39' && r.current));
});

test('descriptor watch meta: match snapshot, channel, iptv captured source', async () => {
  const { W, F } = loadApp();
  await sleep(10);
  const meta = W.matchMeta({
    id: 'm1', status: 'live',
    team1: { name: 'Real Madrid', logo: 'a.png' },
    team2: { name: 'Barcelona', logo: 'b.png' },
    tournament: { name: 'LaLiga', logo: '' },
    streams: [{ id: 's1', title: 'WILLOW FHD', stream_type: 'hls', has_token: true }],
  }, 'maxliv');
  assert.equal(meta.kind, 'match');
  assert.equal(meta.evId, 'm1');
  assert.equal(meta.source, 'maxliv', 'captured source, not current');
  assert.equal(meta.ev.team1.name, 'Real Madrid');
  assert.equal(meta.ev.streams[0].title, 'WILLOW FHD');

  const built = F.channelPlayDescriptor(
    { id: 'c1', name: 'Star Sports 1 HD', category: 'Cricket', logo: '',
      streams: [{ title: 'HD', has_token: true }] }, 'playz');
  assert.equal(built.descriptor.watch.kind, 'channel');
  assert.equal(built.descriptor.watch.source, 'playz');
  assert.equal(built.descriptor.watch.channel.name, 'Star Sports 1 HD');

  const iptv = F.iptvPlayDescriptor(
    { id: 'ch-0', name: 'Sample Sports 1', group: 'Sports' },
    'live', 'Sample IPTV', 'mock-pl');
  assert.equal(iptv.watch.kind, 'iptv');
  assert.equal(iptv.watch.playlistId, 'mock-pl');
  assert.equal(iptv.watch.item.name, 'Sample Sports 1');
});

test('source switch while watching: mini + placeholder, schedule stays captured', async () => {
  const { sandbox, player, W, F, nav } = loadApp();
  await sleep(20); // mock events land (crexify default)
  vm.runInContext(
    "playStreams('Real Madrid vs Barcelona', 'LaLiga', true,"
    + " [{ label: 'WILLOW FHD', resolve: () => Promise.resolve({}) }], 0,"
    + " { key: 'ev:m1', watch: VertexWatch.matchMeta("
    + " { id: 'm1', status: 'live', team1: { name: 'Real Madrid' },"
    + "   team2: { name: 'Barcelona' }, tournament: { name: 'LaLiga' },"
    + "   streams: [{ id: 's1', title: 'WILLOW FHD', has_token: true }] },"
    + " state.source) })",
    sandbox);
  assert.equal(W.mounted(), true);
  assert.equal(player.mini, false);
  const captured = W.session().play.watch.source;
  const other = captured === 'maxliv' ? 'crexify' : 'maxliv';
  assert.equal(F.switchSource(other), true);
  await sleep(20);
  assert.equal(nav.state.source, other, 'browsing source moved');
  assert.equal(player.mini, true, 'source switch enters mini');
  assert.equal(W.mounted(), true, 'watch page stays mounted (placeholder)');
  assert.equal(W.session().play.watch.source, captured,
    'schedule still keys off the captured source');
  assert.equal(W.session().eventsSource, captured,
    'captured events kept watch-local');
  assert.ok(W.session().events
    && W.session().events.live.length >= 1, 'schedule data survives the switch');
});

// --- player switchServer / hooks ----------------------------------------------

function makeEl(tag) {
  const listeners = {};
  return {
    tagName: (tag || 'DIV').toUpperCase(),
    hidden: false, textContent: '', innerHTML: '', value: '', dataset: {},
    className: '', children: [], _listeners: listeners,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); },
    },
    style: {},
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    appendChild(child) { this.children.push(child); return child; },
    replaceChildren() { this.children = []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    removeAttribute() {}, offsetWidth: 0, offsetHeight: 0,
    getBoundingClientRect() { return { width: 1600, height: 900, left: 0, top: 0, right: 1600, bottom: 900 }; },
    contains() { return false; },
    closest() { return null; },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    load() {}, canPlayType() { return ''; },
  };
}

function loadPlayer() {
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
  const store = new Map();
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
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
      documentElement: { dataset: {} }, body: makeEl(), fullscreenElement: null, hidden: false,
      createElement: (tag) => makeEl(tag),
      getElementById: (id) => {
        if (id === 'video') return video;
        if (id === 'player-root') return root;
        if (!els[id]) els[id] = makeEl();
        return els[id];
      },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return makeEl(); }, exitFullscreen: undefined,
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src('player.js'), sandbox, { filename: 'player.js' });
  return { P: sandbox.VertexPlayer, root, sandbox };
}

test('P.switchServer: same-index no-op, unavailable refused, manual pick marked', async () => {
  const { P } = loadPlayer();
  const reasons = [];
  P.onStreamsChanged = (r) => reasons.push(r);
  let loads = 0;
  P._loadStream = () => { loads++; };
  P.ctx = {
    key: 'ev:m1', streamIndex: 0,
    streams: [
      { label: 'A FHD', available: true, resolve: () => Promise.resolve({}) },
      { label: 'B HD', available: true, resolve: () => Promise.resolve({}) },
      { label: 'C', available: false, failReason: 'no token', resolve: () => Promise.resolve({}) },
    ],
  };
  assert.equal(P.switchServer(0), false, 'same index is a no-op');
  assert.equal(loads, 0);
  assert.equal(P.switchServer(2), false, 'unavailable refused');
  assert.equal(P.ctx.streamIndex, 0);
  assert.equal(P.switchServer(1), true);
  assert.equal(P.ctx.streamIndex, 1);
  assert.equal(P._manualPick, true, 'manual pick beats the race');
  assert.equal(loads, 1);
  assert.deepEqual(reasons, ['switch'], 'panel repaint hook fired');
});

test('player hooks: resort + mini transitions notify; slot has no player-mode', async () => {
  const { P, root, sandbox } = loadPlayer();
  const reasons = [];
  P.onStreamsChanged = (r) => reasons.push(r);
  P.ctx = {
    key: 'ev:m1', streamIndex: 0,
    streams: [
      { label: 'A', available: true, latencyMs: 300, health: 'online' },
      { label: 'B', available: true, latencyMs: 90, health: 'online' },
    ],
  };
  P.resortStreams();
  assert.deepEqual(reasons, ['resort']);
  assert.equal(P.ctx.streams[0].label, 'A', 'anti-flicker: list order never moves');

  let entered = 0;
  let exited = 0;
  P.onEnterMini = () => { entered++; };
  P.onExitMini = () => { exited++; };
  P.enterMini();
  assert.equal(P.mini, true);
  assert.equal(entered, 1);
  P.exitMini();
  assert.equal(P.mini, false);
  assert.equal(exited, 1);

  // Watch slot: sidebar/topbar stay full — no body.player-mode.
  root.classList.add('watch-page');
  P._syncPlayerTitlebar();
  assert.equal(sandbox.document.body.classList.contains('player-mode'), false,
    'no player-mode in the watch slot');
  root.classList.remove('watch-page');
  P._syncPlayerTitlebar();
  assert.equal(sandbox.document.body.classList.contains('player-mode'), true,
    'detached player keeps player-mode');
});
