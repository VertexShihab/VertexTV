/* VertexTV real PiP window. AniFam Feature 8 pattern: a second
   always-on-top Tauri window, not native video PiP. The window is
   created non-focusable from Rust so opening it and clicking its
   controls do not steal focus from a game; mouse controls only.
   A live stream cannot move between webviews, so the same resolved
   proxy URL restarts here (live edge / saved VOD time) while the
   main player suspends, and return hands state back. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const video = $('pip-video'), stage = $('pip-stage');
  const invoke = (cmd, args) => window.__TAURI__?.core?.invoke?.(cmd, args);
  const icon = (body, solid) => '<svg viewBox="0 0 24 24" width="18" height="18" fill="' + (solid ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  const ICONS = {
    play: icon('<path d="M7 4.6v14.8L19.5 12z" fill="currentColor" stroke="none"/>', true),
    pause: icon('<path d="M8 5h2.8v14H8zM13.2 5H16v14h-2.8z" fill="currentColor" stroke="none"/>', true),
    volume: icon('<path d="M11 5 6.5 8.8H3v6.4h3.5L11 19z" fill="currentColor" stroke="none"/><path d="M15 9.2a4.2 4.2 0 0 1 0 5.6M18 6.2a8.4 8.4 0 0 1 0 11.6"/>'),
    volumeOff: icon('<path d="M11 5 6.5 8.8H3v6.4h3.5L11 19z" fill="currentColor" stroke="none"/><path d="m16 9.5 5 5M21 9.5l-5 5"/>'),
    restore: icon('<path d="M9 4H4v5M4 4l6 6M15 20h5v-5M20 20l-6-6"/>'),
    close: icon('<path d="m6 6 12 12M18 6 6 18"/>'),
    full: icon('<path d="M8.5 3.5H3.5v5M15.5 3.5h5v5M15.5 20.5h5v-5M8.5 20.5h-5v-5"/>'),
  };
  let S = null, hls = null, dash = null, mpegts = null, gen = 0, returning = false, idleTimer = null, reportTimer = null, hasPlayed = false, loadingEpoch = 0;

  function hexToB64url(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
    let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function state() {
    return S ? { ...S, time: video.currentTime || S.time || 0, playing: !video.paused && !video.ended,
      volume: video.volume, muted: video.muted, opacity: Number($('pip-opacity').value) / 100 } : null;
  }
  function report() { if (S && !returning) invoke('pip_report', { payload: state() })?.catch(() => {}); }
  function paint() {
    $('pip-play').innerHTML = video.paused ? ICONS.play : ICONS.pause;
    $('pip-mute').innerHTML = video.muted || video.volume === 0 ? ICONS.volumeOff : ICONS.volume;
  }
  function wake() {
    stage.classList.remove('idle'); clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (!video.paused) stage.classList.add('idle'); }, 1800);
  }
  function loading(label) { loadingEpoch++; $('pip-loading').hidden = false; const el = $('pip-stage-label'); el.textContent = hasPlayed ? '' : (label || 'Loading…'); el.hidden = hasPlayed; $('pip-error').hidden = true; wake(); }
  function hideLoading() { loadingEpoch++; $('pip-loading').hidden = true; }
  function error(msg) { hideLoading(); $('pip-error-text').textContent = msg; $('pip-error').hidden = false; wake(); }
  function teardown() {
    gen++;
    if (hls) { try { hls.destroy(); } catch (_) {} hls = null; }
    if (dash) { try { dash.reset(); } catch (_) {} dash = null; }
    if (mpegts) { try { mpegts.destroy(); } catch (_) {} mpegts = null; }
    video.removeAttribute('src'); video.load();
  }
  function play() {
    video.play().then(paint).catch(() => {
      video.muted = true; paint();
      video.play().catch(() => error('Playback could not start.'));
    });
  }
  async function attach() {
    if (!S || !S.url) { error('No stream was handed to PiP.'); return; }
    const myGen = ++gen;
    loading(S.isLive ? 'Loading live stream…' : 'Loading…');
    const kind = String(S.kind || '').toLowerCase();
    const seek = () => {
      if (!S.isLive && S.time > 0 && isFinite(video.duration) && S.time < video.duration - 1) {
        try { video.currentTime = S.time; } catch (_) {}
      }
    };
    video.addEventListener('loadedmetadata', seek, { once: true });
    try {
      if (kind === 'dash') {
        await window.__loadVendor('dash'); if (myGen !== gen) return;
        dash = dashjs.MediaPlayer().create();
        dash.updateSettings({ streaming: { delay: { liveDelay: 16 }, buffer: { bufferTimeDefault: 30 } } });
        const drm = S.drm;
        if (drm && drm.scheme === 'clearkey' && drm.keys) {
          const keys = {};
          for (const [kid, key] of Object.entries(drm.keys)) keys[hexToB64url(kid)] = hexToB64url(key);
          dash.setProtectionData({ 'org.w3.clearkey': { clearkeys: keys } });
        }
        dash.initialize(video, S.url, S.playing !== false);
      } else if (kind === 'ts') {
        await window.__loadVendor('mpegts'); if (myGen !== gen) return;
        mpegts = mpegtsjs.createPlayer({ type: 'mpegts', isLive: !!S.isLive, url: S.url });
        mpegts.attachMediaElement(video); mpegts.load(); if (S.playing !== false) play();
      } else if (kind === 'mp4') {
        video.src = S.url; if (S.playing !== false) play();
      } else {
        await window.__loadVendor('hls'); if (myGen !== gen) return;
        if (window.Hls && Hls.isSupported()) {
          hls = new Hls({ enableWorker: true, lowLatencyMode: false, startFragPrefetch: false,
            maxBufferLength: 60, maxMaxBufferLength: 120, backBufferLength: 300,
            liveSyncDuration: 16, liveMaxLatencyDuration: Infinity, maxLiveSyncPlaybackRate: 1,
            fragLoadingTimeOut: 8000, manifestLoadingTimeOut: 6000, levelLoadingTimeOut: 6000 });
          hls.loadSource(S.url); hls.attachMedia(video);
          hls.on(Hls.Events.MANIFEST_PARSED, () => { if (S.playing !== false) play(); });
          hls.on(Hls.Events.ERROR, (_e, d) => {
            if (!d.fatal || myGen !== gen) return;
            if (d.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
            else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
            else error('Stream error in PiP.');
          });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = S.url; if (S.playing !== false) play();
        } else error('HLS playback is not supported in this build.');
      }
    } catch (_) { if (myGen === gen) error('Stream could not load in PiP.'); }
  }
  function applyOpacity(v) {
    const n = Math.max(35, Math.min(100, Math.round(Number(v) * 100) || 100));
    $('pip-opacity').value = String(n);
    document.documentElement.style.setProperty('--pip-opacity', String(n / 100));
    document.documentElement.style.setProperty('--pip-bg-alpha', String(0.35 + (n / 100) * 0.57));
    try { localStorage.setItem('vertex.pipOpacity', String(n / 100)); } catch (_) {}
  }
  function load(payload) {
    if (!payload) return;
    teardown(); returning = false; hasPlayed = false; S = { ...payload };
    $('pip-title').textContent = S.title || 'VertexTV';
    $('pip-sub').textContent = S.sub || (S.isLive ? 'LIVE' : '');
    document.title = (S.title || 'VertexTV') + ' — PiP';
    video.volume = typeof S.volume === 'number' ? S.volume : 1;
    video.muted = !!S.muted;
    let saved = null; try { saved = localStorage.getItem('vertex.pipOpacity'); } catch (_) {}
    applyOpacity(S.opacity != null ? S.opacity : (saved != null ? Number(saved) : 1));
    paint(); attach(); report();
  }
  function returnToMain(focus) {
    if (returning) return; returning = true;
    const st = state();
    if (st) invoke('pip_return', { payload: st, focus: !!focus })?.catch(() => {});
    else invoke('pip_close')?.catch(() => {});
  }

  $('pip-restore').innerHTML = ICONS.restore;
  $('pip-close').innerHTML = ICONS.close;
  $('pip-full').innerHTML = ICONS.full;
  paint(); wake();
  $('pip-play').onclick = () => { video.paused ? play() : video.pause(); paint(); wake(); report(); };
  $('pip-mute').onclick = () => { video.muted = !video.muted; paint(); wake(); report(); };
  $('pip-restore').onclick = () => returnToMain(true);
  $('pip-close').onclick = () => { returning = true; invoke('pip_close')?.catch(() => {}); };
  $('pip-retry').onclick = () => attach();
  $('pip-full').onclick = () => invoke('pip_toggle_fullscreen')?.catch(() => {});
  $('pip-opacity').oninput = (e) => { applyOpacity(Number(e.target.value) / 100); wake(); };
  $('pip-opacity').onchange = report;
  video.addEventListener('click', () => { video.paused ? play() : video.pause(); paint(); wake(); });
  video.addEventListener('loadeddata', () => {
    const epoch = loadingEpoch;
    const clear = () => { if (epoch === loadingEpoch && video.readyState >= 2) { hasPlayed = true; hideLoading(); } };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(clear));
    else clear();
  });
  video.addEventListener('playing', () => { hasPlayed = true; hideLoading(); paint(); wake(); report(); });
  video.addEventListener('pause', () => { paint(); wake(); report(); });
  video.addEventListener('waiting', () => loading('Buffering…'));
  video.addEventListener('error', () => { if (S) error('Stream error in PiP.'); });
  stage.addEventListener('pointermove', wake);
  $('pip-resize').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { window.__TAURI__?.window?.getCurrentWindow?.()?.startResizeDragging?.('SouthEast'); } catch (_) {}
  });
  // Non-focusable window: keyboard may never arrive while a game has
  // focus, but if it does, Esc/F/Space/M work. No global shortcut is
  // registered, so game keys are never intercepted.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $('pip-close').click();
    else if (e.key === ' ' || e.key.toLowerCase() === 'k') { e.preventDefault(); $('pip-play').click(); }
    else if (e.key.toLowerCase() === 'm') $('pip-mute').click();
    else if (e.key.toLowerCase() === 'f') $('pip-full').click();
  });
  reportTimer = setInterval(report, 4000);
  window.addEventListener('beforeunload', () => clearInterval(reportTimer));

  const listen = window.__TAURI__?.event?.listen;
  if (listen) {
    listen('pip:handoff', (e) => load(e.payload));
    listen('pip:return-request', () => returnToMain(true));
  }
  if (invoke) invoke('pip_get_handoff')?.then(load).catch(() => error('PiP handoff failed.'));
  else if (new URLSearchParams(location.search).has('mock')) {
    load({ title: 'Argentina vs France', sub: 'World Cup · LIVE', isLive: true, kind: 'mp4',
      url: '', playing: false, opacity: 0.92 });
    hideLoading();
  }
  window.__vertexPip = { load, state, returnToMain };
})();
