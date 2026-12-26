const fs=require('fs'),assert=require('assert');
const player=fs.readFileSync('src/player.js','utf8'),hls=fs.readFileSync('src-tauri/src/hls.rs','utf8');
assert(player.includes('_tokenRefreshTried'));
assert(player.indexOf('_tokenRefreshTried = true')<player.indexOf('P._doFailover(next)'));
assert((hls.match(/Cache-Control: no-store/g)||[]).length>=4);
console.log('round53 ok');
