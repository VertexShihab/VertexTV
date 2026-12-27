const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

// v2.0.9: obfuscation removed at user order — plain normal build.
test('build.rs is tauri-only, no obfuscation', () => {
  const build = read('src-tauri/build.rs');
  assert.ok(build.includes('tauri_build::build()'));
  assert.ok(!build.includes('obf'));
  assert.ok(!fs.existsSync(path.join(root, 'src-tauri/src/obf.rs')));
});

test('crate root loads feed modules plainly', () => {
  const main = read('src-tauri/src/lib.rs');
  for (const m of ['crexify', 'livxow', 'maxliv', 'meda', 'playz', 'source']) {
    assert.ok(new RegExp('^mod ' + m + ';', 'm').test(main), m);
  }
  assert.ok(!main.includes('mod obf;'));
});

test('normal player: no background probes; prefetch is N+1 only (v2.0.9)', () => {
  const app = read('src/app.js');
  assert.ok(app.includes('stop probing other servers entirely'));
  const hls = read('src-tauri/src/hls.rs');
  assert.ok(hls.includes('PREFETCH_AHEAD: u64 = 1'));
  assert.ok(hls.includes('wait_prefetched(&state, &target.upstream).await'));
  const player = read('src/player.js');
  assert.ok(player.includes('startLevel: 0'));
});

test('version stamps are 2.0.9', () => {
  assert.ok(read('src-tauri/Cargo.toml').includes('version = "2.0.9"'));
  assert.ok(read('src-tauri/tauri.conf.json').includes('"version": "2.0.9"'));
  assert.ok(read('src-tauri/tauri.android.conf.json').includes('"versionCode": 2009'));
});
