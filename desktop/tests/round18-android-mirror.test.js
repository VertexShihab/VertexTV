// Round 18 (Android v1.1.11 mirror, PC): cleaner match rows,
// team/player/competition/country tabs on one page, country
// search + page, trending/featured hand drag + wheel, crest
// initials fallback. Local v2.0.10, no build on his wait word.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const styles = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');
const main = fs.readFileSync(path.join(root, 'src-tauri/src/main.rs'), 'utf8').replace(/\r\n/g, '\n');

test('clean rows: aligned grid, score pill only played, one-line meta, no Not Started', () => {
  const sub = app.slice(app.indexOf('function scoreScheduleRowHtml'),
    app.indexOf('function openScoreSearch'));
  assert.match(sub, /scoreScheduleRowHtml/);
  assert.match(sub, /const played = f\.s1 !== ''/);
  assert.match(sub, /it\.cls\.kind === 'live'/);
  assert.doesNotMatch(sub, />Not Started|esc\(it\.cls\.label\) \+ '<\/span>'\s*\n?\s*\+ \(meta/);
  assert.match(sub, /hour: 'numeric', minute: '2-digit'/);
  assert.match(sub, /it\.league\.name/);
  const row = app.slice(app.indexOf('function scoreRow(it, grouped)'),
    app.indexOf('function scoresStatusLine'));
  assert.match(row, /scoreScheduleRowHtml/);
  assert.match(app, /score-when/);
  assert.match(sub, /it\.cls\.kind === 'live' \|\| it\.cls\.kind === 'ht'/);
  assert.match(css, /\.score-sub-match-teams\{display:grid/);
  assert.match(css, /\.score-stack-team\{display:grid/);
  assert.match(css, /\.score-sub-match-score\{[^}]*border-radius:999px/);
});

test('dedicated tabs: team/player/competition/country one page', () => {
  assert.match(app, /function scoreTabsHtml\(tabs, activeKey\)/);
  assert.match(app, /function bindScoreTabs\(root, onOpen\)/);
  assert.match(app, /data-score-tab/);
  assert.match(app, /data-score-panel/);
  for (const label of ['Details', 'Matches', 'Standings', 'Squad',
    'Season', 'Overview', 'Leagues', 'Teams']) {
    assert.ok(app.includes("label: '" + label + "'"), label);
  }
  assert.match(css, /\.score-tabbar\{position:sticky/);
  assert.match(css, /\.score-tab\.on/);
  assert.match(app, /bindScoreTabs\(root\)/);
});

test('country: search filter, popular preload, page, rust command paced+cached', () => {
  assert.match(app, /\['country', 'Country'\]/);
  assert.match(app, /SCORE_POPULAR_COUNTRIES/);
  assert.match(app, /function openScoreCountry\(id, seed\)/);
  assert.match(app, /invoke\('get_sofascore_country', \{ id \}\)/);
  assert.match(app, /data-country-id/);
  assert.match(rs, /pub async fn get_sofascore_country/);
  assert.match(rs, /category\/\{id\}\/unique-tournaments/);
  assert.match(rs, /category\/\{id\}\/scheduled-events\/\{today\}/);
  assert.match(rs, /"countries"/);
  const country = rs.slice(rs.indexOf('pub async fn get_sofascore_country'),
    rs.indexOf('pub fn normalize_squad'));
  assert.match(country, /from_millis\(400\)/);
  assert.match(country, /is_challenge_error/);
  assert.match(country, /read_extra_cache/);
  assert.match(main, /get_sofascore_country/);
});

test('hand drag: trending row wheel, featured swipe only, snap, pause/resume', () => {
  assert.match(app, /function bindDragScroll\(row\)/);
  assert.match(app, /bindDragScroll\(host\.querySelector\('\.score-trending-row'\)\)/);
  assert.match(app, /suppressUntil = Date\.now\(\) \+ 400/);
  assert.match(app, /dx <= -48\) go\(index \+ 1\)/);
  assert.match(app, /dx >= 48\) go\(index - 1\)/);
  assert.doesNotMatch(app, /wheelAcc/); // featured wheel removed 2027-01-02: page scrolls
  assert.match(app, /auto-rotate resumes/);
  assert.match(css, /\.score-trending-row\{scroll-snap-type:x proximity/);
  assert.match(css, /\.score-trend-card\{scroll-snap-align:start\}/);
  assert.match(css, /\.featured\{cursor:grab\}/);
});

test('crest initials fallback: img transparent until loaded, never empty', () => {
  const fn = app.slice(app.indexOf('function scoreCrestHtml'),
    app.indexOf('function renderScores'));
  assert.match(fn, /<img src=/);
  assert.match(fn, /score-crest-text/);
  assert.match(fn, /scoreCrestText\(name\)/);
  assert.match(fn, /onload="this\.classList\.add\(\\'loaded\\'\)"/);
  assert.match(fn, /onerror="this\.remove\(\)"/);
  assert.match(styles, /\.score-crest img \{[^}]*opacity: 0;/);
  assert.match(styles, /\.score-crest img\.loaded \{ opacity: 1; \}/);
  assert.match(css, /\.player-photo img\{opacity:0/);
  assert.match(css, /\.player-photo img\.loaded\{opacity:1\}/);
});

test('version 2.0.22 stamps', () => {
  const conf = JSON.parse(fs.readFileSync(
    path.join(root, 'src-tauri/tauri.conf.json'), 'utf8').replace(/\r\n/g, '\n'));
  assert.equal(conf.version, '2.0.22');
});
