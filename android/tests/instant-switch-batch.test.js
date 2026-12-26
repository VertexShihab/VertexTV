// Shihab 2026-12-24 ~01:37 Dhaka: instant page switch, no
// light loading flash over playing video, final optimization,
// previous matches in batches with Load more (no lag).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (f) => fs.readFileSync('src/' + f, 'utf8');
const mobile = read('mobile.js');
const player = read('player.js');
const app = read('app.js');
const css = read('anifam-final.css');

test('page switch on pointerdown, synchronous, no double rAF', () => {
  assert.match(mobile, /addEventListener\('pointerdown'/);
  assert.match(mobile, /mNavHandled/);
  const onNav = mobile.slice(mobile.indexOf('function onNavTap'),
    mobile.indexOf('function closeSettings'));
  assert.match(onNav, /clickSideTab\(id\);/);
  assert.doesNotMatch(onNav, /requestAnimationFrame/);
  const src = mobile.slice(mobile.indexOf('function switchSourceMobile'),
    mobile.indexOf('paintSource(currentSource())'));
  assert.doesNotMatch(src, /requestAnimationFrame/);
});

test('eventList chunks do not full-sync chrome', () => {
  assert.match(mobile, /tagQueued/);
  assert.doesNotMatch(mobile,
    /new MutationObserver\(syncChromeSoon\)\.observe\(eventList/);
});

test('brief waiting stall never flashes spinner', () => {
  assert.match(player, /_waitingPaintTimer = setTimeout/);
  assert.match(player, /\}, 800\);/);
  // progress + canplay cancel the pending paint
  assert.ok((player.match(/clearTimeout\(P\._waitingPaintTimer\)/g) || [])
    .length >= 2);
  const waiting = player.slice(player.indexOf("addEventListener('waiting'"),
    player.indexOf("addEventListener('playing'"));
  assert.doesNotMatch(waiting,
    /^\s*els\.spinner\.classList\.add\('on'\);/m);
});

test('previous matches batch 30 with Load more', () => {
  assert.match(app, /PREVIOUS_MATCHES_BATCH = 30/);
  assert.match(app, /shownPrevious: PREVIOUS_MATCHES_BATCH/);
  assert.match(app, /rows\.slice\(0, reg\.shownPrevious/);
  assert.match(app, /data-match-load-more/);
  assert.match(app, /Load more matches \('/);
  assert.match(css, /\.score-load-more\{/);
  assert.match(css,
    /\.score-comp-group\{content-visibility:auto/);
});

test('sofascore speed: pace, parallel, cache paint, no burst', () => {
  const rust = fs.readFileSync('src-tauri/src/sofascore.rs', 'utf8');
  assert.match(rust, /from_millis\(120\)/);
  assert.match(rust, /Semaphore::new\(3\)/);
  assert.match(rust, /live_task/);
  assert.match(app, /paintScoresCache\(\)/);
  assert.match(app, /saveScoresCache\(\)/);
  assert.match(app, /vertex\.scoresCache\.v1/);
});
