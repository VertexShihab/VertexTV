const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');
const app=fs.readFileSync('src/app.js','utf8');
test('source switch never refetches scores, events lazy off-home',()=>{
 const sw=app.slice(app.indexOf('function switchSource'),app.indexOf('scheduleLatencyMeasure();',app.indexOf('function switchSource')));
 assert.doesNotMatch(sw,/loadScores\(true\)/);
 assert.match(sw,/state\.tab === 'home' \|\| watchWasMounted\) loadEvents/);
});
test('scores cache-first entry, allowCache chain',()=>{
 assert.match(app,/scoresLoadedAt < 180000/);
 assert.match(app,/Stale-but-cached: paint now/);
 const chain=app.slice(app.indexOf('const chain = offset === 0'),app.indexOf('state.scoresDiag'));
 assert.doesNotMatch(chain,/allowCache: false/);
});
test('pull refresh single network, spinner capped',()=>{
 const pull=app.slice(app.indexOf('__vertexPullRefresh'),app.indexOf('Titlebar Back'));
 assert.doesNotMatch(pull,/refresh_feeds/);
 assert.match(pull,/Promise\.race/);assert.match(pull,/1500/);
});
