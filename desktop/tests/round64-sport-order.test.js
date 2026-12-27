const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('PC sport chips: Football, Cricket first after All sports, rest A-Z', () => {
  const js = read('src/app.js');
  assert.match(js, /n === 'football' \|\| n === 'soccer'\) return 0;/);
  assert.match(js, /n === 'cricket'\) return 1;/);
  assert.match(js, /rank\(a\) - rank\(b\) \|\| a\.localeCompare\(b\)/);
  assert.match(js, /mk\('all', 'All sports'\)/);
});
