// Round 17 (2026-12-23 PC screenshot v0.4.35): Scores search
// bar black band + washed placeholder, and preloaded Barcelona
// click -> generic "Could not load this from Sofascore".
// Team fetch is info-first paced (no 4-wide burst into a
// rate-limit challenge), partial pages render with a note,
// errors carry the real reason, and the clicked team's name
// seeds the hero so the page is never a blank "Team".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(
  path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');

test('search bar: no black band, glass pill, focus ring, clear', () => {
  assert.match(css, /\.score-headbar\{background:transparent/);
  assert.match(css, /\.score-search:focus-within\{border-color:var\(--accent\)/);
  assert.match(css, /\.score-search input::placeholder\{color:var\(--muted\);opacity:1/);
  assert.match(html, /id="scoreSearchClear"/);
  assert.match(html, /placeholder="Team, player, competition or country…"/);
  assert.match(app, /syncScoreSearchClear/);
});

test('search typing: session cache, gentler debounce', () => {
  assert.match(app, /scoreSearchCache/);
  assert.match(app, /\}, 400\);/);
});

test('team fetch: info-first paced, no 4-wide burst', () => {
  const team = rs.slice(rs.indexOf('pub async fn get_sofascore_team'),
    rs.indexOf('pub async fn get_sofascore_player'));
  assert.doesNotMatch(team, /tokio::join!\(\s*get_json\(&client, &base\)/);
  assert.match(team, /let info = get_json\(&client, &base\)\.await;/);
  assert.match(team, /is_challenge_error\(e\)/);
  assert.match(team, /from_millis\(400\)/);
  assert.match(team, /"partial": partial/);
  assert.match(team, /Sofascore team failed: \{e\}/);
});

test('team page: seed hero, partial note, honest error detail', () => {
  assert.match(app, /function openScoreTeam\(id, seed\)/);
  assert.match(app, /data-suggest-name/);
  assert.match(app, /res\.partial/);
  assert.match(app, /rate-limiting this connection/);
  assert.match(app, /score-error-detail/);
});

test('mock team respects clicked id (Barcelona is Barcelona)', () => {
  assert.match(app, /String\(args\.id\) === '2817'/);
  assert.match(app, /name: 'FC Barcelona'/);
});
