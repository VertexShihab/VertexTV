const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round5 dark balance: wash/featured/hero/boxes muted, light untouched', () => {
  const css = read('src/anifam-final.css');
  const block = css.slice(css.indexOf('Round 5: dark balance'), css.indexOf('Round 7'));
  assert.match(block, /#bg-art \.bg-layer\.colour\{\s*opacity:\.22;/);
  assert.match(block, /filter:blur\(90px\) saturate\(\.7\) brightness\(\.55\)/);
  // Channels compensation gone: same .22 as every other dark page.
  assert.match(block, /body:has\(#view-channels:not\(\.hidden\)\) #bg-art \.bg-layer\.colour\{opacity:\.22\}/);
  assert.match(block, /\.featured-bg\{filter:saturate\(\.55\) brightness\(\.45\)\}/);
  assert.match(block, /rgb\(var\(--tint-rgb\)\) 18%,transparent/);
  assert.match(block, /\.cat-box\{\s*background:color-mix\(in srgb,hsl\(var\(--box-tint,0\) 40% 38%\) 7%,var\(--card\)\)/);
  assert.match(block, /\.wp-rec-thumb\{filter:saturate\(\.45\) brightness\(\.72\)\}/);
  assert.doesNotMatch(block, /data-theme="light"/);
});
