const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('mobile Auto caps height and bitrate, mini/PiP lower, manual lifts', () => {
  const js = read('src/player.js');
  assert.match(js, /P\._miniCapLevel\(720, 2500\)/);
  assert.match(js, /P\._miniCapLevel\(480, 1200\)/);
  assert.match(js, /Math\.min\(1200, P\._dashCapKbps \|\| 1200\)/);
  assert.match(js, /qualityPick != null \|\| P\.qualityPref !== 'auto'/);
  assert.doesNotMatch(js, /P\._fsOn \? 1080 : 720/);
});

test('mobile Auto server pick prefers HD over FHD', () => {
  const app = read('src/app.js');
  const player = read('src/player.js');
  assert.match(app, /h === 720 \? 0\.88 .*h >= 1080 \? 1\.08/);
  assert.match(player, /h === 720 \? 0\.88 .*h >= 1080 \? 1\.08/);
});

test('mobile MSE buffer memory capped', () => {
  const js = read('src/player.js');
  assert.match(js, /maxBufferSize = Math\.min\(hlsConfig\.maxBufferSize/);
  assert.match(js, /Math\.min\(preset\.bufferTimeDefault, 30\)/);
  assert.match(js, /Math\.min\(preset\.bufferTimeAtTopQuality, 45\)/);
});

test('no engine preload beside playback, dash on demand', () => {
  const html = read('src/index.html');
  assert.doesNotMatch(html, /load\('dash'\)\.catch/);
  assert.doesNotMatch(html, /requestIdleCallback\(preload, \{ timeout:/);
  assert.match(html, /never beside a playing stream/);
});

test('background work pauses while playing', () => {
  const app = read('src/app.js');
  assert.match(app, /watchSession\.mounted && !isMiniOpen\(\)/);
  assert.match(app, /No badge probes beside a playing stream/);
  assert.match(app, /streamOpen = watchSession\.play/);
});

test('cap lifts keep mobile decode cap, image scan scoped', () => {
  const player = read('src/player.js');
  const fin = read('src/anifam-final.js');
  const app = read('src/app.js');
  assert.match(player, /ceiling = \(P\._isMobile\(\) && \(P\.mini \|\| P\._pipMode\)\) \? 1200 : 2500/);
  assert.match(player, /backBufferLength = Math\.min/);
  assert.match(player, /enableWorker: true/);
  assert.doesNotMatch(fin, /enhanceImages\(document\); \}, 60\)/);
  assert.match(fin, /pendingRoots/);
  assert.match(app, /cancelProgressive\('highlights'\);\n  setWatchSession/);
});

test('native keep-screen-on and renderer priority', () => {
  const kt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');
  assert.match(kt, /FLAG_KEEP_SCREEN_ON/);
  assert.match(kt, /RENDERER_PRIORITY_IMPORTANT/);
});
