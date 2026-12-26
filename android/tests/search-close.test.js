// Search close (Shihab 2026-12-24): Scores/Channels search opens
// with a visible X even before typing; X / Escape / Android back
// clear the query, close keyboard+suggestions, return the list.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const html = read('src/index.html');
const mobile = read('src/mobile.js');
const mobileCss = read('src/mobile.css');

test('Scores: close X in the search box, shown on focus', () => {
  assert.match(html, /id="scoreSearchClear"[^>]*aria-label="Close search"/);
  assert.match(app, /scoreSearchClear: \$\('scoreSearchClear'\)/);
  // Shown when suggestions open / text present / input focused —
  // the screenshot case (empty query, keyboard up) included.
  assert.match(app, /function syncScoreSearchClear\(\) \{[\s\S]{0,300}scoreSuggestOpen \|\| !!els\.scoreSearchInput\.value[\s\S]{0,120}document\.activeElement === els\.scoreSearchInput/);
  assert.match(mobileCss, /html\.mobile \.score-search-clear \{[^}]*width: 44px; height: 44px;/s);
});

test('Scores: X/Escape/back clear, blur, return to list', () => {
  assert.match(app, /function closeScoreSearch\(\) \{[\s\S]{0,500}closeScoreSuggest\(\);[\s\S]{0,200}input\.value = '';[\s\S]{0,400}closeScoreSub\(\)[\s\S]{0,200}input\.blur\(\)/);
  assert.match(app, /scoreSearchClear\.addEventListener\('click', closeScoreSearch\)/);
  assert.match(app, /e\.key === 'Escape'[\s\S]{0,120}closeScoreSearch\(\)/);
  assert.match(app, /window\.__vertexCloseOpenSearch = function \(\) \{\s*if \(closeScoreSearch\(\)\) return true;/);
});

test('Channels/page search: X on focus, closes instead of refocus', () => {
  assert.match(html, /id="channelSearchClear"[^>]*aria-label="Close search"/);
  assert.match(app, /!input\.value && document\.activeElement !== input/);
  assert.match(app, /const closeSearch = \(\) => \{[\s\S]{0,250}input\.value = '';[\s\S]{0,120}onChange\(''\);[\s\S]{0,120}input\.blur\(\)/);
  assert.ok(!/clearBtn\.addEventListener\('click', \(\) => \{[\s\S]{0,200}input\.focus\(\)/.test(app),
    'clear no longer refocuses / keeps keyboard up');
  assert.match(app, /pageSearchClosers\.some\(\(close\) => close\(\)\)/);
});

test('Android back closes open search before tab navigation', () => {
  const back = mobile.slice(mobile.indexOf('function handleBack()'));
  const searchAt = back.indexOf('__vertexCloseOpenSearch');
  const subAt = back.indexOf("visible($('scoreSubView'))");
  const homeAt = back.indexOf("currentTab() !== 'home'");
  assert.ok(searchAt > 0 && searchAt < subAt && searchAt < homeAt);
});
