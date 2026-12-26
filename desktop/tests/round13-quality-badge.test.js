// VertexTV round 13 — player quality badge redesign guard.
// Glass pill, tier hierarchy, AUTO tag, click opens Quality menu,
// idle/clean hide kept. Run: node --test tests/round13-quality-badge.test.js
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const player = fs.readFileSync(path.join(__dirname, '..', 'src', 'player.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles.css'), 'utf8').replace(/\r\n/g, '\n');

test('badge is a real button opening the Quality menu', () => {
  assert.match(player, /createElement\('button'\)[\s\S]{0,200}quality-badge p-chrome/);
  assert.match(player, /badge\.onclick[\s\S]{0,200}P\.openMenu\('quality'\)/);
});

test('badge paint: dot, strong tier, muted res, AUTO only in auto', () => {
  assert.match(player, /qb-dot/);
  assert.match(player, /qb-tier/);
  assert.match(player, /qb-res/);
  assert.match(player, /qualityPick == null[\s\S]{0,80}levels\.length > 1/);
  assert.match(player, /qb-auto">Auto</);
  assert.match(player, /dataset\.tier/);
});

test('glass pill CSS, tier dots, idle hide, no seekbar overlap offset', () => {
  const block = css.slice(css.indexOf('#player-root .quality-badge {'));
  assert.match(block, /border-radius: 999px/);
  assert.match(block, /backdrop-filter: blur\(14px\)/);
  assert.match(block, /bottom: 102px; right: 20px/);
  assert.match(block, /cursor: pointer/);
  assert.match(css, /data-tier="fhd"\] \.qb-dot \{\s*background: #2563eb; box-shadow: 0 0 8px rgba\(37, 99, 235, 0\.85\);/);
  assert.doesNotMatch(css, /data-tier="fhd"\] \.qb-dot \{[^}]*var\(--accent\)/);
  assert.match(css, /data-tier="4k"\] \.qb-dot/);
  assert.match(css, /#player-root\.idle \.quality-badge\.p-chrome/);
  assert.match(css, /#player-root\.clean \.quality-badge\.p-chrome/);
  assert.match(css, /\.qb-res \{[^}]*rgba\(255, 255, 255, 0\.62\)/);
});
