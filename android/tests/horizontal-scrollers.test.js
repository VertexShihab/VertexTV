// Horizontal scroller sweep (Shihab 2026-12-23 ~23:56 Dhaka):
// team tab bar Details/Matches/Standings/Squad reset to 0
// like Trending did. Root cause: shell.js drag-lock reset
// scrollLeft=0 for any scroller outside its H_SHELVES
// whitelist. Fix: whitelist completed + any element styled
// overflow-x auto/scroll keeps its scroll.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const shell = fs.readFileSync('src/shell.js', 'utf8');
const mobile = fs.readFileSync('src/mobile.css', 'utf8');

test('whitelist covers every overflow-x shelf in the CSS', () => {
  for (const sel of [
    '.chips', '.score-date-strip', '.score-chips', '.filter-row',
    '.score-trending-row', '.score-comp-filter',
    '.score-search-filters', '.score-tabbar', '.row-items',
    '.shelf', '.score-table-wrap', '.wp-chips', '.m-mv-strip',
    '.mv-chips',
  ]) {
    assert.ok(shell.includes(sel), `H_SHELVES missing ${sel}`);
  }
});

test('drag-lock respects any real horizontal scroller', () => {
  assert.match(shell, /getComputedStyle\(el\)\.overflowX/);
  assert.match(shell, /ox === 'auto' \|\| ox === 'scroll'/);
});

test('team tab bar swipes natively on mobile', () => {
  assert.match(mobile, /html\.mobile \.score-tabbar \{\n  top: 56px; margin-bottom: 12px;[\s\S]{0,300}touch-action: pan-x pan-y;/);
  assert.match(mobile, /html\.mobile \.score-tabbar \{[\s\S]{0,400}overscroll-behavior-x: contain;/);
});
