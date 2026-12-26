const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');

test('round7: featured smaller, sections tight under it', () => {
  const css = read('src/anifam-final.css');
  const r7 = css.slice(css.indexOf('Round 7'));
  assert.match(r7, /\.featured\{height:clamp\(220px,32vh,300px\);margin:12px 0 0\}/);
  assert.match(r7, /\.featured \+ \.home-section-head\{margin-top:-8px\}/);
  assert.match(r7, /\.featured-info h1\{font-size:30px/);
});

test('round7: titlebar AniFam search (greeting duplicate removed round8)', () => {
  const js = read('src/app.js');
  assert.doesNotMatch(js, /makePageSearch\('homeSearch'/);
  const shell = read('src/anifam-shell.css');
  // AniFam #searchform values: 34px icon, 300px pill, 240ms width.
  assert.match(shell, /#searchform \{[^}]*width: 34px; height: 34px;/s);
  assert.match(shell, /#searchform\.open \{\s*width: 300px; max-width: 34vw; height: 42px;\s*border-radius: 21px;/);
  assert.match(shell, /transition: width 240ms var\(--ease\)/);
  const css = read('src/anifam-final.css');
  assert.match(css, /\[data-theme="light"\] #searchform\.open\{background:rgba\(0,0,0,\.09\);border-color:transparent\}/);
  const html = read('src/index.html');
  assert.match(html, /class="home-greet-text"/);
  assert.match(html, /id="searchToggle" class="icon-btn search-toggle"/);
});

test('round7: light titlebar/app one surface, no seam', () => {
  const css = read('src/anifam-final.css');
  const r7 = css.slice(css.indexOf('Light seam fix'));
  assert.match(r7, /\[data-theme="light"\]\[data-tinted="1"\] \.app-main\{background:transparent\}/);
  assert.match(r7, /#bg-art::after\{[^}]*radial-gradient\(120% 90% at 50% 22%,/s);
});
