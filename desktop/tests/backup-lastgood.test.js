// VertexTV — never-delete last-good + backup export/import guards.
// Run: node --test tests/backup-lastgood.test.js
// Behavioural merge/export/import coverage lives in the Rust unit
// tests (last_good.rs / iptv.rs / feeds.rs); latency last-known
// behaviour is in health.test.js. These are source-level guards
// for the wiring: Settings backup card, warning, commands, and
// the merge entry points each refresh path must go through.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const html = read('src/index.html');
const css = read('src/styles.css');
const lastGood = read('src-tauri/src/last_good.rs');
const feeds = read('src-tauri/src/feeds.rs');
const iptv = read('src-tauri/src/iptv.rs');
const main = read('src-tauri/src/main.rs');

test('Settings Backup card: centred column, warning, SVG, no emoji', () => {
  assert.match(html, /id="backupCard"/);
  assert.match(html, /<h2>Backup<\/h2>/);
  assert.match(html, /contains private stream links\. Keep the file private/);
  assert.match(html, /Importing never removes what is already loaded/);
  assert.match(html, /id="backupExport"/);
  assert.match(html, /id="backupImport"/);
  assert.match(html, /id="backupFile" type="file" accept="\.json,application\/json" hidden/);
  const card = html.slice(html.indexOf('id="backupCard"'), html.indexOf('<h2>About</h2>'));
  assert.match(card, /<svg /, 'SVG icons, not emoji');
  assert.doesNotMatch(card, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'zero emoji in backup card');
  // Centred settings column + theme-var warning (light readable).
  assert.match(css, /\.settings-wrap \{[^}]*margin-inline: auto/);
  assert.match(css, /\.backup-warn \{[^}]*background: var\(--accent-dim\)[^}]*color: var\(--text\)/);
});

test('backup UI wiring: export downloads, import merges + reloads', () => {
  assert.match(app, /invoke\('export_loaded_data', \{\}\)/);
  assert.match(app, /invoke\('import_loaded_data', \{ content: text \}\)/);
  assert.match(app, /a\.download = backupFileName\(\)/);
  assert.match(app, /vertextv-backup-/);
  assert.match(app, /Backup exported — keep the file private\./);
  assert.match(app, /parsed\.format !== 'vertextv-loaded-data'/);
  assert.match(app, /Nothing was removed\./);
  assert.match(app, /loadEvents\(true, true\)/);
  assert.match(app, /loadChannels\(true, true\)/);
  assert.match(app, /loadIptvPlaylists\(\)/);
  // Mock bundle carries the real format, no real stream links.
  assert.match(app, /format: 'vertextv-loaded-data', version: 1/);
});

test('Rust commands registered; bundle is merge-only + secret-warned', () => {
  assert.match(main, /last_good::export_loaded_data/);
  assert.match(main, /last_good::import_loaded_data/);
  assert.match(lastGood, /SECRET WARNING: a bundle contains Xtream passwords, stream URLs/);
  assert.match(lastGood, /Import is merge-only|merge-only \(union everywhere\)/);
  assert.match(lastGood, /fn validate_bundle/);
  assert.match(lastGood, /"iptv_playlists"/);
  assert.match(lastGood, /"catalogs"/);
  assert.match(lastGood, /"stream_links"/);
});

test('never-delete merge wired into IPTV + stream-link last-good', () => {
  // MovieBox removed: no module, no aggregate store/merge left.
  assert.ok(!fs.existsSync(path.join(root, 'src-tauri/src/moviebox.rs')));
  assert.doesNotMatch(lastGood, /moviebox|merge_moviebox/i);
  // Removed sources stay removed: no merged-feed loaders.
  assert.doesNotMatch(feeds, /load_merged|apply_vertex|load_vertex/);
  // IPTV catalog union in the one cache entry point + persist.
  assert.match(iptv, /merge_catalog_keep_last_good\(old, catalog\)/);
  assert.match(iptv, /fn union_catalog_list/);
  assert.match(iptv, /#lastgood/);
  // Stream-link never-delete: saved variants + merge on import.
  assert.match(lastGood, /fn load_stream_variants/);
  assert.match(lastGood, /fn import_stream_links_merge/);
  assert.match(lastGood, /#lastgood/);
});

test('.bak recovery on every store', () => {
  assert.match(lastGood, /fn backup_name/);
  assert.match(lastGood, /backup_name\(name\)/);
  assert.match(iptv, /vertex_iptv\.json\.bak/);
});

test('latency last-known persists; no Unknown chip', () => {
  assert.match(app, /vertex\.latencyLastKnown\.v1/);
  assert.match(app, /function loadLatLastKnown/);
  assert.match(app, /function persistLatLastKnown/);
  assert.match(app, /function paintLatLastKnown/);
  assert.doesNotMatch(app, /text: 'Unknown'/);
  assert.doesNotMatch(app, /paintLatUnknown/);
});
