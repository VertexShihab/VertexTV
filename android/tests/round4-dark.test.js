const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('round4 dark: fixed hero surface, no tint wash', () => {
  const css = read('src/anifam-final.css');
  assert.match(css, /Dark hero\/featured: fixed surfaces, no tint wash/);
  assert.match(css, /\[data-theme="dark"\] \.hero-card\{\s*background:var\(--card\);/);
  assert.doesNotMatch(css, /--tint|#bg-art|data-tinted/);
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
  assert.match(app, /logo: d\.logo \|\| ''/);
  assert.doesNotMatch(app, /mkBox\('Favourites'/);
  assert.match(app, /name: 'Sports', logo: 'data:image\/svg\+xml,/);
});
