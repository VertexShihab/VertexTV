const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');
const app=fs.readFileSync('src/app.js','utf8').replace(/\r\n/g, '\n');
test('source switch visible only, never refetches scores',()=>{
 const sw=app.slice(app.indexOf('function switchSource'),app.indexOf('scheduleLatencyMeasure();',app.indexOf('function switchSource')));
 assert.doesNotMatch(sw,/loadScores\(true\)/);
 assert.match(sw,/state\.tab === 'home' \|\| watchWasMounted\) loadEvents/);
});
test('scores cache instant, allowCache, fresh 180s',()=>{
 assert.match(app,/scoresLoadedAt < 180000/);
 assert.match(app,/Stale-but-cached: paint now/);
 const chain=app.slice(app.indexOf('const chain = offset === 0'),app.indexOf('state.scoresDiag'));
 assert.doesNotMatch(chain,/allowCache: false/);
});
test('PC refresh single round, spinner capped 1.5s',()=>{
 const r=app.slice(app.indexOf('async function refreshAll'),app.indexOf('function applySettingsToPlayer'));
 assert.doesNotMatch(r,/refresh_feeds/);
 assert.match(r,/Promise\.race/);assert.match(r,/1500/);
 assert.match(r,/state\.tab === 'scores'/);
});
test('page switch: cached sections, latency after paint',()=>{
 assert.match(app,/switchTab\._secs/);
 assert.match(app,/scheduleLatencyMeasureAfterPaint\(\);\n\}\n\n\/\/ The card\/row/);
});
