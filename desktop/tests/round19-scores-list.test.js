// Round 19 (2026-12-23 PC): Scores list round — no Watch join
// on Scores, team Matches Next/Previous + competition filter +
// Load more, standings for every competition, cricket chip,
// per-date cache + adjacent prefetch, More page, proxy rows,
// calendar, trophies honest note, Top players, squad order,
// country Details, team Statistics, league icons. v2.0.10.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');
const main = fs.readFileSync(path.join(root, 'src-tauri/src/main.rs'), 'utf8').replace(/\r\n/g, '\n');
const conf = JSON.parse(fs.readFileSync(
  path.join(root, 'src-tauri/tauri.conf.json'), 'utf8').replace(/\r\n/g, '\n'));

test('version 2.0.22 stamps', () => {
  assert.equal(conf.version, '2.0.22');
  assert.match(app, /version: '2.0.22'/);
  assert.match(html, /id="sideVersion">2.0.22</);
});

test('no Scores Watch join; Home Watch Now stays', () => {
  assert.doesNotMatch(app, /watchEventFor|refreshLivePool|score-watch-btn/);
  assert.match(app, /data-feat-watch>Watch Now/);
  const head = app.slice(app.indexOf('function paintScoreMatchHead'),
    app.indexOf('function openScoreMatch'));
  assert.doesNotMatch(head, /Watch/);
});

test('chips Live/All/Football/Cricket/Favourites, cricket lazy+cached', () => {
  for (const f of ['live', 'all', 'football', 'cricket', 'favourites']) {
    assert.ok(html.includes('data-score-filter="' + f + '"'), f);
  }
  assert.match(app, /state\.scoreFilter === 'cricket' && entry\.sport !== 'cricket'/);
  assert.match(app, /async function ensureCricket/);
  assert.match(app, /invoke\('get_sofascore_cricket', \{ date: dateKey \}\)/);
  assert.match(app, /cricketCache/);
  assert.match(rs, /pub async fn get_sofascore_cricket/);
  assert.match(rs, /CRICKET_CATEGORIES/);
  assert.match(rs, /sport\/cricket\/events\/live/);
  assert.match(rs, /fn cricket_score_text/);
  assert.match(main, /sofascore::get_sofascore_cricket/);
  // Mock cricket rows for headless clicks.
  assert.match(app, /case 'get_sofascore_cricket': \{/);
  assert.match(app, /169\/5 \(16\.3 ov\)/);
});

test('date cache instant paint; no adjacent prefetch (round21)', () => {
  assert.match(app, /const scoreDateCache = new Map\(\)/);
  assert.match(app, /Instant paint from the per-date cache/);
  assert.doesNotMatch(app, /function prefetchAdjacentScores/);
  assert.doesNotMatch(app, /prefetchAdjacentScores\(offset\)/);
});

test('More full page boxes, no chips/date in sub-view', () => {
  assert.match(html, /id="scoreMoreBtn"/);
  assert.match(app, /function openScoreMore\(\)/);
  for (const label of ['Tables', 'Countries',
    'Competitions', 'Follows', 'Alerts']) {
    assert.ok(app.includes("'" + label + "'"), label);
  }
  assert.match(app, /data-more-action/);
  assert.match(css, /\.score-more-grid\{display:grid/);
  assert.match(css, /\.score-more-box\{/);
});

test('list only, no Calendar (round21)', () => {
  assert.doesNotMatch(app, /function openScoreCalendar\(\)/);
  assert.doesNotMatch(app, /data-cal-offset/);
  assert.doesNotMatch(app, /'calendar', 'Calendar'/);
  assert.doesNotMatch(css, /\.score-cal-grid\{/);
  assert.match(html, /id="scoreDateStrip"/);
});

test('team tabs Details/Matches/Standings/Squad/Top players/Statistics', () => {
  for (const label of ['Details', 'Matches', 'Standings', 'Squad',
    'Top players', 'Statistics']) {
    assert.ok(app.includes("label: '" + label + "'"), label);
  }
  // Squad order Coach > Forward > Midfielder > Defender > Goalkeeper.
  const team = app.slice(app.indexOf('function openScoreTeam'),
    app.indexOf('function bindTeamMatches'));
  const order = ['Coach', 'Forward', 'Midfielder', 'Defender', 'Goalkeeper']
    .map((g) => team.indexOf(g));
  assert.ok(order.every((v, i) => v >= 0
    && (i === 0 || v > order[i - 1])), 'squad order ' + order);
  // Statistics computed from loaded finished matches, labelled.
  assert.match(team, /From the last ' \+ finished\.length/);
  assert.match(team, /Clean sheets/);
  // Trophies honest note (endpoint 404 probed).
  assert.match(team, /Trophy history is not available/);
});

test('team Matches Next/Previous, competition filter, Load more', () => {
  assert.match(app, /data-match-kind="next">Next/);
  assert.match(app, /data-match-kind="last">Previous/);
  assert.match(app, /All competitions/);
  assert.match(app, /data-team-match-more/);
  assert.match(app, /invoke\('get_sofascore_team_matches'/);
  assert.match(rs, /pub async fn get_sofascore_team_matches/);
  assert.match(rs, /events\/\{kind\}\/\{page\}/);
  assert.match(main, /sofascore::get_sofascore_team_matches/);
  assert.match(app, /case 'get_sofascore_team_matches': \{/);
  // Full first pages ship with the team payload (no gap).
  assert.match(rs, /"nextHasNext": next_has_next/);
  assert.doesNotMatch(rs, /next_rows\.truncate\(8\)/);
});

test('standings for every competition, paced, honest cup note', () => {
  assert.match(rs, /unique-tournaments/);
  assert.match(rs, /normalize_team_competitions/);
  assert.match(app, /async function loadTeamStandings/);
  assert.match(app, /data-comp-standings/);
  assert.match(app, /No standings table for this/);
  assert.match(app, /cup format/);
});

test('top players lazy tab, rust command, mock', () => {
  assert.match(app, /async function loadTeamTopPlayers/);
  assert.match(app, /invoke\('get_sofascore_team_top_players'/);
  assert.match(rs, /pub async fn get_sofascore_team_top_players/);
  assert.match(rs, /top-players\/overall/);
  assert.match(rs, /normalize_top_players/);
  assert.match(main, /sofascore::get_sofascore_team_top_players/);
  assert.match(app, /case 'get_sofascore_team_top_players': \{/);
  assert.match(css, /\.score-top-rank\{/);
});

test('country Details tab + leagues/matches/teams', () => {
  const country = app.slice(app.indexOf('function openScoreCountry'),
    app.indexOf('const SCORE_TABLE_LEAGUES'));
  for (const label of ['Details', 'Leagues', 'Matches', 'Teams']) {
    assert.ok(country.includes("label: '" + label + "'"), label);
  }
  assert.match(country, /Open a league for its standings/);
});

test('league icons everywhere with initials fallback', () => {
  assert.match(rs, /"tournamentId": tournament_id, "logo": league_logo/);
  assert.match(app, /function scoreLeagueBadgeHtml/);
  assert.match(app, /scoreCompetitionHeadHtml\(g\.league\)/);
  assert.match(app, /scoreLeagueBadgeHtml\(it\.league\)/);
  assert.match(css, /\.score-league-badge img\{/);
  assert.match(css, /\.score-league-badge img\.loaded\{opacity:1\}/);
});

test('proxy rows aligned, no duplicated example fields', () => {
  assert.match(html, /stg-row stg-proxy/);
  assert.doesNotMatch(html, /<b>Host<\/b><em>proxy\.example\.com<\/em>/);
  assert.doesNotMatch(html, /<b>Port<\/b><em>8080<\/em>/);
  assert.match(css, /\.stg-row\.stg-proxy \.iptv-input\{grid-row:auto;grid-column:auto;min-width:0;width:100%\}/);
  assert.match(css, /\.stg-row\.stg-proxy #proxyPort\{max-width:150px/);
});
