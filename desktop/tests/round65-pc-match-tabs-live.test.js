const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8').replace(/\r\n/g,'\n');
test('PC match detail tabs Details/Lineup/Events/Statistics',()=>{
 const js=read('src/app.js');const paint=js.slice(js.indexOf('function paintScoreDetail'),js.indexOf('function loadScoreDetail'));
 const keys=[...paint.matchAll(/\{ key: '(\w+)', label: '(\w+)'/g)].map(m=>m[1]+':'+m[2]);
 assert.deepStrictEqual(keys,['details:Details','lineup:Lineup','events:Events','statistics:Statistics']);
 assert.match(paint,/panel\.querySelector\('\[data-score-tab\]\.on'\)/);
 assert.match(js,/function scoreTabsHtml\(tabs, activeKey\)/);
 const css=read('src/anifam-final.css');assert.match(css,/\.score-box\{/);assert.match(css,/#scoreMatchBody\.score-detail\{background:transparent/);
});
test('live time instant: 55s scores poll, 60s home clock refresh',()=>{
 const js=read('src/app.js');
 assert.match(js,/scoresLoadedAt >= 55000\) loadScores\(true\)/);
 assert.match(js,/ensureRowScores\(true\)/);
 assert.match(js,/async function ensureRowScores\(force\)/);
 const rs=read('src-tauri/src/sofascore.rs');
 assert.match(rs,/events\/live"\) \{\s*\n\s*Duration::from_secs\(30\)/);
 assert.match(rs,/live_ids/);assert.match(rs,/"short": "FT"/);
});
