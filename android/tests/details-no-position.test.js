'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const app = fs.readFileSync(path.join(__dirname, '..', 'src/app.js'), 'utf8');

function fnBody(name, next) {
  const start = app.indexOf('function ' + name);
  const end = app.indexOf('function ' + next, start);
  assert.ok(start >= 0 && end > start, name + ' found');
  return app.slice(start, end);
}

test('team Details has no Position fact (standings tab keeps it)', () => {
  const body = fnBody('renderScoreTeam', 'openScoreTeam');
  assert.doesNotMatch(body, /\['Position',/);
  assert.match(body, /\['League', t\.league\]/);
  assert.match(body, /competitionsStandingsHtml/);
});

test('player Details/Profile has no Position fact', () => {
  const body = fnBody('renderScorePlayer', 'openScorePlayer');
  assert.doesNotMatch(body, /\['Position',/);
  assert.match(body, /\['Team', pl\.team\]/);
  assert.match(body, /\['Number', pl\.number\]/);
});
