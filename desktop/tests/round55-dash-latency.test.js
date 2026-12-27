// v2.0.6: DASH segment latency fix (PlayZ cricket live test).
// Failing servers were DASH 2s segments with ~1-2s TTFB; Tapmad
// HLS played fine. Proxy prefetches next segments, DASH Auto ABR
// caps at 4200 kbps with safety factors, manual pick lifts cap.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
test('proxy prefetches next segments', () => {
  const rs = read('src-tauri/src/hls.rs');
  assert.match(rs, /fn spawn_prefetch/);
  assert.match(rs, /fn next_segment_url/);
  assert.match(rs, /take_prefetched\(&state, &target\.upstream\)/);
  assert.match(rs, /PREFETCH_AHEAD: u64 = 2/);
});
test('dash auto ABR capped with safety factors, manual lifts', () => {
  const js = read('src/player.js');
  assert.match(js, /maxBitrate: \{ video: \(P\.qualityPref === 'auto' && P\.qualityPick == null\) \? 4200 : -1/);
  assert.match(js, /bandwidthSafetyFactor: 0\.6/);
  assert.match(js, /throughputSafetyFactor: 0\.5/);
});
test('version 2.0.6', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2\.0\.6"/);
});
