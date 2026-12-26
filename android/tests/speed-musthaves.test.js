const test=require('node:test'),assert=require('node:assert'),fs=require('fs');
const app=fs.readFileSync('src/app.js','utf8'),html=fs.readFileSync('src/index.html','utf8');
test('preconnect + timing marks',()=>{assert.match(html,/preconnect.*api\.sofascore1\.com/);assert.match(html,/preconnect.*img\.sofascore\.com/);assert.match(html,/__vertexTiming/);assert.match(app,/homeFresh/);});
test('featured neighbour warm',()=>{assert.match(app,/function warmNeighbours/);assert.match(app,/warmedArt/);});
test('search cache + dedup',()=>{assert.match(app,/scoreSearchCache/);assert.match(app,/scoreSearchFlight/);assert.match(app,/300000/);});
