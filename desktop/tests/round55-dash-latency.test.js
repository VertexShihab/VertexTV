// v2.0.10: Exo/LivXow-class DASH (probe: LivXow Media3 buffer
// 60/120s, live delay 30s, bandwidthFraction 0.70, initial
// 1 Mbps, sequential fetch; Vertex AQ 2s segments, TTFB 1-2s
// from Sylhet, rep4 2.1 Mbps cycle >2s, cushion 4-6s, stall).
// v2.0.10: the N+1 proxy prefetch is REMOVED — sequential fetch
// only, like LivXow/ExoPlayer direct. See round58.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
test('proxy has no speculative segment prefetch (v2.0.13)', () => {
  const rs = read('src-tauri/src/hls.rs');
  assert.doesNotMatch(rs, /spawn_prefetch|wait_prefetched|next_segment_url|PrefetchEntry/);
  assert.match(rs, /proxy_fetches_segments_sequentially_no_prefetch/);
});
test('dash Exo settings: delay 30, buffer 60/90, safety 0.7, dead-time off', () => {
  const js = read('src/player.js');
  assert.match(js, /dash: \{ liveDelay: 30, bufferTimeAtTopQuality: 90, bufferTimeDefault: 60 \}/);
  assert.match(js, /dash: \{ liveDelay: 15, bufferTimeAtTopQuality: 45, bufferTimeDefault: 30 \}/);
  assert.match(js, /dash: \{ liveDelay: 45, bufferTimeAtTopQuality: 120, bufferTimeDefault: 90 \}/);
  assert.match(js, /bandwidthSafetyFactor: 0\.7/);
  assert.match(js, /useDeadTimeLatency: false/);
  assert.match(js, /throughputSafetyFactor: 0\.5/);
  assert.match(js, /P\._resetDashCap\(\);\s*\n\s*const player = dashjs\.MediaPlayer/);
});
test('version 2.0.13', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2\.0\.13"/);
});
