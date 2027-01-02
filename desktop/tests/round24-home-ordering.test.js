// Round 24 (v2.0.10 local): Home ordering — top league/event
// matches always on top, every source (all five render Home
// through renderEvents).
// Tiers: World Cup, major continental national, UCL, top-5
// leagues, Europa/Conference, Nations League/qualifiers, major
// domestic cups, other major Europe, Bangladesh Premier League /
// Indian Super League / IPL, other known, youth, friendlies, rest.
// Run: node --test tests/round24-home-ordering.test.js
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');

// Evaluate the real ordering helpers out of app.js. eventFollowed is
// stubbed from a set the tests control; state carries the two
// fields the helpers read.
const start = app.indexOf('function greetingForHour');
const end = app.indexOf('function updateHomeGreeting');
assert.ok(start >= 0 && end > start, 'home ordering helpers present');
let followed = new Set();
const sandbox = {
  state: { statusFilter: 'live', homeQuery: '' },
  eventFollowed: (ev) => followed.has(ev.team1.name)
    || followed.has(ev.team2.name),
};
vm.createContext(sandbox);
vm.runInContext(app.slice(start, end), sandbox);
const {
  leagueRank, compareHomeEvents, sortHomeEvents,
  orderLeagueGroups, homeHeroPick,
} = sandbox;

const ev = (id, status, mins, t1, t2, league) => ({
  id, status,
  start_timestamp: 1700000000 + mins * 60,
  tournament: { name: league },
  team1: { name: t1 }, team2: { name: t2 },
});

test('tiers: national/UCL top, top-5, Europa, cups, BPL/ISL, rest', () => {
  const shuffled = [
    'Regional League', 'Indian Super League', 'FA Cup',
    'UEFA Conference League', 'Ligue 1', 'Bundesliga', 'Serie A',
    'LaLiga', 'Premier League', 'UEFA Europa League',
    'UEFA Champions League', 'Africa Cup of Nations',
    'FIFA World Cup', 'Bangladesh Premier League', 'Eredivisie',
    'Copa del Rey', 'UEFA Nations League', 'International Friendly',
  ];
  const ordered = [...shuffled]
    .sort((a, b) => leagueRank(a) - leagueRank(b));
  assert.deepEqual(ordered, [
    'FIFA World Cup', 'Africa Cup of Nations',
    'UEFA Champions League', 'Premier League', 'LaLiga', 'Serie A',
    'Bundesliga', 'Ligue 1', 'UEFA Europa League',
    'UEFA Conference League', 'UEFA Nations League', 'FA Cup',
    'Copa del Rey', 'Eredivisie', 'Indian Super League',
    'Bangladesh Premier League', 'International Friendly',
    'Regional League',
  ]);
  // Every major national final sits between World Cup and UCL.
  for (const name of ['UEFA Euro 2028', 'Copa América',
    'AFC Asian Cup', 'CONCACAF Gold Cup', 'ICC World Cup',
    "Women's World Cup"]) {
    assert.ok(leagueRank(name) < leagueRank('UEFA Champions League')
      || name.includes('World Cup'), name);
  }
  assert.equal(leagueRank('ICC World Cup'), 0);
});

test('false positives: country words never borrow a top league', () => {
  // Bangladesh / Indian Premier League is not the English one.
  assert.equal(leagueRank('Bangladesh Premier League'), 70);
  assert.equal(leagueRank('Indian Premier League'), 70);
  assert.equal(leagueRank('Indian Super League'), 70);
  assert.equal(leagueRank('Premier League', 'Bangladesh'), 70);
  assert.equal(leagueRank('Premier League', 'England'), 30);
  assert.equal(leagueRank('Russian Premier League'), 80);
  // Serie A Brazil / other countries is not Italy.
  assert.equal(leagueRank('Brasileirão Série A'), 80);
  assert.equal(leagueRank('Serie A', 'Brazil'), 80);
  assert.equal(leagueRank('Serie A', 'Italy'), 32);
  assert.equal(leagueRank('Serie A'), 32);
  // Austrian Bundesliga is not Germany; EFL League One is not Ligue 1.
  assert.equal(leagueRank('Austrian Bundesliga'), 60);
  assert.equal(leagueRank('Bundesliga', 'Austria'), 60);
  assert.equal(leagueRank('EFL League One'), 80);
  assert.equal(leagueRank('Ligue 1'), 34);
  // Other Champions Leagues, second tiers, youth, qualifiers.
  assert.equal(leagueRank('AFC Champions League Elite'), 60);
  assert.equal(leagueRank('CAF Champions League'), 80);
  assert.equal(leagueRank("UEFA Women's Champions League"), 60);
  assert.equal(leagueRank('LaLiga Hypermotion'), 80);
  assert.equal(leagueRank('Primera División', 'Argentina'), 80);
  assert.equal(leagueRank('FIFA U20 World Cup'), 90);
  assert.equal(leagueRank('UEFA Euro U21'), 90);
  assert.equal(leagueRank('World Cup Qualification'), 45);
  assert.equal(leagueRank('Champions League Qualification'), 45);
  assert.equal(leagueRank('Premier League 2'), 90);
});

test('live order: tier, then kickoff; followed only inside a tier', () => {
  followed = new Set(['Smalltown FC']);
  const live = [
    ev('a', 'live', -20, 'Smalltown FC', 'Village United', 'Regional League'),
    ev('b', 'live', -15, 'Arsenal', 'Tottenham', 'Premier League'),
    ev('c', 'live', -80, 'Liverpool', 'Man City', 'Premier League'),
    ev('d', 'live', -65, 'Real Madrid', 'Bayern', 'UEFA Champions League'),
    ev('e', 'live', -90, 'Argentina', 'France', 'FIFA World Cup'),
    ev('f', 'live', -35, 'Dhaka Abahani', 'Kings', 'Bangladesh Premier League'),
  ];
  // Followed Smalltown (tier 100) stays below every top league;
  // inside the Premier League the earlier kickoff (further along)
  // comes first.
  assert.deepEqual(Array.from(sortHomeEvents(live, 'live'), (x) => x.id),
    ['e', 'd', 'c', 'b', 'f', 'a']);
  // Followed inside the same tier beats an earlier kickoff.
  followed = new Set(['Arsenal']);
  assert.deepEqual(Array.from(sortHomeEvents(live, 'live'), (x) => x.id),
    ['e', 'd', 'b', 'c', 'f', 'a']);
  followed = new Set();
});

test('upcoming soonest in tier; ended recent in tier, tier first', () => {
  const upcoming = [
    ev('a', 'upcoming', 300, 'Harbour', 'Portside', 'Regional League'),
    ev('b', 'upcoming', 240, 'Kerala', 'Bengaluru', 'Indian Super League'),
    ev('c', 'upcoming', 180, 'Sociedad', 'Valencia', 'Copa del Rey'),
    ev('d', 'upcoming', 120, 'Man United', 'Chelsea', 'Premier League'),
    ev('e', 'upcoming', 90, 'Brazil', 'Germany', 'FIFA World Cup'),
    ev('f', 'upcoming', 60, 'Arsenal', 'Everton', 'Premier League'),
  ];
  assert.deepEqual(Array.from(sortHomeEvents(upcoming, 'upcoming'), (x) => x.id),
    ['e', 'f', 'd', 'c', 'b', 'a']);
  const ended = [
    ev('a', 'ended', -200, 'Arsenal', 'Liverpool', 'Premier League'),
    ev('b', 'ended', -500, 'Spain', 'Italy', 'UEFA Euro 2028'),
    ev('c', 'ended', -100, 'Chelsea', 'Spurs', 'Premier League'),
    ev('d', 'ended', -50, 'Smalltown', 'Harbour', 'Regional League'),
  ];
  // Euro (older) still above Premier League; inside the league the
  // most recent result first.
  assert.deepEqual(Array.from(sortHomeEvents(ended, 'ended'), (x) => x.id),
    ['b', 'c', 'a', 'd']);
  // Deterministic total order: equal rows never reshuffle.
  const x = ev('x', 'live', -30, 'A Team', 'B Team', 'Regional League');
  const y = ev('y', 'live', -30, 'A Team', 'B Team', 'Regional League');
  assert.ok(compareHomeEvents(x, y, 'live') < 0);
  assert.ok(compareHomeEvents(y, x, 'live') > 0);
});

test('groups: tier order, rows sorted inside, followed tie-break', () => {
  followed = new Set(['Village United']);
  const g = (name, items) => ({ name, items });
  const ordered = orderLeagueGroups([
    g('Regional League', [
      ev('a', 'live', -10, 'Harbour', 'Portside', 'Regional League'),
      ev('b', 'live', -40, 'Smalltown', 'Village United', 'Regional League'),
    ]),
    g('Bangladesh Premier League', [
      ev('c', 'live', -35, 'Dhaka Abahani', 'Kings', 'Bangladesh Premier League'),
    ]),
    g('Premier League', [
      ev('d', 'live', -15, 'Arsenal', 'Tottenham', 'Premier League'),
      ev('e', 'live', -80, 'Liverpool', 'Man City', 'Premier League'),
    ]),
    g('UEFA Champions League', [
      ev('f', 'live', -65, 'Real Madrid', 'Bayern', 'UEFA Champions League'),
    ]),
    g('Another League', [
      ev('h', 'live', -5, 'North', 'South', 'Another League'),
    ]),
  ]);
  // Regional League (followed team inside) beats Another League in
  // the same tier 100, but never jumps a ranked league.
  assert.deepEqual(Array.from(ordered, (x) => x.name), [
    'UEFA Champions League', 'Premier League',
    'Bangladesh Premier League', 'Regional League', 'Another League',
  ]);
  assert.deepEqual(Array.from(ordered[1].items, (x) => x.id), ['e', 'd']);
  assert.deepEqual(Array.from(ordered[3].items, (x) => x.id), ['b', 'a']);
  followed = new Set();
});

test('featured head is the strict top of the live order', () => {
  const live = [
    ev('a', 'live', -20, 'Smalltown', 'Village', 'Regional League'),
    ev('b', 'live', -15, 'Arsenal', 'Tottenham', 'Premier League'),
    ev('c', 'live', -80, 'Liverpool', 'Man City', 'Premier League'),
    ev('d', 'live', -65, 'Real Madrid', 'Bayern', 'UEFA Champions League'),
    ev('e', 'live', -90, 'Argentina', 'France', 'FIFA World Cup'),
  ];
  assert.deepEqual(Array.from(homeHeroPick(live), (x) => x.id), ['e', 'd', 'c']);
  sandbox.state.homeQuery = 'arsenal';
  assert.deepEqual(Array.from(homeHeroPick(live)), []);
  sandbox.state.homeQuery = '';
});

test('renderEvents: featured + sections sorted, all five sources', () => {
  const render = app.slice(app.indexOf('function renderEvents()'),
    app.indexOf('const HOME_CACHE_KEY'));
  // Featured = hero head + remaining live + upcoming, all sorted.
  assert.match(render, /sortHomeEvents\(byStatus\.live \|\| \[\], 'live'\)/);
  assert.match(render, /homeHeroPick\(liveSorted\)/);
  assert.match(render, /sortHomeEvents\(byStatus\.upcoming \|\| \[\], 'upcoming'\)/);
  assert.match(render, /\.slice\(0, 8\)/);
  // Sections group through the same ordering helper.
  assert.match(render, /orderLeagueGroups\(\[\.\.\.groups\.values\(\)\]\)/);
  // All five sources get Live/Upcoming/Ended through one renderEvents
  // for CrexiFy, MaxLIV, PlayZ, MEDA+ and LivXow.
  assert.match(render, /sourceHasSections\(\)\s*\n?\s*\? \[\['live', 'Live'\], \['upcoming', 'Upcoming'\], \['ended', 'Ended'\]\]\s*\n?\s*: \[\['live', ''\]\]/);
  for (const src of ['crexify', 'maxliv', 'playz', 'meda', 'livxow']) {
    assert.ok(app.includes(src + ':'), src);
  }
  assert.match(app, /invoke\('get_live_events', \{ force: !!force, source: src \}\)/);
  // Followed teams no longer pin above top leagues in the filter.
  const filtered = app.slice(app.indexOf('function filteredEvents'),
    app.indexOf('// --- row scores'));
  assert.doesNotMatch(filtered, /pinFollowedEvents\(list\.filter/);
  // Scores groups/trending use the same rank, country-aware.
  assert.match(app, /leagueRank\(a\.league\.name, a\.league\.country\)/);
});

test('mock rich fixture is scrambled, demo-labelled, both shapes', () => {
  assert.match(app, /mockHome'\) === 'rich'/);
  const fixture = app.slice(app.indexOf("mockHome') === 'rich'"),
    app.indexOf('// Default-source fixture'));
  // Feed order puts the small league before the World Cup, so a
  // correctly ordered Home proves the sort, not the feed.
  assert.ok(fixture.indexOf('Regional League')
    < fixture.indexOf('FIFA World Cup'));
  assert.ok(fixture.includes('Bangladesh Premier League'));
  assert.ok(fixture.includes('Brasileirão Série A'));
  assert.ok(fixture.indexOf('Flamengo') > fixture.indexOf('Regional League'));
  assert.match(app, /demo data \(no desktop shell\)/);
});

test('team Matches: consecutive competition boxes, Next+Previous', () => {
  // Evaluate the real grouping helper with a scoreLeague stub in
  // the real payload shape.
  const gStart = app.indexOf('function subMatchGroups');
  const gEnd = app.indexOf('function groupedSubMatchHtml');
  assert.ok(gStart >= 0 && gEnd > gStart);
  const gSandbox = {
    asArray: (v) => (Array.isArray(v) ? v : []),
    scoreLeague: (m) => ({ name: m.league.name,
      country: m.league.country || '', round: m.league.round || '',
      tournamentId: m.league.tournamentId || null, logo: '' }),
  };
  vm.createContext(gSandbox);
  vm.runInContext(app.slice(gStart, gEnd), gSandbox);
  const row = (id, league, round, country) => ({
    sofascoreId: id, league: { name: league, round, country } });
  // Next (soonest first): LaLiga R19+R20 merge into one box even
  // though the round differs; LaLiga again after UCL/Copa is its
  // own box again — chronology is never re-sorted by competition.
  const next = gSandbox.subMatchGroups([
    row(1, 'LaLiga', 'Round 19', 'Spain'),
    row(2, 'LaLiga', 'Round 20', 'Spain'),
    row(3, 'UEFA Champions League', 'League phase', 'Europe'),
    row(4, 'Copa del Rey', 'Round of 16', 'Spain'),
    row(5, 'LaLiga', 'Round 21', 'Spain'),
    row(6, 'Supercopa de España', 'Semi-final', 'Spain'),
  ]);
  assert.deepEqual(Array.from(next, (g) => g.league.name), [
    'LaLiga', 'UEFA Champions League', 'Copa del Rey', 'LaLiga',
    'Supercopa de España',
  ]);
  assert.deepEqual(Array.from(next[0].rows, (r) => r.sofascoreId), [1, 2]);
  // A box spanning rounds drops the round label; a single-round
  // box keeps it.
  assert.equal(next[0].league.round, '');
  assert.equal(next[3].league.round, 'Round 21');
  // Previous (most recent first): same consecutive rule.
  const prev = gSandbox.subMatchGroups([
    row(7, 'LaLiga', 'Round 18', 'Spain'),
    row(8, 'LaLiga', 'Round 17', 'Spain'),
    row(9, 'UEFA Champions League', 'League phase', 'Europe'),
    row(10, 'Copa del Rey', 'Round of 32', 'Spain'),
  ]);
  assert.deepEqual(Array.from(prev, (g) => g.league.name),
    ['LaLiga', 'UEFA Champions League', 'Copa del Rey']);
  assert.deepEqual(Array.from(prev[0].rows, (r) => r.sofascoreId), [7, 8]);
  // National team rows: same helper, same boxes.
  const national = gSandbox.subMatchGroups([
    row(11, 'Friendly', '', 'World'),
    row(12, 'World Cup Qualification', 'Round 2', 'World'),
    row(13, 'World Cup Qualification', 'Round 3', 'World'),
    row(14, 'AFC Asian Cup', 'Group A', 'Asia'),
  ]);
  assert.deepEqual(Array.from(national, (g) => g.league.name),
    ['Friendly', 'World Cup Qualification', 'AFC Asian Cup']);
  assert.equal(national[1].rows.length, 2);
  assert.equal(national[1].league.round, '');
});

test('team page wiring: one page, both kinds through the boxes', () => {
  // Next/Previous toggle on the team Matches tab; one paint()
  // serves both kinds through groupedSubMatchHtml, so club and
  // national teams (same openScoreTeam page) group identically.
  assert.match(app, /data-match-kind="next">Next</);
  assert.match(app, /data-match-kind="last">Previous</);
  const bind = app.slice(app.indexOf('function bindTeamMatches'),
    app.indexOf('// Standings for every competition'));
  assert.match(bind, /next: \{ rows: asArray\(res && res\.next\)/);
  assert.match(bind, /last: \{ rows: asArray\(res && res\.last\)/);
  // Round26: chunked append through appendGroupedSubMatches
  // (groupedSubMatchHtml inside), same boxes both kinds.
  assert.match(bind, /appendGroupedSubMatches\(list, slice\)/);
  assert.equal((app.match(/function openScoreTeam/g) || []).length, 1);
  // Mock fixtures: club rounds + national variant for screenshots.
  assert.match(app, /mockTeam'\) === 'national'/);
  assert.match(app, /'World Cup Qualification', 'NS', 'Not Started', 10080/);
  assert.match(app, /'LaLiga', 'NS', 'Not Started', 2880, 'Round 19'/);
});

test('version 2.0.21 in every stamp', () => {
  const conf = JSON.parse(fs.readFileSync(
    path.join(root, 'src-tauri/tauri.conf.json'), 'utf8').replace(/\r\n/g, '\n'));
  assert.equal(conf.version, '2.0.21');
  for (const rel of ['src-tauri/Cargo.toml', 'src/index.html',
    'src/app.js', 'src/anifam-final.js']) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    assert.ok(text.includes('2.0.21'), rel);
    assert.ok(!text.includes('0.4.40'), rel + ' stale stamp');
  }
});
