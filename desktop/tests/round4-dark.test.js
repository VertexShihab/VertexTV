const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round4 dark: featured/hero/thumb dimmed, channels benchmark untouched', () => {
  const css = read('src/anifam-final.css');
  const block = css.slice(css.indexOf('Round 4: dark tint level'), css.indexOf('Round 5: dark balance'));
  assert.match(block, /\[data-theme="dark"\] \.featured-bg\{filter:saturate\(\.8\) brightness\(\.62\)\}/);
  assert.match(block, /color-mix\(in srgb,rgb\(var\(--tint-rgb\)\) 35%,transparent\)/);
  assert.match(block, /\[data-theme="dark"\] \.wp-rec-thumb\{filter:saturate\(\.62\) brightness\(\.82\)\}/);
  // Approved Channels look + light theme must not be restyled here.
  assert.doesNotMatch(block, /\.cat-box|#sidebar|\.chip|data-theme="light"/);
});

test('round4 seekbar: AniFam exact padding and 44px labels', () => {
  const css = read('src/styles.css');
  assert.match(css, /\.player-bottom \{\n  position: absolute; left: 0; right: 0; bottom: 0; padding: 12px 20px;/);
  assert.match(css, /\.ptime \{[^}]*width: 44px; flex: 0 0 44px;/);
  const player = read('src/player.js');
  assert.match(player, /setText\(els\.time, '-' \+ fmtClock\(drift\)\);/);
  assert.doesNotMatch(player, /fmtClock\(drift\) \+ ' behind live'/);
});

test('round4 category icons: source logo (round9: no favourites box, placeholder fallback)', () => {
  const app = read('src/app.js');
  assert.match(app, /logo: d\.logo \|\| firstLogo\.get\(d\.name\)/);
  assert.doesNotMatch(app, /mkBox\('Favourites'/);
  assert.match(app, /name: 'Sports', logo: 'data:image\/svg\+xml,/);
});
