// VertexTV — source switch (five sources incl. LivXow) tests.
// Run: node --test tests/source-switch.test.js   (no deps)
//
// Static assertions over the D3 markup / CSS / wiring (sidebar
// bottom above Settings, swap SVG + active name + chevron, menu
// above with a dot on the active source), persistence, source passed
// in every feed invoke, the lazy CrexiFy category loader, Highlights
// visibility, cache clearing, and the mock fixtures.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');

test('markup: five sources, PlayZ active by default', () => {
  const foot = html.indexOf('class="side-foot"');
  const sw = html.indexOf('id="sourceSwitch"');
  const settings = html.indexOf('data-tab="settings"');
  assert.ok(foot >= 0 && sw > foot, 'source switch inside .side-foot');
  assert.ok(sw < settings, 'source switch above Settings');
  const block = html.slice(sw, settings);
  assert.match(block, /<svg[^>]*>[\s\S]*M4 7h13[\s\S]*M20 17H7/);
  assert.match(block, /id="sourceName">PlayZ TV</);
  assert.match(block, /class="source-chev"/);
  assert.match(block, /data-source="crexify"[^>]*role="menuitemradio"[^>]*aria-checked="false"/);
  assert.match(block, /data-source="maxliv"[^>]*role="menuitemradio"[^>]*aria-checked="false"/);
  assert.match(block, /data-source="playz"[^>]*role="menuitemradio"[^>]*aria-checked="true"/);
  assert.match(block, /data-source="meda"[^>]*role="menuitemradio"[^>]*aria-checked="false"/);
  assert.match(block, /data-source="livxow"[^>]*role="menuitemradio"[^>]*aria-checked="false"/);
  assert.match(block, /<span>CrexiFy TV<\/span>/);
  assert.match(block, /<span>MaxLIV<\/span>/);
  assert.match(block, /<span>PlayZ TV<\/span>/);
  assert.match(block, /<span>MEDA\+<\/span>/);
  assert.match(block, /<span>LivXow<\/span>/);
  assert.doesNotMatch(block, /data-source="(vertex|durbar)"/);
  assert.equal((block.match(/class="source-dot"/g) || []).length, 5, 'dot per source');
});

test('CSS: menu above (fixed, unclippable), dot marks active, collapsed icon-only', () => {
  assert.match(css, /\.source-menu \{[^}]*position: fixed/);
  assert.match(css, /\.source-menu-item\.active \.source-dot \{[^}]*background: var\(--brand\)/);
  assert.match(css, /body\.sidebar-collapsed \.source-btn \.nav-lbl,\s*\nbody\.sidebar-collapsed \.source-chev \{ display: none; \}/);
  assert.match(css, /body\.sidebar-collapsed \.source-btn \{ justify-content: center/);
});

test('state.source persisted as vertex.source, default PlayZ TV', () => {
  assert.match(app, /source: \['crexify', 'maxliv', 'playz', 'meda', 'livxow'\]\.includes\(localStorage\.getItem\('vertex\.source'\)\)\s*\n\s*\? localStorage\.getItem\('vertex\.source'\)\s*\n\s*: \(localStorage\.getItem\('vertex\.source'\) \? 'livxow' : 'playz'\),/);
  assert.match(app, /localStorage\.setItem\('vertex\.source', next\)/);
  assert.match(app, /const SOURCE_NAMES = \{ crexify: 'CrexiFy TV', maxliv: 'MaxLIV', playz: 'PlayZ TV', meda: 'MEDA\+', livxow: 'LivXow' \}/);
  assert.match(app, /function sourceHasHighlights\(src\) \{ const s = src \|\| state\.source; return s === 'crexify' \|\| s === 'maxliv' \|\| s === 'playz' \|\| s === 'meda' \|\| s === 'livxow'; \}/);
});

test('menu behaviour: toggle, Esc/outside close, keyboard, anchored above', () => {
  const start = app.indexOf('function syncSourceUi()');
  const end = app.indexOf('/* --- page search boxes');
  assert.ok(start >= 0 && end > start);
  const block = app.slice(start, end);
  assert.match(block, /els\.btnSource\.addEventListener\('click'/);
  assert.match(block, /document\.addEventListener\('pointerdown'/);
  assert.match(block, /e\.key === 'Escape' && isSourceMenuOpen\(\)/);
  assert.match(block, /e\.key === 'ArrowDown' \|\| e\.key === 'ArrowUp'/);
  assert.match(block, /aria-expanded', 'true'/);
  // Slice 3B: AniFam anchored-menu clamp is 12px, max-height viewport-24.
  assert.match(block, /style\.bottom = Math\.max\(12, window\.innerHeight - r\.top \+ 8\)/);
  assert.match(block, /style\.maxHeight = Math\.max\(160, window\.innerHeight - 24\)/);
});

test('switch clears source caches, resets filters, reloads, toasts', () => {
  const start = app.indexOf('function clearSourceCaches()');
  const end = app.indexOf('function switchSource(next)');
  const clear = app.slice(start, end);
  for (const frag of [
    'state.events = { live: [], upcoming: [], ended: [] }',
    'state.channels = []',
    'state.channelDirs = []',
    'state.channelLazyLoading.clear()',
    'state.channelLazyLoaded.clear()',
    'state.highlights = []',
    'state.heroScores = {}',
    'state.loaded.home = false',
    'state.loaded.channels = false',
    'state.loaded.highlights = false',
    'delete prefetchCache[k]',
    "k.startsWith('krira:')",
    "state.sportFilter = 'all'",
    "state.channelCategory = 'all'",
    'gsLazyDone = false',
  ]) assert.ok(clear.includes(frag), 'clearSourceCaches: ' + frag);
  const sw = app.slice(end, app.indexOf("if (els.btnSource && els.sourceMenu)"));
  assert.match(sw, /toast\(`Source: \$\{sourceName\(\)\}`\)/);
  assert.match(sw, /loadEvents\(true\)/);
  assert.match(sw, /state\.tab === 'channels' && sourceHasChannels\(\)\) loadChannels\(true\)/);
});

test('Highlights hidden outside CrexiFy; Scores source-independent', () => {
  assert.match(app, /if \(b\.dataset\.tab === 'highlights'\) b\.classList\.toggle\('hidden', noHighlights\);/);
  assert.match(app, /sourceHasChannels\(next\)/);
  assert.match(app, /async function loadHighlights\(force, quiet\) \{\s*\n\s*if \(!sourceHasHighlights\(\)\) return;/);
  assert.doesNotMatch(app, /async function loadScores\(force\) \{\s*\n\s*if \(state\.source === 'durbar'\) return;/);
  assert.match(app, /!sourceHasHighlights\(\) \? \[\] : state\.highlights/);
  assert.match(app, /sourceHasHighlights\(\) && !state\.loaded\.highlights/);
});

test('source passed in every feed invoke', () => {
  for (const frag of [
    "invoke('get_live_events', { force: !!force, source: src })",
    "invoke('get_channels', { source: src, force: !!force })",
    "invoke('get_highlights', { source: src, force: !!force })",
    "invoke('resolve_stream', { eventId: ev.id, streamId: s.id, source: src, force: !!force })",
    "invoke('resolve_channel', { channelId: chId, streamIndex: i, source: src, force: !!force })",
    "invoke('channel_latency', { channelIds: chunk, source: feedSource })",
    "invoke('refresh_feeds', { source: state.source })",
  ]) assert.ok(app.includes(frag), frag);
});

test('lazy CrexiFy categories: dirs, chip select, backend fetch, merge', () => {
  assert.match(app, /channelDirs: \[\],\s*\n\s*channelLazyLoading: new Set\(\),\s*\n\s*channelLazyLoaded: new Set\(\)/);
  assert.match(app, /function selectChannelCategory\(value\)/);
  assert.match(app, /function loadLazyChannelCategory\(name\)/);
  assert.match(app, /const src = state\.source;\s*\n\s*if \(!\['crexify', 'playz', 'livxow', 'maxliv'\]\.includes\(src\) \|\| !name \|\| name === 'all' \|\| name === '__fav__'\) return;/);
  assert.match(app, /d\.name === name && d\.lazy && d\.index >= 0/); // duplicate names merge
  assert.match(app, /get_maxliv_category_channels/); assert.match(app, /get_crexify_category_channels/);
  assert.match(app, /get_livxow_category_channels/);
  assert.match(app, /invoke\(command, \{ list: dir\.list, index: dir\.index \}\)/);
  assert.match(app, /state\.channels = state\.channels\.concat\(chans\)/);
  // parseChannels keeps category metadata for the lazy loader.
  assert.match(app, /lazy: !!c\.lazy/);
  assert.match(app, /state\.channelDirs = parsed\.dirs \|\| \[\]/);
});

test('resolve closures capture source at build time', () => {
  for (const fn of ['function buildEventOptions(ev, srcOverride)', 'function channelOptions(ch, feedSource)']) {
    const start = app.indexOf(fn);
    assert.ok(start >= 0, fn);
    const body = app.slice(start, start + 1400);
    const capture = Math.max(body.indexOf('const src = state.source;'),
      body.indexOf('const src = feedSource || state.source;'),
      body.indexOf('const src = srcOverride || state.source;'));
    const resolve = body.indexOf('resolve:');
    assert.ok(capture >= 0 && resolve > capture, fn + ' captures src before resolve');
  }
  assert.match(app, /const src = entry\.feedSource \|\| 'crexify';/);
  assert.match(app, /feedSource: state\.source,/);
});

test('current-source highlights downloadable on every source', () => {
  assert.match(app, /function hlDownloadable\(h\)/);
  assert.match(app, /\/\^\(crexify\|maxliv\|playz\|meda\|livxow\):\/\.test\(id\)/);
  assert.match(app, /scheduleHlCacheChecks\(shown\.filter\(hlDownloadable\)/);
});

test('error/status text names the source', () => {
  assert.match(app, /Could not load \$\{sourceName\(src\)\} matches — check your connection and retry\./);
  assert.match(app, /Could not load \$\{sourceName\(src\)\} channels — check your connection and retry\./);
  assert.match(app, /Loading \$\{sourceName\(src\)\} matches…/);
});

test('latency: first pass caps smaller, no Durbar special case', () => {
  assert.match(app, /latencyProbeOrder\(g\.visible, g\.prefetch, latencyFirstPass \? 48 : 160\)/);
  assert.match(app, /if \(kriraWork\.length\) latencyFirstPass = false;/);
  assert.doesNotMatch(app, /durbarLatFirstPass/);
});

test('logo fallback covers team and channel logos', () => {
  assert.ok((app.match(/onerror="this\.outerHTML='<span class=&quot;[^"]*logo-fallback/g) || []).length >= 4);
});

// Evaluate the real mock fixture (mockInvoke + health map) with
// only its outside dependencies stubbed.
function loadMock(search) {
  const start = app.indexOf('let mockProxySettings');
  const end = app.indexOf('async function invoke(cmd, args)');
  assert.ok(start >= 0 && end > start, 'mock block present');
  const sandbox = {
    URLSearchParams,
    location: { search: search || '' },
    aggregateHealth: (streams) => {
      const online = streams.filter((s) => s.health === 'online');
      return {
        health: online.length ? 'online' : 'offline',
        ms: online.length ? Math.min(...online.map((s) => s.ms)) : null,
      };
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(app.slice(start, end), sandbox);
  return sandbox.mockInvoke;
}

test('mock LivXow source: events, channels, highlights and lazy command', async () => {
  const mockInvoke = loadMock('');
  const events = await mockInvoke('get_live_events', { force: false, source: 'livxow' });
  assert.ok(events.live.some((e) => e.id === 'livxow:e:0'));
  assert.ok(events.upcoming.length > 0);
  const channels = await mockInvoke('get_channels', { source: 'livxow' });
  assert.ok(channels.data.categories.length > 0);
  const rich = loadMock('?mockChannels=rich');
  const richChannels = await rich('get_channels', { source: 'livxow' });
  assert.ok(richChannels.data.categories.some((c) => c.lazy && c.list === 'c'));
  assert.ok(richChannels.data.categories.some((c) => (c.channels || []).some((ch) => String(ch.id).startsWith('livxow:ch:'))));
  const highlights = await mockInvoke('get_highlights', { source: 'livxow' });
  assert.ok(Array.isArray(highlights) && highlights.length > 0);
  assert.equal(highlights[0].id, 'livxow:hl:0');
  const lazy = await mockInvoke('get_livxow_category_channels', { list: 'c', index: 0 });
  assert.equal(lazy.channels.length, 0);
});

test('mock CrexiFy default fixture + lazy category command', async () => {
  const mockInvoke = loadMock('');
  const events = await mockInvoke('get_live_events', { force: false, source: 'crexify' });
  assert.ok(events.live.some((e) => e.id === 'm1'));
  const lazy = await mockInvoke('get_crexify_category_channels', { list: 'c', index: 0 });
  assert.equal(lazy.channels.length, 0);
  const playzLazy = await mockInvoke('get_playz_category_channels', { list: 'c', index: 0 });
  assert.equal(playzLazy.channels.length, 0);
});

test('QA P1: zap captures list source; custom live check is source-scoped', () => {
  const zap = app.slice(app.indexOf('function channelZapContext'),
    app.indexOf('function iptvZapContext'));
  assert.match(zap, /const src = state\.source;/);
  assert.match(zap, /source: src,/);
  assert.match(zap, /channelPlayDescriptor\(ch, src\)/);
  assert.match(app, /channelPlayDescriptor\(ch, zapCtx && zapCtx\.source\)/);
  assert.match(app, /function channelOptions\(ch, feedSource\) \{\s*\n\s*const src = feedSource \|\| state\.source;/);
  const live = app.slice(app.indexOf('function liveVertexTVChannel'),
    app.indexOf('function customSourceMissing'));
  assert.match(live, /\(entry\.feedSource \|\| 'crexify'\) !== state\.source\) return null;/);
});

test('QA P1: in-flight guards (row scores, highlights, scores, search, resort)', () => {
  const row = app.slice(app.indexOf('async function ensureRowScores'),
    app.indexOf('function fmtKickoffTime'));
  assert.match(row, /rowScoresInFlight\.src === src/);
  assert.ok((row.match(/src !== state\.source/g) || []).length >= 1);
  const hl = app.slice(app.indexOf('async function loadHighlights'),
    app.indexOf('// --- scores'));
  assert.match(hl, /const src = state\.source;/);
  assert.ok((hl.match(/src !== state\.source\) return; \/\/ switched mid-load/g) || []).length >= 2);
  const sc = app.slice(app.indexOf('async function loadScores'),
    app.indexOf('// --- IPTV (v0.3.3)'));
  assert.doesNotMatch(sc, /src !== state\.source/);
  const clear = app.slice(app.indexOf('function clearSourceCaches()'),
    app.indexOf('function switchSource(next)'));
  assert.match(clear, /gsSeq\+\+;/);
  assert.match(clear, /els\.globalSearchInput\) els\.globalSearchInput\.value = '';/);
  const gs = app.slice(app.indexOf('async function gsRun'),
    app.indexOf('function wireGlobalSearch'));
  assert.match(gs, /seq !== gsSeq \|\| src !== state\.source/);
  assert.match(app, /playerKeyNow\(\) === playCtx\.key/);
  assert.match(app, /playerKeyNow\(\) === key/);
});

test('QA P1: reminders + live notify dedupe by normalized team pair', () => {
  assert.match(app, /function matchPairKey\(ev\) \{/);
  assert.match(app, /eventTeamNames\(ev\)\.map\(normName\)\.filter\(Boolean\)\.sort\(\)/);
  assert.match(app, /findReminder\(ev\.id\) \|\| findReminderByPair\(matchPairKey\(ev\), (kickoff|eventKickoffMs\(ev\))\)/);
  assert.match(app, /'pair:' \+ pair/);
  assert.match(app, /firedPairs\.has\(pair\)/);
  assert.match(app, /pair: matchPairKey\(ev\),/);
});

test('QA P1: switch resets scroll, status filter, nav history, filters', () => {
  const clear = app.slice(app.indexOf('function clearSourceCaches()'),
    app.indexOf('function switchSource(next)'));
  for (const frag of [
    "state.statusFilter = 'live'",
    "x.dataset.status === 'live'",
    'state.hlShown = 400',
    'els.mainScroll.scrollTop = 0',
    'delete tabScroll[k]',
    'navStack.length = 0',
    'navStack.push(viewEntry(landing))',
    'navSeq++',
    'syncNavButtons()',
  ]) assert.ok(clear.includes(frag), 'clearSourceCaches: ' + frag);
  assert.ok(!clear.includes('state.scoreFilter ='), 'scores filter survives switch');
  assert.ok(!clear.includes('state.scoreDateOffset ='), 'scores date survives switch');
});

test('switch focus returns to the menu button', () => {
  const sw = app.slice(app.indexOf('function switchSource(next)'),
    app.indexOf('if (els.btnSource && els.sourceMenu)'));
  assert.match(sw, /closeSourceMenu\(true\); \/\/ focus returns/);
  assert.match(app, /if \(isSourceMenuOpen\(\)\) closeSourceMenu\(true\);/);
});