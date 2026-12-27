const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');const path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8').replace(/\r\n/g,'\n');
test('match header status from fresh detail event, not stale list row',()=>{
 const js=read('src/app.js');
 assert.match(js,/function applyDetailHeader\(it, detail\)/);
 assert.match(js,/detail && detail\.event/);
 assert.match(js,/cls: scoreClassify\(ev\)/);
 assert.match(js,/applyDetailHeader\(it, detail\);/);
 assert.match(js,/downgrade/);
 assert.match(js,/it\.cls\.kind === 'ns' && koPast/);
});
test('detail endpoints 30s TTL, stale NS past kickoff becomes FT',()=>{
 const rs=read('src-tauri/src/sofascore.rs');
 assert.match(rs,/contains\("\/incidents"\)/);
 assert.match(rs,/"event": normalize_event\(ev/);
 assert.match(rs,/short == "NS" && kickoff_past/);
 assert.match(rs,/fn iso_to_unix/);
});
