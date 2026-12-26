const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round6: player error overlay carries no page .error red frame', () => {
  const html = read('src/index.html');
  // Generic .error banner (red border/margin) must not apply in-player.
  assert.match(html, /id="playerError" class="player-overlay hidden"/);
  assert.doesNotMatch(html, /id="playerError" class="[^"]*\berror\b/);
  const css = read('src/styles.css');
  const overlay = css.slice(css.indexOf('.player-overlay {'));
  assert.match(overlay.slice(0, 600), /border: 0; margin: 0; border-radius: 0; outline: none; box-shadow: none;/);
  // Watch slot keeps only AniFam's neutral hairline.
  const watch = read('src/watch.css');
  assert.match(watch, /#player-root\.watch-page \{[^}]*border: 1px solid rgb\(255 255 255 \/ 0\.14\);/s);
});
