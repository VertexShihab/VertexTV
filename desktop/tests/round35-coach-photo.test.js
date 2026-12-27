// Round 35 (v2.0.10 local): coach photo — Sofascore manager
// image endpoint (manager/{id}/image, probed 2026-12-24 Flick
// 793676 -> 200 webp; player/{id} 404s), real photo in Squad
// coach + Details + lineup coach, initials fallback.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');

test('rust builds manager photo from manager id only', () => {
  assert.match(rs, /fn manager_photo\(manager: Option<&Value>\) -> String/);
  assert.match(rs, /https:\/\/img\.sofascore\.com\/api\/v1\/manager\/\{id\}\/image/);
  assert.match(rs, /"managerPhoto": manager_photo\(team\.get\("manager"\)\)/);
  assert.match(rs, /"coachPhoto":/);
  assert.doesNotMatch(rs, /manager\/\{id\}\/image[\s\S]{0,80}player/);
});

test('squad + details + lineup use photo with initials fallback', () => {
  const uses = js.match(/playerPhotoHtml\(\{ name: t\.manager, photo: t\.managerPhoto \}, 'coach'\)/g) || [];
  assert.equal(uses.length, 2, 'details + squad');
  assert.match(js, /playerPhotoHtml\(\{ name: data\.coach, photo: data\.coachPhoto \}, 'coach'\)/);
  // Fallback: playerPhotoHtml renders initials, img onerror removes.
  assert.match(js, /if \(!pl \|\| !pl\.photo\) return '<span class="player-photo '/);
  assert.match(js, /onerror="this\.remove\(\)"/);
  // No more initials-only crest for coach.
  assert.doesNotMatch(js, /scoreCrestHtml\(t\.manager, ''\)/);
  // Coach not duplicated as a Details fact.
  assert.doesNotMatch(js, /\['Coach', t\.manager\]/);
});
