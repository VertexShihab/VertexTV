// Round 23 (2026-12-24 PC): Scores schedule grouped by
// competition box — league icon + name header left, clean
// team-vs-team rows below. Club + national all kept, league
// icon one fixed size. Version stays 2.0.10, local only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');

test('competition box header: icon + name left, rows below', () => {
  assert.match(app, /function scoreCompetitionHeadHtml\(league\)/);
  const head = app.slice(app.indexOf('function scoreCompetitionHeadHtml'),
    app.indexOf('function scoreCrestText'));
  assert.match(head, /scoreLeagueBadgeHtml\(league\)/);
  assert.match(head, /score-league-name/);
  assert.match(app, /sec\.innerHTML = scoreCompetitionHeadHtml\(g\.league\)/);
  assert.match(app, /sec\.appendChild\(scoreRow\(it, true\)\)/);
  assert.match(css, /\.score-group\{[^}]*border:1px solid var\(--line\)/);
  assert.match(css, /\.score-group-head\{[^}]*justify-content:flex-start/);
  assert.match(css, /\.score-group \.score-row\{[^}]*background:transparent/);
});

test('sub-page lists grouped: team/player/competition/country/H2H', () => {
  assert.match(app, /function groupedSubMatchHtml\(rows\)/);
  assert.ok((app.match(/groupedSubMatchHtml\(/g) || []).length >= 7);
  // Grouped rows drop the repeated league name from meta; the
  // box header already carries it. Clean row shape preserved.
  assert.match(app, /function subMatchRowHtml\(m, grouped\)/);
  assert.match(app, /!grouped && it\.league\.name/);
  assert.match(app, /function scoreRow\(it, grouped\)/);
  assert.match(css, /\.score-comp-group\{[^}]*border:1px solid var\(--line\)/);
});

test('national competitions never filtered, club alongside', () => {
  for (const [id, name] of [[1468, 'World'], [1466, 'Africa'],
    [1467, 'Asia'], [1470, 'South America'],
    [1469, 'North & Central America'], [1471, 'Oceania']]) {
    assert.ok(rs.includes(`(${id}, "${name}")`), name);
    assert.match(rs, new RegExp('SCHED_CATEGORY_IDS[\\s\\S]{0,200}' + id));
  }
  assert.match(rs, /fn national_categories_never_filtered/);
  // Mock schedule carries national rows beside club rows.
  assert.match(app, /'World Cup', 'World'/);
  assert.match(app, /'Africa Cup of Nations', 'Africa'/);
});

test('league icon fixed size everywhere, never huge natural size', () => {
  assert.match(css, /\.score-league-badge\{flex:0 0 28px;width:28px;min-width:28px;height:28px/);
  assert.match(css, /\.score-league-badge img\{width:28px;height:28px;max-width:28px;max-height:28px\}/);
  assert.match(app, /width="28" height="28"/);
  // Dropdown keeps its smaller consistent 26px.
  assert.match(css, /\.score-comp-row \.score-league-badge\{min-width:26px;width:26px;height:26px/);
});

test('version stays 2.0.20', () => {
  const conf = JSON.parse(fs.readFileSync(
    path.join(root, 'src-tauri/tauri.conf.json'), 'utf8').replace(/\r\n/g, '\n'));
  assert.equal(conf.version, '2.0.20');
});

test('schedule detail: date left, stacked crests, score right, W/L, bell upcoming', () => {
  assert.match(app, /function scoreScheduleRowHtml\(it, grouped\)/);
  assert.match(app, /class="score-when"/);
  assert.match(app, /class="score-stack"/);
  assert.match(app, /score-stack-team/);
  assert.match(app, /score-side-score/);
  assert.match(app, /score-result-circle/);
  assert.match(app, /it\.cls\.kind !== 'ft'/);
  assert.match(app, /it\.cls\.kind === 'ns'[\s\S]{0,120}bellBtn/);
  assert.match(app, /data-bell-host/);
  assert.match(css, /\.score-row,\.score-sub-match\{display:grid;grid-template-columns:78px/);
  assert.match(css, /\.score-result-circle\.w\{background:#1a9e4b\}/);
  assert.match(css, /\.score-result-circle\.l\{background:#d92d20\}/);
  // Consecutive runs only in sub-page grouping.
  assert.match(app, /const last = groups\[groups\.length - 1\]/);
  assert.match(app, /if \(last && last\.key === key\)/);
});

test('all competition types in mock: club + national', () => {
  for (const name of ['LaLiga', 'Copa del Rey',
    'UEFA Champions League', 'Supercopa de España', 'Friendly',
    'World Cup Group E', 'World Cup Knockout']) {
    assert.ok(app.includes(name), name);
  }
});
