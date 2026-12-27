const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('settings v3: dedicated category boxes with hint + value', () => {
  const html = read('src/index.html');
  const css = read('src/mobile.css');
  for (const cat of ['playback', 'network', 'appearance', 'fonts', 'general', 'backup', 'about']) {
    const row = html.match(new RegExp('data-cat="' + cat + '"[^>]*>[\\s\\S]*?</button>'));
    assert.ok(row, cat + ' row exists');
    assert.match(row[0], /stg-nav-hint/, cat + ' has hint');
  }
  for (const id of ['navQualityValue', 'navSourceValue', 'navThemeValue', 'navFontValue', 'navAboutValue']) {
    assert.ok(html.includes('id="' + id + '"'), id + ' value slot');
  }
  assert.match(css, /html\.mobile \.stg-nav-row \{[^}]*border-radius: 16px;[^}]*background: var\(--m-card\);/s);
  assert.match(css, /html\.mobile \.stg-nav-ico \{[^}]*width: 40px; height: 40px;/s);
});

test('settings v3 values sync from real controls', () => {
  const js = read('src/shell.js');
  assert.match(js, /navQualityValue.*qualityPref/s);
  assert.match(js, /navSourceValue.*sourcePref/s);
  assert.match(js, /navThemeValue/);
  assert.match(js, /navAboutValue/);
});
