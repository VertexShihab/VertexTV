// Round 50: Watch Now must not sit inside .featured-in. That
// wrapper animates transform (heroin), which makes it the
// containing block for the absolutely-positioned .btns, so
// bottom:36px measured from the text block and the button
// overlapped the chips/title until the animation ended.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round50: featured btns sibling of animated featured-in', () => {
  const app = read('src/app.js');
  assert.match(app, /esc\(meta\) \+ '<\/p><\/div>'\s*\n\s*\+ '<div class="btns">'/);
  assert.doesNotMatch(app, /esc\(meta\) \+ '<\/p>'\s*\n\s*\+ '<div class="btns">'/);
  const css = read('src/anifam-final.css');
  assert.match(css, /\.featured \.btns\{position:absolute;left:36px;bottom:36px\}/);
});
