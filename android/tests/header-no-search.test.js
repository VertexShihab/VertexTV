const fs=require('fs');const assert=require('assert');
const css=fs.readFileSync('src/mobile.css','utf8');
const html=fs.readFileSync('src/index.html','utf8');
assert.match(css,/html\.mobile #searchform \{ display: none !important; \}/,'header search hidden on mobile');
assert.ok(!css.includes('#searchform.open'),'no mobile open-search rules left');
assert.ok(html.includes('id="scoreSearchInput"'),'Scores page search kept');
assert.ok(html.includes('id="channelSearchInput"')||html.includes('channelSearch'),'Channels page search kept');
console.log('header-no-search ok');
