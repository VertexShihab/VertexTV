/* VertexTV in-app update: check, download, verify, install.
 *
 * Ported from AniFam's updater (round 27 protections + round 50
 * rate-limit fix): the Rust `check_update` command asks the
 * rate-limit-free github.com releases/latest redirect first
 * (the unauthenticated API is only enrichment/fallback — it
 * allows 60 requests/hour per IP and VertexTV used to spend it
 * on every launch), resolves
 * this platform's asset (NSIS setup / Android APK); `download_update` streams it in the
 * background (async in Rust, so this dialog and the window stay
 * responsive), emitting `update:progress` events, and resolves
 * only once the file is complete and verified (byte count +
 * SHA-256 when GitHub provides a digest — a partial or corrupt
 * installer is deleted in Rust and never launches);
 * `install_update` re-verifies, launches the installer and
 * closes the app. `cancel_update_download` stops an in-flight
 * download promptly, including on a stalled connection.
 *
 * Dialog states: available (Download update / View release /
 * Later) -> downloading (progress bar, % + MB, Cancel) -> ready
 * (Install now / Later) -> error (message, Retry / View release
 * / Close). Closing the dialog mid-download (Esc / backdrop)
 * cancels the download instead of letting it finish in the
 * background. On non-Windows, or when the release carries no
 * installer asset, only View release is offered.
 *
 *   window.Updater.check(manual)  -> Promise<UpdateInfo|null>
 *       manual=true when the user pressed #updateCheckBtn: the
 *       outcome is always reported in #updateStatus, and an
 *       available update opens the dialog even if that version
 *       was dismissed this session. manual=false/omitted is the
 *       quiet startup check: fresh on every launch (AniFam
 *       round 58 - the old 6 h cache + 1-12 h failure backoff
 *       hid a release published after the last check on every
 *       reopen, and a persisted snooze hid it forever; only the
 *       manual check ever surfaced it). The redirect check is
 *       rate-limit-free, so no cache/backoff gates it: the cache
 *       only backs the rate-limit wait and a failed-check
 *       fallback popup, and Later dismisses for the session
 *       only. Offline / up-to-date shows nothing; an available
 *       update opens the dialog, queued behind any modal that
 *       is already open instead of dropped for the launch.
 *       UpdateInfo is the Rust shape, camelCase:
 *       { current, latest, available, url, asset, os } where
 *       asset is { name, size, downloadUrl, sha256 } or null.
 *       Resolves null when the check could not run.
 *   window.Updater.init()         wire #updateCheckBtn (once) and
 *                                 run the quiet check ~2.5s after boot.
 *   window.Updater.showDialog(info)  open the dialog for an
 *                                 available update (tests/tools).
 *
 * DOM contract (index.html): #updateCheckBtn, #updateStatus.
 * No emoji anywhere — plain text and the app's .btn classes only.
 * Dialog styles live in styles.css (.upd-*), AniStation
 * monochrome tokens.
 */
(function () {
  'use strict';

  var DISMISS_KEY = 'vertextv.updateDismissed';
  // AniFam round 58: no cache TTL and no failure backoff gate
  // the startup check - it is fresh on every launch so a newer
  // release pops up on open. The cache only remembers the last
  // success (failed-check fallback popup) and a rate-limit
  // reset time (wait instead of hammering). Manual checks are
  // always fresh too.
  var CACHE_KEY = 'vertextv.updateCheck.v1';
  var AUTO_DELAY_MS = 2500;
  var PROGRESS_EVENT = 'update:progress';

  var inFlight = null;   // Promise<UpdateInfo|null> while a check runs
  var autoScheduled = false;
  var dialogOpen = false;
  var pendingDialog = null;  // update queued behind an open modal
  var pendingObserver = null;
  // Version whose installer is downloaded + verified in Rust this
  // session, so reopening the dialog returns to the ready state
  // instead of downloading again.
  var readyVersion = '';

  function invoke(cmd, args) {
    var fn = window.__TAURI__ && window.__TAURI__.core && window.__TAURI__.core.invoke;
    if (!fn) return Promise.reject(new Error('no-backend'));
    return fn(cmd, args || {});
  }

  function listenProgress(handler) {
    var fn = window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.event.listen;
    if (!fn) return Promise.resolve(null);
    return fn(PROGRESS_EVENT, function (e) { handler(e && e.payload); });
  }

  function setStatus(text) {
    var n = document.getElementById('updateStatus');
    if (n) n.textContent = text;
  }

  // Later dismisses for this session only (AniFam round 58):
  // the next launch prompts again, so an update is never
  // snoozed away forever by one tap. The old persisted snooze
  // key is cleared so it cannot keep hiding the popup.
  function dismissedThisSession(version) {
    try { return sessionStorage.getItem(DISMISS_KEY) === (version || ''); }
    catch (e) { return false; }
  }

  function dismissForSession(version) {
    try { sessionStorage.setItem(DISMISS_KEY, version || ''); } catch (e) { /* ignore */ }
    try { localStorage.removeItem('vertextv.updateSnoozedVersion'); } catch (e) { /* ignore */ }
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeCache(patch) {
    try {
      var next = readCache() || {};
      Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    } catch (e) { /* checks simply run uncached */ }
  }

  function recordSuccess(info) {
    writeCache({ at: Date.now(), rateLimitedUntil: 0, failCount: 0, nextAutoAt: 0, result: info });
  }

  // Failures never back the startup check off (round 58); only
  // a rate-limit reset is remembered, parsed from the Rust
  // message ("try again in about N minutes"), so checks wait
  // instead of hammering a limited network.
  function recordFailure(err) {
    var msg = errText(err);
    if (!/rate-limit/i.test(msg)) return;
    var m = msg.match(/about (\d+) minute/);
    var mins = m ? parseInt(m[1], 10) : 60;
    writeCache({ rateLimitedUntil: Date.now() + mins * 60 * 1000 });
  }

  function rateLimitedWaitMs() {
    var cache = readCache();
    if (cache && cache.rateLimitedUntil) {
      var wait = cache.rateLimitedUntil - Date.now();
      if (wait > 0) return wait;
    }
    return 0;
  }

  // Cached result for the failed-check fallback popup, or
  // null. Trusted only for the build it was checked from
  // (sidebar version): after updating, an old "update
  // available" must not reappear. No TTL: it never answers a
  // check by itself, it only surfaces when the fresh check
  // could not run.
  function cachedResult() {
    var cache = readCache();
    if (!cache || !cache.result) return null;
    var el = document.getElementById('sideVersion');
    var current = el ? String(el.textContent || '').trim() : '';
    if (current && cache.result.current !== current) return null;
    return cache.result;
  }

  // Rust Err(String) rejects with the string itself, not an Error.
  function errText(err) {
    if (err && err.message === 'no-backend') {
      return 'Update check is only available in the app.';
    }
    var msg = (typeof err === 'string') ? err : (err && err.message) ? err.message : '';
    return msg || 'Could not check for updates — are you online?';
  }

  function isCancelled(err) {
    return err === 'cancelled' || (err && err.message === 'cancelled');
  }

  function formatMB(bytes) {
    return (Math.max(0, bytes || 0) / 1048576).toFixed(1) + ' MB';
  }

  function progressPct(downloaded, total) {
    if (!total) return 0;
    return Math.min(100, Math.round(((downloaded || 0) / total) * 100));
  }

  // In-app flow: Rust resolved this platform's asset — setup.exe
  // on Windows, APK on Android (AniFam dialog, both platforms).
  function canDownload(info) {
    return !!(info && (info.os === 'windows' || info.os === 'android') && info.asset &&
      info.asset.name && info.asset.downloadUrl && info.asset.size >= 0);
  }

  function showDialog(info) {
    if (dialogOpen || !info) return;
    dialogOpen = true;

    var previouslyFocused = document.activeElement;
    var state = 'available'; // available|downloading|ready|error|installing
    var errorPhase = 'download'; // which step Retry repeats
    var unlisten = null;

    var backdrop = document.createElement('div');
    backdrop.className = 'upd-backdrop modal-backdrop';

    var card = document.createElement('div');
    card.className = 'upd-card modal';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'upd-title');

    var title = document.createElement('h2');
    title.className = 'upd-title';
    title.id = 'upd-title';
    title.textContent = 'Update available';

    var body = document.createElement('p');
    body.className = 'upd-body';

    var bar = document.createElement('div');
    bar.className = 'upd-bar';
    bar.hidden = true;
    var fill = document.createElement('div');
    fill.className = 'upd-fill';
    bar.appendChild(fill);

    var prog = document.createElement('p');
    prog.className = 'upd-status';
    prog.hidden = true;

    var error = document.createElement('p');
    error.className = 'upd-error';
    error.hidden = true;

    var row = document.createElement('div');
    row.className = 'upd-row';

    function makeBtn(label, primary, onClick) {
      var b = document.createElement('button');
      b.className = primary ? 'btn primary' : 'btn';
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', onClick);
      return b;
    }

    function setButtons(buttons) {
      row.textContent = '';
      buttons.forEach(function (b) { row.appendChild(b); });
      var focusBtn = buttons[buttons.length - 1];
      if (focusBtn && focusBtn.focus) focusBtn.focus();
    }

    function close() {
      document.removeEventListener('keydown', onKey, true);
      if (unlisten) { try { unlisten(); } catch (e) { /* ignore */ } unlisten = null; }
      backdrop.remove();
      dialogOpen = false;
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    }

    function dismiss() {
      // Dismiss this exact version for the session only: no
      // re-nag this launch, a manual check still reports it,
      // and the next launch prompts again.
      dismissForSession(info.latest);
      close();
    }

    function cancelDownload() {
      // The download promise then rejects with 'cancelled' and
      // the dialog returns to the available state.
      invoke('cancel_update_download').catch(function () { /* ignore */ });
    }

    function onKey(e) {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (state === 'downloading') { cancelDownload(); return; }
      if (state === 'installing') return;
      dismiss();
    }

    function openRelease() {
      if (!info.url) return;
      invoke('open_external', { url: info.url }).then(function () {
        dismissForSession(info.latest);
        close();
      }).catch(function (err) {
        error.textContent = errText(err);
        error.hidden = false;
      });
    }

    function renderAvailable(note) {
      state = 'available';
      title.textContent = 'Update available';
      body.textContent =
        'VertexTV ' + (info.latest || '') + ' is available — you are on ' +
        (info.current || '') + '.' +
        (canDownload(info)
          ? ' Download it here' + (info.asset.size > 0 ? ' (' + formatMB(info.asset.size) + ')' : '') + ', or from the release page.' +
            (info.os === 'android'
              ? ' Android will ask you to confirm the install.'
              : ' The installer is unsigned, so Windows may show a SmartScreen prompt.')
          : ' Download it from the release page.');
      bar.hidden = true;
      prog.hidden = !note;
      prog.textContent = note || '';
      error.hidden = true;
      var buttons = [makeBtn('Later', false, dismiss)];
      if (info.url) buttons.push(makeBtn('View release', !canDownload(info), openRelease));
      if (canDownload(info)) buttons.push(makeBtn('Download update', true, startDownload));
      setButtons(buttons);
    }

    function renderDownloading() {
      state = 'downloading';
      title.textContent = 'Downloading update';
      body.textContent =
        'VertexTV ' + (info.latest || '') + ' is downloading. You can keep using the app.';
      bar.hidden = false;
      fill.style.width = '0%';
      prog.hidden = false;
      prog.textContent = (info.asset && info.asset.size > 0)
        ? 'Downloading update… 0% (0.0 MB of ' + formatMB(info.asset.size) + ')'
        : 'Downloading update…';
      error.hidden = true;
      setButtons([makeBtn('Cancel', false, cancelDownload)]);
    }

    function renderReady() {
      state = 'ready';
      readyVersion = info.latest || '';
      title.textContent = 'Update ready';
      body.textContent =
        'VertexTV ' + (info.latest || '') + ' is downloaded and verified. ' +
        (info.os === 'android'
          ? 'Install now opens the Android installer — confirm there to update.'
          : 'Install now opens the installer and closes VertexTV so it can update. ' +
            'The installer is unsigned, so Windows may show a SmartScreen prompt.');
      bar.hidden = true;
      prog.hidden = true;
      error.hidden = true;
      setButtons([
        makeBtn('Later', false, dismiss),
        makeBtn('Install now', true, startInstall),
      ]);
    }

    function renderError(message, phase) {
      state = 'error';
      errorPhase = phase;
      title.textContent = phase === 'install' ? 'Could not start the install' : 'Download failed';
      body.textContent =
        'VertexTV ' + (info.latest || '') + ' could not be ' +
        (phase === 'install' ? 'installed.' : 'downloaded.');
      bar.hidden = true;
      prog.hidden = true;
      error.textContent = message;
      error.hidden = false;
      var buttons = [makeBtn('Close', false, dismiss)];
      if (info.url) buttons.push(makeBtn('View release', false, openRelease));
      buttons.push(makeBtn('Retry', true, function () {
        if (errorPhase === 'install') startInstall();
        else startDownload();
      }));
      setButtons(buttons);
    }

    function onProgress(p) {
      if (state !== 'downloading' || !p) return;
      var total = p.total || (info.asset && info.asset.size) || 0;
      var done = p.downloaded || 0;
      var pct = progressPct(done, total);
      fill.style.width = pct + '%';
      prog.textContent = total > 0
        ? 'Downloading update… ' + pct + '% (' + formatMB(done) + ' of ' + formatMB(total) + ')' +
          (pct >= 100 ? ' — verifying…' : '')
        : 'Downloading update… ' + formatMB(done);
    }

    function startDownload() {
      if (state === 'downloading' || !canDownload(info)) return;
      renderDownloading();
      listenProgress(onProgress).then(function (fn) {
        unlisten = (typeof fn === 'function') ? fn : null;
      }).catch(function () { unlisten = null; });
      invoke('download_update', { asset: info.asset, version: info.latest }).then(function () {
        if (unlisten) { try { unlisten(); } catch (e) { /* ignore */ } unlisten = null; }
        if (!dialogOpen) return;
        renderReady();
      }).catch(function (err) {
        if (unlisten) { try { unlisten(); } catch (e) { /* ignore */ } unlisten = null; }
        if (!dialogOpen) return;
        if (isCancelled(err)) {
          renderAvailable('Download cancelled.');
        } else {
          renderError(errText(err), 'download');
        }
      });
    }

    function startInstall() {
      if (state === 'installing') return;
      state = 'installing';
      title.textContent = 'Launching installer';
      body.textContent = info.os === 'android'
        ? 'The Android installer is opening — confirm there to update.'
        : 'The installer is opening and VertexTV will close so it can update.';
      bar.hidden = true;
      prog.hidden = true;
      error.hidden = true;
      var btn = makeBtn('Launching…', true, function () { /* busy */ });
      btn.disabled = true;
      setButtons([btn]);
      invoke('install_update').then(function (apkPath) {
        if (info.os === 'android') {
          // Rust verified the APK; native bridge opens the
          // system package installer (unknown-apps permission
          // settings first when Android requires it).
          var bridge = window.VertexNative;
          if (!bridge || !bridge.installApk || !apkPath) {
            renderError('Android installer bridge is unavailable. Use View release.', 'install');
            return;
          }
          var result = '';
          try { result = String(bridge.installApk(apkPath) || ''); } catch (e) { result = ''; }
          if (result === 'permission') {
            renderError('Allow VertexTV to install apps in the Android settings that just opened, then tap Retry.', 'install');
          } else if (result === 'ok') {
            body.textContent = 'Installer launched — confirm the update there.';
          } else {
            renderError('Could not open the Android installer (' + (result || 'no result') + '). Use View release.', 'install');
          }
          return;
        }
        body.textContent = 'Installer launched — VertexTV will close now.';
      }).catch(function (err) {
        if (!dialogOpen) return;
        renderError(errText(err), 'install');
      });
    }

    backdrop.addEventListener('click', function (e) {
      if (e.target !== backdrop) return;
      if (state === 'downloading') { cancelDownload(); return; }
      if (state === 'installing') return;
      dismiss();
    });

    card.appendChild(title);
    card.appendChild(body);
    card.appendChild(bar);
    card.appendChild(prog);
    card.appendChild(error);
    card.appendChild(row);
    backdrop.appendChild(card);
    document.body.appendChild(backdrop);
    document.addEventListener('keydown', onKey, true);

    if (readyVersion && readyVersion === (info.latest || '') && canDownload(info)) {
      renderReady();
    } else {
      renderAvailable('');
    }
  }

  // Another modal (settings, picker, ...) currently up? The
  // update dialog queues behind it instead of stacking on top
  // or being dropped for the whole launch (AniFam round 58).
  function blockingModalOpen() {
    if (!document.querySelectorAll) return false;
    var nodes = document.querySelectorAll('.modal-backdrop');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var cls = ' ' + String(n.className || '') + ' ';
      if (cls.indexOf(' upd-backdrop ') !== -1) continue;
      if (cls.indexOf(' hidden ') !== -1) continue;
      if (n.hidden) continue;
      if (n.style && n.style.display === 'none') continue;
      return true;
    }
    return false;
  }

  function maybeShowDialog(info) {
    if (!info || !info.available) return false;
    if (dismissedThisSession(info.latest || '')) return false;
    if (dialogOpen || blockingModalOpen()) {
      pendingDialog = info;
      if (!pendingObserver && typeof MutationObserver !== 'undefined' && document.body) {
        pendingObserver = new MutationObserver(function () {
          if (!pendingDialog || dialogOpen || blockingModalOpen()) return;
          var queued = pendingDialog;
          pendingDialog = null;
          maybeShowDialog(queued);
        });
        pendingObserver.observe(document.body, {
          childList: true, subtree: true, attributes: true,
          attributeFilter: ['class', 'hidden', 'style'],
        });
      }
      return true;
    }
    showDialog(info);
    return true;
  }

  function runCheck() {
    if (inFlight) return inFlight;
    inFlight = invoke('check_update').then(function (info) {
      inFlight = null;
      if (info) recordSuccess(info);
      return info || null;
    }, function (err) {
      inFlight = null;
      recordFailure(err);
      throw err;
    });
    return inFlight;
  }

  function check(manual) {
    var btn = document.getElementById('updateCheckBtn');
    if (manual) {
      setStatus('Checking for updates\u2026');
      if (btn) btn.disabled = true;
    }
    // Rate-limit wait: do not hammer a limited network. The
    // startup check still surfaces a cached known update; a
    // manual click is told when to retry. An in-flight check
    // is shared instead of refused.
    var waitMs = rateLimitedWaitMs();
    if (waitMs > 0 && !inFlight) {
      if (btn) btn.disabled = false;
      if (manual) {
        var mins = Math.max(1, Math.ceil(waitMs / 60000));
        setStatus('GitHub is rate-limiting update checks \u2014 please try again in about ' +
          mins + ' minute' + (mins === 1 ? '' : 's') + '.');
      } else {
        maybeShowDialog(cachedResult());
      }
      return Promise.resolve(null);
    }
    // Fresh on every launch / click: no cache TTL, no failure
    // backoff (AniFam round 58). The cache only steps in when
    // the fresh startup check fails.
    return runCheck().then(function (info) {
      if (btn) btn.disabled = false;
      if (!info) {
        if (manual) setStatus('Could not check for updates \u2014 are you online?');
        else maybeShowDialog(cachedResult());
        return null;
      }
      if (info.available) {
        if (manual) {
          setStatus('VertexTV ' + (info.latest || '') + ' is available.');
          showDialog(info);
        } else {
          maybeShowDialog(info);
        }
      } else if (manual) {
        setStatus("You're up to date \u2014 VertexTV " + (info.current || '') + '.');
      }
      return info;
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      if (manual) setStatus(errText(err));
      else maybeShowDialog(cachedResult());
      return null;
    });
  }

  function init() {
    var btn = document.getElementById('updateCheckBtn');
    if (btn && !btn.dataset.updaterWired) {
      btn.dataset.updaterWired = '1';
      btn.addEventListener('click', function () { check(true); });
    }
    if (autoScheduled) return;
    autoScheduled = true;
    setTimeout(function () { check(false); }, AUTO_DELAY_MS);
  }

  window.Updater = {
    check: check,
    init: init,
    showDialog: showDialog,
    // Pure helpers, exposed for tests.
    _internals: {
      canDownload: canDownload,
      formatMB: formatMB,
      progressPct: progressPct,
      isCancelled: isCancelled,
    },
  };
})();
