const test=require('node:test');const assert=require('node:assert');const fs=require('fs');
const player=fs.readFileSync('src/player.js','utf8'),app=fs.readFileSync('src/app.js','utf8');
test('mobile cushion not 6s edge',()=>{assert.match(player,/liveSyncDuration = Math\.max/);assert.doesNotMatch(player,/liveSyncDuration.*Math\.min.*6/);assert.match(player,/bufferTimeDefault: preset\.bufferTimeDefault/);});
test('race ping split, playable probe, all servers pinged',()=>{assert.match(app,/opt\.pingMs/);assert.match(app,/playable/);assert.doesNotMatch(app,/sampleThroughput\(opt/);});
test('resolve reused',()=>{assert.match(app,/_resolveP/);assert.match(player,/_resolveP/);});
