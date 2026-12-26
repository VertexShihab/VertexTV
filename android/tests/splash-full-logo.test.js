// Splash (Shihab 2026-12-24): app open shows the FULL logo (dark
// tile + split V), smaller, never cropped by the circular mask.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const res = 'src-tauri/gen/android/app/src/main/res';

test('splash: full logo small in 512 canvas, centred', () => {
  const b = fs.readFileSync(path.join(__dirname, '..', res, 'drawable-nodpi/splash_logo.png'));
  assert.equal(b.toString('ascii', 1, 4), 'PNG');
  assert.equal(b.readUInt32BE(16), 512);
  assert.equal(b.readUInt32BE(20), 512);
  const icon = read(`${res}/drawable/splash_icon.xml`);
  assert.match(icon, /FULL logo/);
  assert.match(icon, /android:gravity="center"/);
  const bg = read(`${res}/drawable/splash_background.xml`);
  assert.match(bg, /android:width="112dp"/);
  assert.match(bg, /android:height="112dp"/);
  for (const f of ['values/themes.xml', 'values-v31/themes.xml',
      'values-night/themes.xml', 'values-night-v31/themes.xml']) {
    assert.match(read(`${res}/${f}`), /windowSplashScreenAnimatedIcon">@drawable\/splash_icon/, f);
  }
});
