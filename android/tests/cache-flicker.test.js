// VertexTV Android — cache flicker (Shihab via Desktop,
// 2026-12-24): same data must not repaint the DOM, changed data
// swaps quietly (no animation/skeleton, scroll preserved).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src/app.js'), 'utf8');

function sliceFn(name, nextMarker) {
  const start = app.indexOf('function ' + name);
  assert.ok(start >= 0, name + ' exists');
  const end = app.indexOf(nextMarker, start);
  assert.ok(end > start, name + ' slice');
  return app.slice(start, end);
}

test('home cache paint stamps signature so identical fresh keeps DOM', () => {
  const fn = sliceFn('paintHomeCache', '\nasync function loadEvents');
  assert.match(fn, /payloadSig\.home = eventsSignature\(state\.events\)/);
  assert.match(fn, /dirtyRender\.home = false/);
  assert.match(fn, /renderQuiet\(els\.eventList, renderEvents\)/);
});

test('scores cache + date cache stamp signature and paint quiet', () => {
  const fn = sliceFn('paintScoresCache', '\nasync function loadScores');
  assert.match(fn, /payloadSig\.scores = scoresSignature\(/);
  assert.match(fn, /dirtyRender\.scores = false/);
  assert.match(fn, /renderQuiet\(els\.scoreList, renderScores\)/);
  assert.doesNotMatch(fn, /^\s*renderScores\(\);/m);
  const strip = sliceFn('buildScoreDateStrip', '\nfunction syncScoreControls');
  assert.match(strip, /payloadSig\.scores = scoresSignature\(hit\.data/);
  assert.match(strip, /renderQuiet\(els\.scoreList, renderScores\)/);
});

test('scores signature ignores source label, rows decide repaint', () => {
  const fn = sliceFn('scoresSignature', '\n// --- tabs');
  assert.match(fn, /const parts = \[offset\]/);
  assert.doesNotMatch(fn, /parts = \[source/);
});

test('source restore painted tab is not dirty (no identical repaint)', () => {
  const fn = sliceFn('restoreSourceCache', '\n// Drop everything');
  assert.match(fn, /renderQuiet\(els\.eventList, renderEvents\);\s*\n\s*dirtyRender\.home = false/);
  assert.match(fn, /dirtyRender\.channels = false/);
  assert.match(fn, /dirtyRender\.highlights = false/);
});

test('changed-while-away tab entry swaps quiet, no animation replay', () => {
  assert.match(app, /dirtyRender\.home = false;\s*\n\s*\/\/ Changed while away[^\n]*\n\s*renderQuiet\(els\.eventList, renderEvents\)/);
  assert.match(app, /renderQuiet\(els\.channelGrid, renderChannels\)/);
  assert.match(app, /renderQuiet\(els\.hlGrid, renderHighlights\)/);
});

test('cricket arrival: empty on All keeps DOM, rows swap quiet', () => {
  const fn = sliceFn('loadCricketScores', '\nfunction renderScores');
  assert.match(fn, /rows\.length \|\| state\.scoreFilter === 'cricket'/);
  assert.match(fn, /renderQuiet\(els\.scoreList, renderScores\)/);
});

test('paintHtmlQuiet: same markup keeps nodes, changed preserves scroll', () => {
  const fn = sliceFn('paintHtmlQuiet', '\n// --- progressive');
  const els = { mainScroll: { scrollTop: 420 } };
  const paint = new Function('els', fn + '\nreturn paintHtmlQuiet;')(els);
  let sets = 0;
  const el = {
    children: [{}],
    _html: '',
    set innerHTML(v) { sets++; this._html = v; els.mainScroll.scrollTop = 0; },
    get innerHTML() { return this._html; },
  };
  assert.equal(paint(el, '<p>A</p>'), true);
  assert.equal(els.mainScroll.scrollTop, 420, 'scroll restored after swap');
  const node = el.children[0];
  assert.equal(paint(el, '<p>A</p>'), false, 'identical markup skipped');
  assert.equal(sets, 1, 'DOM untouched on same data');
  assert.equal(el.children[0], node, 'same node kept');
  assert.equal(paint(el, '<p>B</p>'), true, 'changed markup swaps');
  assert.equal(sets, 2);
  assert.equal(els.mainScroll.scrollTop, 420);
});

test('score detail/head use the same-DOM guard', () => {
  assert.match(app, /if \(paintHtmlQuiet\(panel, html\)\)/);
  assert.match(app, /paintHtmlQuiet\(els\.scoreMatchHead,/);
});
