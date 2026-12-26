const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');
const app=fs.readFileSync('src/app.js','utf8').replace(/\r\n/g, '\n'),html=fs.readFileSync('src/index.html','utf8').replace(/\r\n/g, '\n'),
css=fs.readFileSync('src/anifam-shell.css','utf8').replace(/\r\n/g, '\n'),fin=fs.readFileSync('src/anifam-final.css','utf8').replace(/\r\n/g, '\n'),
player=fs.readFileSync('src/player.js','utf8').replace(/\r\n/g, '\n');
test('round3 featured AniFam values',()=>{assert.match(app,/FEATURED_MS = 7000/);assert.match(app,/FEATURED_POLL = 2000/);assert.match(app,/slice\(0, 8\)/);assert.match(app,/featuredCountdown/);assert.match(app,/pointerenter/);assert.match(app,/reduce-motion/);});
test('round3 all-source sections',()=>{assert.match(app,/sourceHasChannels/);assert.match(app,/sourceHasSections/);assert.match(app,/Matches appear here when they go live/);assert.doesNotMatch(app,/No channels in this source/);});
test('round3 home sections + boxes',()=>{assert.match(app,/home-sec-/);assert.match(app,/renderChannelBoxes/);assert.match(fin,/\.cat-box-grid\.src-playz/);assert.match(fin,/\.src-meda \.cat-box/);});
test('round3 colour crest league',()=>{assert.match(app,/LEAGUE_COLOURS/);assert.match(app,/url: \(ev\.team1/);assert.doesNotMatch(app,/setArtContext\(\{ art:/);});
test('round3 latest light + mini right + buffer',()=>{assert.match(css,/--faint: #6b6b78/);assert.match(css,/--r-lg: 12px/);assert.ok(html.indexOf('id="p-mini"')>html.indexOf('id="p-vol"'));assert.match(player,/maxLiveSyncPlaybackRate: 1/);});
