'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');

test('round13: counts once under greeting, source name in same line', () => {
  const greet = app.slice(app.indexOf('function updateHomeGreeting'),
    app.indexOf('function eventKebabItems'));
  assert.match(greet, /live \+ ' live · '/);
  assert.match(greet, /\+ ' · ' \+ sourceName\(\)/);
  // The duplicate counts painting on homeStatus is gone.
  assert.doesNotMatch(app, /homeStatus\.textContent = \(!sourceHasSections/);
  assert.doesNotMatch(app, /upcoming · \$\{state\.events\.ended\.length\} ended`\) \+/);
});

test('round13: homeStatus is loading/error only, hidden on success', () => {
  assert.match(app, /els\.homeStatus\.classList\.add\('hidden'\);\n    updateHomeGreeting\(\);/);
  assert.match(app, /els\.homeStatus\.classList\.remove\('hidden'\);\n    els\.homeStatus\.textContent = `Loading/);
  assert.match(app, /els\.homeStatus\.classList\.remove\('hidden'\);\n    els\.homeStatus\.textContent = `Could not load/);
});

test('round13: version 2.0.3 in every stamp', () => {
  assert.match(read('src-tauri/tauri.conf.json'), /"version": "2\.0\.3"/);
  assert.match(read('src-tauri/Cargo.toml'), /^version = "2\.0\.3"$/m);
  assert.match(read('src-tauri/Cargo.lock'), /name = "vertextv"\nversion = "2\.0\.3"/);
  assert.match(read('src/index.html'), /id="sideVersion">2\.0\.3</);
  assert.match(read('src/index.html'), /id="aboutVersion">2\.0\.3</);
  assert.doesNotMatch(app, /0\.4\.31/);
});
