// VertexTV — native Media3 player, JS/CSS side (round 70).
// Run: node --test tests/round70-native-player.test.js
//
// Loads the REAL src/player.js in a vm with a stub DOM, a stub
// <video> (prototype descriptors, like HTMLMediaElement) and a
// recording window.VertexNative bridge. Pins: native attach only
// on mobile+bridge, exact nativePlay args, the video-element
// shim, synthetic events driving spinner/framed state, quality
// pref/pick/auto/mini caps, stall-ladder drop/lift, rect sync
// (dpr + aspect resize modes + visibility), freeze, server
// switch (pause, not stop) vs close (nativeStop), pre-frame
// error fallback to the WebView engine once per gen, DRM gates,
// and desktop/no-bridge unchanged. CSS hole-punch is static.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function makeClassList() {
  const set = new Set();
  return {
    add: (...c) => c.forEach((x) => set.add(x)),
    remove: (...c) => c.forEach((x) => set.delete(x)),
    toggle: (c, force) => {
      const on = force === undefined ? !set.has(c) : !!force;
      if (on) set.add(c); else set.delete(c);
      return on;
    },
    contains: (c) => set.has(c),
  };
}

function makeEl() {
  const listeners = {};
  return {
    hidden: false, textContent: '', value: '', innerHTML: '', title: '',
    dataset: {}, style: {}, classList: makeClassList(),
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    dispatchEvent(ev) {
      (listeners[ev.type] || []).slice().forEach((fn) => fn(ev));
      return true;
    },
    setAttribute() {}, getAttribute() { return null; },
    replaceChildren() {}, appendChild() {}, insertBefore() {},
    contains() { return false; }, closest() { return null; },
    remove() {}, focus() {}, click() {},
    removeAttribute() {}, offsetWidth: 0,
    getBoundingClientRect() { return { left: 0, top: 0, right: 640, bottom: 360, width: 640, height: 360 }; },
  };
}

function loadPlayer(opts = {}) {
  const mobile = opts.mobile !== false;
  let nowMs = 100000; // nonzero: _loadFirstFrameAt=0 means unframed
  const rafQueue = [];
  // Stub <video>: media props live on the prototype with backing
  // values, exactly where the shim's fallthrough looks for them.
  const backing = {
    paused: true, ended: false, currentTime: 0, duration: NaN,
    readyState: 0, videoWidth: 0, videoHeight: 0,
    playbackRate: 1, volume: 1, muted: false,
    buffered: { length: 0, start: () => 0, end: () => 0 },
    seekable: { length: 0, start: () => 0, end: () => 0 },
  };
  const proto = {};
  for (const k of Object.keys(backing)) {
    Object.defineProperty(proto, k, {
      configurable: true,
      get: () => backing[k],
      set: (x) => { backing[k] = x; },
    });
  }
  proto.play = function () { backing.paused = false; return Promise.resolve(); };
  proto.pause = function () { backing.paused = true; };
  proto.load = function () {};
  proto.canPlayType = function () { return ''; };
  const video = Object.create(proto);
  Object.assign(video, makeEl());
  video.rect = { left: 10, top: 20, right: 410, bottom: 245, width: 400, height: 225 };
  video.getBoundingClientRect = () => video.rect;

  const els = {};
  const root = makeEl();
  root.hidden = true;
  const shell = makeEl();
  root.querySelector = () => shell;
  const body = makeEl();
  const docEl = makeEl();
  if (mobile) docEl.classList.add('mobile');

  const calls = [];
  const bridge = {
    nativeIsAvailable: () => true,
    nativePlay: (...a) => { calls.push(['nativePlay', ...a]); return opts.nativePlayResult !== false; },
    nativePause: () => calls.push(['nativePause']),
    nativeResume: () => calls.push(['nativeResume']),
    nativeStop: () => calls.push(['nativeStop']),
    nativeSeek: (s) => calls.push(['nativeSeek', s]),
    nativeSetSpeed: (s) => calls.push(['nativeSetSpeed', s]),
    nativeSetVolume: (v, m) => calls.push(['nativeSetVolume', v, m]),
    nativeSetQuality: (h, k, e) => calls.push(['nativeSetQuality', h, k, e]),
    nativeSetRect: (l, t, r, b, m) => calls.push(['nativeSetRect', l, t, r, b, m]),
    nativeSetVisible: (v) => calls.push(['nativeSetVisible', v]),
    nativeFreeze: () => calls.push(['nativeFreeze']),
    nativeClearFreeze: () => calls.push(['nativeClearFreeze']),
    setPipState: () => {},
    setPlayerFullscreen: () => {},
  };

  class FakeHls {
    constructor(config) { this.config = config; this.levels = []; }
    loadSource() {}
    attachMedia() {}
    on() {}
    destroy() {}
    static isSupported() { return true; }
  }
  FakeHls.Events = { MANIFEST_PARSED: 'mp', FRAG_LOADED: 'fl', LEVEL_SWITCHED: 'ls', ERROR: 'err' };
  FakeHls.ErrorTypes = { NETWORK_ERROR: 'network', MEDIA_ERROR: 'media' };

  const sandbox = {
    console,
    // unref'd: a failed assert must not hang the runner on the
    // player's watchdog interval / stall timer.
    setTimeout: (fn, ms, ...a) => { const id = setTimeout(fn, ms, ...a); id.unref(); return id; },
    clearTimeout,
    setInterval: (fn, ms, ...a) => { const id = setInterval(fn, ms, ...a); id.unref(); return id; },
    clearInterval,
    addEventListener() {}, removeEventListener() {},
    performance: { now: () => nowMs },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {},
    devicePixelRatio: 2,
    innerWidth: 420, innerHeight: 900,
    Event: class Event { constructor(type) { this.type = type; } },
    requestAnimationFrame: (fn) => { rafQueue.push(fn); return rafQueue.length; },
    cancelAnimationFrame: () => {},
    document: {
      documentElement: docEl,
      body,
      fullscreenElement: null,
      hidden: false,
      getElementById: (id) => {
        if (id === 'video') return video;
        if (id === 'player-root') return root;
        if (!els[id]) els[id] = makeEl();
        return els[id];
      },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return makeEl(); },
      createEvent: () => ({ initEvent(type) { this.type = type; } }),
      exitFullscreen: undefined,
    },
  };
  if (opts.bridge !== false) sandbox.VertexNative = bridge;
  sandbox.Hls = FakeHls;
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('src/player.js'), sandbox, { filename: 'player.js' });
  const P = sandbox.VertexPlayer;
  assert.ok(P, 'player.js must expose window.VertexPlayer');
  const flushRaf = () => { rafQueue.splice(0).forEach((fn) => fn()); };
  const emit = (ev) => sandbox.__vertexNativeEvent(JSON.stringify(ev));
  const named = (name) => calls.filter((c) => c[0] === name);
  return { P, sandbox, video, backing, root, body, els, calls, named, flushRaf, emit,
    advance: (ms) => { nowMs += ms; } };
}

const liveCtx = (resolved) => ({
  title: 'Match', sub: '', isLive: true, streamIndex: 0,
  streams: [{ label: 'S1', resolve: async () => resolved }],
});
const HLS = { url: 'https://cdn.example/live.m3u8', kind: 'hls' };
const LEVELS = [
  { height: 360, bitrate: 800000, width: 640 },
  { height: 480, bitrate: 1400000, width: 854 },
  { height: 720, bitrate: 2800000, width: 1280 },
  { height: 1080, bitrate: 6000000, width: 1920 },
];
const state = (over = {}) => ({
  type: 'state', playing: true, buffering: false, ended: false,
  position: 100, duration: 3600, buffered: 130,
  videoWidth: 1280, videoHeight: 720, levels: LEVELS,
  currentHeight: 720, currentBitrate: 2800000, ...over,
});

test('native attach: exact nativePlay args, hole class, rect sync', async () => {
  const h = loadPlayer();
  await h.P.open(liveCtx(HLS));
  const play = h.named('nativePlay');
  assert.equal(play.length, 1);
  // url, kind, drmJson, isLive, maxHeight, maxBitrateKbps,
  // exactHeight (480 default pref), startPos, speed, volume,
  // muted, bufferPref
  assert.deepEqual(play[0].slice(1),
    ['https://cdn.example/live.m3u8', 'hls', '', true, 0, 0, 480, 0, 1, 1, false, 'balanced']);
  assert.equal(h.P._nativeActive, true);
  assert.equal(h.body.classList.contains('native-player'), true);
  // Rect: video box x devicePixelRatio, Fit Screen = fit (0).
  assert.deepEqual(h.named('nativeSetRect').at(-1).slice(1), [20, 40, 820, 490, 0]);
  assert.deepEqual(h.named('nativeSetVisible').at(-1).slice(1), [true]);
  // Aspect modes mirror the CSS object-fit.
  h.P.aspectRatio = 'Crop'; h.flushRaf();
  assert.equal(h.named('nativeSetRect').at(-1)[5], 2);
  h.P.aspectRatio = 'Stretch'; h.flushRaf();
  assert.equal(h.named('nativeSetRect').at(-1)[5], 1);
  h.P.aspectRatio = '4:3'; h.flushRaf();
  assert.equal(h.named('nativeSetRect').at(-1)[5], 1);
  h.P.aspectRatio = 'Fit Screen';
  // Hidden root hides the surface; visible again shows it.
  h.root.hidden = true; h.flushRaf();
  assert.deepEqual(h.named('nativeSetVisible').at(-1).slice(1), [false]);
  h.root.hidden = false; h.flushRaf();
  assert.deepEqual(h.named('nativeSetVisible').at(-1).slice(1), [true]);
  h.P.close();
});

test('shim + synthetic events drive spinner, framed, seek/volume/speed', async () => {
  const h = loadPlayer();
  await h.P.open(liveCtx(HLS));
  const spinner = h.els['p-spinner'];
  assert.equal(spinner.classList.contains('on'), true);
  // Buffering with play intent: NOT framed, spinner stays,
  // paused reads intent (false), readyState 2.
  h.emit(state({ buffering: true, position: 100 }));
  assert.equal(h.P._framedThisLoad(), false);
  assert.equal(spinner.classList.contains('on'), true);
  assert.equal(h.video.paused, false);
  assert.equal(h.video.readyState, 2);
  // Levels landed: 480 pref locks pick index 1, no extra
  // nativeSetQuality (attach already sent exact 480).
  assert.equal(h.P.levels.length, 4);
  assert.equal(h.P.qualityPick, 1);
  assert.equal(h.named('nativeSetQuality').length, 0);
  h.emit({ type: 'firstFrame' });
  assert.equal(h.P._framedThisLoad(), true);
  h.emit(state({ position: 100.5 }));
  assert.equal(spinner.classList.contains('on'), false); // playing cleared it
  assert.equal(h.video.currentTime, 100.5);
  assert.equal(h.video.duration, 3600);
  assert.equal(h.video.buffered.length, 1);
  assert.equal(h.video.buffered.end(0), 130);
  assert.equal(h.video.seekable.end(0), 3600);
  assert.equal(h.video.videoWidth, 1280);
  assert.equal(h.video.readyState, 4);
  // Setters drive the bridge.
  h.video.currentTime = 90;
  assert.deepEqual(h.named('nativeSeek').at(-1).slice(1), [90]);
  h.video.volume = 0.5;
  assert.deepEqual(h.named('nativeSetVolume').at(-1).slice(1), [0.5, false]);
  h.video.muted = true;
  assert.deepEqual(h.named('nativeSetVolume').at(-1).slice(1), [0.5, true]);
  h.video.muted = false;
  // Live 1x lock: ratechange enforcement pulls 2x back to 1x.
  h.video.playbackRate = 2;
  assert.deepEqual(h.named('nativeSetSpeed').at(-1).slice(1), [1]);
  assert.equal(h.video.playbackRate, 1);
  // Pause/play intent + bridge.
  h.video.pause();
  assert.equal(h.video.paused, true);
  assert.equal(h.named('nativePause').length >= 1, true);
  await h.video.play();
  assert.equal(h.video.paused, false);
  assert.equal(h.named('nativeResume').length, 1);
  h.P.close();
});

test('quality: auto cap, mini cap + lift, manual exact, stall drop/lift', async () => {
  const h = loadPlayer();
  await h.P.open(liveCtx(HLS));
  h.emit({ type: 'firstFrame' });
  h.emit(state());
  h.P.setQualityPref('auto', false);
  h.P._setQualityAuto();
  assert.equal(h.P.qualityPick, null);
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [720, 2500, 0]);
  h.P.mini = true;
  h.P._applyMiniQualityCap();
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [480, 1200, 0]);
  h.P.mini = false;
  h.P._liftMiniQualityCap();
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [720, 2500, 0]);
  // Stall ladder reuses the dash kbps rungs.
  assert.equal(h.P._dropDashCap(), true);
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [720, 1500, 0]);
  assert.equal(h.P._liftDashCap(h.P._dashCapAt + 1000), true);
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [720, 2500, 0]);
  // Manual pick is exact; mini cap must not override it.
  h.P._setQualityLevel(3);
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [0, 0, 1080]);
  h.P.mini = true;
  h.P._applyMiniQualityCap();
  assert.deepEqual(h.named('nativeSetQuality').at(-1).slice(1), [0, 0, 1080]);
  h.P.mini = false;
  h.P.close();
});

test('freeze, server switch pauses (not stops), close stops', async () => {
  const h = loadPlayer();
  await h.P.open(liveCtx(HLS));
  h.emit({ type: 'firstFrame' });
  h.emit(state());
  const before = h.calls.length;
  await h.P._loadStream(h.P._gen); // server switch / failover reload
  const seq = h.calls.slice(before).map((c) => c[0]);
  assert.ok(seq.indexOf('nativeFreeze') >= 0, 'freeze captured: ' + seq);
  assert.ok(seq.indexOf('nativeFreeze') < seq.indexOf('nativePause'),
    'freeze before pause: ' + seq);
  assert.equal(seq.includes('nativeStop'), false);
  assert.equal(h.named('nativePlay').length, 2);
  assert.equal(h.body.classList.contains('native-player'), true);
  h.P.close();
  assert.equal(h.named('nativeStop').length, 1);
  assert.equal(h.body.classList.contains('native-player'), false);
  assert.equal(h.P._nativeActive, false);
  const rects = h.named('nativeSetRect').length;
  h.flushRaf();
  assert.equal(h.named('nativeSetRect').length, rects, 'rect loop stopped');
});

test('pre-frame native error falls back to WebView engine once per gen', async () => {
  const h = loadPlayer();
  await h.P.open(liveCtx(HLS));
  assert.equal(h.P._nativeActive, true);
  h.emit({ type: 'error', code: 'x', message: 'boom' });
  // _attachHls is async (vendor load); let it settle.
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(h.P._nativeActive, false);
  assert.equal(h.body.classList.contains('native-player'), false);
  assert.ok(h.P.hls, 'WebView hls engine attached');
  assert.deepEqual(h.named('nativeSetVisible').at(-1).slice(1), [false]);
  // Shim falls through to the element again.
  h.backing.volume = 0.3;
  assert.equal(h.video.volume, 0.3);
  h.video.volume = 0.6;
  assert.equal(h.backing.volume, 0.6);
  // Same gen reload must not retry native.
  const plays = h.named('nativePlay').length;
  await h.P._loadStream(h.P._gen);
  assert.equal(h.named('nativePlay').length, plays);
  h.P.close();
  // Close still releases the paused native surface.
  assert.equal(h.named('nativeStop').length, 1);
});

test('nativePlay refusal falls through to WebView engine', async () => {
  const h = loadPlayer({ nativePlayResult: false });
  await h.P.open(liveCtx(HLS));
  assert.equal(h.P._nativeActive, false);
  assert.ok(h.P.hls, 'WebView hls engine attached');
  assert.equal(h.body.classList.contains('native-player'), false);
  h.P.close();
});

test('DRM: clearkey goes native with keys, widevine never does', async () => {
  const kid = 'a'.repeat(32);
  const key = 'b'.repeat(32);
  const h = loadPlayer();
  await h.P.open(liveCtx({
    url: 'https://cdn.example/live.mpd', kind: 'dash',
    drm: { scheme: 'clearkey', keys: [{ kid, key }] },
  }));
  const play = h.named('nativePlay')[0];
  assert.equal(play[2], 'dash');
  assert.deepEqual(JSON.parse(play[3]), { scheme: 'clearkey', keys: [{ kid, key }] });
  h.P.close();

  const h2 = loadPlayer();
  await h2.P.open(liveCtx({
    url: 'https://cdn.example/live.mpd', kind: 'dash',
    drm: { scheme: 'widevine', keys: [] },
  }));
  assert.equal(h2.named('nativePlay').length, 0);
  h2.P.close();
});

test('desktop and no-bridge stay on the WebView engine', async () => {
  const desk = loadPlayer({ mobile: false });
  await desk.P.open(liveCtx(HLS));
  assert.equal(desk.named('nativePlay').length, 0);
  assert.ok(desk.P.hls);
  desk.P.close();

  const noBridge = loadPlayer({ bridge: false });
  await noBridge.P.open(liveCtx(HLS));
  assert.ok(noBridge.P.hls);
  assert.equal(noBridge.P._nativeActive, false);
  noBridge.P.close();
});

test('CSS hole-punch is scoped to body.native-player', () => {
  const css = read('src/player-mobile.css');
  assert.match(css, /body\.native-player #player-root/);
  assert.match(css, /body\.native-player \.player-shell/);
  assert.match(css, /body\.native-player #video/);
  assert.match(css, /body\.native-player :has\(#video\)/);
  assert.match(css, /body\.native-player\.pip-mode #player-root/);
  assert.match(css, /background: transparent !important/);
  // Chrome/popups are not punched.
  assert.doesNotMatch(css, /native-player[^{]*(\.pbtn|#pSheet|\.player-bottom|\.player-sub)[^{]*\{[^}]*transparent/);
});
