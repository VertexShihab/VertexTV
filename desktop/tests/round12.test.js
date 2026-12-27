// Round 12 (user PC v0.4.30, 2026-12-23 01:06): hover preview
// popup removed entirely, exe icon cache refresh + explicit
// runtime window icon, featured bigger, design C text placement.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round12: hover preview gone, no dead code or toggle left', () => {
  for (const f of ['src/app.js', 'src/anifam-final.js', 'src/anifam-final.css', 'src/index.html']) {
    const src = read(f);
    assert.doesNotMatch(src, /attachHoverPreview|card-preview|matchHoverData|attachMatchHover|isPreviewOpen|hidePreview|previewPosition/, f);
  }
  // Hover prefetch for fast play stays (not a preview popup).
  assert.match(read('src/app.js'), /pointerenter', \(\) => prefetchEvent\(ev\)/);
});

test('round12: featured bigger, design C bottom-left (AniFam hero)', () => {
  const css = read('src/anifam-final.css');
  const r12 = css.slice(css.indexOf('Round 12'));
  assert.match(r12, /\.featured\{height:clamp\(260px,39vh,360px\);align-items:flex-end\}/);
  assert.match(r12, /\.featured-info\{padding:0 0 36px 36px\}/);
  assert.match(r12, /\.featured-info h1\{font-size:32px\}/);
  assert.match(r12, /\.hero-ctrl\{right:36px;bottom:36px\}/);
});

test('round12: icon cache refresh hook + runtime window icon, version 2.0.18', () => {
  const cfg = JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.equal(cfg.version, '2.0.18');
  assert.equal(cfg.bundle.windows.nsis.installerIcon, 'icons/icon.ico');
  assert.equal(cfg.bundle.windows.nsis.installerHooks, 'nsis/hooks.nsh');
  const hooks = read('src-tauri/nsis/hooks.nsh');
  assert.match(hooks, /NSIS_HOOK_POSTINSTALL/);
  assert.match(hooks, /SHChangeNotify\(i 0x08000000/);
  const main = read('src-tauri/src/main.rs');
  assert.match(main, /Image::from_bytes\(include_bytes!\("\.\.\/icons\/128x128@2x\.png"\)\)/);
  assert.match(main, /win\.set_icon\(icon\)/);
  assert.match(read('src-tauri/Cargo.toml'), /features = \["image-png"\]/);
  for (const f of ['src/app.js', 'src/index.html', 'src/anifam-final.js', 'src-tauri/Cargo.toml']) {
    assert.match(read(f), /2.0.18/, f);
    assert.doesNotMatch(read(f), /0\.4\.30/, f);
  }
  assert.match(read('src-tauri/Cargo.lock'), /name = "vertextv"\nversion = "2.0.18"/);
  // icon.ico frames are the dark logo A PNGs (32/128/256 match files).
  const crypto = require('node:crypto');
  const ico = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/icons/icon.ico'));
  const frames = {};
  for (let i = 0; i < ico.readUInt16LE(4); i++) {
    const o = 6 + i * 16;
    const size = ico.readUInt32LE(o + 8); const off = ico.readUInt32LE(o + 12);
    frames[ico.readUInt8(o) || 256] = crypto.createHash('md5').update(ico.subarray(off, off + size)).digest('hex');
  }
  const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(path.join(__dirname, '..', f))).digest('hex');
  assert.equal(frames[32], md5('src-tauri/icons/32x32.png'));
  assert.equal(frames[128], md5('src-tauri/icons/128x128.png'));
  assert.equal(frames[256], md5('src-tauri/icons/128x128@2x.png'));
});

test('round12: no hover background lightening on match rows / channel surfaces', () => {
  const css = read('src/anifam-final.css');
  const hover = css.slice(css.indexOf('Round 12 hover'));
  assert.match(hover, /\.event-row:hover\{background:transparent\}/);
  assert.match(hover, /\.event-row\.is-offline:hover\{background:var\(--card2\)\}/);
  assert.match(hover, /\.event-row:hover img\{transform:none;filter:none\}/);
  assert.match(hover, /\.card:hover,\.iptv-row:hover,\.iptv-cat:hover,\.iptv-ep-row:hover,\.custom-ch-row:hover\{background:var\(--card\)\}/);
  // Channel tiles / category / broadcaster boxes: border+transform
  // hover only, never a background change.
  for (const sel of ['chan-tile', 'cat-box', 'broadcaster-box']) {
    const rule = css.match(new RegExp('\\.' + sel + ':hover\\{([^}]*)\\}'));
    assert.ok(rule, sel);
    assert.doesNotMatch(rule[1], /background/, sel);
  }
  // Keyboard focus ring remains (global rule, untouched).
  assert.match(css, /:focus-visible \{ outline: 2px solid var\(--accent-soft\)/);
});
