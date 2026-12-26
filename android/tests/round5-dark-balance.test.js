const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('fixed colours: no backdrop wash, category boxes on card token', () => {
  const css = read('src/anifam-final.css');
  assert.doesNotMatch(css, /#bg-art|--tint|box-tint|blur\(90px\)/);
  assert.match(css, /\.cat-box\{[^}]*background:var\(--card\)/);
  assert.match(css, /\.src-meda \.cat-box\{[^}]*background:var\(--card\);color:var\(--text\)\}/);
});
