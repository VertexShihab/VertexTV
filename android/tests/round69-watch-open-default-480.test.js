const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('default resolution is 480p, settings option exists', () => {
  const app = read('src/app.js');
  const player = read('src/player.js');
  const shell = read('src/shell.js');
  const html = read('src/index.html');
  assert.match(app, /qualityPref: localStorage\.getItem\('vertex\.quality'\) \|\| '480'/);
  assert.match(player, /qualityPref: '480'/);
  assert.match(shell, /\['qualityPref', '480'\]/);
  assert.match(html, /<b>Default resolution<\/b>/);
  assert.match(html, /id="qualityPref"[^>]*aria-label="Default resolution"/);
  assert.match(html, /<option value="480">480p<\/option>/);
  assert.match(html, /<option value="auto">Auto<\/option>/);
});

test('Watch Now: race and below-fold paint wait for first paint', () => {
  const app = read('src/app.js');
  assert.match(app, /function deferAfterPaint\(fn\) \{\n  requestAnimationFrame\(\(\) => requestAnimationFrame\(fn\)\);/);
  assert.match(app, /deferAfterPaint\(\n          \(\) => resolve\(raceStreams\(options\)/);
  assert.match(app, /paintWatchServers\(true\)/);
  assert.match(app, /deferAfterPaint\(\(\) => \{\n      if \(watchSession\.play === play && watchSession\.mounted\) \{\n        paintWatchServerGrid\(\);\n        paintWatchSchedule\(\);/);
  // No duplicate full paint after P.open in the click task.
  assert.doesNotMatch(app, /if \(mountWatch\) \{ paintWatchPage\(\); syncWatchPlaceholder\(\); \}/);
});
