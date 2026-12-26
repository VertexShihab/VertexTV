// Round 16 (v0.4.35): Scores expansion, PC mirror of Android
// (user 2026-12-23 "Ei kajgulo PC-r jonno same"). Search
// suggestions + popular/recent preload + All/Team/Player
// chips, team form/standings/regular-starters pitch, follow
// team/player + goal/start/lineup notifications, dedicated
// settings-style boxes, compact sticky back, per-match bell,
// xG box, H2H streaks, trending row, competition search+page,
// player Matches list. Real Sofascore data only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');
const main = fs.readFileSync(path.join(root, 'src-tauri/src/main.rs'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');

test('search suggestions: popular preload, recent, live typing, chips', () => {
  assert.match(app, /get_sofascore_popular/);
  assert.match(app, /vertex\.scoreRecentSearches/);
  assert.match(app, /onScoreSearchInput/);
  assert.match(app, /\['all', 'All'\], \['team', 'Team'\], \['player', 'Player'\]/);
  assert.match(html, /id="scoreSuggest"/);
  assert.match(rs, /pub fn get_sofascore_popular/);
  assert.match(main, /get_sofascore_popular/);
});

test('competition search + page (uniqueTournament)', () => {
  assert.match(rs, /"uniqueTournament" =>/);
  assert.match(rs, /get_sofascore_competition/);
  assert.match(rs, /unique-tournament\/\{id\}\/season\/\{season_id\}\/events\/last\/0/);
  assert.match(app, /function openScoreCompetition/);
  assert.match(app, /data-comp-id/);
});

test('team page: both crests, form, standings box, starters pitch', () => {
  assert.match(app, /scoreCrestHtml\(it\.f\.t2, teams\.away && teams\.away\.logo\)/);
  assert.match(rs, /"form": form/);
  assert.match(rs, /"standings": standings/);
  assert.match(rs, /"starters": starters/);
  assert.match(rs, /events\/last\/0/);
  assert.match(app, /function startersPitchHtml/);
  assert.match(app, /Regular starters/);
  assert.match(app, /score-form-badge/);
});

test('follow team/player + goal/start/lineup notifications', () => {
  assert.match(app, /vertex\.scoreFollows/);
  assert.match(app, /function toggleScoreFollow/);
  assert.match(app, /function checkScoreNotifications/);
  assert.match(app, /'Goal'/);
  assert.match(app, /'Match started'/);
  assert.match(app, /'Lineups confirmed'/);
  assert.match(app, /send_notification/);
  assert.match(app, /state\.favTeamNotify/);
});

test('per-match bell, trending row, xG box, H2H streaks', () => {
  assert.match(app, /function bellBtn/);
  assert.match(app, /vertex\.scoreBells/);
  assert.match(app, /function renderScoreTrending/);
  assert.match(app, /Trending now/);
  assert.match(app, /Expected goals \(xG\)/);
  assert.match(app, /unbeaten in last/);
});

test('player Matches list, dedicated boxes, sticky back', () => {
  assert.match(rs, /events\/last\/0/);
  assert.match(app, /<h3>Matches<\/h3>/);
  assert.match(css, /\.score-sub-card\{border-radius:16px;background:var\(--stg-card-fill/);
  assert.match(css, /\.score-match-back\{position:sticky/);
});

test('no emoji in new UI strings', () => {
  const block = app.slice(app.indexOf('Scores expansion'),
    app.indexOf('Sofascore sub-pages'));
  assert.doesNotMatch(block, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
});
