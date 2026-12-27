const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
test('mobile HLS Auto capped portrait 720 fullscreen 1080, manual lifts', () => {
  const js = read('src/player.js');
  assert.match(js, /P\._miniCapLevel\(P\._fsOn \? 1080 : 720\)/);
  assert.match(js, /qualityPick != null \|\| P\.qualityPref !== 'auto'/);
  assert.match(js, /else P\._applyMobileQualityCap\(\);/);
});
test('spinner animates only when on; portrait seek paints gated', () => {
  assert.match(read('src/styles.css'), /\.player-spinner\.on \{ opacity: 1; animation: spin/);
  assert.match(read('src/player-mobile.css'), /\.player-spinner\.on \{ animation: pm-spin/);
  const js = read('src/player.js');
  assert.match(js, /!\(P\._isMobile\(\) && !P\._fsOn\)/);
});
test('90s refresh skips list churn while playing', () => {
  const js = read('src/app.js');
  assert.match(js, /state\.loaded\.channels && !playing/);
  assert.match(js, /state\.loaded\.highlights && !playing/);
});
