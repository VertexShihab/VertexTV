// Round 13 scores ratings (2026-12-23): match detail shows
// Sofascore lineups with per-player rating chips (green 7.0+,
// yellow 6.0-6.9, red under 6.0), formation and substitutes;
// pre-match predicted lineups show no invented ratings.
// Run: node --test tests/round13-scores-rating.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const css = read('src/anifam-final.css');
const rust = read('src-tauri/src/sofascore.rs');

function extractFn(name, deps) {
  const start = app.indexOf('function ' + name + '(');
  assert.ok(start >= 0, name + ' exists');
  const end = app.indexOf('\n}\n', start);
  assert.ok(end > start, name + ' body found');
  const src = app.slice(start, end + 3);
  const names = Object.keys(deps || {});
  // eslint-disable-next-line no-new-func
  return new Function(...names, src + '\nreturn ' + name + ';')(
    ...names.map((n) => deps[n]));
}

const esc = (v) => String(v == null ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;');
const asArray = (v) => (Array.isArray(v) ? v : []);

test('rating chip colour scale', () => {
  const ratingChip = extractFn('ratingChip');
  assert.match(ratingChip(8.3), /rating-chip good">8\.3</);
  assert.match(ratingChip(7.0), /good/);
  assert.match(ratingChip(6.9), /mid/);
  assert.match(ratingChip(6.0), /mid/);
  assert.match(ratingChip(5.9), /low/);
  assert.match(ratingChip(null), /none/);
  assert.match(ratingChip(undefined), /none/);
});

test('lineups html: formation, XI, substitutes, predicted note', () => {
  const ratingChip = extractFn('ratingChip');
  const playerInitials = extractFn('playerInitials');
  const playerPhotoHtml = extractFn('playerPhotoHtml', { esc, playerInitials });
  const pitchRows = extractFn('pitchRows', { asArray });
  const markFor = () => null;
  const playerBadgesHtml = () => '';
  const playerMarks = () => ({ home: [], away: [] });
  const pitchSideHtml = extractFn('pitchSideHtml',
    { esc, asArray, ratingChip, playerPhotoHtml, pitchRows,
      markFor, playerBadgesHtml });
  const scoreLineupsHtml = extractFn('scoreLineupsHtml',
    { esc, asArray, ratingChip, playerPhotoHtml, pitchSideHtml,
      markFor, playerBadgesHtml, playerMarks });
  const it = { f: { t1: 'Real Madrid', t2: 'Barcelona' } };
  const live = scoreLineupsHtml({
    confirmed: true,
    home: { formation: '4-3-3', players: [
      { number: 9, shortName: 'K. Mbappe', position: 'F', substitute: false, rating: 8.3 },
      { number: 15, shortName: 'A. Guler', position: 'M', substitute: true, rating: null },
    ] },
    away: { formation: '4-2-3-1', players: [
      { number: 3, shortName: 'A. Balde', position: 'D', substitute: false, rating: 5.9 },
    ] },
  }, it);
  assert.match(live, /Lineups &amp; ratings/);
  assert.match(live, /4-3-3/);
  assert.match(live, /Substitutions/);
  assert.match(live, /score-pitch/);
  assert.match(live, /rating-chip good">8\.3</);
  assert.match(live, /rating-chip low">5\.9</);
  assert.doesNotMatch(live, /Predicted/);
  assert.doesNotMatch(live, /appear after kickoff/);

  const pre = scoreLineupsHtml({
    confirmed: false,
    home: { formation: '4-2-3-1', players: [
      { number: 1, shortName: 'M. Neuer', position: 'G', substitute: false, rating: null },
    ] },
    away: { formation: '3-4-2-1', players: [] },
  }, it);
  assert.match(pre, /Predicted/);
  assert.match(pre, /Player ratings appear after kickoff\./);
  assert.match(pre, /score-pitch/); // pitch even pre-match, no invented rating
});

test('detail paint includes lineups; rust fetches lineups endpoint', () => {
  assert.match(app, /scoreLineupsHtml\(lineups, it, events\)/);
  assert.match(app, /details\[9001\]\.lineups/);
  assert.match(rust, /\/lineups/);
  assert.match(rust, /normalize_lineups/);
  assert.match(rust, /"rating": rating/);
  assert.match(css, /\.rating-chip\.good/);
  assert.match(css, /\.rating-chip\.mid/);
  assert.match(css, /\.rating-chip\.low/);
});
