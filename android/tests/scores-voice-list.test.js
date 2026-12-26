// Shihab voice list 2026-12-23 ~21:50 Dhaka (18 items).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const app = fs.readFileSync('src/app.js', 'utf8');
const html = fs.readFileSync('src/index.html', 'utf8');
const mobileCss = fs.readFileSync('src/mobile.css', 'utf8');
const mobileJs = fs.readFileSync('src/mobile.js', 'utf8');
const rust = fs.readFileSync('src-tauri/src/sofascore.rs', 'utf8');

test('1 trending: touch native scroll, next card peeks', () => {
  assert.match(app, /pointerType !== 'mouse'\) return/);
  assert.match(mobileCss, /flex: 0 0 min\(66%, 230px\)/);
  assert.match(mobileCss, /scroll-snap-type: x mandatory/);
});
test('2 Scores has no Watch/source matches', () => {
  assert.doesNotMatch(app, /score-watch-btn/);
  assert.doesNotMatch(app, /score-match-watch/);
});
test('3+9 all next/previous paginated, dedicated options', () => {
  assert.match(rust, /fetch_event_pages/);
  assert.match(rust, /hasNextPage/);
  assert.match(app, /data-match-mode/);
  assert.match(app, /seg\('mode', 'next', 'Next matches'\)/);
  assert.match(app, /seg\('mode', 'previous', 'Previous matches'\)/);
});
test('4 standings every competition', () => {
  assert.match(rust, /all_standings/);
  assert.match(app, /competitionsStandingsHtml\(res\.competitions/);
});
test('5 All/Football/Cricket/Favourite chips', () => {
  for (const f of ['all','football','cricket','favourite']) {
    assert.match(html, new RegExp('data-score-filter="' + f + '"'));
  }
  assert.doesNotMatch(html, /data-score-filter="live"/);
  assert.match(app, /scoreFilter: 'all'/);
  assert.match(app, /No favourites yet\./);
  assert.match(app, /x\.type === 'player' \? x\.teamId : x\.id/);
  assert.match(rust, /get_sofascore_cricket_scores/);
});
test('6 date cache instant paint + prefetch', () => {
  assert.match(app, /scoresDateCache/);
  assert.match(app, /prefetchScoreDates/);
});
test('7 More full page with back', () => {
  assert.match(mobileJs, /m-more-page/);
  assert.match(mobileCss, /height: 100dvh/);
});
test('8 proxy rows stacked full width', () => {
  assert.match(mobileCss, /stg-row:has\(\.iptv-input\)/);
  assert.doesNotMatch(html, /<span>proxy\.example\.com<\/span>/);
});
test('10 list only, no List/Calendar option (removed 23:55)', () => {
  assert.doesNotMatch(app, /seg\('view'/);
  assert.doesNotMatch(app, /'Calendar'/);
  assert.doesNotMatch(app, /data-match-view/);
  assert.match(app, /rows\.map\(subMatchRowHtml\)/);
});
test('11 trophies + form', () => {
  assert.match(rust, /achievements/);
  assert.match(app, /trophiesHtml/);
});
test('12 top players tab', () => {
  assert.match(app, /label: 'Top players'/);
  assert.match(rust, /normalize_top_players/);
});
test('13+17 squad order Coach F M D GK', () => {
  const fn = app.slice(app.indexOf('function squadGroupsHtml'));
  // Coach box is rendered before the position groups, which are
  // declared in Forward > Midfielder > Defender > Goalkeeper order.
  assert.ok(fn.indexOf("scoreBoxHtml('Coach'") < fn.indexOf('groups.forEach'));
  const order = ["'Forwards'", "'Midfielders'", "'Defenders'", "'Goalkeepers'"]
    .map((x) => fn.indexOf(x));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])));
});
test('14 country national team', () => {
  assert.match(app, /National team/);
  assert.match(rust, /"national"/);
});
test('15 team tabs six dedicated', () => {
  for (const t of ['Details','Matches','Standings','Squad','Top players','Statistics']) {
    assert.match(app, new RegExp("label: '" + t + "'"));
  }
});
test('16 competition filter from data', () => {
  assert.match(app, /All competitions/);
  assert.match(app, /matchesCompetitions/);
});
test('18 league icons unique-tournament image', () => {
  assert.match(rust, /unique-tournament\/\{id\}\/image/);
  assert.match(app, /leagueIconHtml/);
});
