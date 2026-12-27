const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync('src/app.js', 'utf8').replace(/\r\n/g, '\n');

test('round46: version 2.0.15 in every stamp', () => {
  for (const f of ['src/index.html', 'src/app.js', 'src/anifam-final.js',
    'src-tauri/tauri.conf.json', 'src-tauri/Cargo.toml']) {
    assert.match(fs.readFileSync(f, 'utf8'), /2.0.15/, f);
  }
});

test('round46: per-source persistent cache home/channels/highlights', () => {
  assert.match(app, /vertex\.homeCache\.v2/);
  assert.match(app, /vertex\.channelsCache\.v1/);
  assert.match(app, /vertex\.highlightsCache\.v1/);
  // v1 single-slot home cache still paints (migration).
  assert.match(app, /vertex\.homeCache\.v1/);
  // Cache-first paint before network, save after load.
  const ch = app.slice(app.indexOf('async function loadChannels'));
  assert.ok(ch.indexOf('paintChannelsCache(src)') < ch.indexOf("invoke('get_channels'"));
  assert.match(ch, /saveChannelsCache\(src\)/);
  const hl = app.slice(app.indexOf('async function loadHighlights'));
  assert.ok(hl.indexOf('paintHighlightsCache(src)') < hl.indexOf("invoke('get_highlights'"));
  assert.match(hl, /saveHighlightsCache\(src\)/);
});

test('round46: cached rows never persist stream urls', () => {
  const slice = app.slice(app.indexOf('function stripStreamUrls'),
    app.indexOf('function saveHomeCache'));
  const store = {};
  const ctx = {
    localStorage: {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => { store[k] = v; },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(slice + `
    this.out = stripStreamUrls([{ id: 'a', title: 'HD', url: 'https://x/y.m3u8', link: 'l' }]);
    writeSourceCacheMap('k', 'playz', { ts: 2, v: 'new' }, 100000);
    writeSourceCacheMap('k', 'meda', { ts: 1, v: 'x'.repeat(150) }, 200);
    this.map = readSourceCacheMap('k');
  `, ctx);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.out)),
    [{ id: 'a', title: 'HD' }]);
  // Quota guard drops the oldest other source, keeps the new one.
  assert.ok(ctx.map.meda);
  assert.strictEqual(ctx.map.playz, undefined);
});

test('round46: startup parallel prefetch, visible first, no blocking', () => {
  const boot = app.slice(app.indexOf('// --- start ---'));
  assert.match(boot, /loadEvents\(false\);[\s\S]*loadScores\(false\);[\s\S]*scheduleStartupPrefetch\(\);/);
  const sched = app.slice(app.indexOf('function scheduleStartupPrefetch'),
    app.indexOf('// --- stream picker'));
  // Visible/default source channels+highlights parallel.
  assert.match(sched, /loadChannels\(false, true\)/);
  assert.match(sched, /loadHighlights\(false, true\)/);
  // Every other source home, 2 workers, after first paint.
  assert.match(sched, /Object\.keys\(SOURCE_NAMES\)\.filter/);
  assert.match(sched, /worker\(\); worker\(\);/);
  assert.match(sched, /requestIdleCallback/);
  // Prefetch uses Rust cache, never force, never touches visible state.
  const pre = app.slice(app.indexOf('async function prefetchSourceHome'),
    app.indexOf('function scheduleStartupPrefetch'));
  assert.match(pre, /get_live_events', \{ force: false, source: src \}/);
  assert.doesNotMatch(pre, /force: true/);
  assert.match(pre, /if \(src === state\.source\) return;/);
  assert.match(pre, /sourceSessionCache\[src\] =/);
  assert.match(pre, /saveHomeCache\(src, events\)/);
});

test('round46: source switch instant restore + warm other pages', () => {
  const sw = app.slice(app.indexOf('function switchSource'),
    app.indexOf('if (els.btnSource && els.sourceMenu)'));
  assert.match(sw, /restoreSourceCache\(next\)/);
  assert.match(sw, /loadChannels\(false, true\)/);
  assert.match(sw, /loadHighlights\(false, true\)/);
  // Scores still never refetched on switch (source-independent).
  assert.doesNotMatch(sw, /loadScores\(true\)/);
});

test('round46: sofascore shape unchanged (pace/cache/chain)', () => {
  // Boot scores uses the same loadScores chain: allowCache, no
  // force, no new endpoints, 180 s fresh window intact.
  assert.doesNotMatch(app, /get_sofascore_scores',\s*\{[^}]*allowCache: false/);
  assert.match(app, /scoresLoadedAt < 180000/);
  const rust = fs.readFileSync('src-tauri/src/sofascore.rs', 'utf8');
  assert.match(rust, /SCHED_TTL: Duration = Duration::from_secs\(6 \* 60 \* 60\)/);
});
