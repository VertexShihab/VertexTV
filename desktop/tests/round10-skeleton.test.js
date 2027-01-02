const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round10: skeleton mirrors final layout per route/source', () => {
  const js = read('src/anifam-final.js');
  // Channels boxes: same grid class + per-source box shape.
  assert.match(js, /'cat-box-grid src-' \+ source/);
  assert.match(js, /meda-genre-box/);
  assert.match(js, /source === 'playz' \? 12 : 10/);
  // Home: featured shape + section head + league groups.
  assert.match(js, /featured sk-featured sk-box/);
  assert.match(js, /home-section-head/);
  assert.match(js, /tournament-group sk-group/);
  // Highlights/scores/iptv/watch shapes.
  assert.match(js, /'grid hl-grid'/);
  assert.match(js, /score-row sk-box/);
  assert.match(js, /iptv-cat sk-box/);
  assert.match(js, /wp-rec sk-box/);
  assert.match(js, /skeletonItems/);
  assert.match(js, /skeletonHtml/);
  // No generic poster-card grid skeleton left.
  assert.doesNotMatch(js, /grid skel-grid/);
  const css = read('src/anifam-final.css');
  const r10 = css.slice(css.indexOf('Round 10'));
  assert.match(r10, /\.sk-wrap\{width:100%\}/);
  assert.match(r10, /sk-breathe 1\.5s/);
});

test('round10: loading hosts are not grids (single-column root cause)', () => {
  const html = read('src/index.html');
  assert.match(html, /id="channelLoading" aria-label/);
  assert.match(html, /id="hlLoading" aria-label/);
  assert.match(html, /id="scoreLoading" aria-label/);
  assert.doesNotMatch(html, /id="(channel|hl)Loading" class="grid/);
  // Static first paint is the featured shape, not blank rows.
  assert.match(html, /id="homeLoading"[^>]*><div class="sk-wrap"/);
  assert.match(html, /featured sk-featured sk-box/);
});

test('round10: previous content kept, skeleton first load only', () => {
  const app = read('src/app.js');
  assert.match(app, /const sourceSessionCache = \{\}/);
  assert.match(app, /snapshotSourceCache\(state\.source\)/);
  assert.match(app, /restoreSourceCache\(next\)/);
  // Lazy category paints tile skeleton, watch schedule too.
  assert.match(app, /skeletonItems\('channels-list', \{ poster \}\)/);
  assert.match(app, /skeletonHtml\('watch-schedule'\)/);
  // showSkeletons is source-aware.
  assert.match(app, /source: state\.source, sections: sourceHasSections\(\)/);
});

test('round10: exe/installer icon explicit, version 2.0.22', () => {
  const cfg = JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.equal(cfg.version, '2.0.22');
  assert.ok(cfg.bundle.icon.includes('icons/icon.ico'));
  assert.equal(cfg.bundle.windows.nsis.installerIcon, 'icons/icon.ico');
  assert.equal(cfg.bundle.windows.nsis.uninstallerIcon, 'icons/icon.ico');
  for (const f of ['src/app.js', 'src/index.html', 'src-tauri/Cargo.toml']) {
    assert.match(read(f), /2.0.22/, f);
    assert.doesNotMatch(read(f), /0\.4\.30/, f);
  }
  const ico = fs.readFileSync(path.join(__dirname, '..', 'src-tauri/icons/icon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1); // icon type
  assert.ok(ico.readUInt16LE(4) >= 7); // frames 16..256
});
