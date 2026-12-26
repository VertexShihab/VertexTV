// VertexTV — loading spinner + stage text (Shihab 2026-12-26):
// the spinner vanished before the video loaded, leaving only
// "First frame…" text. Contract:
//   - first play: spinner AND stage text together, through
//     Resolving/Manifest/First frame, until playback advances
//   - buffer after the video has played: circle only, no text
// Run: node --test tests/loading-spinner-text.test.js   (no deps)
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadPlayer() {
  let nowMs = 100000;
  const video = makeEl();
  video.currentTime = 100; video._bufEnd = 125;
  video.buffered = { length: 1, start: () => 0, end: () => video._bufEnd };
  video.seekable = { length: 1, start: () => 0, end: () => video.currentTime + 28 };
  video.readyState = 2; video.paused = false; video.ended = false;
  video.playbackRate = 1; video.muted = true; video.volume = 1; video.duration = NaN;
  const els = {};
  const root = makeEl(); root.hidden = false;
  const unrefTimeout = (fn, ms, ...a) => { const t = setTimeout(fn, ms, ...a); t.unref(); return t; };
  const unrefInterval = (fn, ms, ...a) => { const t = setInterval(fn, ms, ...a); t.unref(); return t; };
  const sandbox = {
    console, setTimeout: unrefTimeout, clearTimeout, setInterval: unrefInterval, clearInterval,
    addEventListener() {}, removeEventListener() {},
    performance: { now: () => nowMs },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {},
    document: {
      documentElement: { dataset: {} }, body: makeEl(), fullscreenElement: null, hidden: false,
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
  sandbox.window = sandbox; sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'player.js'), 'utf8'), sandbox, { filename: 'player.js' });
  const P = sandbox.VertexPlayer;
  assert.ok(P, 'player.js must expose window.VertexPlayer');
  P._gen = 1;
  P._failoverTried = new Set();
  P._diag = { tOpen: nowMs, tManifest: 0, tFirstFrame: 0 };
  P._toast = () => {};
  const overlay = () => ({
    spinner: els['p-spinner'].classList.contains('on'),
    stage: els['p-stage'].hidden ? null : els['p-stage'].textContent,
  });
  const fire = (type) => { (video._listeners[type] || []).forEach((fn) => fn()); };
  return { P, video, els, sandbox, overlay, fire };
}

function fakeHls(sandbox) {
  const state = { handlers: {} };
  sandbox.Hls = class {
    static isSupported() { return true; }
    constructor() { this.levels = []; }
    loadSource() {} attachMedia() {} destroy() {}
    on(ev, fn) { state.handlers[ev] = fn; }
    startLoad() {} recoverMediaError() {}
  };
  sandbox.Hls.Events = { MANIFEST_PARSED: 'mp', FRAG_LOADED: 'fl', LEVEL_SWITCHED: 'ls', ERROR: 'error' };
  sandbox.Hls.ErrorTypes = { NETWORK_ERROR: 'networkError', MEDIA_ERROR: 'mediaError', OTHER_ERROR: 'otherError' };
  return state;
}

function stream(kind) {
  return {
    label: 'S', available: true,
    resolve: async () => ({ proxy_url: 'http://127.0.0.1:9/x', kind }),
  };
}

test('stage text never stands alone: _setStage forces the spinner on', () => {
  const { P, overlay } = loadPlayer();
  P._setStage('Manifest…');
  assert.deepEqual(overlay(), { spinner: true, stage: 'Manifest…' });
});

test('HLS first play: spinner + text through manifest and canplay, cleared by playing', async () => {
  const { P, sandbox, overlay, fire } = loadPlayer();
  const hls = fakeHls(sandbox);
  P.ctx = { title: 't', isLive: true, streamIndex: 0, streams: [stream('hls')] };
  await P._loadStream(1);
  assert.deepEqual(overlay(), { spinner: true, stage: 'Manifest…' });
  hls.handlers.mp(); // MANIFEST_PARSED — the old spinner-drop point
  assert.deepEqual(overlay(), { spinner: true, stage: 'First frame…' },
    'manifest parsed is not video: circle stays with the text');
  fire('canplay'); // data ready, picture not playing yet
  assert.deepEqual(overlay(), { spinner: true, stage: 'First frame…' },
    'canplay before play must not drop the loading pair');
  fire('playing');
  assert.deepEqual(overlay(), { spinner: false, stage: null },
    'playback advancing clears spinner and text together');
});

test('DASH first play: stream initialized keeps spinner + First frame text', async () => {
  const { P, sandbox, overlay } = loadPlayer();
  const handlers = {};
  sandbox.dashjs = {
    supportsMediaSource: () => true,
    MediaPlayer: () => ({
      create: () => ({
        updateSettings() {}, initialize() {}, reset() {},
        on(ev, fn) { handlers[ev] = fn; },
        getRepresentationsByType: () => [],
      }),
    }),
  };
  sandbox.dashjs.MediaPlayer.events = {
    STREAM_INITIALIZED: 'si', QUALITY_CHANGE_RENDERED: 'qcr', ERROR: 'error',
  };
  P.ctx = { title: 't', isLive: true, streamIndex: 0, streams: [stream('dash')] };
  await P._loadStream(1);
  handlers.si();
  assert.deepEqual(overlay(), { spinner: true, stage: 'First frame…' });
});

test('waiting before first play keeps spinner + text; buffer after play is circle only', async () => {
  const { P, sandbox, video, overlay, fire } = loadPlayer();
  const hls = fakeHls(sandbox);
  P.ctx = { title: 't', isLive: true, streamIndex: 0, streams: [stream('hls')] };
  await P._loadStream(1);
  hls.handlers.mp();
  video.readyState = 2;
  fire('waiting');
  await sleep(900); // past the 800 ms anti-flash grace
  assert.deepEqual(overlay(), { spinner: true, stage: 'First frame…' },
    'pre-play stall: spinner and text together');
  fire('playing');
  assert.deepEqual(overlay(), { spinner: false, stage: null });
  // Mid-play buffer: circle alone, no text.
  video.readyState = 2;
  fire('waiting');
  await sleep(900);
  assert.deepEqual(overlay(), { spinner: true, stage: null },
    'buffer after the video has played: circle only');
  fire('playing');
  assert.deepEqual(overlay(), { spinner: false, stage: null });
});
