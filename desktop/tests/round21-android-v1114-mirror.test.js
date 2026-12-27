// Round 21 (Android v1.1.14 mirror, PC v2.0.10, local only):
// trending/tab scroll drag-lock, fast first frame, muted notice
// kept, player click chrome unchanged, competition dropdown,
// list only (no Calendar), resume instant, Sofascore pacing +
// Retry now. Source popup already existed on PC — unchanged.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const app = read('src/app.js');
const shell = read('src/shell.js');
const player = read('src/player.js');
const html = read('src/index.html');
const css = read('src/anifam-final.css');
const styles = read('src/styles.css');
const rs = read('src-tauri/src/sofascore.rs');
const main = read('src-tauri/src/main.rs');
const conf = JSON.parse(read('src-tauri/tauri.conf.json'));
const cargo = read('src-tauri/Cargo.toml');

test('version 2.0.10 in every stamp', () => {
  assert.equal(conf.version, '2.0.10');
  assert.match(cargo, /version = "2.0.10"/);
  assert.match(app, /version: '2.0.10'/);
  assert.match(html, /id="sideVersion">2.0.10</);
  assert.match(html, /id="aboutVersion">2.0.10</);
});

test('five sources only, PlayZ default, no Durbar/Vertex revived', () => {
  const items = [...html.matchAll(/data-source="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(items, ['crexify', 'maxliv', 'playz', 'meda', 'livxow']);
  assert.match(app, /\? 'livxow' : 'playz'\),/);
  assert.doesNotMatch(html, /data-source="(durbar|vertex)"/);
});

test('drag-lock whitelist + computed overflow-x sweep', () => {
  for (const cls of ['.score-trending-row', '.score-tabbar',
    '.score-search-filters', '.row-items', '.shelf',
    '.score-table-wrap', '.wp-chips']) {
    assert.ok(shell.includes(cls), cls);
  }
  assert.match(shell, /getComputedStyle\(el\)\.overflowX/);
  assert.match(shell, /ox === 'auto' \|\| ox === 'scroll'/);
});

test('mouse drag trending/tab/date/chips, click-leak suppressed, wheel', () => {
  assert.match(app, /bindDragScroll\(host\.querySelector\('\.score-trending-row'\)\)/);
  assert.match(app, /bindDragScroll\(wrap\.querySelector\('\.score-tabbar'\)\)/);
  assert.match(app, /bindDragScroll\(els\.scoreDateStrip\)/);
  assert.match(app, /bindDragScroll\(els\.scoreChips\)/);
  const drag = app.slice(app.indexOf('function bindDragScroll'),
    app.indexOf('function featuredCarousel'));
  assert.match(drag, /suppressUntil = Date.now\(\) \+ 400/);
  assert.match(drag, /addEventListener\('wheel'/);
  assert.match(drag, /row\.scrollLeft \+= delta/);
  assert.match(drag, /\{ capture: true \}/);
});

test('player click chrome unchanged (verify only), muted notice kept', () => {
  // Current PC behaviour pinned: click toggles chrome, never pauses.
  assert.match(player, /a mouse LEFT-CLICK on\s*\n?\s*\/\/ the video NEVER pauses/);
  assert.match(player, /const handleVideoClick = \(pos\) => \{/);
  assert.match(player, /if \(els\.root\.classList\.contains\('idle'\)\) P\._wake\(\);\s*\n\s*else P\._hideChrome\(pos\);/);
  assert.match(player, /closest\('\.player-sub, \.player-bottom, \.player-shell'\)/);
  assert.match(player, /const activePointers = new Set\(\);/);
  // Muted notice stays, clear on PC.
  assert.match(player, /Started muted — press M or click the speaker to unmute/);
  assert.match(player, /err\.name === 'AbortError'/);
});

test('smooth first frame: startLevel 0, cushion kept (round29 supersedes small buffer)', () => {
  assert.match(player, /hlsConfig\.startLevel = 0;/);
  assert.match(player, /hlsConfig\.liveSyncDuration = Math\.max\(hlsConfig\.liveSyncDuration \|\| 16, 14\);/);
  assert.match(player, /hlsConfig\.maxBufferLength = Math\.max\(hlsConfig\.maxBufferLength \|\| 60, 30\);/);
  assert.match(player, /const growBuffer = \(\) => \{/);
  assert.match(player, /addEventListener\('playing', growBuffer\)/);
  // DVR + no-catch-up untouched.
  assert.match(player, /backBufferLength: 300/);
  assert.match(player, /liveCatchup: \{ enabled: false \}/);
  assert.match(player, /maxLiveSyncPlaybackRate: 1/);
  // DASH cushion start.
  assert.match(player, /delay: \{ liveDelay: preset\.liveDelay \}/);
  assert.match(player, /Math\.min\(P\._dashInitialVideoKbps\(\), 400\)/);
});

test('pointerdown prefetch on match cards', () => {
  assert.equal((app.match(/addEventListener\('pointerdown', \(\) => prefetchEvent\(ev\)/g) || []).length, 2);
});

test('source popup existing floating behaviour unchanged', () => {
  assert.match(styles, /\.source-menu \{\s*\n\s*position: fixed;/);
  assert.match(app, /function openSourceMenu/);
  assert.match(app, /document\.addEventListener\('pointerdown'/);
  assert.match(app, /e\.key === 'Escape' && isSourceMenuOpen\(\)/);
});

test('resume instant: session snapshot + home cache paint', () => {
  assert.match(app, /const SESSION_KEY = 'vertex\.session\.v1';/);
  assert.match(app, /window\.addEventListener\('pagehide', \(\) => \{ saveSession\(\);/);
  assert.match(app, /visibilitychange/);
  assert.match(app, /scoreDateOffset: state\.scoreDateOffset/);
  assert.match(app, /function restoreSession\(\)/);
  assert.match(app, /goTab\(restoredSession\.tab\)/);
  assert.match(app, /const HOME_CACHE_KEY = 'vertex\.homeCache\.v1';/);
  assert.match(app, /HOME_CACHE_V2_KEY, src, \{[\s\S]*?\}, 1500000\);/);
  assert.match(app, /function paintHomeCache\(src\)/);
  assert.match(app, /paintHomeCache\(src\);/);
  assert.match(app, /saveHomeCache\(src\);/);
});

test('competition dropdown popup replaces chips', () => {
  assert.match(app, /class="score-comp-select"/);
  assert.match(app, /class="score-comp-popup" role="dialog"/);
  assert.match(app, /All competitions/);
  assert.match(app, /score-comp-check/);
  assert.match(app, /scoreLeagueBadgeHtml\(\s*\n?\s*\{ name, country: '', logo: logoOf\(name\) \}\)/);
  assert.match(app, /compBackdrop\.hidden = false/);
  assert.match(app, /e\.target === compBackdrop/);
  assert.match(app, /onCompKey/);
  assert.doesNotMatch(app, /score-team-comp-filter[\s\S]{0,200}score-chip/);
  assert.match(css, /\.score-comp-backdrop\{position:fixed;inset:0;z-index:165/);
  assert.match(css, /\.score-comp-popup\{position:fixed;[^}]*overflow-y:auto/);
  assert.match(css, /\.score-comp-row\.on \.score-comp-check\{display:grid\}/);
});

test('list only: no Calendar in More, date strip stays, dead code removed', () => {
  assert.doesNotMatch(app, /'calendar', 'Calendar'/);
  assert.doesNotMatch(app, /function openScoreCalendar/);
  assert.doesNotMatch(app, /data-cal-offset/);
  assert.doesNotMatch(css, /\.score-cal-/);
  assert.match(html, /id="scoreDateStrip" class="score-date-strip"/);
  for (const label of ['Tables', 'Countries', 'Competitions', 'Follows', 'Alerts']) {
    assert.ok(app.includes("'" + label + "'"), label);
  }
});

test('Sofascore pacing, URL cache, SCHED_TTL 6h, breaker reset', () => {
  assert.match(rs, /const PACE: Duration = Duration::from_millis\(400\);/);
  assert.match(rs, /async fn pace\(\)/);
  assert.match(rs, /fn url_cache\(\)/);
  assert.match(rs, /fn url_ttl\(url: &str\)/);
  assert.match(rs, /url_cache_put\(url, &value\)/);
  assert.match(rs, /SCHED_TTL: Duration = Duration::from_secs\(6 \* 60 \* 60\)/);
  assert.match(rs, /pub fn reset_sofascore_breaker\(\)/);
  assert.match(rs, /manual_reset_allowed/);
  assert.match(rs, /Duration::from_secs\(120\)/);
  assert.match(main, /sofascore::reset_sofascore_breaker,/);
});

test('Retry now button bypasses cooldown once, search debounce 450ms', () => {
  assert.match(html, /id="scoreRetryNow" class="score-retry-now hidden"[^>]*>Retry now</);
  assert.match(app, /function paintScoreStatus\(\)/);
  assert.doesNotMatch(app, /if \(els\.scoreStatus\) paintScoreStatus\(\);/);
  assert.match(app, /challenge\|cooling down/);
  assert.match(app, /invoke\('reset_sofascore_breaker', \{\}\)/);
  assert.match(app, /async function retrySofascoreNow\(\)/);
  assert.match(app, /case 'reset_sofascore_breaker':/);
  assert.match(css, /\.score-retry-now\.hidden\{display:none\}/);
  assert.match(app, /\}, 450\);/);
  assert.match(app, /q\.length < 3/);
  assert.doesNotMatch(app, /function prefetchAdjacentScores/);
  assert.match(app, />= 180000\) loadScores\(true\);/);
});
