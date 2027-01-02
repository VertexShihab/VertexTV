// Round 67: mouse wheel over the featured card scrolls the page,
// it must not change slide (2027-01-02). Swipe/arrows/dots/auto stay.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const feat = app.slice(app.indexOf('function featuredCarousel'),
  app.indexOf('function renderEvents'));

test('featured card has no wheel handler, page scroll is untouched', () => {
  assert.doesNotMatch(feat, /addEventListener\('wheel'/);
  assert.doesNotMatch(feat, /wheelAcc|preventDefault\(\)[\s\S]{0,80}go\(index/);
});

test('featured slide still changes by swipe, arrows, dots, auto-rotate', () => {
  assert.match(feat, /dx <= -48\) go\(index \+ 1\)/);
  assert.match(feat, /prev\.addEventListener\('click', \(\) => go\(index - 1\)\)/);
  assert.match(feat, /next\.addEventListener\('click', \(\) => go\(index \+ 1\)\)/);
  assert.match(feat, /FEATURED_MS/);
});
