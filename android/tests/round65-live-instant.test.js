const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8').replace(/\r\n/g,'\n');
test('live time instant: 55s scores poll, 60s home clock refresh',()=>{
 const js=read('src/app.js');
 assert.match(js,/scoresLoadedAt >= 55000\) loadScores\(true\)/);
 assert.match(js,/ensureRowScores\(true\)/);
 assert.match(js,/async function ensureRowScores\(force\)/);
 const rs=read('src-tauri/src/sofascore.rs');
 assert.match(rs,/events\/live"\) \{\s*\n\s*Duration::from_secs\(30\)/);
 assert.match(rs,/live_ids/);assert.match(rs,/"short": "FT"/);
});
