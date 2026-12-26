// Shihab 2026-12-24: coach photo missing in Squad.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const app = fs.readFileSync('src/app.js', 'utf8');
const rust = fs.readFileSync('src-tauri/src/sofascore.rs', 'utf8');
test('manager photo from Sofascore manager image endpoint', () => {
  assert.match(rust, /manager\/\{id\}\/image/);
  assert.match(rust, /"managerPhoto": manager_photo/);
  assert.match(rust, /"coachPhoto": coach_photo/);
});
test('squad and lineup coach rows render photo with initials fallback', () => {
  assert.match(app, /playerPhotoHtml\(\{ name: manager, photo: managerPhoto \}/);
  assert.match(app, /playerPhotoHtml\(\{ name: data\.coach, photo: data\.coachPhoto \}/);
});
