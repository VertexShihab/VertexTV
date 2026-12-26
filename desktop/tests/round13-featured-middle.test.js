// Round 13 featured middle (user 2026-12-23 01:45): Watch Now
// stays bottom-left at 36px, chips/title/meta centred vertically.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round13: featured text middle, Watch Now pinned bottom-left', () => {
  const css = read('src/anifam-final.css');
  const r13 = css.slice(css.indexOf('Round 13 featured middle'));
  assert.match(r13, /\.featured-info\{height:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;padding:0 0 0 36px\}/);
  assert.match(r13, /\.featured \.btns\{position:absolute;left:36px;bottom:36px\}/);
  assert.match(r13, /@media\(max-width:900px\)\{\.featured-info\{padding:0 0 0 20px\}\.featured \.btns\{left:20px;bottom:24px\}\}/);
  // Button markup unchanged: live Watch Now, upcoming countdown pill.
  const app = read('src/app.js');
  assert.match(app, /data-feat-watch>Watch Now/);
  assert.match(app, /featuredCountdown\(ev\)/);
});
