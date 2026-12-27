// VertexTV v2.0.10 — sequential playback, no speculative fetch.
//
// Evidence: LivXow (Media3 ExoPlayer) fetches segments strictly
// sequentially, direct. VertexTV v2.0.9 instead spawned an N+1
// segment prefetch in the proxy BEFORE fetching N: N+1 stole
// bandwidth from N, cache hits inflated dash.js/hls.js ABR
// throughput estimates, and a player request coalesced onto a
// slow speculative fetch. Background server probes also kept
// downloading after a winner was picked. All removed/aborted.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');

test('proxy: no segment prefetch path at all', () => {
  const rs = read('src-tauri/src/hls.rs');
  assert.doesNotMatch(rs, /spawn_prefetch|wait_prefetched|next_segment_url|PrefetchEntry|PREFETCH_/);
  assert.match(rs, /proxy_fetches_segments_sequentially_no_prefetch/);
});

test('proxy: Exo-class timeouts, live TS keeps its long idle bound', () => {
  const rs = read('src-tauri/src/hls.rs');
  assert.match(rs, /CONNECT_TIMEOUT_SECS: u64 = 8/);
  assert.match(rs, /SEGMENT_READ_TIMEOUT_SECS: u64 = 8/);
  assert.match(rs, /READ_IDLE_TIMEOUT_SECS: u64 = 20/);
  assert.match(rs, /client_for\(target\.is_live_ts\)/);
  assert.match(rs, /exo_class_timeouts_segment_8s_live_ts_keeps_20s/);
});

test('hls.js: startFragPrefetch off everywhere', () => {
  assert.match(read('src/player.js'), /startFragPrefetch: false/);
  assert.doesNotMatch(read('src/player.js'), /startFragPrefetch: true/);
  const pipPath = path.join(__dirname, '..', 'src/pip.js');
  if (fs.existsSync(pipPath)) {
    const pip = fs.readFileSync(pipPath, 'utf8');
    assert.match(pip, /startFragPrefetch: false/);
    assert.doesNotMatch(pip, /startFragPrefetch: true/);
  }
});

test('race: in-flight probes abort when a winner is picked', () => {
  const app = read('src/app.js');
  assert.match(app, /for \(const ctrl of raceCtrls\) \{ try \{ ctrl\.abort\(\); \} catch \(_\) \{\} \}/);
  // Aborted-by-winner is not a failure verdict on that server.
  assert.match(app, /winnerSettled && \(\(e && e\.name === 'AbortError'\)/);
  // A resolve finishing after the winner starts no probe at all.
  assert.match(app, /if \(winnerSettled\) return null; \/\/ playback owns the pipe now/);
  assert.match(app, /if \(winnerSettled\) return null; \/\/ no media probe beside playback/);
});

test('version 2.0.10 stamps', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2\.0\.10"/);
  assert.match(read('src-tauri/Cargo.toml'), /^version = "2\.0\.10"$/m);
  assert.match(read('src-tauri/Cargo.lock'), /name = "vertextv"\nversion = "2\.0\.10"/);
  assert.match(read('src/index.html'), /id="sideVersion">2\.0\.10</);
});
