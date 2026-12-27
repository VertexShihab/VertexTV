// Round 20 (2026-12-23 PC): api.sofascore.com UnknownIssuer —
// Windows lazy root store + native roots alone. Bundled webpki
// roots union with native; error detail deduped. v2.0.10.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const cargo = fs.readFileSync(path.join(root, 'src-tauri/Cargo.toml'), 'utf8').replace(/\r\n/g, '\n');
const rs = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');

test('webpki roots bundled alongside native roots', () => {
  assert.match(cargo, /rustls-tls-webpki-roots/);
  assert.match(cargo, /rustls-tls-native-roots/);
  assert.doesNotMatch(cargo, /danger_accept_invalid/);
});
test('connect error stops probe, warnings deduped', () => {
  assert.match(rs, /is_challenge_error\(e\) \|\| is_connect_error\(e\)/);
  assert.match(rs, /dedupe_warnings\(&warnings\)/);
});
