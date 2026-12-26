// Competition dropdown box + small scrolling popup
// (Shihab 2026-12-23 ~23:47 Dhaka): All competitions is a
// box; tap opens a popup like Sofascore's but smaller and
// cleaner, scrolling inside so every competition shows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const app = fs.readFileSync('src/app.js', 'utf8');
const css = fs.readFileSync('src/anifam-final.css', 'utf8');
const mobileCss = fs.readFileSync('src/mobile.css', 'utf8');
const mobileJs = fs.readFileSync('src/mobile.js', 'utf8');

test('chips row replaced by dropdown box', () => {
  assert.doesNotMatch(app, /score-comp-chip/);
  assert.match(app, /class="score-comp-select"/);
  assert.match(app, /aria-haspopup="dialog"/);
  assert.match(app, /All competitions/);
});
test('popup lists all competitions with icons + check', () => {
  assert.match(app, /class="score-comp-popup" role="dialog"/);
  assert.match(app, /compRow\('all'/);
  assert.match(app, /comps\.map\(\(c\) => compRow\(c\.key, leagueIconHtml\(c\.league\)/);
  assert.match(app, /score-comp-check/);
});
test('popup is small and scrolls inside', () => {
  const block = css.slice(css.indexOf('.score-comp-popup{'));
  assert.match(block, /width:min\(292px,calc\(100vw - 24px\)\)/);
  assert.match(block, /max-height:min\(46dvh,380px\)/);
  assert.match(block, /overflow-y:auto/);
  assert.match(block, /overscroll-behavior:contain/);
});
test('popup floats over page, anchored under box', () => {
  assert.match(css, /\.score-comp-backdrop\{position:fixed;inset:0;z-index:165;background:rgba\(0,0,0,\.45\)\}/);
  assert.match(app, /compBtn\.getBoundingClientRect\(\)/);
  assert.match(app, /popup\.style\.left/);
  assert.match(app, /e\.target === compBackdrop/);
});
test('selecting filters and box shows selection', () => {
  assert.match(app, /reg\.comp = b\.dataset\.matchComp/);
  assert.match(app, /sel \? sel\.league\.name : 'All competitions'/);
  assert.match(app, /sel \? leagueIconHtml\(sel\.league\) : ''/);
});
test('back closes popup first; chapna corners kept', () => {
  assert.match(mobileJs, /\.score-comp-backdrop:not\(\[hidden\]\)/);
  assert.match(mobileCss, /html\.mobile \.score-comp-select,/);
});
