const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const player=fs.readFileSync('src/player.js','utf8').replace(/\r\n/g, '\n'),app=fs.readFileSync('src/app.js','utf8').replace(/\r\n/g, '\n'),css=fs.readFileSync('src/anifam-final.css','utf8').replace(/\r\n/g, '\n');
test('stall ladder HLS 10 / DASH 6 ABR, loader kick, switch, timer no direct',()=>{
 assert.match(player,/_watchLowRsSince > \(P\.dash \? 6000 : 10000\)/);
 assert.match(player,/now - P\._watchLastAdvance <= \(P\.dash \? 6000 : 10000\)/);
 const trip=player.slice(player.indexOf('P._watchdogTrip ='),player.indexOf('P._dropOneLevel ='));
 assert.match(trip,/_dropOneLevel\(\) \|\| P\._capAutoOneLevel\(\)/);
 assert.match(trip,/20 s rung: kick the loader[\s\S]*P\._resyncLive\(\)/);
 assert.match(trip,/Third trip[\s\S]*_escalateRecovery\(\)/);
 const timer=player.slice(player.indexOf('P._armStallTimer ='),player.indexOf('stall watchdog'));
 assert.match(timer,/never switch directly[\s\S]*P\._watchdogTrip/);
 assert.doesNotMatch(timer.slice(timer.indexOf('Mid-play stall')),/_doFailover|_recoverReResolve/);
});
test('15s clean resets trips, self-pause resumes, frameless 10s',()=>{
 assert.match(player,/P\._watchTrips > 0 && !P\._cleanSince/);
 assert.match(player,/15 s continuous clean play[\s\S]*P\._watchTrips = 0/);
 assert.match(player,/Self-pause is not a user pause: resume in place first[\s\S]*v\.play\(\)/);
 assert.match(player,/_firstFrameLimit[\s\S]*return 10000/);
});
test('category icons feed>first channel>genre SVG, MEDA no watermark',()=>{
 assert.match(app,/logo: d\.logo \|\| firstLogo\.get\(d\.name\)/);
 assert.match(app,/function categoryIconHtml/);
 assert.match(app,/categoryLogoHtml\(d\)[\s\S]*meda-genre-live/);
 assert.doesNotMatch(app,/meda-genre-wm/);assert.doesNotMatch(css,/meda-genre-wm/);
 assert.match(app,/channelsSignature\(state\.channels, state\.channelDirs\)/);
 assert.match(app,/dirs.*box logo\/count|Category dirs carry/);
});
