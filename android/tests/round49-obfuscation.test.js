const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');

test('build.rs obfuscates the six feed-source modules at compile time', () => {
  const build = read('src-tauri/build.rs');
  for (const m of ['crexify', 'livxow', 'maxliv', 'meda', 'playz', 'source']) {
    assert.ok(build.includes(`"${m}"`), m);
  }
  assert.ok(build.includes('obf_modules'));
  assert.ok(build.includes('sensitive_value'));
  assert.ok(build.includes('sensitive_name'));
});

test('obf runtime decodes once and caches', () => {
  const obf = read('src-tauri/src/obf.rs');
  assert.ok(obf.includes('OnceLock'));
  assert.ok(obf.includes('get_or_init'));
  assert.ok(obf.includes('struct ObfStr'));
  assert.ok(obf.includes('struct ObfBytes'));
});

test('crate root loads transformed modules from OUT_DIR', () => {
  const main = read('src-tauri/src/lib.rs');
  assert.ok(main.includes('mod obf;'));
  assert.ok(main.includes('obf_mods.rs'));
  assert.ok(!/^mod crexify;/m.test(main));
});

test('version stamps are 2.0.11', () => {
  assert.ok(read('src-tauri/Cargo.toml').includes('version = "2.0.11"'));
  assert.ok(read('src-tauri/tauri.conf.json').includes('"version": "2.0.11"'));
  assert.ok(read('src-tauri/tauri.android.conf.json').includes('"versionCode": 2011'));
});
