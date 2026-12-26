// Trending now phone regression (Shihab video 2026-12-23,
// v1.1.13): touch swipe never scrolled, card huge, text cut.
// Root cause: shell.js drag-lock reset scrollLeft=0 for any
// scroller outside its H_SHELVES whitelist; trending row
// was not whitelisted.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const mobile = fs.readFileSync('src/mobile.css', 'utf8');
const app = fs.readFileSync('src/app.js', 'utf8');

test('drag-lock whitelist includes trending row', () => {
  const shell = fs.readFileSync('src/shell.js', 'utf8');
  assert.match(shell, /H_SHELVES = [\s\S]{0,200}\.score-trending-row/);
});
test('trending card smaller, next peeks, one-card snap', () => {
  assert.match(mobile, /flex: 0 0 min\(66%, 230px\)/);
  assert.match(mobile, /\.score-trending-row \{\n  touch-action: pan-x pan-y;\n  scroll-snap-type: x mandatory/);
  assert.match(mobile, /scroll-snap-stop: always/);
  assert.doesNotMatch(mobile, /flex-basis: 72%/);
  assert.doesNotMatch(mobile, /min\(78%, 280px\)/);
});
test('league name ellipsizes instead of clipping', () => {
  assert.match(app, /score-trending-league-name/);
  assert.match(mobile, /\.score-trending-league-name \{\n  min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;/);
});
