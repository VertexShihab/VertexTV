// Option A Vertex Play with V at 78% inside tile (Option C,
// Shihab pick 2026-12-24) on every surface:
// in-app logo follows theme, app/launcher/installer/splash icon is
// the dark tile, no old logo colours/geometry left anywhere.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const pngSize = (f) => {
  const b = fs.readFileSync(path.join(__dirname, '..', f));
  assert.equal(b.toString('ascii', 1, 4), 'PNG', f);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

test('vertex-play: themed in-app SVGs, dark tile + light tile', () => {
  for (const f of ['logo-dark.svg', 'logo-tile-dark.svg', 'logo-reversed.svg']) {
    const svg = read('src/assets/' + f);
    assert.match(svg, /Vertex Play/, f);
    assert.match(svg, /fill="#14101C"/, f); // dark tile
    assert.match(svg, /points="156.2,160.8 223.2,160.8 256.0,263.8 256.0,351.2" fill="#FFFFFF"/, f);
    assert.match(svg, /points="256.0,263.8 288.8,160.8 355.8,160.8 256.0,351.2" fill="#FF3048"/, f);
    assert.match(svg, /points="291.9,217.0 291.9,270.0 335.6,243.5" fill="#FFFFFF"/, f);
  }
  for (const f of ['logo.svg', 'logo-tile-light.svg']) {
    const svg = read('src/assets/' + f);
    assert.match(svg, /Vertex Play/, f);
    assert.match(svg, /fill="#FFFFFF" stroke="#E4DCE8"/, f); // white tile
    assert.match(svg, /points="156.2,160.8 223.2,160.8 256.0,263.8 256.0,351.2" fill="#17121F"/, f);
    assert.match(svg, /points="256.0,263.8 288.8,160.8 355.8,160.8 256.0,351.2" fill="#D92B31"/, f);
  }
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'src/assets'))) {
    if (!f.endsWith('.svg')) continue;
    const svg = read('src/assets/' + f);
    assert.doesNotMatch(svg, /#1A1220|#E63B2E|V \+ Play/, f + ' old logo left');
  }
});

test('vertex-play: header/sidebar/about/boot/favicon surfaces', () => {
  const html = read('src/index.html');
  // Favicon = dark tile (app icon choice).
  assert.match(html, /rel="icon"[^>]*href="assets\/logo-dark\.svg\?v=vp2"/);
  // Header + sidebar: both themes present, CSS swaps.
  assert.equal((html.match(/brand-logo-light" src="assets\/logo\.svg\?v=vp2"/g) || []).length, 2);
  assert.equal((html.match(/brand-logo-dark" src="assets\/logo-dark\.svg\?v=vp2"/g) || []).length, 2);
  // About mark follows theme too.
  assert.match(html, /stg-about-mark brand-logo-light" src="assets\/logo-tile-light\.svg\?v=vp2"/);
  assert.match(html, /stg-about-mark brand-logo-dark" src="assets\/logo-tile-dark\.svg\?v=vp2"/);
  // Boot skeleton logo is the real logo, themed (inline + mobile.css).
  assert.match(html, /\.m-boot-logo\{[^}]*logo-dark\.svg\?v=vp2/);
  assert.match(html, /\[data-theme="light"\] \.m-boot-logo\{background-image:url\("assets\/logo\.svg\?v=vp2"\)\}/);
  const mobile = read('src/mobile.css');
  assert.match(mobile, /\.m-boot-logo \{[^}]*logo-dark\.svg\?v=vp2/);
  assert.match(mobile, /\[data-theme="light"\] \.m-boot-logo \{\s*background-image: url\("assets\/logo\.svg\?v=vp2"\)/);
  assert.doesNotMatch(html + mobile, /logo[^"']*\?v=a1/);
});

test('vertex-play: installer/taskbar PNG + ICO frames match', () => {
  assert.deepEqual(pngSize('src-tauri/icons/icon.png'), [512, 512]);
  assert.deepEqual(pngSize('src-tauri/icons/128x128@2x.png'), [256, 256]);
  assert.deepEqual(pngSize('src-tauri/icons/128x128.png'), [128, 128]);
  assert.deepEqual(pngSize('src-tauri/icons/32x32.png'), [32, 32]);
  const ico = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/icons/icon.ico'));
  assert.equal(ico.readUInt16LE(2), 1);
  const frames = {};
  for (let i = 0; i < ico.readUInt16LE(4); i++) {
    const o = 6 + i * 16;
    const size = ico.readUInt32LE(o + 8); const off = ico.readUInt32LE(o + 12);
    frames[ico.readUInt8(o) || 256] =
      crypto.createHash('md5').update(ico.subarray(off, off + size)).digest('hex');
  }
  const md5 = (f) => crypto.createHash('md5')
    .update(fs.readFileSync(path.join(__dirname, '..', f))).digest('hex');
  assert.equal(frames[32], md5('src-tauri/icons/32x32.png'));
  assert.equal(frames[128], md5('src-tauri/icons/128x128.png'));
  assert.equal(frames[256], md5('src-tauri/icons/128x128@2x.png'));
  const cfg = JSON.parse(read('src-tauri/tauri.conf.json'));
  for (const icon of ['icons/32x32.png', 'icons/128x128.png', 'icons/128x128@2x.png', 'icons/icon.png', 'icons/icon.ico']) {
    assert.ok(cfg.bundle.icon.includes(icon), icon);
  }
  // Runtime taskbar/Alt-Tab icon embeds the same dark PNG.
  assert.match(read('src-tauri/src/lib.rs'), /include_bytes!\("\.\.\/icons\/128x128@2x\.png"\)/);
});

test('vertex-play: Android launcher/adaptive/round/splash/notification', () => {
  const res = 'src-tauri/gen/android/app/src/main/res';
  for (const [dpi, legacy, fg] of [['mdpi', 48, 108], ['hdpi', 72, 162],
      ['xhdpi', 96, 216], ['xxhdpi', 144, 324], ['xxxhdpi', 192, 432]]) {
    assert.deepEqual(pngSize(`${res}/mipmap-${dpi}/ic_launcher.png`), [legacy, legacy], dpi);
    assert.deepEqual(pngSize(`${res}/mipmap-${dpi}/ic_launcher_round.png`), [legacy, legacy], dpi);
    assert.deepEqual(pngSize(`${res}/mipmap-${dpi}/ic_launcher_foreground.png`), [fg, fg], dpi);
  }
  assert.deepEqual(pngSize(`${res}/drawable-nodpi/splash_logo.png`), [512, 512]);
  const bg = read(`${res}/drawable/ic_launcher_background.xml`);
  assert.match(bg, /#14101C/);
  assert.doesNotMatch(bg, /#1A1220/);
  for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const xml = read(`${res}/mipmap-anydpi-v26/${f}`);
    assert.match(xml, /@drawable\/ic_launcher_background/, f);
    assert.match(xml, /@mipmap\/ic_launcher_foreground/, f);
    assert.match(xml, /<monochrome android:drawable="@drawable\/ic_launcher_monochrome" \/>/, f);
  }
  assert.match(read(`${res}/drawable/ic_launcher_monochrome.xml`), /evenOdd/);
  assert.match(read(`${res}/drawable/ic_stat_vertextv.xml`), /evenOdd/);
  const notify = read('src-tauri/gen/android/app/src/main/java/tv/vertex/desktop/ScoreNotify.kt');
  assert.equal((notify.match(/setSmallIcon\(R\.drawable\.ic_stat_vertextv\)/g) || []).length, 2);
  assert.doesNotMatch(notify, /ic_dialog_info/);
  const manifest = read('src-tauri/gen/android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:icon="@mipmap\/ic_launcher"/);
  assert.match(manifest, /android:roundIcon="@mipmap\/ic_launcher_round"/);
});
