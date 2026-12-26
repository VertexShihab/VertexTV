// VertexTV round26 optimization: cache-first Sofascore paint,
// chunked Scores/team-match rendering, append-only Load more,
// content-visibility, pageEnter scan cap. Design unchanged.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const vaf = fs.readFileSync(path.join(__dirname, '..', 'src', 'anifam-final.js'), 'utf8').replace(/\r\n/g, '\n');

test('cache-first paint before fresh chain, no extra Sofascore request', () => {
  const cacheAt = app.indexOf('Cache-first paint (round26');
  const chainAt = app.indexOf('for (const [cmd, args, label] of chain)');
  assert.ok(cacheAt > 0 && cacheAt < chainAt);
  assert.match(app, /'get_sofascore_scores_cached', \{ date: scoresDateKey\(0\) \}\)/);
  // Fresh chain unchanged: allowCache false today (no burst added).
  assert.match(app, /\{ date: scoresDateKey\(0\), allowCache: true \}, 'sofascore'/);
});

test('Scores list paints first chunk sync, rest in rAF chunks', () => {
  assert.match(app, /appendSlice\(flat\.slice\(0, 24\), frag\)/);
  assert.match(app, /appendSlice\(flat\.slice\(at, at \+ 30\), els\.scoreList\)/);
  assert.match(app, /scoresPaintToken/);
});

test('team matches chunked 30 and Load more appends only new batch', () => {
  assert.match(app, /const slice = rows\.slice\(at, at \+ 30\)/);
  assert.match(app, /appendGroupedSubMatches\(list, rows\.slice\(appendFrom\)\)/);
  assert.match(app, /paint\(shownBefore\)/);
  // Group merge across chunk boundary via data-group-key.
  assert.match(app, /data-group-key/);
  assert.match(app, /last\.dataset\.groupKey === first\.dataset\.groupKey/);
});

test('content-visibility on score boxes and sub rows', () => {
  assert.match(css, /\.score-group,\.score-comp-group\{content-visibility:auto/);
  assert.match(css, /\.score-sub-match\{content-visibility:auto/);
});

test('pageEnter stops scanning after 14 tagged', () => {
  assert.match(vaf, /ii < items\.length && tagged < 14/);
});

test('big team-matches mock harness exists (30/page)', () => {
  assert.match(app, /mockTeamMatches/);
  assert.match(app, /mockSofaSlow/);
});

test('fresh replace over cache paint cannot flicker', () => {
  // Identical rows: cache/fresh source label must not change sig.
  assert.match(app, /replace\(\/-cache\$\/, ''\)/);
  // Cache paint stamps signature so identical fresh skips repaint.
  assert.match(app, /paintedFromCache = true;\s*\n\s*\/\/ Stamp the signature/);
  assert.match(app, /payloadSig\.scores = scoresSignature\(\s*\n\s*state\.scoresData, state\.scoresSource, offset\);/);
  // Changed data over cache paint: quiet swap, scroll preserved.
  assert.match(app, /\(cached \|\| paintedFromCache\) && data\.length/);
  assert.match(app, /renderQuiet\(els\.scoreList, renderScores\)/);
  // Quiet rebuild holds height while chunks append (no scroll clamp).
  assert.match(app, /prevListH = quietRendering \? els\.scoreList\.offsetHeight : 0/);
  assert.match(app, /els\.scoreList\.style\.minHeight = '';/);
  // Cricket background arrival is quiet too.
  assert.match(app, /Cricket lands behind football rows/);
});
