// Source picker floating popup (Shihab 2026-12-23 ~23:32):
// concepts showed a full-screen new window hiding the app.
// Root cause: picker reuses .m-more-backdrop, and the More
// full-page rule (background: var(--bg); align-items: stretch)
// stretched its sheet full-height over an opaque background.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const css = fs.readFileSync('src/mobile.css', 'utf8');
const js = fs.readFileSync('src/mobile.js', 'utf8');

test('source sheet has its own class', () => {
  assert.match(js, /m-more-sheet m-source-sheet/);
});
test('source backdrop is dim, not opaque full page', () => {
  const block = css.slice(css.lastIndexOf('html.mobile .m-source-backdrop'));
  assert.match(block, /background: rgba\(0, 0, 0, 0\.45\)/);
  assert.match(block, /align-items: flex-start/);
  assert.match(block, /justify-content: flex-end/);
  assert.doesNotMatch(block, /align-items: stretch/);
});
test('source sheet floats compact with margins, fits rows', () => {
  const block = css.slice(css.lastIndexOf('html.mobile .m-source-sheet'));
  assert.match(block, /height: auto; max-height: min\(72dvh, 540px\)/);
  assert.match(block, /border-radius: 12px/);
  assert.match(css, /html\.mobile \.m-source-backdrop \{[^}]*padding: calc\(var\(--m-head-h\)/);
  assert.match(block, /width: min\(300px, calc\(100vw - 24px\)\)/);
});
test('floating rules come after More full-page rule', () => {
  assert.ok(
    css.lastIndexOf('html.mobile .m-source-backdrop') >
    css.indexOf('html.mobile .m-more-backdrop { background: var(--bg); align-items: stretch; }'),
    'source override must win over More full-page rule');
});
