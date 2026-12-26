// VertexTV round 14 (v0.4.35): Scores load-failure fix +
// Favourites dedicated page.
// Run: node --test tests/round14-scores-favourites.test.js
//
// 2026-12-23 evidence: Sofascore answered HTTP 403
// {"error":{"code":403,"reason":"challenge"}} (VM re-probe; the
// user's PC Scores page was empty the same way), ESPN's curated
// leagues had ~0 events that day, cached Sofascore was never
// asked, and the error card painted over a duplicate
// "No live scores right now" quiet-empty. Livescore's public
// date endpoint answered 200 (28 stages / 71 events).
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const html = read('src/index.html');
const css = read('src/styles.css');
const shell = read('src/shell.js');
const anifam = read('src/anifam-final.js');
const main = read('src-tauri/src/main.rs');
const sofa = read('src-tauri/src/sofascore.rs');
const live = read('src-tauri/src/livescore.rs');
const espn = read('src-tauri/src/espn.rs');

test('Rust: Livescore module + commands registered, probed endpoint', () => {
  assert.match(main, /mod livescore;/);
  assert.match(main, /livescore::get_livescore_scores,/);
  assert.match(main, /livescore::get_livescore_scores_cached,/);
  assert.match(live,
    /prod-public-api\.livescore\.com\/v1\/api\/app\/date\/soccer\/\{date\}\/6\?countryCode=BD&locale=en/);
  // Crest host verified 200; relative Img only, initials fallback.
  assert.match(live, /lsm-static-prod\.livescore\.com\/medium\//);
  assert.match(live, /img\.contains\(":\/\/"\)/);
  // Same normalized shape + per-date last-good + mem/single-flight.
  assert.match(live, /"livescoreId"/);
  assert.match(live, /livescore_scores_\{date\}\.json/);
  assert.match(live, /fn flight_lock/);
  assert.match(live, /allow_cache/);
  // Eps mapping incl. postponed / after-penalties / HT / minute.
  for (const eps of ['"NS"', '"FT"', '"HT"', '"AP"', '"AET"']) {
    assert.ok(live.includes(eps), eps);
  }
  assert.match(live, /starts_with\("postp"\)/);
  // Esd is expressed at UTC+6 (the /6 path segment).
  assert.match(live, /\+06:00/);
});

test('Rust: Sofascore challenge breaker + essential categories 1-wide', () => {
  assert.match(sofa, /CHALLENGE_COOLDOWN: Duration = Duration::from_secs\(15 \* 60\)/);
  assert.match(sofa, /fn breaker_blocked/);
  assert.match(sofa, /fn is_challenge\(status: u16, body: &str\)/);
  // Gate inside get_json: no network while cooling down.
  const getJson = sofa.slice(sofa.indexOf('async fn get_json'),
    sofa.indexOf('/// Memory cache:'));
  assert.match(getJson, /breaker_open\(\)/);
  assert.match(getJson, /cooling down, retry in/);
  assert.match(getJson, /breaker_trip\(\)/);
  assert.match(getJson, /Accept-Language/);
  // Whole-sport one call first; category burst only non-challenge fallback.
  const fetch = sofa.slice(sofa.indexOf('async fn fetch_sofascore_scores'),
    sofa.indexOf('/// Detail memory cache'));
  assert.doesNotMatch(fetch, /sport\/football\/scheduled-events/);
  assert.match(fetch, /SCHED_CATEGORY_IDS\.contains\(id\)/);
  assert.match(fetch, /Semaphore::new\(1\)/);
});

test('ESPN: verified extra slugs added (gre/rsa/sco.2/ksa)', () => {
  for (const slug of ['gre.1', 'rsa.1', 'sco.2', 'ksa.1']) {
    assert.ok(espn.includes(`"${slug}"`), slug);
  }
});

test('frontend: single error state, no duplicate quiet-empty', () => {
  assert.match(app, /scoresLoadFailed: false/);
  assert.match(app,
    /state\.scoresLoadFailed = offset === 0 && !state\.scoresData\.length;/);
  const render = app.slice(app.indexOf('function renderScores()'),
    app.indexOf('// --- match page'));
  assert.match(render,
    /if \(!total && state\.scoresLoadFailed && !data\.length/);
  assert.match(render, /never paint the quiet-empty/);
  // The quiet-empty itself still exists for honest empty states.
  assert.match(render, /No live scores right now\./);
});

test('frontend: auto-retry backoff persists across repaints', () => {
  assert.match(anifam, /RETRY_STEPS = \[10, 30, 60, 120\]/);
  assert.match(anifam, /retryStepByHost = new WeakMap\(\)/);
  assert.match(anifam, /retryStepByHost\.set\(opts\.host, step\)/);
  // Manual retry resets the step (the user's own click).
  assert.match(anifam, /step = 0;\s*\n\s*if \(opts\.host\) retryStepByHost\.set\(opts\.host, 0\);/);
});

test('frontend: Livescore rows get the honest detail note', () => {
  assert.match(app, /Livescore row — no lineups or ratings/);
  assert.match(app, /mockLivescoreFail/);
  assert.match(app, /livescoreId: id/);
});

test('Favourites: dedicated page, no hold/toggle filter anywhere', () => {
  // Sidebar item is a real tab now (Ctrl+6), not a toggle.
  assert.match(html, /data-tab="favourites"[^>]*title="Favourites \(Ctrl\+6\)"/);
  assert.doesNotMatch(html, /btnFavFilter/);
  assert.doesNotMatch(app, /favOnly|favFilter|syncFavBtn/);
  assert.match(shell, /'6': 'favourites'/);
  assert.match(html, /id="view-favourites"/);
  assert.match(html, /id="favList"/);
  assert.match(app, /favourites: 'view-favourites'/);
  // switchTab paints it and fetches missing lists behind it.
  assert.match(app, /if \(tab === 'favourites'\) \{\s*\n\s*\/\/ Dedicated page/);
  assert.match(app, /renderFavouritesPage\(\);/);
  // Home/Channels filtering by favourites is gone.
  assert.doesNotMatch(app, /state\.favourites\.has\('ev:' \+ ev\.id\)\) return false/);
});

test('Favourites: grouped list, click plays/opens, star removes', () => {
  const page = app.slice(app.indexOf('function favouritesGroups()'),
    app.indexOf('// Backup carries favourites'));
  for (const group of ['Favourite teams', 'Matches', 'Channels',
    'Highlights', 'IPTV', 'Custom playlists']) {
    assert.ok(page.includes(`push('${group}'`), group);
  }
  // Same play/open paths as each item's home surface.
  assert.match(page, /playEventFastest\(ev\)/);
  assert.match(page, /openChannelStreams\(ch,/);
  assert.match(page, /playHighlight\(h\)/);
  assert.match(page, /playIptvItem\(iptvFavItem\(fav\)/);
  assert.match(page, /playCustomEntry\(pl, entry, idx\)/);
  // Removal uses each store's own toggle/remove.
  assert.match(page, /toggleFollowTeam\(team\)/);
  assert.match(page, /toggleFavourite\(key\)/);
  assert.match(page, /toggleIptvFav\(iptvFavItem\(fav\)/);
  assert.match(page, /removeChannelFromCustomPlaylist\(pl\.id, entry\.key\)/);
  // Honest empty + not-in-list rows, nothing silently dropped.
  assert.match(app, /No favourites yet\./);
  assert.match(page, /not in the current source list/);
  assert.match(page, /push\('Saved'/);
  // Star add/remove actions elsewhere stay (kebab menus).
  assert.match(app, /label: on \? 'Unfavourite' : 'Favourite'/);
  // Theme-token row styling, no hard-coded colours.
  assert.match(css, /\.fav-main \{[^}]*color: var\(--text\)/);
  assert.match(css, /\.fav-remove \{[^}]*color: var\(--amber\)/);
});

test('Favourites: stored keys preserved, backup carries all four', () => {
  // Same localStorage keys as before the redesign.
  assert.match(app, /localStorage\.getItem\('vertex\.favs'\)/);
  assert.match(app, /const IPTV_FAV_KEY = 'vertex\.iptvFavs';/);
  assert.match(app, /const FOLLOW_KEY = 'vertex\.followedTeams';/);
  assert.match(app, /const CUSTOM_PL_KEY = 'vertex\.customPlaylists';/);
  // Export injects, import unions (never deletes).
  assert.match(app, /bundle\.favourites = collectFavouritesBackup\(\);/);
  assert.match(app, /mergeFavouritesBackup\(parsed\.favourites\)/);
  const merge = app.slice(app.indexOf('function mergeFavouritesBackup'),
    app.indexOf('// Test / integrator hook for the W7'));
  assert.match(merge, /!state\.favourites\.has\(key\)/);
  assert.match(merge, /!isFollowedTeam\(team\)/);
  assert.match(merge, /if \(iptvFavs\[key\]\) return;/);
  assert.match(merge, /normalizeCustomPlaylists\(data\.customPlaylists\)/);
  assert.doesNotMatch(merge, /\.delete\(|removeItem/);
});

test('version 2.0.1 in every stamp', () => {
  const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
  assert.equal(conf.version, '2.0.1');
  assert.match(read('src-tauri/Cargo.toml'), /^version = "2\.0\.1"$/m);
  assert.match(html, /id="sideVersion">2\.0\.1</);
  assert.match(html, /id="aboutVersion">2\.0\.1</);
  assert.doesNotMatch(app, /0\.4\.32/);
  assert.doesNotMatch(read('src/anifam-final.js'), /0\.4\.32/);
});

test('PlayZ TV is the default source, saved source respected', () => {
  assert.match(app,
    /\? localStorage\.getItem\('vertex\.source'\)\s*\n\s*: \(localStorage\.getItem\('vertex\.source'\) \? 'livxow' : 'playz'\),/);
  assert.match(app, /Default PlayZ TV on first launch/);
  // First paint already names PlayZ (syncSourceUi corrects it
  // from a saved source at wiring time).
  assert.match(html, /id="sourceName">PlayZ TV</);
  assert.match(html,
    /class="source-menu-item active" data-source="playz"/);
  // Switching still persists the user's choice.
  assert.match(app, /localStorage\.setItem\('vertex\.source', next\)/);
});
