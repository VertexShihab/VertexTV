// Pitch GK label overlap (2026-12-25, user screenshots):
// team name + formation on one line ran into the centre
// goalkeeper photo/name at both ends of the pitch. The
// corner label stacks name over formation and its width is
// capped short of the GK column.
// Run: node --test tests/pitch-gk-label.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const css = read('src/anifam-final.css');
const app = read('src/app.js');

test('pitch team label stacks and stays clear of the GK column', () => {
  assert.match(css, /\.pitch-team\{flex-direction:column;align-items:flex-start;gap:1px;max-width:calc\(50% - 64px\)\}/);
  assert.match(css, /\.pitch-team b\{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/);
  // GK still centred on the goal line at both ends.
  assert.match(app, /const top0 = half === 'away' \? 6 : 56/);
  assert.match(app, /const span = 38/);
});
