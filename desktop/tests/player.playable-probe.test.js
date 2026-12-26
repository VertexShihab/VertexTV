// VertexTV — ping-ok-but-no-play fix (Shihab 2026-12-24 screenshot:
// PlayZ Link 1, 465 ms ping, stuck on "Reconnecting…").
// Run: node --test tests/player.playable-probe.test.js   (no deps)
//
// Covers: the race probe walks manifest -> variant -> segment (a
// fast manifest with dead segments cannot win), EVERY server is
// ping-tested when a match opens, a frameless load fails over on
// the first-frame deadline even at readyState >= 2, the late race
// winner swaps a frameless load, and a server switch keeps the
// last frame (freeze canvas) until the new first frame.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- app.js harness (same shape as health.test.js) -------------------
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
    this.scrollTop = 0;
    this.offsetWidth = 0;
    this.files = [];
    this.options = [];
    this.firstChild = null;
    this._innerHTML = '';
  }
  set innerHTML(v) { this._innerHTML = v; if (!v) this.children = []; }
  get innerHTML() { return this._innerHTML; }
  set className(v) { this.classList._s = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classList._s].join(' '); }
  appendChild(child) {
    if (child && child._isFragment) {
      child.children.forEach((c) => this.children.push(c));
      child.children = [];
    } else if (child) this.children.push(child);
    this.firstChild = this.children[0] || null;
    return child;
  }
  insertBefore(child, _ref) { return this.appendChild(child); }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  removeEventListener() {}
  dispatch(type, ev) { (this._listeners[type] || []).forEach((fn) => fn(ev || {})); }
  setAttribute(k, v) { this['_attr_' + k] = v; }
  getAttribute(k) { return this['_attr_' + k] || null; }
  removeAttribute() {}
  querySelector(sel) {
    if (!this._qs[sel]) this._qs[sel] = new El('span');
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
  const storage = new Map();
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
  const player = {
    ctx: null, mini: false, menuOpen: false, _open: false,
    open(ctx) { this.ctx = { ...ctx }; this._open = true; },
    close() { this._open = false; },
    isPlayerOpen() { return this._open; },
    closeMenu() {},
    setQualityPref() {},
    resortStreams() {},
    probeUpdate() {},
  };
  const sandbox = {
    console,
    setTimeout: unrefTimeout, clearTimeout,
    setInterval: unrefInterval, clearInterval,
    requestAnimationFrame: (fn) => unrefTimeout(fn, 0),
    performance: { now: () => Date.now() },
    URL, URLSearchParams,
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
    fetch: () => Promise.resolve({ ok: true, status: 200, body: { cancel() {} } }),
    AbortController,
    addEventListener() {},
    removeEventListener() {},
    document: {
      documentElement: { dataset: { theme: 'dark' }, classList: { contains: () => false } },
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
  vm.runInContext(
    fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8').replace(/\r\n/g, '\n'),
    sandbox, { filename: 'app.js' });
  assert.ok(sandbox.VertexFeatures, 'app.js must expose window.VertexFeatures');
  return { sandbox, F: sandbox.VertexFeatures };
}

// Fetch stub: master -> variant -> segment per host name.
// hosts: { name: { segStatus, masterDelay } }
function probeFetch(hosts, calls) {
  return async (url, opts) => {
    const u = String(url);
    if (calls) calls.push(u);
    const m = u.match(/^http:\/\/127\.0\.0\.1:9\/(\w+)\/(master|variant|seg)/);
    assert.ok(m, 'unexpected probe URL ' + u);
    const [, host, part] = m;
    const cfg = hosts[host] || {};
    if (part === 'master' && cfg.masterDelay) await sleep(cfg.masterDelay);
    const textResp = (text) => ({
      ok: true, status: 200,
      headers: { get: () => 'application/vnd.apple.mpegurl' },
      text: async () => text,
      body: { cancel() {} },
    });
    if (part === 'master') {
      return textResp('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=800000\nvariant.m3u8\n');
    }
    if (part === 'variant') {
      return textResp('#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nseg0.ts\n');
    }
    const status = cfg.segStatus || 200;
    if (status !== 200) {
      return {
        ok: false, status,
        headers: { get: () => 'text/html' },
        text: async () => 'blocked',
        body: { cancel() {} },
      };
    }
    return {
      ok: true, status: 200,
      headers: { get: () => 'video/mp2t' },
      text: async () => '',
      body: {
        cancel() {},
        getReader: () => ({
          read: async () => ({ value: new Uint8Array([0x47, 0x40, 0x11, 0x10]), done: false }),
          cancel: async () => {},
        }),
      },
    };
    void opts;
  };
}

const mkOpt = (label, host) => ({
  label, sub: '', available: true, health: 'unknown',
  latencyMs: null, pingMs: null, fastest: false, failReason: null,
  _resolved: null,
  resolve: async () => ({
    proxy_url: 'http://127.0.0.1:9/' + host + '/master.m3u8', kind: 'hls',
  }),
});

test('race: fast manifest with dead segments cannot win; playable server does', async () => {
  const { sandbox, F } = loadApp();
  // Link 1 answers its manifest instantly but its segments 403
  // (the screenshot); Link 2 is slower but actually plays.
  sandbox.fetch = probeFetch({
    link1: { segStatus: 403 },
    link2: { masterDelay: 40 },
  });
  const link1 = mkOpt('Link 1', 'link1');
  const link2 = mkOpt('Link 2', 'link2');
  const race = await F.raceStreams([link1, link2]);
  assert.equal(race.winner, link2, 'playable-proven server wins');
  assert.equal(link1.playable, false);
  assert.equal(link1.health, 'offline', 'segment 403 marks the server offline');
  assert.equal(link1.available, false);
  assert.equal(link1.failReason, 'blocked (403)');
  assert.ok(link1.pingMs != null, 'manifest ping was still measured');
  assert.equal(link2.playable, true);
  assert.equal(link2.health, 'online');
  assert.ok(link2.pingMs != null && link2.latencyMs >= link2.pingMs);
  await race.done;
  assert.equal(link2.fastest, true, 'FASTEST badge goes to the playable server');
});

test('race: every listed server is ping-tested, beyond the old mobile cap of 3', async () => {
  const { sandbox, F } = loadApp();
  const hosts = {};
  const opts = [];
  for (let i = 1; i <= 8; i++) {
    hosts['h' + i] = i === 7 ? { segStatus: 404 } : {};
    opts.push(mkOpt('Link ' + i, 'h' + i));
  }
  const calls = [];
  sandbox.fetch = probeFetch(hosts, calls);
  const probed = [];
  const race = await F.raceStreams(opts, (o) => probed.push(o.label));
  await race.done;
  assert.equal(probed.length, 8, 'probe notify fired for every server');
  opts.forEach((o) => {
    assert.ok(o.pingMs != null, o.label + ' has a measured ping');
  });
  const dead = opts.find((o) => o.label === 'Link 7');
  assert.equal(dead.health, 'offline');
  assert.equal(dead.available, false);
  assert.ok(race.winner && race.winner.playable, 'winner is playable-proven');
  // Each server walked master + variant + segment (Range retry
  // adds one extra fetch for the 404 host only if 403/416).
  assert.ok(calls.length >= 8 * 3, 'segment walk happened for all: ' + calls.length);
});

test('race: HTML error page segment (200) is not playable', async () => {
  const { sandbox, F } = loadApp();
  sandbox.fetch = async (url) => {
    const u = String(url);
    if (u.includes('master')) {
      return {
        ok: true, status: 200, headers: { get: () => 'application/vnd.apple.mpegurl' },
        text: async () => '#EXTM3U\n#EXTINF:6,\nseg0.ts\n', body: { cancel() {} },
      };
    }
    return {
      ok: true, status: 200, headers: { get: () => 'text/html' },
      text: async () => '<html>blocked</html>',
      body: {
        cancel() {},
        getReader: () => ({
          read: async () => ({
            value: new TextEncoder().encode('<html>blocked</html>'), done: false,
          }),
          cancel: async () => {},
        }),
      },
    };
  };
  const only = mkOpt('Link 1', 'x');
  const race = await F.raceStreams([only]);
  assert.equal(race.winner, null, 'no playable winner from an HTML segment');
  assert.equal(only.health, 'offline');
});

// --- player.js harness (same shape as player.recovery.test.js) -------
function makeEl() {
  const listeners = {};
  return {
    hidden: false, textContent: '', value: '', dataset: {}, _listeners: listeners,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); },
    },
    style: {}, querySelector() { return makeEl(); },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    removeAttribute() {}, offsetWidth: 0,
    getBoundingClientRect() { return { width: 640, height: 360, left: 0, top: 0 }; },
    play() { return Promise.resolve(); }, pause() {}, load() {},
    canPlayType() { return ''; },
  };
}

function loadPlayer() {
  const video = makeEl();
  video.currentTime = 100; video._bufEnd = 100;
  video.buffered = { length: 1, start: () => video.currentTime, end: () => video._bufEnd };
  video.seekable = { length: 1, start: () => 0, end: () => video.currentTime + 28 };
  video.readyState = 4; video.paused = false; video.ended = false;
  video.playbackRate = 1; video.muted = true; video.volume = 1; video.duration = NaN;
  video.videoWidth = 1280; video.videoHeight = 720;
  const freeze = makeEl();
  freeze.hidden = true;
  freeze.drawn = 0;
  freeze.getContext = () => ({ drawImage() { freeze.drawn++; } });
  const els = {};
  const root = makeEl(); root.hidden = false;
  root.querySelector = () => makeEl(); // .player-shell
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
  const sandbox = {
    console, setTimeout: unrefTimeout, clearTimeout, setInterval: unrefInterval, clearInterval,
    addEventListener() {}, removeEventListener() {},
    performance: { now: () => Date.now() },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {},
    document: {
      documentElement: { dataset: {}, classList: { contains: () => false } },
      body: makeEl(), fullscreenElement: null, hidden: false,
      getElementById: (id) => {
        if (id === 'video') return video;
        if (id === 'player-root') return root;
        if (id === 'p-freeze') return freeze;
        if (!els[id]) els[id] = makeEl();
        return els[id];
      },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return makeEl(); }, exitFullscreen: undefined,
    },
  };
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'player.js'), 'utf8').replace(/\r\n/g, '\n'), sandbox, { filename: 'player.js' });
  const P = sandbox.VertexPlayer;
  assert.ok(P, 'player.js must expose window.VertexPlayer');
  P._gen = 1;
  P._failoverTried = new Set();
  const calls = { error: 0, toast: [] };
  P._showError = () => { calls.error++; };
  P._toast = (m) => calls.toast.push(m);
  return { P, video, freeze, els, sandbox, calls };
}

const mp4Stream = (label, extra) => ({
  label, available: true, health: 'unknown', resolveCalls: 0,
  resolve: async function () {
    this.resolveCalls++;
    return { proxy_url: 'http://127.0.0.1:9/' + label + '.mp4', kind: 'mp4' };
  },
  ...(extra || {}),
});

test('frameless deadline: readyState >= 2 with no frame still fails over', async () => {
  const { P, video, calls } = loadPlayer();
  const a = mp4Stream('A');
  const b = mp4Stream('B', { playable: true, health: 'online', latencyMs: 300 });
  P.ctx = { title: 't', isLive: true, streamIndex: 0, streams: [a, b] };
  P._firstFrameLimitMs = 60;
  await P._loadStream(1);
  video.readyState = 2; // init segment buffered, no picture: old timer disarmed here
  video.paused = false;
  for (let i = 0; i < 40 && P.ctx.streamIndex === 0; i++) await sleep(10);
  P._noteFirstFrame(); // B frames: its own deadline must not fire
  assert.equal(P.ctx.streamIndex, 1, 'failed over to the playable server');
  assert.equal(b.resolveCalls, 1);
  assert.equal(a.health, 'offline');
  assert.equal(calls.error, 0);
});

test('late race winner swaps a frameless load; framed/manual loads stay', async () => {
  const { P } = loadPlayer();
  const a = mp4Stream('A'); // feed order, not playable-proven
  const b = mp4Stream('B', { playable: true, health: 'online', latencyMs: 300 });
  P.ctx = { title: 't', isLive: true, streamIndex: 0, streams: [a, b] };
  P._firstFrameLimitMs = 60000;
  await P._loadStream(1);
  assert.equal(P._autoPickLate(b), true, 'frameless load swaps to the winner');
  await sleep(20);
  assert.equal(P.ctx.streamIndex, 1);
  assert.equal(b.resolveCalls, 1);
  // Once framed, a late winner never yanks the picture away.
  P._noteFirstFrame();
  assert.equal(P._autoPickLate(a), false);
  assert.equal(P.ctx.streamIndex, 1);
});

test('server switch keeps last frame (freeze) until new first frame', async () => {
  const { P, freeze, video } = loadPlayer();
  const a = mp4Stream('A');
  const b = mp4Stream('B');
  P.ctx = { title: 't', isLive: true, streamIndex: 0, streams: [a, b] };
  P._firstFrameLimitMs = 60000;
  await P._loadStream(1);
  P._noteFirstFrame(); // A is playing
  assert.equal(freeze.hidden, true);
  assert.equal(P.switchServer(1), true);
  await sleep(20);
  assert.equal(freeze.drawn, 1, 'last frame captured before teardown');
  assert.equal(freeze.hidden, false, 'freeze frame held over the black video');
  // New load's first frame clears it.
  (video._listeners.loadeddata || []).forEach((fn) => fn());
  assert.equal(freeze.hidden, true, 'cleared on first frame');
});

test('freeze canvas + proxy session cap are wired', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\r\n/g, '\n');
  const hls = fs.readFileSync(path.join(__dirname, '..', 'src-tauri', 'src', 'hls.rs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(html, /<canvas id="p-freeze" hidden/);
  assert.match(css, /#p-freeze \{[^}]*position: absolute/);
  // All-servers probing must not evict the playing proxy session.
  assert.match(hls, /const MAX_SESSIONS: usize = 256;/);
});
