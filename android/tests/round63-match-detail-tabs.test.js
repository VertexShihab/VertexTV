const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8')
  .replace(/\r\n/g, '\n');

test('match detail is Details/Lineup/Events/Statistics tabs', () => {
  const js = read('src/app.js');
  const paint = js.slice(js.indexOf('function paintScoreDetail'),
    js.indexOf('function loadScoreDetail'));
  const keys = [...paint.matchAll(/\{ key: '(\w+)', label: '(\w+)'/g)]
    .map((m) => m[1] + ':' + m[2]);
  assert.deepStrictEqual(keys, [
    'details:Details', 'lineup:Lineup',
    'events:Events', 'statistics:Statistics',
  ]);
  // Details carries goals + head to head; each other tab its
  // own section, honest empty note when data is missing.
  assert.match(paint, /html: \(goalsHtml \+ h2hHtml\)/);
  assert.match(paint, /lineupsHtml \|\| emptyNote\('Lineups not available yet\.'\)/);
  assert.match(paint, /eventsHtml \|\| emptyNote\('No events yet\.'\)/);
  assert.match(paint, /statsHtml \|\| emptyNote\('Statistics not available yet\.'\)/);
  // No section is appended straight to the page any more.
  assert.doesNotMatch(paint, /html \+= scoreLineupsHtml/);
  assert.doesNotMatch(paint, /html \+= scoreH2hHtml/);
});

test('selected match tab survives live repaint', () => {
  const js = read('src/app.js');
  const paint = js.slice(js.indexOf('function paintScoreDetail'),
    js.indexOf('function loadScoreDetail'));
  assert.match(paint, /panel\.querySelector\('\[data-score-tab\]\.on'\)/);
  assert.match(paint, /\], keepTab\);/);
  // scoreTabsHtml honours the active key, defaults to first
  // (team/player pages unchanged).
  const tabs = js.slice(js.indexOf('function scoreTabsHtml'),
    js.indexOf('function bindScoreTabs'));
  assert.match(tabs, /function scoreTabsHtml\(tabs, activeKey\)/);
  assert.match(tabs, /Math\.max\(0, list\.findIndex\(\(t\) => t\.key === activeKey\)\)/);
  assert.match(tabs, /i === active \? ' on' : ''/);
  assert.match(tabs, /i === active \? '' : ' hidden'/);
});

test('tab switch binds through existing score tab binder', () => {
  const js = read('src/app.js');
  const paint = js.slice(js.indexOf('function paintScoreDetail'),
    js.indexOf('function loadScoreDetail'));
  // bindScoreSubLinks -> bindScoreTabs, instant panel swap.
  assert.match(paint, /bindScoreSubLinks\(panel\)/);
  const bind = js.slice(js.indexOf('function bindScoreSubLinks'),
    js.indexOf('function bindScoreSubLinks') + 900);
  assert.match(bind, /bindScoreTabs\(root\)/);
});
