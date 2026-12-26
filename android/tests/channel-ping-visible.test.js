'use strict';
// Channel ping: visible channels only, instant; scroll brings the
// next ones. No whole-list probe batch (Shihab 2026-12-24).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const app = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');

test('mobile latency schedule does not recurse into itself', () => {
  const afterPaint = app.slice(app.indexOf('function scheduleLatencyMeasureAfterPaint'));
  const body = afterPaint.slice(0, afterPaint.indexOf('\n}\n'));
  assert.match(body, /measureLatency\(false\)/);
  assert.doesNotMatch(body, /^\s+scheduleLatencyMeasure\(\);/m);
});

test('only visible badges are queued for probing', () => {
  assert.match(app, /if \(!visible\) return;\n    if \(kind === 'krira'\)/);
  assert.doesNotMatch(app, /\[visible \? 'visible' : 'prefetch'\]\.push/);
  assert.match(app, /latencyProbeOrder\(g\.visible, \[\], g\.visible\.length\)/);
  assert.doesNotMatch(app, /latencyFirstPass \? 48 : 160/);
  assert.doesNotMatch(app, /latencyProbeOrder\(g\.visible, g\.prefetch, 400\)/);
});

test('scroll re-measures quickly so newly visible channels ping', () => {
  assert.match(app, /debounce\(\(\) => scheduleLatencyMeasure\(\), 60\)/);
  assert.match(app, /r\.bottom >= -120 && r\.top <= vh \+ 120/);
});
