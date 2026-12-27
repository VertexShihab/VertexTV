// VertexTV — in-app update dialog tests.
// Run: node --test tests/updater.test.js   (no deps)
//
// Loads the REAL src/updater.js in a vm with a stub DOM and a
// programmable fake Tauri bridge, then drives the dialog through
// its states the way the UI does: available -> downloading
// (progress events) -> ready -> installing, plus cancel, error +
// Retry, non-Windows fallback, and snooze/manual-check behaviour.
// The Rust download/verify logic is covered by the fixture tests
// in src-tauri/src/update.rs.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.dataset = {};
    this.style = {};
    this._className = '';
    this._listeners = {};
    this._text = '';
    this.hidden = false;
    this.disabled = false;
    this.id = '';
    this.type = '';
    this.parent = null;
  }
  set className(v) { this._className = String(v); }
  get className() { return this._className; }
  set textContent(v) {
    this._text = String(v);
    if (v === '') this.children = [];
  }
  get textContent() {
    if (this.children.length) return this.children.map((c) => c.textContent).join('');
    return this._text;
  }
  appendChild(child) {
    child.parent = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (this.parent) {
      this.parent.children = this.parent.children.filter((c) => c !== this);
      this.parent = null;
    }
  }
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
  removeEventListener(type, fn) {
    this._listeners[type] = (this._listeners[type] || []).filter((f) => f !== fn);
  }
  click() { (this._listeners.click || []).forEach((fn) => fn({ target: this })); }
  setAttribute(k, v) { this['_attr_' + k] = v; }
  focus() { this.focused = true; }
  findAll(pred, out) {
    out = out || [];
    if (pred(this)) out.push(this);
    this.children.forEach((c) => c.findAll(pred, out));
    return out;
  }
}

function makeEnv(handlers) {
  const body = new El('body');
  const head = new El('head');
  const byId = {};
  const checkBtn = new El('button');
  checkBtn.id = 'updateCheckBtn';
  const status = new El('p');
  status.id = 'updateStatus';
  const sideVersion = new El('span');
  sideVersion.id = 'sideVersion';
  sideVersion.textContent = '0.4.5';
  byId.updateCheckBtn = checkBtn;
  byId.updateStatus = status;
  byId.sideVersion = sideVersion;
  const docListeners = {};
  const document = {
    body,
    head,
    activeElement: null,
    createElement: (tag) => new El(tag),
    getElementById: (id) => byId[id] || null,
    querySelectorAll: (sel) => sel.includes('modal-backdrop')
      ? body.findAll((e) => (' ' + e.className + ' ').includes(' modal-backdrop '))
      : [],
    addEventListener: (type, fn) => { (docListeners[type] = docListeners[type] || []).push(fn); },
    removeEventListener: (type, fn) => {
      docListeners[type] = (docListeners[type] || []).filter((f) => f !== fn);
    },
  };
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const sessionStore = {};
  const sessionStorage = {
    getItem: (k) => (k in sessionStore ? sessionStore[k] : null),
    setItem: (k, v) => { sessionStore[k] = String(v); },
    removeItem: (k) => { delete sessionStore[k]; },
  };
  const observers = [];
  class MutationObserver {
    constructor(fn) { this.fn = fn; observers.push(this); }
    observe() {}
    disconnect() {}
  }
  const calls = [];
  let progressHandler = null;
  const window = {
    document,
    localStorage,
    __TAURI__: {
      core: {
        invoke: (cmd, args) => {
          calls.push({ cmd, args });
          const h = handlers[cmd];
          if (!h) return Promise.reject(new Error('unknown ' + cmd));
          return h(args, api);
        },
      },
      event: {
        listen: (name, fn) => {
          assert.equal(name, 'update:progress');
          progressHandler = fn;
          return Promise.resolve(() => { progressHandler = null; });
        },
      },
    },
  };
  const api = {
    window, document, body, checkBtn, status, store, sessionStore, calls,
    fireObservers: () => observers.forEach((o) => o.fn()),
    emitProgress: (payload) => { if (progressHandler) progressHandler({ payload }); },
    hasProgressListener: () => !!progressHandler,
    keydown: (key) => {
      (docListeners.keydown || []).slice().forEach((fn) => fn({ key, preventDefault() {} }));
    },
    buttons: () => body.findAll((e) => e.tagName === 'BUTTON'),
    button: (label) => body.findAll((e) => e.tagName === 'BUTTON' && e.textContent === label)[0],
    text: () => body.textContent,
  };
  const sandbox = {
    window, document, localStorage, sessionStorage, MutationObserver,
    console, setTimeout, clearTimeout,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'updater.js'), 'utf8').replace(/\r\n/g, '\n');
  vm.runInContext(src, sandbox, { filename: 'updater.js' });
  api.Updater = window.Updater;
  return api;
}

const INFO = {
  current: '0.4.5',
  latest: '0.5.0',
  available: true,
  url: 'https://github.com/VertexShihab/VertexTV-Desktop/releases/tag/v0.5.0',
  asset: {
    name: 'VertexTV_0.5.0_x64-setup.exe',
    size: 4400000,
    downloadUrl: 'https://github.com/VertexShihab/VertexTV-Desktop/releases/download/v0.5.0/VertexTV_0.5.0_x64-setup.exe',
    sha256: 'a'.repeat(64),
  },
  os: 'windows',
};

test('available -> downloading (progress) -> ready -> install', async () => {
  let resolveDownload;
  const env = makeEnv({
    check_update: () => Promise.resolve(INFO),
    download_update: () => new Promise((r) => { resolveDownload = r; }),
    install_update: () => Promise.resolve(null),
    cancel_update_download: () => Promise.resolve(null),
    open_external: () => Promise.resolve(null),
  });
  await env.Updater.check(true);
  assert.match(env.status.textContent, /0\.5\.0 is available/);
  assert.ok(env.button('Download update'), 'download offered');
  assert.ok(env.button('View release'));
  assert.ok(env.button('Later'));
  assert.match(env.text(), /4\.2 MB/);

  env.button('Download update').click();
  await sleep(0);
  assert.ok(env.button('Cancel'), 'cancel while downloading');
  assert.match(env.text(), /Downloading update/);
  const dl = env.calls.find((c) => c.cmd === 'download_update');
  assert.equal(dl.args.version, '0.5.0');
  assert.equal(dl.args.asset.name, 'VertexTV_0.5.0_x64-setup.exe');

  env.emitProgress({ downloaded: 2200000, total: 4400000 });
  assert.match(env.text(), /50% \(2\.1 MB of 4\.2 MB\)/);
  env.emitProgress({ downloaded: 4400000, total: 4400000 });
  assert.match(env.text(), /100%.*verifying/);

  resolveDownload({ version: '0.5.0', name: INFO.asset.name, size: INFO.asset.size });
  await sleep(0);
  assert.match(env.text(), /Update ready/);
  assert.match(env.text(), /downloaded and verified/);
  assert.match(env.text(), /closes VertexTV/);
  assert.equal(env.hasProgressListener(), false, 'progress listener cleaned up');

  env.button('Install now').click();
  await sleep(0);
  assert.ok(env.calls.some((c) => c.cmd === 'install_update'));
  assert.match(env.text(), /Installer launched/);
});

test('cancel mid-download returns to available with a note', async () => {
  let rejectDownload;
  const env = makeEnv({
    download_update: () => new Promise((_, rej) => { rejectDownload = rej; }),
    cancel_update_download: () => { rejectDownload('cancelled'); return Promise.resolve(null); },
  });
  env.Updater.showDialog(INFO);
  env.button('Download update').click();
  await sleep(0);
  env.button('Cancel').click();
  await sleep(0);
  assert.ok(env.calls.some((c) => c.cmd === 'cancel_update_download'));
  assert.match(env.text(), /Download cancelled\./);
  assert.ok(env.button('Download update'), 'can start again');
  assert.equal(env.hasProgressListener(), false);
});

test('Esc while downloading cancels instead of closing', async () => {
  let rejectDownload;
  const env = makeEnv({
    download_update: () => new Promise((_, rej) => { rejectDownload = rej; }),
    cancel_update_download: () => { rejectDownload('cancelled'); return Promise.resolve(null); },
  });
  env.Updater.showDialog(INFO);
  env.button('Download update').click();
  await sleep(0);
  env.keydown('Escape');
  await sleep(0);
  assert.ok(env.calls.some((c) => c.cmd === 'cancel_update_download'));
  assert.match(env.text(), /Download cancelled\./);
  assert.ok(env.button('Later'), 'dialog still open');
});

test('download error shows Retry / View release / Close; Retry re-downloads', async () => {
  let attempts = 0;
  const env = makeEnv({
    download_update: () => {
      attempts += 1;
      return attempts === 1
        ? Promise.reject('The connection was lost during the download. Check your connection and try again.')
        : Promise.resolve({ version: '0.5.0', name: INFO.asset.name, size: INFO.asset.size });
    },
    open_external: () => Promise.resolve(null),
  });
  env.Updater.showDialog(INFO);
  env.button('Download update').click();
  await sleep(0);
  assert.match(env.text(), /Download failed/);
  assert.match(env.text(), /connection was lost/);
  assert.ok(env.button('Retry'));
  assert.ok(env.button('View release'));
  assert.ok(env.button('Close'));

  env.button('Retry').click();
  await sleep(0);
  assert.equal(attempts, 2);
  assert.match(env.text(), /Update ready/);
});

test('install failure errors with Retry that re-installs', async () => {
  let installs = 0;
  const env = makeEnv({
    download_update: () => Promise.resolve({ version: '0.5.0', name: INFO.asset.name, size: INFO.asset.size }),
    install_update: () => {
      installs += 1;
      return installs === 1
        ? Promise.reject('Could not launch the installer: denied')
        : Promise.resolve(null);
    },
    open_external: () => Promise.resolve(null),
  });
  env.Updater.showDialog(INFO);
  env.button('Download update').click();
  await sleep(0);
  env.button('Install now').click();
  await sleep(0);
  assert.match(env.text(), /Could not start the install/);
  assert.match(env.text(), /Could not launch the installer/);
  env.button('Retry').click();
  await sleep(0);
  assert.equal(installs, 2);
  assert.match(env.text(), /Installer launched/);
});

test('non-Windows / no asset: View release only, no download', async () => {
  const env = makeEnv({ open_external: () => Promise.resolve(null) });
  env.Updater.showDialog({ ...INFO, os: 'linux' });
  assert.equal(env.button('Download update'), undefined);
  assert.ok(env.button('View release'));
  env.button('Later').click();
  assert.equal(env.sessionStore['vertextv.updateDismissed'], '0.5.0', 'Later dismisses for the session');
  assert.equal(env.store['vertextv.updateSnoozedVersion'], undefined, 'dismiss is never persisted');

  const env2 = makeEnv({ open_external: () => Promise.resolve(null) });
  env2.Updater.showDialog({ ...INFO, asset: null });
  assert.equal(env2.button('Download update'), undefined);
  assert.ok(env2.button('View release'));
});

test('session dismiss: quiet check suppressed, manual check still opens', async () => {
  const env = makeEnv({
    check_update: () => Promise.resolve(INFO),
    open_external: () => Promise.resolve(null),
  });
  env.sessionStore['vertextv.updateDismissed'] = '0.5.0';
  // A persisted snooze from an older build must not hide it.
  env.store['vertextv.updateSnoozedVersion'] = '0.5.0';
  await env.Updater.check(false);
  assert.equal(env.buttons().length, 0, 'quiet check dismissed this session');
  await env.Updater.check(true);
  assert.ok(env.button('Download update'), 'manual check opens despite snooze');
});

test('ready state is restored when the dialog reopens in-session', async () => {
  const env = makeEnv({
    download_update: () => Promise.resolve({ version: '0.5.0', name: INFO.asset.name, size: INFO.asset.size }),
    install_update: () => Promise.resolve(null),
  });
  env.Updater.showDialog(INFO);
  env.button('Download update').click();
  await sleep(0);
  assert.match(env.text(), /Update ready/);
  env.button('Later').click();
  assert.equal(env.buttons().length, 0, 'dialog closed');
  env.Updater.showDialog(INFO);
  assert.match(env.text(), /Update ready/, 'no re-download needed');
  assert.ok(env.button('Install now'));
});

test('open popup: fresh check beats a fresh up-to-date cache', async () => {
  const env = makeEnv({ check_update: () => Promise.resolve(INFO) });
  env.store['vertextv.updateCheck.v1'] = JSON.stringify({
    at: Date.now(), result: { ...INFO, latest: '0.4.5', available: false },
  });
  await env.Updater.check(false);
  assert.ok(env.calls.some((c) => c.cmd === 'check_update'), 'startup check ran fresh');
  assert.ok(env.button('Download update'), 'newer release pops up on open');
});

test('open popup: old failure backoff no longer gates the startup check', async () => {
  const env = makeEnv({ check_update: () => Promise.resolve(INFO) });
  env.store['vertextv.updateCheck.v1'] = JSON.stringify({
    failCount: 3, nextAutoAt: Date.now() + 4 * 60 * 60 * 1000,
  });
  await env.Updater.check(false);
  assert.ok(env.calls.some((c) => c.cmd === 'check_update'));
  assert.ok(env.button('Download update'));
});

test('open popup: failed fresh check falls back to cached update, same build only', async () => {
  const env = makeEnv({ check_update: () => Promise.reject('offline') });
  env.store['vertextv.updateCheck.v1'] = JSON.stringify({ at: 1, result: INFO });
  await env.Updater.check(false);
  assert.ok(env.button('Download update'), 'cached update surfaces when fresh check fails');

  const env2 = makeEnv({ check_update: () => Promise.reject('offline') });
  env2.store['vertextv.updateCheck.v1'] = JSON.stringify({
    at: 1, result: { ...INFO, current: '0.4.4' },
  });
  await env2.Updater.check(false);
  assert.equal(env2.buttons().length, 0, 'cache from another build never reappears');
});

test('open popup: rate-limit wait shows cached update, manual told to retry', async () => {
  const env = makeEnv({ check_update: () => Promise.resolve(INFO) });
  env.store['vertextv.updateCheck.v1'] = JSON.stringify({
    rateLimitedUntil: Date.now() + 30 * 60 * 1000, result: INFO,
  });
  await env.Updater.check(false);
  assert.equal(env.calls.length, 0, 'no hammering while rate-limited');
  assert.ok(env.button('Download update'), 'cached update still pops up');
  env.button('Later').click();
  await env.Updater.check(true);
  assert.match(env.status.textContent, /rate-limiting.*about 30 minutes/);
});

test('open popup: queues behind an open modal instead of dropping', async () => {
  const env = makeEnv({ check_update: () => Promise.resolve(INFO) });
  const blocker = env.document.createElement('div');
  blocker.className = 'modal-backdrop';
  env.body.appendChild(blocker);
  await env.Updater.check(false);
  assert.equal(env.button('Download update'), undefined, 'not stacked over the modal');
  blocker.remove();
  env.fireObservers();
  assert.ok(env.button('Download update'), 'popup appears once the modal closes');
});

test('pure helpers', () => {
  const env = makeEnv({});
  const { canDownload, formatMB, progressPct, isCancelled } = env.Updater._internals;
  assert.equal(canDownload(INFO), true);
  assert.equal(canDownload({ ...INFO, os: 'linux' }), false);
  assert.equal(canDownload({ ...INFO, asset: null }), false);
  assert.equal(formatMB(4400000), '4.2 MB');
  assert.equal(progressPct(1, 4), 25);
  assert.equal(progressPct(10, 4), 100);
  assert.equal(progressPct(1, 0), 0);
  assert.equal(isCancelled('cancelled'), true);
  assert.equal(isCancelled(new Error('cancelled')), true);
  assert.equal(isCancelled('boom'), false);
});
