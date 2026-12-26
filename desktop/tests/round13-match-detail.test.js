// Round 13 dedicated match page (2026-12-23, user order):
// clicking a match shows ONLY that match; Back returns to the
// Scores list with date/filter/scroll restored, then another
// match opens its own page. Esc / Alt+Left / titlebar back /
// Ctrl+W all close the page first. Live detail auto-refreshes.
// Run: node --test tests/round13-match-detail.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const html = read('src/index.html');
const css = read('src/anifam-final.css');

const slice = (from, to) => app.slice(app.indexOf(from), app.indexOf(to));

test('match page markup: list view + dedicated view with back', () => {
  assert.match(html, /id="scoreListView"/);
  assert.match(html, /id="scoreMatchView" class="score-match-view hidden"/);
  assert.match(html, /id="scoreMatchBack"[^>]*>[\s\S]*?Back to scores/);
  assert.match(html, /id="scoreMatchHead"/);
  assert.match(html, /id="scoreMatchBody" class="score-detail score-match-body"/);
  // Date strip/chips/list live inside the list view only.
  const list = html.slice(html.indexOf('id="scoreListView"'),
    html.indexOf('id="scoreMatchView"'));
  assert.match(list, /id="scoreDateStrip"/);
  assert.match(list, /id="scoreChips"/);
  assert.match(list, /id="scoreList"/);
});

test('open shows only that match; back restores list + scroll', () => {
  const open = slice('function openScoreMatch', 'function closeScoreMatch');
  assert.match(open, /scoreMatchOpen = \{ it, scroll \}/);
  assert.match(open, /paintScoreMatchHead\(it\)/);
  assert.match(open, /scoreListView\.classList\.add\('hidden'\)/);
  assert.match(open, /scoreMatchView\.classList\.remove\('hidden'\)/);
  assert.match(open, /mainScroll\.scrollTop = 0/);
  assert.match(open, /loadScoreDetail\(els\.scoreMatchBody, it\)/);

  const close = slice('function closeScoreMatch', 'function isScoreMatchOpen');
  assert.match(close, /scoreMatchView\.classList\.add\('hidden'\)/);
  assert.match(close, /scoreListView\.classList\.remove\('hidden'\)/);
  assert.match(close, /syncScoreControls\(\)/); // date/filter repaint
  assert.match(close, /mainScroll\.scrollTop = scroll/);
  // Date/filter state itself is never touched by open/close.
  assert.doesNotMatch(open + close, /scoreDateOffset\s*=|scoreFilter\s*=/);
  // Back button wired.
  assert.match(app, /scoreMatchBack\.addEventListener\('click', \(\) => closeScoreMatch\(true\)\)/);
});

test('header: score/minute/league/venue, watch join kept', () => {
  const head = slice('function paintScoreMatchHead', 'function openScoreMatch');
  assert.match(head, /score-match-score/);
  assert.match(head, /it\.cls\.label/); // LIVE · 67' / FT / kickoff
  assert.match(head, /it\.league\.name/);
  assert.match(head, /it\.m\.venue/);
  // Round 19: Scores never joins source matches (no Watch
  // button here; watching stays on Home).
  assert.doesNotMatch(head, /watchEventFor/);
  // Mock fixture carries venues so the header is provable.
  assert.match(app, /Santiago Bernabeu/);
});

test('back paths: nav back, Esc, Ctrl+W close page first', () => {
  const nav = slice('function navBackAction', 'function navForwardAction');
  assert.match(nav, /closeTransientLayer\(\)/);
  assert.match(nav, /isScoreMatchOpen\(\)\) \{ closeScoreMatch\(true\); return; \}/);
  assert.ok(nav.indexOf('isScoreMatchOpen') < nav.indexOf('goBack()'));
  assert.match(app, /scores match page: Esc returns to the list/);
  assert.match(app, /if \(isScoreMatchOpen\(\)\) \{ closeScoreMatch\(true\); return; \}/);
  // Leaving the tab closes the page; Scores tab click returns to list.
  assert.match(app, /prevTab === 'scores' && tab !== 'scores' && scoreMatchOpen/);
  assert.match(app, /tab === 'scores' && scoreMatchOpen\) closeScoreMatch\(true\)/);
  // Nav capture keeps list scroll, not detail scroll.
  assert.match(app, /entry\.tab === 'scores' && scoreMatchOpen\)\s*\n?\s*\? scoreMatchOpen\.scroll/);
});

test('live auto-refresh + ESPN honest note + stale paint guard', () => {
  const refresh = slice('function refreshScoreMatch', 'function scoreRow');
  assert.match(refresh, /paintScoreMatchHead\(scoreMatchOpen\.it\)/);
  assert.match(refresh, /cls\.kind === 'live' \|\| it\.cls\.kind === 'ht'/);
  assert.match(refresh, /loadScoreDetail\(els\.scoreMatchBody, it, true\)/);
  assert.match(app, /refreshScoreMatch\(\); \/\/ live header\/detail while page open/);
  // ESPN-only rows: honest note, no invented detail.
  assert.match(app, /Match detail is not available for this match/);
  // A late fetch for a match no longer open never paints over.
  assert.match(app, /scoreDetailKey\(scoreMatchOpen\.it\) === scoreDetailKey\(it\)/);
  // No inline expand remnants.
  assert.doesNotMatch(app, /scoreDetailOpen/);
  assert.match(css, /\.score-match-back\{/);
  assert.match(css, /\.score-match-score\{[^}]*font-size:40px/);
});
