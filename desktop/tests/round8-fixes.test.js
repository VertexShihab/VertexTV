const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round8: featured dark visible, content never opacity-animated', () => {
  const css = read('src/anifam-final.css');
  const r8 = css.slice(css.indexOf('Round 8'));
  assert.match(r8, /@keyframes heroin\{from\{transform:translateY\(7px\)\}\}/);
  assert.doesNotMatch(r8, /heroin\{from\{opacity/);
  assert.match(r8, /\[data-theme="dark"\] \.featured-bg\{filter:saturate\(\.8\) brightness\(\.85\)\}/);
  assert.match(r8, /rgba\(12,10,14,\.90\) 0%,rgba\(12,10,14,\.58\) 48%,rgba\(12,10,14,\.22\) 100%/);
});

test('round8: one search only, titlebar AniFam expanding', () => {
  const js = read('src/app.js');
  assert.doesNotMatch(js, /makePageSearch\('homeSearch'/);
  assert.match(js, /els\.homeSearch = null;/);
  const html = read('src/index.html');
  assert.match(html, /id="searchToggle"/);
  assert.doesNotMatch(html, /id="homeSearch"/);
});

test('round8: collapse row AniFam side-settings style', () => {
  const html = read('src/index.html');
  const btn = html.slice(html.indexOf('id="btnCollapse"'), html.indexOf('id="btnCollapse"') + 500);
  assert.match(btn, /m14\.5 5\.5-7 6\.5 7 6\.5/); // chevron-left, AniFam icon
  assert.doesNotMatch(btn, /<rect/);
  const css = read('src/anifam-final.css');
  const r8 = css.slice(css.indexOf('Round 8'));
  assert.match(r8, /#btnCollapse\{font-weight:600\}/);
  assert.match(r8, /body\.sidebar-collapsed #btnCollapse \.nav-ico svg\{transform:rotate\(180deg\)\}/);
});

test('round8: logo A applied everywhere', () => {
  for (const f of ['logo.svg', 'logo-dark.svg', 'logo-tile-light.svg', 'logo-tile-dark.svg', 'logo-reversed.svg']) {
    const svg = read('src/assets/' + f);
    assert.match(svg, /Vertex Play/, f);
    assert.match(svg, /#(?:FF3048|D92B31)/, f); // exact Android logo colours
    assert.match(svg, /V at 78%/, f); // Option C exact Android copy
    assert.match(svg, /points="156\.2,160\.8 223\.2,160\.8 256\.0,263\.8 256\.0,351\.2"/, f);
    assert.doesNotMatch(svg, /corner flag/, f);
  }
  const html = read('src/index.html');
  assert.match(html, /rel="icon" type="image\/svg\+xml" href="assets\/logo-dark\.svg\?v=vp2"/);
  assert.match(html, /stg-about-mark brand-logo-light" src="assets\/logo-tile-light\.svg\?v=vp2"/);
  assert.match(html, /stg-about-mark brand-logo-dark" src="assets\/logo-tile-dark\.svg\?v=vp2"/);
  for (const [f, size] of [['icon.png', 512], ['128x128@2x.png', 256], ['128x128.png', 128], ['32x32.png', 32]]) {
    const buf = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/icons', f));
    assert.equal(buf.readUInt32BE(16), size, f + ' width');
    assert.equal(buf.readUInt32BE(20), size, f + ' height');
  }
  const ico = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/icons/icon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1); // ICO type
  assert.ok(ico.readUInt16LE(4) >= 6, 'ico carries multiple sizes');
});
