const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('sport chips: Football, Cricket first after All sports, rest A-Z', () => {
  const js = read('src/app.js');
  const rank = (s) => {
    const n = String(s).toLowerCase();
    if (n === 'football' || n === 'soccer') return 0;
    if (n === 'cricket') return 1;
    return 2;
  };
  const sports = ['American football', 'Basketball', 'Cricket', 'Football', 'Rugby', 'Tennis'];
  const sorted = [...sports].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  assert.deepStrictEqual(sorted,
    ['Football', 'Cricket', 'American football', 'Basketball', 'Rugby', 'Tennis']);
  /* The shipped comparator is the one modelled above. */
  assert.match(js, /n === 'football' \|\| n === 'soccer'\) return 0;/);
  assert.match(js, /n === 'cricket'\) return 1;/);
  assert.match(js, /rank\(a\) - rank\(b\) \|\| a\.localeCompare\(b\)/);
  assert.match(js, /mk\('all', 'All sports'\)/);
});

test('settings page paints instant opaque on mobile, no homepage flash', () => {
  const css = read('src/mobile.css');
  const sheet = css.match(/html\.mobile\[data-theme\] #view-settings\.stg-sheet \{[^}]+\}/);
  assert.ok(sheet, 'mobile settings sheet rule exists');
  assert.match(sheet[0], /opacity: 1; transform: none; transition: none;/);
  assert.match(sheet[0], /background: var\(--bg\);/);
});

test('More category opens settings before closing More', () => {
  const js = read('src/mobile.js');
  const handler = js.slice(js.indexOf("querySelectorAll('[data-m-cat]')"));
  const open = handler.indexOf('openSettings()');
  const go = handler.indexOf('goSettingsCat(row.dataset.mCat)');
  const close = handler.indexOf('closeMore();');
  assert.ok(open >= 0 && go > open && close > go,
    'openSettings + goSettingsCat run before closeMore');
});
