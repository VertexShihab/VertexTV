// VertexTV Scores: search preload + live suggestions, follow /
// notification contract, team-page crests + form, dedicated
// Settings-style boxes, notification-tap entry.
// Run: node --test tests/scores-search-follow.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const index = read('src/index.html');
const css = read('src/anifam-final.css');
const mobile = read('src/mobile.css');

test('preload: verified popular ids, logo/photo URLs, Recent box', () => {
  for (const [name, id] of [
    ['FC Barcelona', 2817], ['Real Madrid', 2829], ['Arsenal', 42],
    ['Manchester City', 17], ['Liverpool FC', 44],
    ['Paris Saint-Germain', 1644], ['Lionel Messi', 12994],
    ['Cristiano Ronaldo', 750], ['Lamine Yamal', 1402912],
    ['Kylian Mbappé', 826643], ['Erling Haaland', 839956],
    ['Jude Bellingham', 991011],
  ]) {
    assert.match(app, new RegExp("name: '" + name + "'"), name);
    assert.ok(app.includes('id: ' + id), name + ' id ' + id);
  }
  assert.match(app, /img\.sofascore\.com\/api\/v1\/team\/' \+ id \+ '\/image/);
  assert.match(app, /img\.sofascore\.com\/api\/v1\/player\/' \+ id \+ '\/image/);
  assert.match(app, /vertex\.scoreSearchRecent/);
  assert.match(app, /scoreBoxHtml\('Recent'/);
  assert.match(app, /scoreBoxHtml\('Popular teams'/);
  assert.match(app, /scoreBoxHtml\('Popular players'/);
  assert.match(index, /id="scoreSuggest"/);
  assert.match(app, /addEventListener\('focus', paintScoreSuggest\)/);
});

test('typing: Br subsequence filter, 450ms debounce, stale guard, min chars', () => {
  // Extract the pure matcher and run it: "Br" must surface Barcelona.
  const start = app.indexOf('function scoreItemNorm');
  const end = app.indexOf('function scoreLocalSuggestions');
  const src = app.slice(start, end);
  const scoreSuggestMatch = new Function(
    src + '; return scoreSuggestMatch;')();
  assert.ok(scoreSuggestMatch('Br', 'FC Barcelona') >= 0, 'Br -> Barcelona');
  assert.ok(scoreSuggestMatch('RM', 'Real Madrid') >= 0, 'RM -> Real Madrid');
  assert.ok(scoreSuggestMatch('ym', 'Lamine Yamal') >= 0, 'ym -> Yamal');
  assert.ok(scoreSuggestMatch('mbappe', 'Kylian Mbappé') >= 0, 'diacritics');
  assert.equal(scoreSuggestMatch('zz', 'FC Barcelona'), -1);
  assert.match(app, /scoreLocalSuggestions\(q\)/);
  assert.match(app, /\}, 450\);/);
  assert.match(app, /seq !== scoreSuggestSeq/); // stale-response guard
  assert.match(app, /if \(q\.length < 2\) return; \/\/|q\.length < 2/);
  assert.match(app, /invoke\('get_sofascore_search', \{ query: q \}\)/);
  // Escape / outside / back close the panel; Enter = full search.
  assert.match(app, /e\.key === 'Escape'[\s\S]{0,160}closeScoreSearch\(\)/); // closes suggest+keyboard, clears query
  assert.match(app, /pointerdown[\s\S]{0,200}closeScoreSuggest\(\)/);
  assert.match(app, /isScoreSuggestOpen\(\)[\s\S]{0,80}closeScoreSuggest\(\);\s*\n\s*return true;/);
  assert.match(app, /closeScoreSuggest\(\); openScoreSearch\(q\)/);
});

test('follow contract: storage keys, native sync, permission, teamId', () => {
  assert.match(app, /'vertex\.scoreFollows'/);
  assert.match(app, /'vertex\.scoreNotify'/);
  assert.match(app, /goal: !scoreNotify \|\| scoreNotify\.goal !== false/);
  assert.match(app, /start: !scoreNotify \|\| scoreNotify\.start !== false/);
  assert.match(app, /lineup: !scoreNotify \|\| scoreNotify\.lineup !== false/);
  assert.match(app, /window\.VertexNative\?\.syncScoreFollows\?\.\(\s*\n?\s*JSON\.stringify\(\{ follows: scoreFollows, notify: scoreNotify \}\)\)/);
  assert.match(app, /window\.VertexNative\?\.requestNotificationPermission\?\.\(\)/);
  // Player follows carry teamId when known (popular + player page).
  assert.match(app, /entry\.teamId = item\.teamId/);
  assert.match(app, /teamId: 2817/);
  assert.match(app, /\.\.\.\(teamId != null \? \{ teamId \} : \{\}\)/);
  // Follow star on search rows, Follow button on team/player heroes.
  assert.match(app, /score-follow-star/);
  assert.match(app, /scoreFollowBtnHtml\(\{ type: 'team'/);
  assert.match(app, /scoreFollowBtnHtml\(followItem\)/);
});

test('notification settings: bell, 3 toggles, followed list with remove', () => {
  assert.match(index, /id="scoreNotifyBtn"/);
  assert.match(app, /scoreBoxHtml\('Notifications'/);
  assert.match(app, /toggle\('goal', 'Goal'/);
  assert.match(app, /toggle\('start', 'Match start'/);
  assert.match(app, /toggle\('lineup', 'Lineup'/);
  assert.match(app, /data-notify-toggle/);
  assert.match(app, /data-notify-following/);
  assert.match(app, /scoreBoxHtml\('Following'/);
  assert.match(css, /\.score-switch input:checked/);
  assert.match(mobile, /score-notify-btn/);
});

test('team page: hero + follow + form chips, crest match rows, squad box', () => {
  assert.match(app, /score-box score-team-hero/);
  assert.match(app, /teamFormHtml\(last, teamId, name\)/);
  assert.match(app, /score-form-chip/);
  assert.match(app, /scoreMatchesPanelHtml\(asArray\(res && res\.next\), last,\s*\{ id: teamId, name \}\)/);
  assert.match(app, /squadGroupsHtml\(squad, t\.manager\)/);
  // Both crests in Next/Last rows, logo fallback from team id.
  const row = app.slice(app.indexOf('function subMatchRowHtml'),
    app.indexOf('// Last-5 form chips'));
  assert.match(row, /scoreCrestHtml\(it\.f\.t1, logoOf\('home'\)\)/);
  assert.match(row, /scoreCrestHtml\(it\.f\.t2, logoOf\('away'\)\)/);
  assert.match(row, /sofaTeamLogo\(t\.id\)/);
  assert.match(row, /hour: 'numeric', minute: '2-digit'/); // date + time
  assert.match(row, /it\.league\.name/);
  assert.match(row, /it\.cls\.kind === 'live'/); // live status only
  assert.doesNotMatch(row, /Not Started/); // clean meta, no noise
  // Player page boxes.
  assert.match(app, /scoreBoxHtml\('Profile'/);
  assert.match(app, /scoreBoxHtml\('Season stats'/);
});

test('dedicated boxes everywhere touched (Settings style)', () => {
  assert.match(css, /\.score-box\{/);
  assert.match(css, /\.score-box-head/);
  for (const title of ['Teams', 'Players', 'League', 'Squad',
    'Notifications', 'Following', 'Recent']) {
    assert.ok(app.includes("scoreBoxHtml('" + title + "'"), title);
  }
  // Match detail sections are boxes too.
  for (const title of ['Goals', 'Events', 'Statistics']) {
    assert.ok(app.includes('<h3>' + title + '</h3>'), title);
  }
  assert.match(app, /score-box score-lineups-box/);
  assert.match(app, /score-box score-h2h/);
  assert.match(mobile, /html\.mobile \.score-box/);
});

test('notification tap: __vertexOpenScoreEvent opens match detail', () => {
  assert.match(app, /window\.__vertexOpenScoreEvent = async function/);
  assert.match(app, /goTab\('scores'\)/);
  assert.match(app, /openScoreMatch\(scoreMatchItem\(entry\.m\)\)/);
  assert.match(app, /sofaFetch\('\/event\/' \+ encodeURIComponent\(id\)\)/);
  // Cold-start tap: native holds the id, JS pulls it once booted.
  const main = read('src-tauri/gen/android/app/src/main/java/'
    + 'tv/vertex/desktop/MainActivity.kt');
  assert.match(main, /pendingScoreEventId/);
  assert.match(main, /fun consumeScoreEvent\(\): Long/);
  assert.match(app, /window\.VertexNative\?\.consumeScoreEvent\?\.\(\)/);
  // Lineup toggle off must not disable match-start pre-seeding.
  const svc = read('src-tauri/gen/android/app/src/main/java/'
    + 'tv/vertex/desktop/ScoreNotify.kt');
  assert.match(svc, /if \(cycle % 5 == 1\) \{/);
  assert.match(svc,
    /if \(!ScoreFollowStore\.notifyEnabled\(payload, "lineup"\)\) continue/);
});

test('back bar: sticky circular chevron + title, instant tap', () => {
  assert.match(index, /class="score-backbar"/);
  assert.match(index, /id="scoreMatchBack" class="score-back-btn"/);
  assert.match(index, /id="scoreSubBack" class="score-back-btn"/);
  assert.match(index, /id="scoreMatchBackTitle"/);
  assert.match(index, /id="scoreSubBackTitle"/);
  assert.doesNotMatch(index, /Back to scores<\/span>/);
  assert.match(css, /\.score-backbar\{position:sticky;top:0/);
  assert.match(css, /\.score-back-btn\{[^}]*border-radius:50%/);
  assert.match(mobile, /html\.mobile \.score-backbar/);
  assert.match(app, /function bindScoreBack\(btn, fn\)/);
  assert.match(app, /addEventListener\('pointerdown'/);
  assert.match(app, /paintScoreBackbar\(els\.scoreMatchBackTitle/);
  assert.match(app, /paintScoreBackbar\(els\.scoreSubBackTitle/);
});

test('search filter chips All/Team/Player/Competition', () => {
  assert.match(app, /let scoreSearchFilter = 'all'/);
  assert.match(app, /\['all', 'All'\], \['team', 'Team'\], \['player', 'Player'\]/);
  assert.match(app, /\['competition', 'Competition'\]/);
  assert.match(app, /data-score-search-filter/);
  assert.match(app, /scoreBoxHtml\('Popular competitions'/);
  assert.match(app, /SCORE_POPULAR_COMPS/);
  assert.match(css, /\.score-search-filter\.on/);
});

test('per-match bell: rows + detail, match follow contract, native', () => {
  assert.match(app, /function scoreMatchFollowItem\(it\)/);
  assert.match(app, /type: 'match', id, homeId: home\.id, awayId: away\.id/);
  assert.match(app, /scoreMatchBellHtml\(it\)/);
  assert.match(app, /paintScoreMatchBell\(it\)/);
  assert.match(index, /id="scoreMatchBellSlot"/);
  assert.match(app, /Match alerts on: /);
  const svc = read('src-tauri/gen/android/app/src/main/java/'
    + 'tv/vertex/desktop/ScoreNotify.kt');
  assert.match(svc, /fun watchedMatchIds/);
  assert.match(svc, /fun teamFollowIds/);
  assert.match(svc, /watchedMatches = ScoreFollowStore\.watchedMatchIds/);
});

test('recs 3-8: xG, H2H streaks, trending, standings, starters, comp, player matches', () => {
  assert.match(app, /Expected goals \(xG\)/);
  assert.match(app, /function h2hForm\(meetings, teamId, teamName\)/);
  assert.match(app, /Won last /);
  assert.match(app, /Trending now/);
  assert.match(app, /score-trending-card/);
  assert.match(app, /scoreBoxHtml\('Standings'/);
  assert.match(app, /function regularStartersHtml\(rs, teamName\)/);
  assert.match(app, /Regular starters/);
  assert.match(app, /function openScoreCompetition\(id, known\)/);
  assert.match(app, /invoke\('get_sofascore_competition', \{ id \}\)/);
  assert.match(app, /scoreBoxHtml\('Matches'/);
  const rust = read('src-tauri/src/sofascore.rs');
  assert.match(rust, /get_sofascore_competition/);
  assert.match(rust, /"competitions"/);
  assert.match(rust, /regularStarters/);
  assert.match(rust, /"standings"/);
});

test('dedicated option tabs: team/player/competition/country one page', () => {
  assert.match(app, /function scoreTabsHtml\(tabs\)/);
  assert.match(app, /function bindScoreTabs\(root\)/);
  assert.match(app, /data-score-tab/);
  assert.match(app, /data-score-panel/);
  for (const label of ['Details', 'Matches', 'Standings', 'Squad',
    'Statistics', 'Top players', 'Overview', 'Leagues', 'Teams']) {
    assert.ok(app.includes("label: '" + label + "'"), label);
  }
  assert.match(css, /\.score-tabbar\{position:sticky/);
  assert.match(css, /\.score-tab\.on/);
  assert.match(mobile, /html\.mobile \.score-tabbar/);
  // Clean rows: grid alignment, plain vs, one-line meta.
  assert.match(css, /\.score-sub-match-teams\{display:grid/);
  assert.match(app, /score-sub-match-vs/);
  assert.match(app, /score-sub-match-live/);
});

test('country: search filter, popular, page, rust endpoints', () => {
  assert.match(app, /\['country', 'Country'\]/);
  assert.match(app, /SCORE_POPULAR_COUNTRIES/);
  assert.match(app, /scoreBoxHtml\('Popular countries'/);
  assert.match(app, /function openScoreCountry\(id, known\)/);
  assert.match(app, /invoke\('get_sofascore_country', \{ id \}\)/);
  const rust = read('src-tauri/src/sofascore.rs');
  assert.match(rust, /get_sofascore_country/);
  assert.match(rust, /category\/{id}\/unique-tournaments/);
  assert.match(rust, /category\/{id}\/scheduled-events/);
  assert.match(rust, /"countries"/);
  const lib = read('src-tauri/src/lib.rs');
  assert.match(lib, /get_sofascore_country/);
});

test('hand drag: trending row + featured swipe, snap, pause/resume', () => {
  assert.match(app, /function bindDragScroll\(row\)/);
  assert.match(app, /bindDragScroll\(rowEl\)/);
  assert.match(app, /suppressUntil = Date\.now\(\) \+ 400/);
  assert.match(app, /dx <= -48\) go\(index \+ 1\)/);
  assert.match(app, /dx >= 48\) go\(index - 1\)/);
  assert.match(app, /hold = true; arm\(\);/);
  assert.match(css, /\.score-trending-row\{touch-action:pan-x pan-y;scroll-snap-type:x proximity/);
  assert.match(css, /\.featured\{touch-action:pan-y/);
  assert.match(mobile, /html\.mobile \.score-trending-row \{\n  touch-action: pan-x pan-y/);
});

test('crest logo kept: img transparent until loaded, initials fallback', () => {
  // Logo not removed (Shihab 2026-12-23): crest img present,
  // initials under it, img only visible after real load so a
  // blocked/hanging CDN never leaves an empty circle.
  const fn = app.slice(app.indexOf('function scoreCrestHtml'),
    app.indexOf('function renderScores'));
  assert.match(fn, /<img src=/);
  assert.match(fn, /score-crest-text/);
  assert.match(fn, /scoreCrestText\(name\)/);
  assert.match(fn, /onload="this\.classList\.add\(\\'loaded\\'\)"/);
  assert.match(fn, /onerror="this\.remove\(\)"/);
  const styles = read('src/styles.css');
  assert.match(styles, /\.score-crest img \{[^}]*opacity: 0;/);
  assert.match(styles, /\.score-crest img\.loaded \{ opacity: 1; \}/);
  assert.match(css, /\.player-photo img\{[^}]*opacity:0/);
  assert.match(css, /\.player-photo img\.loaded\{opacity:1\}/);
  assert.match(app, /playerPhotoHtml[\s\S]{0,400}onload="this\.classList\.add/);
});
