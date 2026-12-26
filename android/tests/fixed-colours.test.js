// Fixed colours only (Shihab 2026-12-24): no colour detection,
// art tint, backdrop sampling, accent picker, theme presets, or
// per-league/crest/category hue generation anywhere in src/.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const files = fs.readdirSync(path.join(root, 'src'))
  .filter((f) => /\.(js|css|html)$/.test(f));
const all = files.map((f) => fs.readFileSync(path.join(root, 'src', f), 'utf8')).join('\n');

test('no colour-detection / dynamic-colour code remains', () => {
  for (const re of [/analysePixels/, /dominantFromImage/, /getImageData/,
    /setArtContext/, /paintAccent/, /crestHue/, /leagueColour/, /leagueTint/,
    /LEAGUE_COLOURS/, /MEDA_GENRE_COLOURS/, /vertex\.accent-mode/,
    /vertex\.theme-preset/, /id="bg-art"/, /--tint-rgb/, /data-tinted/,
    /--box-tint/, /--league-tint/, /Art tint/]) {
    assert.doesNotMatch(all, re, String(re));
  }
});

test('fixed dark/light tokens and fallback disc', () => {
  assert.match(all, /--accent: #ff3048;/);
  assert.match(all, /--accent: #d92b31;/);
  assert.match(all, /FIXED_FALLBACK_BG = '#3a3542'/);
});
