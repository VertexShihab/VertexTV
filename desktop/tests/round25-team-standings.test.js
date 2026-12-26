const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');
const main = fs.readFileSync(path.join(root, 'src-tauri/src/main.rs'), 'utf8').replace(/\r\n/g, '\n');

test('dedicated team standings command, every competition, no cap', () => {
  assert.match(rs, /pub async fn get_sofascore_team_standings/);
  assert.match(main, /sofascore::get_sofascore_team_standings/);
  assert.match(app, /invoke\('get_sofascore_team_standings'/);
  assert.match(app, /case 'get_sofascore_team_standings': \{/);
  const fn = app.slice(app.indexOf('async function loadTeamStandings'),
    app.indexOf('// Top players from'));
  assert.doesNotMatch(fn, /slice\(0, 6\)/);
  assert.doesNotMatch(fn, /get_sofascore_competition/);
  assert.doesNotMatch(app, /let teamStandingsLoading/);
});

test('one box per competition, click opens competition, cup honest', () => {
  assert.match(app, /data-comp-standings/);
  assert.match(app, /score-standing-head" data-comp-id/);
  assert.match(rs, /cup format/);
  assert.match(rs, /fetch_standings_detailed/);
  assert.match(css, /\.score-standing-head\{/);
});

test('empty competition list refetches unique-tournaments, cache fallback', () => {
  const cmd = rs.slice(rs.indexOf('pub async fn get_sofascore_team_standings'),
    rs.indexOf('pub fn is_cup_name'));
  assert.match(cmd, /unique-tournaments/);
  assert.match(cmd, /team-standings-\{id\}/);
  assert.match(cmd, /read_extra_cache/);
});
