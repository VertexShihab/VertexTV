// VertexTV — real PiP (Shihab 2026-12-25, Option B top-right,
// transparent): separate always-on-top non-focusable window over
// game/browser/coding, opacity slider, drag/resize, pause/close/
// restore/fullscreen, auto-hide controls. Main suspends, restore
// resumes, close stops. Version 2.0.10.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const norm = (s) => s.replace(/\r\n/g, '\n');
const src = (f) => norm(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'));
const rust = () => norm(fs.readFileSync(path.join(__dirname, '..', 'src-tauri', 'src', 'main.rs'), 'utf8'));

test('option B: PiP button top-right before multi-view, P shortcut', () => {
  const html = src('index.html');
  const top = html.slice(html.indexOf('player-top-actions'), html.indexOf('player-spinner'));
  assert.ok(top.indexOf('id="p-pip"') > -1 && top.indexOf('id="p-pip"') < top.indexOf('id="p-multiview"'));
  assert.match(top, /Picture in picture \(P\)/);
  const player = src('player.js');
  assert.match(player, /case 'KeyP':\s*\n\s*if \(!P\.mini\) P\.enterPip\(\); break;/);
  assert.match(player, /pipBtn\.onclick = \(\) => \{ P\.enterPip\(\); \}/);
});

test('PiP window: always on top, transparent, no focus steal, resizable', () => {
  const main = rust();
  const open = main.slice(main.indexOf('async fn pip_open'), main.indexOf('fn pip_get_handoff'));
  assert.match(open, /\.always_on_top\(true\)/);
  assert.match(open, /\.transparent\(true\)/);
  assert.match(open, /\.focused\(false\)/);
  assert.match(open, /\.focusable\(false\)/);
  assert.match(open, /\.resizable\(true\)/);
  assert.match(open, /\.skip_taskbar\(true\)/);
  assert.doesNotMatch(open, /\.set_focus\(/);
  // async creation (WebView2 deadlock lesson)
  assert.match(main, /async fn pip_open/);
  // main close closes PiP; PiP destroyed without clean close returns state
  assert.match(main, /pip:return/);
  for (const cmd of ['pip_open', 'pip_get_handoff', 'pip_report', 'pip_return', 'pip_request_return', 'pip_close', 'pip_toggle_fullscreen']) {
    assert.ok(main.includes(cmd + ','), cmd + ' registered');
  }
});

test('handoff: same resolved URL, main suspends, restore resumes, close stops', () => {
  const player = src('player.js');
  const enter = player.slice(player.indexOf('P.enterPip = async function'), player.indexOf('P._pipResumeMain'));
  assert.match(enter, /resolved\.proxy_url \|\| resolved\.url/);
  assert.match(enter, /pip_open', \{ payload \}/);
  assert.match(enter, /P\._stopPlayback\(\)/);
  assert.match(enter, /els\.root\.hidden = true/);
  const resume = player.slice(player.indexOf('P._pipResumeMain'), player.indexOf('P._pipClosed'));
  assert.match(resume, /P\._loadStream\(gen\)/);
  assert.match(resume, /_pipSeekTo/);
  const closed = player.slice(player.indexOf('P._pipClosed'), player.indexOf('P.requestPipReturn'));
  assert.match(closed, /P\.close\(\)/);
  assert.match(player, /listen\('pip:return'/);
  assert.match(player, /listen\('pip:closed'/);
});

test('PiP page: opacity, drag, resize, pause, restore, close, fullscreen, auto-hide', () => {
  const html = src('pip.html');
  for (const id of ['pip-video', 'pip-play', 'pip-mute', 'pip-opacity', 'pip-restore', 'pip-close', 'pip-full', 'pip-resize']) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.match(html, /data-tauri-drag-region/);
  const js = src('pip.js');
  assert.match(js, /vertex\.pipOpacity/);
  assert.match(js, /--pip-opacity/);
  assert.match(js, /startResizeDragging/);
  assert.match(js, /pip_toggle_fullscreen/);
  assert.match(js, /pip_return/);
  assert.match(js, /\$\('pip-close'\)\.onclick = \(\) => \{ returning = true; invoke\('pip_close'\)/);
  assert.match(js, /idleTimer = setTimeout/);
  const css = src('pip.css');
  assert.match(css, /background:transparent/);
  assert.match(css, /#pip-stage\.idle #pip-top\{opacity:0/);
});

test('placeholder + version 2.0.13', () => {
  const app = src('app.js');
  assert.match(app, /Playing in picture in picture/);
  assert.match(app, /Back from PiP/);
  assert.match(app, /P\.requestPipReturn\(\)/);
  assert.match(src('index.html'), /2.0.13/);
});
