const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8').replace(/\r\n/g, '\n');
const css = fs.readFileSync(path.join(root, 'src/anifam-final.css'), 'utf8').replace(/\r\n/g, '\n');
const html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8').replace(/\r\n/g, '\n');
const rust = fs.readFileSync(path.join(root, 'src-tauri/src/sofascore.rs'), 'utf8').replace(/\r\n/g, '\n');
const main = fs.readFileSync(path.join(root, 'src-tauri/src/main.rs'), 'utf8').replace(/\r\n/g, '\n');

test('sofascore search/team/player/table commands wired', () => {
  for (const cmd of ['get_sofascore_search', 'get_sofascore_team',
    'get_sofascore_player', 'get_sofascore_table']) {
    assert.ok(rust.includes('pub async fn ' + cmd), cmd);
    assert.ok(main.includes('sofascore::' + cmd), cmd);
    assert.ok(app.includes("case '" + cmd + "'"), 'mock ' + cmd);
  }
  assert.ok(html.includes('id="scoreSearchInput"'));
  assert.ok(html.includes('id="scoreTablesBtn"'));
  assert.ok(html.includes('id="scoreSubView"'));
});

test('h2h section and tables leagues', () => {
  assert.ok(app.includes('function scoreH2hHtml'));
  assert.ok(app.includes('Head to head'));
  assert.ok(rust.includes('normalize_h2h'));
  for (const league of ['laliga', 'ucl', 'epl', 'seriea', 'bundesliga', 'ligue1', 'isl']) {
    assert.ok(app.includes("'" + league + "'"), league);
    assert.ok(rust.includes('"' + league + '"'), league);
  }
});

test('pitch label revert and subs inset', () => {
  assert.ok(css.includes('.pitch-team{left:30px'));
  assert.ok(css.includes('.score-subs-grid{max-width:760px'));
  assert.ok(css.includes('padding-left:28px;padding-right:28px'));
});
