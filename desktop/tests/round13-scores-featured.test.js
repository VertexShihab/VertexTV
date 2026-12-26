// Round 13 scores + featured (2026-12-23): featured LIVE chip
// no longer duplicates "Live" in the meta line, the Scores
// date strip survives a calendar-day rollover, Sofascore is
// the first scores source with ESPN behind it, and score rows
// open a dedicated Sofascore match page.
// Run: node --test tests/round13-scores-featured.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const css = read('src/anifam-final.css');

// Pull a top-level function out of app.js and evaluate it, so
// the pure helpers are tested by value, not just by source.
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

test('featured meta: clock/score only, never the word Live', () => {
  const featuredMetaLine = extractFn('featuredMetaLine',
    { rowScoreFor: () => null });
  assert.equal(featuredMetaLine({}, { clock: "67'", s1: '2', s2: '1' }),
    "67' · 2 – 1");
  assert.equal(featuredMetaLine({}, { clock: '', s1: '0', s2: '0' }), '0 – 0');
  assert.equal(featuredMetaLine({}, { clock: "45'", s1: '', s2: '' }), "45'");
  assert.equal(featuredMetaLine({}, { clock: '', scoreText: '2-1' }), '2-1');
  // Nothing real known: no meta line at all (league pill remains).
  assert.equal(featuredMetaLine({}, { clock: '', s1: '', s2: '' }), '');
  assert.equal(featuredMetaLine({}, { clock: '', scoreText: '–' }), '');
  assert.equal(featuredMetaLine({}, null), '');
  assert.doesNotMatch(featuredMetaLine({}, { clock: "67'", s1: '2', s2: '1' }),
    /live/i);
});

test('featured paint uses featuredMetaLine; upcoming unchanged', () => {
  const feat = app.slice(app.indexOf('function featuredCarousel'),
    app.indexOf('function renderEvents'));
  assert.match(feat, /const meta = live \? featuredMetaLine\(ev\) : featuredCountdown\(ev\);/);
  assert.match(feat, /'<p class="featured-meta-line"' \+ \(meta \? '' : ' hidden'\)/);
  // Row scores landing after first paint patch the meta line in.
  assert.match(app, /querySelector\('\.featured\[data-feat-ev-id\]'\)/);
  assert.match(app, /const meta = featuredMetaLine\(ev\);\s*\n\s*setText\(line, meta\);/);
  assert.doesNotMatch(feat, /watchStatusLine/);
  assert.match(feat, /'<span class="pill accent">LIVE<\/span>'/);
  assert.match(feat, /data-feat-watch>Watch Now/);
});

test('watch page: main meta keeps Live, schedule badge rows drop it', () => {
  const metaText = app.slice(app.indexOf('function watchMetaText'),
    app.indexOf('function paintWatchHead'));
  assert.match(metaText, /watchStatusLine\(ev\)/);
  const sched = app.slice(app.indexOf('function paintWatchSchedule'),
    app.indexOf('function paintWatchPage'));
  assert.match(sched, /bucket === 'live' && !current\s*\n?\s*\? featuredMetaLine\(ev\) : watchStatusLine\(ev\)/);
  assert.match(sched, /<span class="eb live">LIVE<\/span>/);
});

test('date rollover math: entering resets, staying keeps the date', () => {
  const scoresDayDiff = extractFn('scoresDayDiff');
  const scoresRolloverOffset = extractFn('scoresRolloverOffset');
  assert.equal(scoresDayDiff('20261223', '20261223'), 0);
  assert.equal(scoresDayDiff('20261223', '20261224'), 1);
  assert.equal(scoresDayDiff('20261231', '20270101'), 1);
  assert.equal(scoresDayDiff('20261224', '20261223'), -1);
  assert.equal(scoresDayDiff('', '20261224'), 0);
  // Entering after rollover: back to Today whatever was picked.
  assert.equal(scoresRolloverOffset(2, 1, true), 0);
  assert.equal(scoresRolloverOffset(-3, 2, true), 0);
  // Staying on the page: same absolute date stays selected.
  assert.equal(scoresRolloverOffset(2, 1, false), 1);
  assert.equal(scoresRolloverOffset(0, 1, false), -1);
  // Range -30..+30 clamps (round21: list only, no Calendar).
  assert.equal(scoresRolloverOffset(-3, 1, false), -4);
  assert.equal(scoresRolloverOffset(-30, 1, false), -30);
  assert.equal(scoresRolloverOffset(5, 0, false), 5); // no rollover, no move
});

test('date strip rebuilds on day change; entry anchors to today', () => {
  const strip = app.slice(app.indexOf('function buildScoreDateStrip'),
    app.indexOf('function syncScoreControls'));
  assert.match(strip, /strip\.dataset\.day === stripKey/);
  assert.match(strip, /strip\.innerHTML = '';/);
  assert.match(strip, /strip\.dataset\.day = stripKey;/);
  assert.doesNotMatch(strip, /if \(!strip \|\| strip\.children\.length\) return;/);
  // Default Today, and entering Scores runs the rollover check.
  assert.match(app, /scoreDateOffset: 0, \/\/ -30\.\.\+30 \(strip -3\.\.\+7\); 0 = today/);
  assert.match(app, /scoresDayKey: scoresDateKey\(0\)/);
  assert.match(app, /if \(tab === 'scores'\) loadScores\(false, true\);/);
  const load = app.slice(app.indexOf('async function loadScores'),
    app.indexOf('// Poll live scores'));
  assert.match(load, /checkScoresDayRollover\(entering\);/);
  assert.match(app, /state\.scoresLoadedAt = 0; \/\/ force a fetch for the new day/);
});

test('fallback chain: Sofascore first, empty falls through, labels', () => {
  const load = app.slice(app.indexOf('async function loadScores'),
    app.indexOf('// Poll live scores'));
  const order = [
    "['get_sofascore_scores',\n        { date: scoresDateKey(0), allowCache: true }, 'sofascore']",
    "['get_livescore_scores',\n        { date: scoresDateKey(0), allowCache: true }, 'livescore']",
    "['get_espn_scores',\n        { date: scoresDateKey(0), allowCache: true }, 'espn']",
    "['get_sofascore_scores_cached',",
    "['get_livescore_scores_cached',",
    "['get_espn_scores_cached',",
    "['get_sofascore_scores',\n        { date: scoresDateKey(offset), allowCache: true }, 'sofascore']",
    "['get_livescore_scores',\n        { date: scoresDateKey(offset), allowCache: true }, 'livescore']",
    "['get_espn_scores',\n        { date: scoresDateKey(offset), allowCache: true }, 'espn']",
  ].map((s) => load.indexOf(s));
  assert.ok(order.every((i) => i >= 0), 'all chain steps present: ' + order);
  assert.deepEqual([...order].sort((a, b) => a - b), order,
    'today fresh Sofa/Livescore/ESPN then caches; other Sofa/Livescore/ESPN');
  // Empty list is a miss, not a result.
  assert.match(load, /if \(!rows\.length\) throw new Error\('empty'\);/);
  // Never-delete last-good + honest empty other date kept.
  assert.match(load, /if \(data\.length \|\| !state\.scoresData \|\| offset !== 0\)/);
  assert.match(load, /else if \(offset !== 0\) state\.scoresSource = '';/);
  // Filters / league groups / Watch join untouched.
  for (const f of ['live', 'all', 'football', 'favourites']) {
    assert.ok(app.includes("state.scoreFilter === '" + f + "'")
      || f === 'all', f + ' filter');
  }
  // Round 19: no Scores Watch join; Home Watch Now stays.
  assert.doesNotMatch(app, /watchEventFor/);
  assert.match(app, /data-feat-watch>Watch Now/);
});

test('match page: Sofascore detail, ESPN honest note, Watch safe', () => {
  assert.match(app, /invoke\('get_sofascore_match_detail', \{ id \}\)/);
  assert.match(app, /Match detail is not available for this match/);
  assert.match(app, /Loading match detail…/);
  assert.match(app, /Could not load match detail\./);
  assert.match(app, /No match detail available yet\./);
  // Scorers + timeline + stats bars painted from the detail shape.
  assert.match(app, /score-scorers/);
  assert.match(app, /score-events/);
  assert.match(app, /score-stat-bar/);
  assert.match(app, /detailMinute\(ev\)/);
  // Round 19: no Watch button on score rows; row click opens
  // only the match page.
  const row = app.slice(app.indexOf('function scoreRow'),
    app.indexOf('function scoresStatusLine'));
  assert.doesNotMatch(row, /score-watch-btn|watchEventFor/);
  assert.match(row, /row\.addEventListener\('click', \(\) => openScoreMatch\(it\)\)/);
  assert.doesNotMatch(row, /aria-expanded/); // no inline expand panel
  // Detail CSS on theme tokens (dark + light), chevron affordance.
  assert.match(css, /\.score-detail\{[^}]*background:var\(--card\)/);
  assert.match(css, /\.score-match-card\{[^}]*background:var\(--card\)/);
  assert.match(css, /\.score-stat-bar \.home\{background:var\(--accent\)\}/);
});

test('mock mode: sofascore rows + detail, demo labelled', () => {
  assert.match(app, /case 'get_sofascore_scores': \{/);
  assert.match(app, /case 'get_sofascore_match_detail': \{/);
  assert.match(app, /mockSofascoreFail/);
  assert.match(app, /mockDetailFail/);
  assert.match(app, /events: \[/);
  assert.match(app, /stats: \[/);
  // Status line still labels mock scores as demo data.
  const status = app.slice(app.indexOf('function scoresStatusLine'),
    app.indexOf('async function loadScores'));
  assert.match(status, /demo data \(no desktop shell\)/);
  assert.match(app, /Sofascore'\s*\n?\s*\+ \(MOCK \? ' · demo data' : ''\)/);
});
