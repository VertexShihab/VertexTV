// VertexTV Android — mid-play stall must not switch servers early
// (Shihab 2026-12-24: video stalls/buffers, app switches server,
// manual switch back to the same server plays fine).
// Mobile used to fail over on the FIRST 10 s watchdog trip and the
// stall timer failed over directly on mid-play readyState < 2, and
// stall trips never reset after recovery — three transient stalls
// accumulated into a switch. Now: frameless = fast failover,
// mid-play = in-place ladder (drop level -> loader kick -> switch
// only on trip 3), trips reset after 15 s clean progress.
// Run: node --test tests/player.stall-false-switch.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeEl() {
  const listeners = {};
  return {
    hidden: false, textContent: '', value: '', dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, querySelector() { return makeEl(); },
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {}, setAttribute() {}, getAttribute() { return null; },
    offsetWidth: 0, clientRect: null,
    getBoundingClientRect() { return { width: 390, height: 219 }; },
    play() { return Promise.resolve(); }, pause() {}, load() {},
  };
}

function loadMobilePlayer() {
  let nowMs = 0;
  const video = makeEl();
  video.currentTime = 100;
  video._bufEnd = 100;
  video.buffered = { length: 1, start: () => video.currentTime, end: () => video._bufEnd };
  video._seekEnd = video.currentTime + 28;
  video.seekable = { length: 1, start: () => 0, end: () => video._seekEnd };
  video.readyState = 2; video.paused = false; video.ended = false;
  video.playbackRate = 1; video.muted = false; video.volume = 1; video.duration = NaN;
  const els = {};
  const docEl = { dataset: {}, classList: { contains: (c) => c === 'mobile' } };
  const sandbox = {
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    addEventListener() {}, removeEventListener() {},
    performance: { now: () => nowMs },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {},
    document: {
      documentElement: docEl,
      body: makeEl(),
      fullscreenElement: null,
      hidden: false,
      getElementById: (id) => {
        if (id === 'video') return video;
        if (!els[id]) els[id] = makeEl();
        return els[id];
      },
      addEventListener() {}, removeEventListener() {},
      querySelector() { return makeEl(); },
      exitFullscreen: undefined,
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'player.js'), 'utf8'), sandbox, { filename: 'player.js' });
  const P = sandbox.VertexPlayer;
  assert.ok(P, 'player.js must expose window.VertexPlayer');
  assert.equal(P._isMobile(), true);
  const calls = { toast: [], startLoad: 0, armTimer: [], loadStream: [], error: 0, failover: [] };
  P._toast = (m) => calls.toast.push(m);
  P._renderMenu = () => {};
  calls.realArmStallTimer = P._armStallTimer;
  P._armStallTimer = (ms) => calls.armTimer.push(ms);
  P._loadStream = (gen) => calls.loadStream.push(gen);
  P._showError = () => calls.error++;
  const realFailover = P._doFailover;
  P._doFailover = (next) => { calls.failover.push(next); return realFailover(next); };
  P.ctx = { title: 't', sub: '', isLive: true, streamIndex: 0,
    streams: [{ label: 'A', available: true }, { label: 'B', available: true }] };
  P._failoverTried = new Set();
  P._gen = 1;
  P._watchTrips = 0;
  P._autoCapAt = 0; P._autoCapLevel = -1;
  P.qualityPick = null;
  P.levels = [
    { height: 360, bitrate: 560000 },
    { height: 480, bitrate: 1300000 },
    { height: 720, bitrate: 4200000 },
  ];
  P.hls = { currentLevel: 2, autoLevelCapping: -1, bandwidthEstimate: 6000000,
    startLoad() { calls.startLoad++; } };
  P.dash = null;
  P._diag = { tOpen: 0, tManifest: 500, tFirstFrame: 1000 };
  return { P, video, calls, advance: (ms) => { nowMs += ms; }, now: () => nowMs };
}

function freeze(P, video) {
  P._watchLastTime = video.currentTime;
  P._watchLastBuf = video._bufEnd;
  P._watchLastAdvance = 0;
  P._watchPrevTime = video.currentTime;
  P._watchPrevAt = 0;
}

test('mobile mid-play stall: in-place ladder, switch only on trip 3', () => {
  const { P, video, calls, advance } = loadMobilePlayer();
  P._loadFirstFrameAt = 1000; // this load already played
  freeze(P, video);
  advance(10001); P._watchdogTick(); // trip 1
  assert.equal(P._watchTrips, 1);
  assert.equal(P.ctx.streamIndex, 0, 'trip 1 must NOT switch server mid-play');
  assert.equal(calls.loadStream.length, 0);
  assert.equal(P.hls.autoLevelCapping, 1, 'trip 1 drops a level in place');
  advance(10001); P._watchdogTick(); // trip 2
  assert.equal(P._watchTrips, 2);
  assert.equal(P.ctx.streamIndex, 0, 'trip 2 must NOT switch server mid-play');
  assert.equal(calls.startLoad, 1, 'trip 2 kicks the loader on the same server');
  advance(10001); P._watchdogTick(); // trip 3: genuinely dead
  assert.equal(P.ctx.streamIndex, 1, 'trip 3 fails over');
  assert.equal(calls.loadStream.length, 1);
});

test('mobile frameless stall: fast failover kept (dead startup server)', () => {
  const { P, video, calls, advance } = loadMobilePlayer();
  P._loadFirstFrameAt = 0; // never produced a frame
  freeze(P, video);
  advance(10001); P._watchdogTick();
  assert.equal(P.ctx.streamIndex, 1, 'frameless load switches immediately');
  assert.deepEqual(calls.failover, [1]);
});

test('stall trips reset after 15 s clean progress (no accumulation)', () => {
  const { P, video, advance, now } = loadMobilePlayer();
  P._loadFirstFrameAt = 1000;
  freeze(P, video);
  advance(10001); P._watchdogTick(); // trip 1, then server recovers
  assert.equal(P._watchTrips, 1);
  P._lastProgressAt = 0;
  for (let i = 0; i < 9; i++) { advance(2000); P._noteProgress(now()); }
  assert.equal(P._watchTrips, 0, 'clean progress earns a fresh ladder');
});

test('stall timer mid-play readyState < 2 does not fail over directly', async () => {
  const { P, video, calls } = loadMobilePlayer();
  P._loadFirstFrameAt = 1000; // already played, now stalled rs<2
  video.readyState = 1;
  calls.realArmStallTimer(10);
  await new Promise((r) => setTimeout(r, 60));
  clearTimeout(P._stallTimer); // the 20 s backstop re-arm
  assert.equal(P.ctx.streamIndex, 0, 'stall timer must not switch a mid-play server');
  assert.equal(calls.failover.length, 0);
  assert.equal(calls.loadStream.length, 0);
  assert.equal(calls.error, 0);
});
