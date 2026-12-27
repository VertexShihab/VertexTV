// v2.0.10: update from unified VertexTV repo, setup + APK.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
test('rust update points at VertexTV repo, picks per-platform asset', () => {
  const rs = read('src-tauri/src/update.rs');
  assert.match(rs, /repos\/VertexShihab\/VertexTV\/releases\/latest/);
  assert.doesNotMatch(rs, /VertexTV-Desktop\/releases/);
  assert.match(rs, /VertexTV-Android-v\{version\}\.apk/);
  assert.match(rs, /VertexTV_\{version\}_x64-setup\.exe/);
  assert.match(rs, /pick_update_asset\(json, &latest, cfg!\(target_os = "android"\)\)/);
  assert.doesNotMatch(rs, /available: false,\n\s+url: Some\(RELEASES_PAGE_URL/);
});
test('updater dialog downloads on windows and android', () => {
  const js = read('src/updater.js');
  assert.match(js, /info\.os === 'windows' \|\| info\.os === 'android'/);
  assert.match(js, /installApk\(apkPath\)/);
  assert.match(js, /Allow VertexTV to install apps/);
});
test('version 2.0.15', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2.0.15"/);
});
test('android native installer bridge + permission', () => {
  const kt = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/MainActivity.kt');
  assert.match(kt, /fun installApk/);
  assert.match(kt, /canRequestPackageInstalls/);
  assert.match(kt, /application\/vnd\.android\.package-archive/);
  assert.match(read('src-tauri/gen/android/app/src/main/AndroidManifest.xml'), /REQUEST_INSTALL_PACKAGES/);
  assert.match(read('src-tauri/gen/android/app/src/main/res/xml/file_paths.xml'), /files-path name="updates"/);
  assert.match(read('src-tauri/tauri.android.conf.json'), /"versionCode": 2015/);
});
