'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const app = read('src/app.js');
const mobile = read('src/mobile.js');
const html = read('src/index.html');

test('fresh launch is Home: session restore only recent minimize, consumed once', () => {
  assert.match(mobile, /5 \* 60 \* 1000/);
  assert.match(mobile, /localStorage\.removeItem\(SESSION_KEY\)/);
  assert.doesNotMatch(mobile, /12 \* 3600 \* 1000/);
  assert.match(html, /class="side-item active" data-tab="home"/);
});

test('boot skeleton header matches real header: no search placeholder', () => {
  const head = html.match(/<div class="m-boot-head">.*?<\/div>/)[0];
  assert.equal((head.match(/m-boot-ico/g) || []).length, 1); // theme only
  assert.match(head, /m-boot-srcbox/);
});

test('ping cache: winner from cache, background only uncached', () => {
  assert.match(app, /const pingCache = new Map\(\)/);
  assert.match(app, /PING_CACHE_MS = 60 \* 1000/);
  assert.match(app, /_pingKey: src \+ ':ev:' \+ ev\.id/);
  assert.match(app, /_pingKey: src \+ ':ch:' \+ chId/);
  assert.match(app, /pingCache\.set\(opt\._pingKey/);
});
