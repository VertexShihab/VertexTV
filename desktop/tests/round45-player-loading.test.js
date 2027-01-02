// Round 45 (v2.0.10 local): player loading states — first play
// circle+text until first presented frame, buffering after play
// circle only, spinner never removed before video (manifest /
// canplay do not clear it). PiP/mini/fullscreen/multi-view audited.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const norm = (s) => s.replace(/\r\n/g, '\n');
const src = (f) => norm(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'));

test('first play circle+text, after play stage text gated off', () => {
  const p = src('player.js');
  assert.match(p, /P\._playedThisOpen = false;\n    P\._loadFirstFrameAt = 0;/);
  assert.match(p, /P\._showLoading\('Resolving…'\)/);
  assert.match(p, /if \(text && !P\._playedThisOpen\)/);
  assert.match(p, /P\._showLoading\(P\._recoverActive \? 'Reconnecting…' : 'Buffering…'\)/);
});

test('spinner not removed before video: manifest/canplay keep it, first frame paints clear it', () => {
  const p = src('player.js');
  const manifest = p.slice(p.indexOf('MANIFEST_PARSED'), p.indexOf('FRAG_LOADED'));
  assert.doesNotMatch(manifest, /spinner\.classList\.remove/);
  assert.match(manifest, /_setStage\('First frame…'\)/);
  const dash = p.slice(p.indexOf('STREAM_INITIALIZED'), p.indexOf('QUALITY_CHANGE_RENDERED'));
  assert.doesNotMatch(dash, /spinner\.classList\.remove/);
  const canplay = p.slice(p.indexOf("addEventListener('canplay'"), p.indexOf("addEventListener('loadedmetadata'"));
  assert.doesNotMatch(canplay, /spinner|_hideLoading/);
  assert.match(p, /requestAnimationFrame\(\(\) => requestAnimationFrame\(clear\)\)/);
  assert.match(p, /epoch !== P\._spinnerEpoch/);
});

test('PiP: first load text+circle, buffering circle only', () => {
  const pip = src('pip.js');
  assert.match(pip, /el\.hidden = hasPlayed/);
  assert.match(pip, /hasPlayed = false; S =/);
  assert.match(pip, /addEventListener\('waiting', \(\) => loading\('Buffering…'\)\)/);
  assert.match(pip, /addEventListener\('loadeddata'/);
});

test('mini shows first-play text smaller; fullscreen shares player DOM', () => {
  const css = src('styles.css');
  assert.match(css, /#player-root\.mini \.player-stage \{ top: calc\(50% \+ 34px\); font-size: 11\.5px; \}/);
  assert.doesNotMatch(css, /#player-root\.mini \.player-stage \{ display: none; \}/);
  const html = src('index.html');
  assert.ok(html.indexOf('id="p-spinner"') > -1 && html.indexOf('id="p-stage"') > -1);
});

test('multi-view: waiting after play circle only, first load text', () => {
  const mv = src('multiview.js');
  assert.match(mv, /everPlayed: false/);
  assert.match(mv, /var showText = status === 'error' \|\| !tile\.everPlayed;/);
  assert.match(mv, /addEventListener\('waiting', function \(\) \{\n      \/\/ Buffering after play: circle only/);
});

test('version 2.0.22 stamps', () => {
  const conf = JSON.parse(src('../src-tauri/tauri.conf.json'));
  assert.equal(conf.version, '2.0.22');
  assert.match(src('index.html'), /2.0.22/);
});
