// VertexTV v2.0.10 — Exo/LivXow-class DASH behaviour tests.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Objects built inside the vm realm fail deepStrictEqual on
// prototype identity alone; compare their JSON shape instead.
function eq(actual, expected, msg) {
  assert.equal(JSON.stringify(actual), JSON.stringify(expected), msg);
}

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
    getBoundingClientRect() { return { width: 640, height: 360, left: 0, top: 0, right: 640, bottom: 360 }; },
    contains() { return false; },
    play() { this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    load() {}, canPlayType() { return ''; },
  };
}

function loadPlayer() {
  let nowMs = 0;
  const video = makeEl('video');
  video.currentTime = 100; video._bufEnd = 130;
  video._seekStart = 0; video._seekEnd = 128;
  video.buffered = { length: 1, start: () => video.currentTime, end: () => video._bufEnd };
  video.seekable = { length: 1, start: () => video._seekStart, end: () => video._seekEnd };
  video.readyState = 4; video.paused = true; video.ended = false;
  video.playbackRate = 1; video.muted = false; video.volume = 0.5; video.duration = NaN;
  video.videoWidth = 0; video.videoHeight = 0;
  const els = {};
  const shell = makeEl();
  const root = makeEl(); root.hidden = true;
  root.querySelector = () => shell;
  const store = new Map();
  const docListeners = {};
  const rafQueue = [];
  const mediaSession = {
    handlers: {}, metadata: null, playbackState: 'none', positionStates: [],
    setActionHandler(action, fn) { this.handlers[action] = fn; },
    setPositionState(state) { this.positionStates.push(state); },
  };
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
  const sandbox = {
    console, setTimeout: unrefTimeout, clearTimeout, setInterval: unrefInterval, clearInterval,
    addEventListener() {}, removeEventListener() {},
    performance: { now: () => nowMs },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    navigator: { mediaSession },
    MediaMetadata: class { constructor(init) { Object.assign(this, init); } },
    document: {
      documentElement: { dataset: {} }, body: makeEl(), fullscreenElement: null, hidden: false,
      createElement: (tag) => makeEl(tag),
      getElementById: (id) => {
        if (id === 'video') return video;
        if (id === 'player-root') return root;
        if (!els[id]) els[id] = makeEl();
        return els[id];
      },
      addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
      removeEventListener() {},
      querySelector() { return makeEl(); }, exitFullscreen: undefined,
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'player.js'), 'utf8').replace(/\r\n/g, '\n'), sandbox, { filename: 'player.js' });
  const P = sandbox.VertexPlayer;
  assert.ok(P, 'player.js must expose window.VertexPlayer');
  const calls = { toast: [] };
  P._toast = (m) => calls.toast.push(m);
  const key = (code, extra) => {
    const e = { code, target: { tagName: 'BODY' }, preventDefault() { this.defaultPrevented = true; }, ...(extra || {}) };
    (docListeners.keydown || []).forEach((fn) => fn(e));
    return e;
  };
  const fireVideo = (type) => (video._listeners[type] || []).forEach((fn) => fn());
  return {
    P, video, els, root, shell, sandbox, calls, store, mediaSession, key, fireVideo, rafQueue,
    advance: (ms) => { nowMs += ms; },
  };
}

function fakeHls(sandbox) {
  const state = { instances: [] };
  sandbox.Hls = class {
    static isSupported() { return true; }
    constructor(config) { this.config = config; this.levels = []; this.liveSyncPosition = NaN; state.instances.push(this); }
    loadSource(url) { this.url = url; } attachMedia() {} destroy() {}
    on() {} startLoad() {} recoverMediaError() {}
  };
  sandbox.Hls.Events = { MANIFEST_PARSED: 'mp', FRAG_LOADED: 'fl', LEVEL_SWITCHED: 'ls', ERROR: 'error' };
  sandbox.Hls.ErrorTypes = { NETWORK_ERROR: 'networkError', MEDIA_ERROR: 'mediaError', OTHER_ERROR: 'otherError' };
  return state;
}

function fakeDash(sandbox) {
  const state = { settings: [], initialized: null };
  const player = {
    setProtectionData() {},
    updateSettings(s) { state.settings.push(s); },
    initialize(v, url, autoplay) { state.initialized = { url, autoplay }; },
    on() {}, reset() {},
    getRepresentationsByType() { return []; },
  };
  state.player = player;
  const MediaPlayer = () => ({ create: () => player });
  MediaPlayer.events = { STREAM_INITIALIZED: 'si', QUALITY_CHANGE_RENDERED: 'qcr', ERROR: 'err' };
  sandbox.dashjs = { supportsMediaSource: () => true, MediaPlayer };
  return state;
}

function fakeMpegts(sandbox) {
  const state = { calls: [], loaded: 0 };
  sandbox.mpegts = {
    isSupported: () => true,
    Events: { ERROR: 'error', LOADING_COMPLETE: 'lc' },
    createPlayer(...args) {
      state.calls.push(args);
      return {
        attachMediaElement() {}, load() { state.loaded++; }, on() {}, destroy() {},
      };
    },
  };
  return state;
}

function liveCtx(P, extra) {
  P.ctx = { title: 'Match', sub: 'League', isLive: true, streamIndex: 0,
    streams: [{ label: 'A', available: true }], ...(extra || {}) };
  P._gen = 1;
}


/* v2.0.10 Exo/LivXow-class DASH: cap reset per load, drop ladder,
   early downswitch, initial bitrate clamp, low-cushion guard. */

test('dash cap resets per load and on manual Auto', async () => {
  const { P, sandbox } = loadPlayer();
  const dash = fakeDash(sandbox);
  liveCtx(P);
  P._dashCapKbps = 400; P._dashCapAt = 12345; P._dashLowCushionSince = 999;
  await P._attachDash('u1', 1, null);
  assert.equal(P._dashCapKbps, 2500, 'previous stream drop does not pin this load');
  assert.equal(P._dashCapAt, 0);
  assert.equal(dash.settings[0].streaming.abr.maxBitrate.video, 2500);
  P._dashCapKbps = 800;
  P._setQualityAuto();
  assert.equal(P._dashCapKbps, 2500, 'manual Auto resets cap state');
});

test('dash cap ladder drops to 400 floor, manual pick blocks', async () => {
  const { P, sandbox, advance } = loadPlayer();
  fakeDash(sandbox);
  liveCtx(P);
  await P._attachDash('u1', 1, null);
  P.qualityPick = null;
  const seen = [];
  for (let i = 0; i < 5; i++) { advance(21000); seen.push(P._dropDashCap() ? P._dashCapKbps : false); }
  assert.deepEqual(seen, [1500, 800, 400, false, false]);
  P._resetDashCap();
  P.qualityPick = 2;
  assert.equal(P._dropDashCap(), false, 'manual quality pick is never capped');
  assert.equal(P._dashCapKbps, 2500);
});

test('early drop has a 20s cooldown, lift restores one rung', async () => {
  const { P, sandbox, advance } = loadPlayer();
  fakeDash(sandbox);
  liveCtx(P);
  await P._attachDash('u1', 1, null);
  P.qualityPick = null;
  advance(100000);
  assert.equal(P._dashEarlyDrop(100000), true);
  assert.equal(P._dashCapKbps, 1500);
  assert.equal(P._dashEarlyDrop(105000), false, 'cooldown: one rung per bad patch');
  assert.equal(P._dashCapKbps, 1500);
  assert.equal(P._liftDashCap(200000), true);
  assert.equal(P._dashCapKbps, 2500);
});

test('initial bitrate clamped to 1000, attach starts low at 400', async () => {
  const { P, sandbox } = loadPlayer();
  const dash = fakeDash(sandbox);
  liveCtx(P);
  P.ctx.streams[0].throughputBps = 40000000;
  assert.ok(P._dashInitialVideoKbps() <= 1000);
  await P._attachDash('u1', 1, null);
  assert.equal(dash.settings[0].streaming.abr.initialBitrate.video, 400);
  assert.equal(dash.settings[0].streaming.abr.throughput.useDeadTimeLatency, false);
  assert.equal(dash.settings[0].streaming.abr.throughput.bandwidthSafetyFactor, 0.7);
  assert.equal(dash.settings[0].streaming.delay.liveDelay, 30);
  assert.equal(dash.settings[0].streaming.buffer.bufferTimeDefault, 60);
  assert.equal(dash.settings[0].streaming.buffer.bufferTimeAtTopQuality, 90);
});

test('low cushion for 6s drops cap before any stall', async () => {
  const { P, sandbox, video, root, advance } = loadPlayer();
  root.hidden = false;
  fakeDash(sandbox);
  liveCtx(P);
  await P._attachDash('u1', 1, null);
  P.qualityPick = null;
  video.paused = false; video.readyState = 4;
  P._diag = { tOpen: 0, tFirstFrame: 1 };
  advance(20000); // past the 15s startup exemption
  // Cushion pinned at 4s while playhead advances (segment cycle
  // slower than realtime): guard fires after 6s of it.
  for (let i = 0; i < 5; i++) {
    video.currentTime += 2;
    video._bufEnd = video.currentTime + 4;
    P._watchdogTick();
    advance(2000);
  }
  assert.equal(P._dashCapKbps, 1500, 'pre-emptive downswitch, no frozen stall needed');
});
