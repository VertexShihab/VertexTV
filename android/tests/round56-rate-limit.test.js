// Rate-limit root fix: redirect-first check + 6h auto cache (AniFam round 50).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/\r\n/g, '\n');
test('rust check is redirect-first, API only enrichment/fallback', () => {
  const rs = read('src-tauri/src/update.rs');
  assert.match(rs, /check_via_page/);
  assert.match(rs, /redirect\(reqwest::redirect::Policy::none\(\)\)/);
  assert.match(rs, /tag_from_location/);
  assert.match(rs, /UPDATE_ENRICH_TIMEOUT/);
  // Up-to-date returns before any API call; enrichment failure keeps redirect answer.
  assert.match(rs, /if !info\.available \{\s+return Ok\(info\);/);
  assert.match(rs, /Enrichment failed \(rate limit included\)/);
  // Constructed asset: unknown size, Content-Length verification.
  assert.match(rs, /size: 0,\s+sha256: None/);
  assert.match(rs, /content_length\(\)/);
});
test('frontend startup check fresh on open, cache only fallback (round 58)', () => {
  const js = read('src/updater.js');
  assert.match(js, /vertextv\.updateCheck\.v1/);
  assert.ok(!js.includes('CACHE_TTL'), 'no cache TTL gating the startup check');
  assert.ok(!js.includes('FAIL_BACKOFF'), 'no failure backoff gating the startup check');
  assert.match(js, /rateLimitedUntil/);
  assert.match(js, /cachedResult\(\)/);
  assert.match(js, /pendingDialog/);
  assert.match(js, /dismissedThisSession/);
  assert.ok(!js.includes("localStorage.setItem('vertextv.updateSnoozedVersion'"),
    'dismiss is never persisted across launches');
  // Unknown-size asset still downloadable in-app.
  assert.match(js, /info\.asset\.size >= 0/);
});
