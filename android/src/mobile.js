/* ==========================================================================
   VertexTV — mobile shell layer (Android, design A4 + Row D).

   Activation: only when the native layer injected
   window.__VERTEX_ANDROID__ === true, or with ?mobile=1 (dev /
   screenshots). index.html sets html.mobile before first paint for
   the same conditions; this file adds body.mobile and builds the
   phone chrome. On desktop it returns immediately.

   No parallel routing: every tap drives the existing app —
   bottom nav clicks the sidebar's [data-tab] buttons (app.js
   goTab), the header source box picker clicks the existing
   .source-menu-item buttons (app.js switchSource), More rows
   click the sidebar
   Highlights / IPTV buttons, open the dedicated Favourites page
   (below; never the sidebar filter toggle), or open the existing
   settings sheet at a category (VertexShell.openSettings +
   goSettingsCat). Active state is mirrored from the DOM app.js
   already maintains (sidebar .active/.hidden, body.settings-open,
   source menu .active), watched with MutationObservers.

   Android back contract for the native layer: either let the
   WebView history handle back (the history trap below turns it
   into in-app back / double-back-to-exit), or intercept it and
   call window.__vertexMobileBack(). It always returns true: it
   either navigates back inside the app, shows the exit toast, or
   closes the Tauri window itself on the second press. Tauri
   events named "android-back" / "back-button" / "vertex:back"
   are also listened for, if the native side emits one instead.
   ========================================================================== */
(function () {
  'use strict';
  var isMobile = window.__VERTEX_ANDROID__ === true ||
    new URLSearchParams(location.search).get('mobile') === '1';
  if (!isMobile) return;
  document.documentElement.classList.add('mobile');
  if (document.body) document.body.classList.add('mobile');

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* No logo splash (Shihab 2026-12-23): the static .m-boot
     layout in index.html is the first frame — header, chips,
     featured, rows, nav — and is removed at the end of this
     file once the real chrome exists underneath it. */

  /* ---------------- state mirrors (read-only) ---------------- */
  function appState() {
    return (window.VertexNav && window.VertexNav.state) || null;
  }
  function currentTab() {
    var st = appState();
    if (st && st.tab) return st.tab;
    var on = document.querySelector('#sidebar .side-item.active[data-tab]');
    return on ? on.dataset.tab : 'home';
  }
  function currentSource() {
    var st = appState();
    if (st && st.source) return st.source;
    var on = document.querySelector('.source-menu-item.active');
    return on ? on.dataset.source : 'crexify';
  }
  function settingsOpen() {
    if (window.VertexShell && window.VertexShell.isSettingsOpen) {
      return window.VertexShell.isSettingsOpen();
    }
    return document.body.classList.contains('settings-open');
  }
  function favOnly() {
    var st = appState();
    if (st) return !!st.favOnly;
    var b = $('btnFavFilter');
    return !!(b && b.getAttribute('aria-pressed') === 'true');
  }
  function clickSideTab(tab) {
    var btn = document.querySelector('#sidebar .side-item[data-tab="' + tab + '"]');
    if (btn) { btn.click(); return true; }
    if (window.VertexNav && window.VertexNav.goTab) {
      window.VertexNav.goTab(tab);
      return true;
    }
    return false;
  }

  /* ---------------- bottom nav ---------------- */
  var ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>',
    channels: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="7" width="19" height="13" rx="2.5"/><path d="M8 2.5 12 7l4-4.5"/></svg>',
    scores: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21.5 20h-19"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>',
    highlights: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5Z" fill="currentColor" stroke="none"/></svg>',
    iptv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="13" rx="2"/><path d="M8 2l4 5 4-5"/><path d="M10 11.5v4l3.5-2Z" fill="currentColor" stroke="none"/></svg>',
    favourites: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 14.9 8.6l5.6.8-4 4 .9 5.6L12 16.2 6.6 19l.9-5.6-4-4 5.6-.8Z"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5.5 7 6.5-7 6.5"/></svg>',
    playback: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M7.8 5.2v13.6L18.2 12z"/></svg>',
    network: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></svg>',
    appearance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5 5l1.8 1.8M17.2 17.2 19 19M19 5l-1.8 1.8M6.8 17.2 5 19"/></svg>',
    themes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="true"><circle cx="8.5" cy="8.5" r="5"/><circle cx="15.5" cy="15.5" r="5"/></svg>',
    fonts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20 12 4l7 16M7.8 14h8.4"/></svg>',
    general: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.06-.4.1-.8.1-1.2Z"/></svg>',
    backup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v10M7.5 9.5 12 14l4.5-4.5"/><path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13A1.5 1.5 0 0 0 20 19.5V17"/></svg>',
    shortcuts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14.5h10"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5.5-6.5 6.5 6.5 6.5"/></svg>',
    about: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>'
  };

  var nav = document.createElement('nav');
  nav.className = 'm-bottom-nav';
  nav.setAttribute('aria-label', 'Main');
  var NAV_ITEMS = [
    { id: 'home', label: 'Home' },
    { id: 'channels', label: 'Channels' },
    { id: 'scores', label: 'Scores' },
    { id: 'more', label: 'More' }
  ];
  var navBtns = {};
  NAV_ITEMS.forEach(function (item) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'm-nav-item';
    b.dataset.mNav = item.id;
    b.setAttribute('aria-label', item.label);
    b.innerHTML = ICONS[item.id] + '<span>' + item.label + '</span>';
    // Switch on pointerdown, not click: click waits for the
    // finger to lift, which read as a laggy page switch. The
    // click that follows a handled pointerdown is swallowed;
    // keyboard/assistive clicks (no pointerdown) still work.
    b.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      b.dataset.mNavHandled = String(Date.now());
      onNavTap(item.id);
    });
    b.addEventListener('click', function () {
      if (Date.now() - Number(b.dataset.mNavHandled || 0) < 700) return;
      onNavTap(item.id);
    });
    nav.appendChild(b);
    navBtns[item.id] = b;
  });
  document.body.appendChild(nav);

  function onNavTap(id) {
    if (id === 'more') {
      if (moreOpen()) closeMore();
      else if (settingsOpen()) closeSettings();
      else openMore();
      syncChrome();
      return;
    }
    closeMore();
    closeFavourites();
    if (settingsOpen()) closeSettings();
    // Instant switch (Shihab 2026-12-24): paint the tapped tab
    // active and switch the page in the same task. Cached page
    // DOM shows immediately; any load continues behind it. The
    // old double-rAF deferral added two frames of dead time to
    // every page switch.
    Object.keys(navBtns).forEach(function (k) {
      navBtns[k].classList.toggle('on', k === id);
    });
    clickSideTab(id);
    syncChromeSoon();
  }
  function closeSettings() {
    if (window.VertexShell && window.VertexShell.closeSettings) {
      window.VertexShell.closeSettings();
    }
  }

  /* ---------------- More sheet ----------------
     Browse rows for the tabs the bottom nav has no room for, then
     the settings categories as a dedicated option list; each opens
     the existing settings sheet on that category page. */
  var SETTINGS_CATS = [
    ['general', 'General'], ['appearance', 'Appearance'],
    ['fonts', 'Font'],
    ['playback', 'Playback'], ['network', 'Network'],
    ['backup', 'Backup'],
    ['about', 'About']
  ];
  var moreBackdrop = document.createElement('div');
  moreBackdrop.className = 'm-more-backdrop';
  moreBackdrop.hidden = true;
  var ver = $('sideVersion');
  moreBackdrop.innerHTML =
    '<div class="m-more-sheet m-more-page" role="dialog" aria-modal="true" aria-label="More">' +
      '<div class="m-more-head">' +
      '<button type="button" class="m-more-back" data-m-more-close aria-label="Back">' +
      ICONS.back + '</button><h2 class="m-more-title">More</h2></div>' +
      '<p class="m-more-group">Browse</p>' +
      '<button type="button" class="m-more-row" data-m-more="highlights">' +
        '<span class="m-more-ico">' + ICONS.highlights + '</span>' +
        '<span class="m-more-lbl">Highlights</span>' +
        '<span class="m-more-chev">' + ICONS.chev + '</span></button>' +
      '<button type="button" class="m-more-row" data-m-more="iptv">' +
        '<span class="m-more-ico">' + ICONS.iptv + '</span>' +
        '<span class="m-more-lbl">IPTV</span>' +
        '<span class="m-more-chev">' + ICONS.chev + '</span></button>' +
      '<button type="button" class="m-more-row" data-m-more="favourites">' +
        '<span class="m-more-ico">' + ICONS.favourites + '</span>' +
        '<span class="m-more-lbl">Favourites</span>' +
        '<span class="m-more-chev">' + ICONS.chev + '</span></button>' +
      '<p class="m-more-group">Settings</p>' +
      SETTINGS_CATS.map(function (c) {
        return '<button type="button" class="m-more-row" data-m-cat="' + c[0] + '">' +
          '<span class="m-more-ico">' + (ICONS[c[0]] || ICONS.general) + '</span>' +
          '<span class="m-more-lbl">' + c[1] + '</span>' +
          '<span class="m-more-chev">' + ICONS.chev + '</span></button>';
      }).join('') +
      '<p class="m-more-ver">VertexTV' + (ver ? ' v' + esc(ver.textContent) : '') + '</p>' +
    '</div>';
  document.body.appendChild(moreBackdrop);

  function moreOpen() { return !moreBackdrop.hidden; }
  function openMore() { moreBackdrop.hidden = false; syncChrome(); }
  function closeMore() { moreBackdrop.hidden = true; }
  var moreClose = moreBackdrop.querySelector('[data-m-more-close]');
  if (moreClose) moreClose.addEventListener('click', function () {
    closeMore(); syncChrome();
  });
  moreBackdrop.addEventListener('click', function (e) {
    if (e.target === moreBackdrop) { closeMore(); syncChrome(); }
  });
  moreBackdrop.querySelectorAll('[data-m-more]').forEach(function (row) {
    row.addEventListener('click', function () {
      var what = row.dataset.mMore;
      closeMore();
      if (what === 'favourites') {
        /* Dedicated Favourites page (Shihab 2026-12-23): no
           hold/toggle filtering on Home/Channels in mobile, so
           this never clicks the sidebar btnFavFilter. */
        openFavourites();
      } else {
        clickSideTab(what);
      }
      syncChromeSoon();
    });
  });
  moreBackdrop.querySelectorAll('[data-m-cat]').forEach(function (row) {
    row.addEventListener('click', function () {
      /* Settings first, More second: closing the opaque More page
         before the settings page painted flashed the homepage
         in between (Shihab's video 2026-12-28, every category). */
      if (window.VertexShell && window.VertexShell.openSettings) {
        window.VertexShell.openSettings();
        if (window.VertexShell.goSettingsCat) {
          window.VertexShell.goSettingsCat(row.dataset.mCat);
        }
      } else {
        clickSideTab('settings');
      }
      closeMore();
      syncChromeSoon();
    });
  });

  /* ---------------- header source box + picker ----------------
     Shihab 2026-12-23: no source chips row on Home. A compact
     box sits in the header beside the theme toggle,
     showing the current source; tapping it opens a picker sheet
     with the same five sources. Switching still clicks the
     existing .source-menu-item (app.js switchSource), so
     persistence and reload behaviour are unchanged. */
  var SOURCES = [
    ['crexify', 'CrexiFy TV'], ['maxliv', 'MaxLIV'],
    ['playz', 'PlayZ TV'], ['meda', 'MEDA+'],
    ['livxow', 'LivXow']
  ];
  function sourceLabel(id) {
    for (var i = 0; i < SOURCES.length; i++) {
      if (SOURCES[i][0] === id) return SOURCES[i][1];
    }
    return id;
  }
  var sourceBox = document.createElement('button');
  sourceBox.type = 'button';
  sourceBox.className = 'm-source-box';
  sourceBox.setAttribute('aria-haspopup', 'dialog');
  sourceBox.setAttribute('aria-expanded', 'false');
  sourceBox.innerHTML =
    '<span class="m-source-box-lbl"></span>' +
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ' +
    'aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg>';
  var topbar = $('topbar');
  var themeCluster = topbar &&
    topbar.querySelector('.top-right-cluster');
  if (topbar && themeCluster) {
    topbar.insertBefore(sourceBox, themeCluster);
  } else if (topbar) {
    topbar.appendChild(sourceBox);
  }

  var sourceBackdrop = document.createElement('div');
  sourceBackdrop.className = 'm-more-backdrop m-source-backdrop';
  sourceBackdrop.hidden = true;
  sourceBackdrop.innerHTML =
    '<div class="m-more-sheet m-source-sheet" role="dialog" aria-modal="true" ' +
      'aria-label="Source">' +
      '<div class="m-more-grab" aria-hidden="true"></div>' +
      '<h2 class="m-more-title">Source</h2>' +
      SOURCES.map(function (s) {
        return '<button type="button" class="m-source-row" ' +
          'data-m-source="' + s[0] + '">' +
          '<span class="m-source-row-lbl">' + s[1] + '</span>' +
          '<span class="m-source-check" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
          'stroke-width="2.6" stroke-linecap="round" ' +
          'stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/>' +
          '</svg></span></button>';
      }).join('') +
    '</div>';
  document.body.appendChild(sourceBackdrop);
  var sourceRows = {};
  sourceBackdrop.querySelectorAll('[data-m-source]').forEach(function (row) {
    sourceRows[row.dataset.mSource] = row;
    row.addEventListener('click', function () {
      switchSourceMobile(row.dataset.mSource);
    });
  });
  function sourcePickerOpen() { return !sourceBackdrop.hidden; }
  function openSourcePicker() {
    paintSource(currentSource());
    sourceBackdrop.hidden = false;
    sourceBox.setAttribute('aria-expanded', 'true');
  }
  function closeSourcePicker() {
    sourceBackdrop.hidden = true;
    sourceBox.setAttribute('aria-expanded', 'false');
  }
  sourceBox.addEventListener('click', function () {
    if (sourcePickerOpen()) closeSourcePicker();
    else openSourcePicker();
  });
  sourceBackdrop.addEventListener('click', function (e) {
    if (e.target === sourceBackdrop) closeSourcePicker();
  });
  /* Paint box + picker selection for a source id. */
  function paintSource(id) {
    sourceBox.querySelector('.m-source-box-lbl').textContent =
      sourceLabel(id);
    sourceBox.setAttribute('aria-label',
      'Source: ' + sourceLabel(id) + '. Change source');
    Object.keys(sourceRows).forEach(function (k) {
      var on = k === id;
      sourceRows[k].classList.toggle('on', on);
      sourceRows[k].setAttribute('aria-current', on ? 'true' : 'false');
    });
  }
  function switchSourceMobile(id) {
    closeSourcePicker();
    if (currentSource() === id) { paintSource(id); return; }
    // Box label paints instantly; the source swap (clear +
    // reload + render) runs next frame, loading continues
    // behind the already-changed UI.
    paintSource(id);
    var item = document.querySelector(
      '.source-menu-item[data-source="' + id + '"]');
    if (item) item.click(); /* app.js switchSource, unchanged */
    else if (window.VertexFeatures && window.VertexFeatures.switchSource) {
      window.VertexFeatures.switchSource(id);
    }
    syncChromeSoon();
  }
  paintSource(currentSource());
  var homeView = $('view-home');

  /* Draggable chip rows (sport + channel): pointer drag drives
     scrollLeft, snap settles, click after a real drag is
     suppressed. Vertical movement stays native page scroll. */
  function makeDragScroll(row) {
    if (!row || row.dataset.mDrag) return;
    row.dataset.mDrag = '1';
    var drag = null, suppressClickUntil = 0;
    row.addEventListener('pointerdown', function (e) {
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY,
        left: row.scrollLeft, moved: false };
    }, { passive: true });
    row.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
        drag.moved = true;
      }
      if (drag.moved) row.scrollLeft = drag.left - dx;
    }, { passive: true });
    var end = function (e) {
      if (drag && drag.moved) suppressClickUntil = Date.now() + 400;
      drag = null;
    };
    row.addEventListener('pointerup', end, { passive: true });
    row.addEventListener('pointercancel', end, { passive: true });
    row.addEventListener('click', function (e) {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault(); e.stopPropagation();
      }
    }, { capture: true });
  }
  makeDragScroll($('sportChips'));
  makeDragScroll($('channelChips'));

  /* ---------------- counts line + Row D tagging ---------------- */
  var counts = document.createElement('p');
  counts.className = 'm-counts';
  counts.setAttribute('aria-live', 'off');

  function countText(id) {
    var el = $(id);
    var n = el ? parseInt(el.textContent, 10) : 0;
    return isFinite(n) ? n : 0;
  }
  function updateCounts() {
    var live = countText('countLive');
    var html;
    html = '<b>' + live + ' live</b> · ' + countText('countUpcoming') +
      ' upcoming · ' + countText('countEnded') + ' ended';
    if (counts.innerHTML !== html) counts.innerHTML = html;
  }
  function placeCounts() {
    var list = $('eventList');
    if (!list || !homeView) return;
    var featured = list.querySelector(':scope > .featured');
    if (featured) {
      if (counts.previousElementSibling !== featured) {
        featured.after(counts);
      }
    } else if (counts.parentElement !== homeView ||
               counts.nextElementSibling !== list) {
      homeView.insertBefore(counts, list);
    }
  }
  /* Row status comes from the section the row sits in, not the
     row's own pill: app.js styles every row from the sidebar
     status filter, so Upcoming/Ended rows can carry a LIVE pill
     and no kickoff element. Where the centre figure is missing
     from the DOM, fill it from the event app.js already loaded
     (VertexNav.state.events) — kickoff for upcoming, FT for
     ended, a LIVE note when a live row has neither score nor
     clock yet. */
  function rowStatus(row) {
    var group = row.closest('.tournament-group');
    var el = group;
    while (el && el.previousElementSibling) {
      el = el.previousElementSibling;
      if (el.classList && el.classList.contains('home-section-head')) {
        return el.id.replace('home-sec-', '') || 'live';
      }
    }
    return row.querySelector('.mc-ft') ? 'ended'
      : row.querySelector('.mc-kickoff') ? 'upcoming' : 'live';
  }
  function rowEvent(row, status) {
    var st = appState();
    var list = st && st.events && st.events[status];
    if (!list) return null;
    var id = row.dataset.eventId;
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }
  function kickoffLabel(ev) {
    var ts = ev.start_timestamp ? ev.start_timestamp * 1000
      : Date.parse(ev.start_time_utc || '');
    if (!isFinite(ts)) return null;
    var d = new Date(ts);
    var time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    var day = new Date(); day.setHours(0, 0, 0, 0);
    var that = new Date(d); that.setHours(0, 0, 0, 0);
    var diff = Math.round((that - day) / 86400000);
    var label = diff === 0 ? (d.getHours() >= 17 ? 'Tonight' : 'Today')
      : diff === 1 ? 'Tomorrow'
      : d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    return { time: time, label: label };
  }
  function tagRow(row) {
    var status = rowStatus(row);
    if (row.dataset.mStatus !== status) row.dataset.mStatus = status;
    var group = row.closest('.tournament-group');
    var name = group ? group.querySelector('.t-name') : null;
    var league = name ? name.textContent.trim() : '';
    if (row.dataset.mLeague !== league) row.dataset.mLeague = league;
    var scores = row.querySelectorAll('.mc-score');
    var noScore = scores.length > 0 &&
      Array.prototype.every.call(scores, function (s) {
        return !/\d/.test(s.textContent);
      });
    row.classList.toggle('m-noscore', noScore);
    var timeCol = row.querySelector('.mc-time');
    if (!timeCol) return;
    if (status === 'upcoming' && !timeCol.querySelector('.m-kickoff, .mc-kickoff')) {
      var ev = rowEvent(row, status);
      var k = ev && kickoffLabel(ev);
      if (k) {
        var s = document.createElement('span');
        s.className = 'm-kickoff';
        s.textContent = k.time;
        var day = document.createElement('span');
        day.className = 'm-kickoff-day';
        day.textContent = k.label;
        timeCol.appendChild(s);
        timeCol.appendChild(day);
      }
    }
    /* Upcoming rows rendered in the live style also miss their
       Remind button; restore it through the exported feature
       hook so reminders stay reachable on mobile. */
    if (status === 'upcoming' &&
        !row.querySelector('.mc-action.is-remind') &&
        window.VertexFeatures && window.VertexFeatures.toggleReminder) {
      var ev2 = rowEvent(row, status);
      var ts2 = ev2 && (ev2.start_timestamp ? ev2.start_timestamp * 1000
        : Date.parse(ev2.start_time_utc || ''));
      if (ev2 && isFinite(ts2) && ts2 > Date.now()) {
        var remind = document.createElement('span');
        remind.className = 'mc-action is-remind';
        remind.setAttribute('role', 'button');
        remind.tabIndex = 0;
        var paint = function () {
          remind.textContent = window.VertexFeatures.reminderOn(ev2.id, ev2)
            ? 'Reminder on' : 'Remind';
        };
        paint();
        remind.addEventListener('click', function (e) {
          e.stopPropagation();
          e.preventDefault();
          window.VertexFeatures.toggleReminder(ev2);
          paint();
        });
        row.appendChild(remind);
      }
    }
    if (status === 'ended' && !timeCol.querySelector('.m-ft, .mc-ft')) {
      var ft = document.createElement('span');
      ft.className = 'm-ft';
      ft.textContent = 'FT';
      timeCol.appendChild(ft);
    } else if (status === 'live' && noScore &&
               !timeCol.querySelector('.m-live-note')) {
      var note = document.createElement('span');
      note.className = 'm-live-note';
      note.textContent = 'LIVE';
      timeCol.appendChild(note);
    }
  }
  function tagRows() {
    var list = $('eventList');
    if (!list) return;
    // Cap per frame: chunk appends fire this per frame, and
    // tagging hundreds of rows in one go blocked the tap.
    var rows = list.querySelectorAll(
      '.event-row:not([data-m-status]), .event-row.m-noscore');
    var n = Math.min(rows.length, 40);
    for (var i = 0; i < n; i++) tagRow(rows[i]);
    if (rows.length > n) syncChromeSoon();
  }

  /* ---------------- chrome sync ---------------- */
  function syncChrome() {
    var tab = currentTab();
    var src = currentSource();
    var inMore = moreOpen() || settingsOpen() || favsOpen() ||
      tab === 'highlights' || tab === 'iptv' || tab === 'settings';
    var active = inMore ? 'more' : tab;
    Object.keys(navBtns).forEach(function (id) {
      navBtns[id].classList.toggle('on', id === active);
      if (id === active) navBtns[id].setAttribute('aria-current', 'page');
      else navBtns[id].removeAttribute('aria-current');
    });
    /* Every source has channels + highlights now (LivXow replaced
       the matches-only source): nav item and More row stay. */
    navBtns.channels.hidden = false;
    var hlRow = moreBackdrop.querySelector('[data-m-more="highlights"]');
    if (hlRow) hlRow.hidden = false;
    var favRow = moreBackdrop.querySelector('[data-m-more="favourites"]');
    if (favRow) favRow.classList.toggle('on', favsOpen());
    paintSource(src);
    var mv = $('multiview');
    document.body.classList.toggle('m-multiview-open',
      !!(mv && !mv.hidden));
    updateCounts();
  }
  var syncQueued = false;
  function syncChromeSoon() {
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(function () {
      syncQueued = false;
      syncChrome();
      tagRows();
      placeCounts();
    });
  }

  /* app.js owns the state; watch the small surfaces it paints. */
  var sidebar = $('sidebar');
  if (sidebar) {
    new MutationObserver(syncChromeSoon).observe(sidebar, {
      subtree: true, attributes: true,
      attributeFilter: ['class', 'aria-pressed', 'aria-checked']
    });
  }
  new MutationObserver(syncChromeSoon).observe(document.body, {
    attributes: true, attributeFilter: ['class']
  });
  ['countLive', 'countUpcoming', 'countEnded'].forEach(function (id) {
    var el = $(id);
    if (el) new MutationObserver(syncChromeSoon)
      .observe(el, { childList: true, characterData: true, subtree: true });
  });
  var eventList = $('eventList');
  if (eventList) {
    // Row chunks append many times per render; a full chrome
    // sync per chunk (source paint, counts, nav state) wasted
    // the main thread during page switches. Rows only need
    // tagging + counts placement, rAF-coalesced.
    var tagQueued = false;
    new MutationObserver(function () {
      if (tagQueued) return;
      tagQueued = true;
      requestAnimationFrame(function () {
        tagQueued = false;
        tagRows();
        placeCounts();
      });
    }).observe(eventList, { childList: true, subtree: true });
  }
  var multiview = $('multiview');
  if (multiview) {
    new MutationObserver(syncChromeSoon).observe(multiview, {
      attributes: true, attributeFilter: ['hidden']
    });
  }
  document.addEventListener('vertex:settings-opened', syncChromeSoon);
  syncChrome();
  tagRows();
  placeCounts();

  /* ---------------- Favourites page (dedicated, full-screen) ----------------
     Shihab 2026-12-23: Favourites is its own page in mobile, not a
     filter toggle on Home/Channels. Storage is read/written in the
     exact existing formats and never re-keyed:
       vertex.favs          JSON array of "ch:<id>" / "ev:<id>"
                            (+"hl:<id>") — state.favourites Set
       vertex.iptvFavs      object keyed playlistId+itemId with a
                            name/group/logo snapshot (VertexFeatures)
       vertex.followedTeams JSON array of team names
     Removals go through VertexFeatures (toggleFavourite /
     toggleIptvFav / toggleFollowTeam) when app.js is up, so state,
     storage and card markers stay in sync; the direct-storage path
     is only a fallback for before app.js loads. */
  var favPage = document.createElement('section');
  favPage.className = 'm-favs-page';
  favPage.hidden = true;
  favPage.setAttribute('role', 'dialog');
  favPage.setAttribute('aria-modal', 'true');
  favPage.setAttribute('aria-label', 'Favourites');
  favPage.innerHTML =
    '<div class="m-favs-head">' +
      '<button type="button" class="m-favs-back" aria-label="Back">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14.5 5.5-7 6.5 7 6.5"/></svg>' +
      '</button>' +
      '<h2 class="m-favs-title">Favourites</h2>' +
    '</div>' +
    '<div class="m-favs-body"></div>';
  document.body.appendChild(favPage);
  var favBody = favPage.querySelector('.m-favs-body');
  favPage.querySelector('.m-favs-back').addEventListener('click', function () {
    closeFavourites();
    syncChrome();
  });

  function favsOpen() { return !!(favPage && !favPage.hidden); }
  function readStore(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  /* Opening the page clears any favourites-only filter left on
     Home/Channels (restored nav state, desktop habit), so both
     lists are unfiltered afterwards. btnFavFilter is NOT clicked:
     off Home its handler turns the filter ON. */
  function clearFavFilter() {
    var st = appState();
    var changed = false;
    if (st && st.favOnly) { st.favOnly = false; changed = true; }
    if (st && st.channelCategory === '__fav__') {
      st.channelCategory = 'all';
      changed = true;
    }
    if (!changed) return;
    /* Preserved per-tab UI in the nav stack would restore the
       filter on Back; scrub it there too. */
    if (window.VertexNav && window.VertexNav.stack) {
      window.VertexNav.stack().forEach(function (entry) {
        if (entry && entry.ui) {
          if (entry.ui.favOnly) entry.ui.favOnly = false;
          if (entry.ui.category === '__fav__') entry.ui.category = 'all';
        }
      });
    }
    var b = $('btnFavFilter');
    if (b) {
      b.classList.remove('active');
      b.setAttribute('aria-pressed', 'false');
    }
    if (currentTab() === 'channels' &&
        window.VertexFeatures && window.VertexFeatures.renderChannels) {
      window.VertexFeatures.renderChannels();
    } else if (currentTab() === 'home') {
      clickSideTab('home'); /* active-tab click re-renders in place */
    }
  }
  function openFavourites() {
    clearFavFilter();
    renderFavourites();
    favPage.hidden = false;
    favPage.scrollTop = 0;
    syncChrome();
  }
  function closeFavourites() {
    if (favPage) favPage.hidden = true;
  }

  function favKeys() {
    var st = appState();
    if (st && st.favourites && typeof st.favourites.forEach === 'function') {
      var out = [];
      st.favourites.forEach(function (k) { out.push(String(k)); });
      return out;
    }
    var stored = readStore('vertex.favs', []);
    return Array.isArray(stored) ? stored.map(String) : [];
  }
  function readableKey(id, kindLabel) {
    var s = String(id || '').trim();
    if (!s) return kindLabel;
    /* Some sources key channels by name; a bare id gets a label. */
    if (/[A-Za-z]{3,}/.test(s) && /[\s-]/.test(s)) return s;
    return kindLabel + ' ' + s;
  }
  function resolveChannel(id) {
    var st = appState();
    var list = (st && st.channels) || [];
    for (var i = 0; i < list.length; i++) {
      var ch = list[i];
      if (String(ch.id != null ? ch.id : ch.name) === String(id)) {
        return { name: ch.name || readableKey(id, 'Channel'),
                 sub: ch.category || 'Channel', logo: ch.logo || '' };
      }
    }
    return { name: readableKey(id, 'Channel'), sub: 'Channel', logo: '' };
  }
  function resolveEvent(id) {
    var st = appState();
    var buckets = (st && st.events) || {};
    var names = ['live', 'upcoming', 'ended'];
    for (var b = 0; b < names.length; b++) {
      var list = buckets[names[b]] || [];
      for (var i = 0; i < list.length; i++) {
        var ev = list[i];
        if (String(ev.id) !== String(id)) continue;
        var t1 = ev.team1 && ev.team1.name;
        var t2 = ev.team2 && ev.team2.name;
        var tourn = ev.tournament && ev.tournament.name;
        return {
          name: t1 && t2 ? t1 + ' vs ' + t2 : (t1 || t2 || readableKey(id, 'Match')),
          sub: [tourn, names[b] === 'live' ? 'Live now'
            : names[b] === 'upcoming' ? 'Upcoming' : 'Ended']
            .filter(Boolean).join(' · '),
          logo: (ev.team1 && ev.team1.logo) || ''
        };
      }
    }
    return { name: readableKey(id, 'Match'), sub: 'Match', logo: '' };
  }
  function resolveHighlight(id) {
    var st = appState();
    var list = (st && st.highlights) || [];
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(id)) {
        return { name: list[i].title || readableKey(id, 'Highlight'),
                 sub: 'Highlight', logo: '' };
      }
    }
    return { name: readableKey(id, 'Highlight'), sub: 'Highlight', logo: '' };
  }
  function iptvFavEntries() {
    var vf = window.VertexFeatures;
    if (vf && vf.iptvFavList) {
      try { return vf.iptvFavList() || []; } catch (e) { /* fall through */ }
    }
    var stored = readStore('vertex.iptvFavs', {});
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return [];
    return Object.keys(stored).map(function (k) { return stored[k]; })
      .filter(function (f) { return f && typeof f === 'object'; });
  }
  function followedTeamNames() {
    var vf = window.VertexFeatures;
    if (vf && vf.followedTeams) {
      try {
        var live = vf.followedTeams();
        if (Array.isArray(live)) return live.slice();
      } catch (e) { /* fall through */ }
    }
    var stored = readStore('vertex.followedTeams', []);
    return Array.isArray(stored) ? stored.filter(function (t) {
      return typeof t === 'string' && t.trim();
    }) : [];
  }

  var STAR_FILLED = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.5 14.9 8.6l5.6.8-4 4 .9 5.6L12 16.2 6.6 19l.9-5.6-4-4 5.6-.8Z"/></svg>';
  function favRow(item) {
    var row = document.createElement('div');
    row.className = 'm-fav-row';
    var initial = esc((item.name || '?').trim().charAt(0).toUpperCase() || '?');
    row.innerHTML =
      '<button type="button" class="m-fav-main">' +
        (item.logo
          ? '<img class="m-fav-logo" src="' + esc(item.logo) + '" alt="" loading="lazy" decoding="async">'
          : '<span class="m-fav-logo m-fav-initial" aria-hidden="true">' + initial + '</span>') +
        '<span class="m-fav-text">' +
          '<span class="m-fav-name">' + esc(item.name) + '</span>' +
          (item.sub ? '<span class="m-fav-sub">' + esc(item.sub) + '</span>' : '') +
        '</span>' +
        '<span class="m-fav-chev">' + ICONS.chev + '</span>' +
      '</button>' +
      '<button type="button" class="m-fav-remove" aria-label="Remove ' +
        esc(item.name) + ' from favourites" title="Remove from favourites">' +
        STAR_FILLED +
      '</button>';
    var img = row.querySelector('img.m-fav-logo');
    if (img) {
      img.addEventListener('error', function () {
        var s = document.createElement('span');
        s.className = 'm-fav-logo m-fav-initial';
        s.setAttribute('aria-hidden', 'true');
        s.textContent = (item.name || '?').trim().charAt(0).toUpperCase();
        img.replaceWith(s);
      });
    }
    row.querySelector('.m-fav-main').addEventListener('click', function () {
      openFavItem(item);
    });
    row.querySelector('.m-fav-remove').addEventListener('click', function () {
      removeFavItem(item);
    });
    return row;
  }
  function renderFavourites() {
    var keys = favKeys();
    var groups = [
      { title: 'Channels', items: [] },
      { title: 'Matches', items: [] },
      { title: 'Highlights', items: [] },
      { title: 'IPTV', items: [] },
      { title: 'Teams', items: [] }
    ];
    keys.forEach(function (key) {
      var cut = key.indexOf(':');
      var kind = cut > 0 ? key.slice(0, cut) : '';
      var id = cut > 0 ? key.slice(cut + 1) : key;
      if (kind === 'ch') {
        var c = resolveChannel(id);
        groups[0].items.push({ kind: 'channel', key: key, id: id,
          name: c.name, sub: c.sub, logo: c.logo });
      } else if (kind === 'ev') {
        var e = resolveEvent(id);
        groups[1].items.push({ kind: 'match', key: key, id: id,
          name: e.name, sub: e.sub, logo: e.logo });
      } else if (kind === 'hl') {
        var h = resolveHighlight(id);
        groups[2].items.push({ kind: 'highlight', key: key, id: id,
          name: h.name, sub: h.sub, logo: h.logo });
      }
    });
    iptvFavEntries().forEach(function (fav) {
      groups[3].items.push({ kind: 'iptv', fav: fav,
        name: fav.name || 'Channel',
        sub: [fav.group, fav.playlistTitle].filter(Boolean).join(' · ') || 'IPTV',
        logo: fav.logo || '' });
    });
    followedTeamNames().forEach(function (team) {
      groups[4].items.push({ kind: 'team', name: team,
        sub: 'Followed team', logo: '' });
    });

    favBody.replaceChildren();
    var total = groups.reduce(function (n, g) { return n + g.items.length; }, 0);
    if (!total) {
      var empty = document.createElement('div');
      empty.className = 'm-favs-empty';
      empty.innerHTML = '<span class="m-favs-empty-ico">' + ICONS.favourites + '</span>' +
        '<p class="m-favs-empty-title">No favourites yet</p>' +
        '<p class="m-favs-empty-sub">Star a channel, follow a team, or ' +
        'favourite an IPTV channel and it will show up here.</p>';
      favBody.appendChild(empty);
      return;
    }
    groups.forEach(function (g) {
      if (!g.items.length) return;
      var head = document.createElement('p');
      head.className = 'm-favs-group';
      head.textContent = g.title;
      favBody.appendChild(head);
      var list = document.createElement('div');
      list.className = 'm-favs-list';
      g.items.forEach(function (item) { list.appendChild(favRow(item)); });
      favBody.appendChild(list);
    });
  }

  function removeFavItem(item) {
    var vf = window.VertexFeatures;
    if (item.kind === 'channel' || item.kind === 'match' ||
        item.kind === 'highlight') {
      if (vf && vf.toggleFavourite) vf.toggleFavourite(item.key);
      else {
        var st = appState();
        if (st && st.favourites) st.favourites.delete(item.key);
        var keys = favKeys().filter(function (k) { return k !== item.key; });
        try { localStorage.setItem('vertex.favs', JSON.stringify(keys)); } catch (e) {}
      }
    } else if (item.kind === 'iptv') {
      if (vf && vf.toggleIptvFav && vf.iptvFavItem) {
        vf.toggleIptvFav(vf.iptvFavItem(item.fav),
          item.fav.playlistId, item.fav.playlistTitle);
      } else {
        var stored = readStore('vertex.iptvFavs', {});
        Object.keys(stored).forEach(function (k) {
          var f = stored[k];
          if (f && String(f.playlistId) === String(item.fav.playlistId) &&
              String(f.itemId) === String(item.fav.itemId)) delete stored[k];
        });
        try { localStorage.setItem('vertex.iptvFavs', JSON.stringify(stored)); } catch (e) {}
      }
    } else if (item.kind === 'team') {
      if (vf && vf.toggleFollowTeam) vf.toggleFollowTeam(item.name);
      else {
        var teams = followedTeamNames().filter(function (t) { return t !== item.name; });
        try { localStorage.setItem('vertex.followedTeams', JSON.stringify(teams)); } catch (e) {}
      }
    }
    renderFavourites();
    syncChromeSoon();
  }

  /* Tap: go to the item's tab and click its real card when one is
     in the DOM (cards can render a beat after the tab switch, so
     retry briefly); otherwise say so instead of faking playback. */
  var favOpenToken = 0;
  function findFavCard(item) {
    if (item.kind === 'match') {
      var rows = document.querySelectorAll('#eventList [data-event-id]');
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].dataset.eventId) === String(item.id)) return rows[i];
      }
      return null;
    }
    if (item.kind === 'channel') {
      var tiles = document.querySelectorAll(
        '#view-channels .chan-tile, #view-channels .poster-tile');
      for (var j = 0; j < tiles.length; j++) {
        var name = tiles[j].querySelector('.tile-name');
        if (name && name.textContent.trim() === item.name) return tiles[j];
      }
      return null;
    }
    if (item.kind === 'iptv') {
      var marks = document.querySelectorAll('[data-iptv-fav-mark]');
      var want = String(item.fav.playlistId) + '\u0001' + String(item.fav.itemId);
      for (var k = 0; k < marks.length; k++) {
        if (marks[k].dataset.iptvFavMark === want) {
          return marks[k].closest('button, .card') || marks[k];
        }
      }
      return null;
    }
    if (item.kind === 'team') {
      var evRows = document.querySelectorAll('#eventList .event-row');
      for (var m = 0; m < evRows.length; m++) {
        if (evRows[m].textContent.indexOf(item.name) !== -1) return evRows[m];
      }
      return null;
    }
    if (item.kind === 'highlight') {
      var cards = document.querySelectorAll('#view-highlights button, #view-highlights .card');
      for (var n = 0; n < cards.length; n++) {
        if (cards[n].textContent.indexOf(item.name) !== -1) return cards[n];
      }
      return null;
    }
    return null;
  }
  function openFavItem(item) {
    var tab = item.kind === 'channel' ? 'channels'
      : item.kind === 'iptv' ? 'iptv'
      : item.kind === 'highlight' ? 'highlights' : 'home';
    var token = ++favOpenToken;
    closeFavourites();
    clickSideTab(tab);
    syncChromeSoon();
    var tries = [0, 350, 900];
    var attempt = function (idx) {
      if (token !== favOpenToken) return;
      var card = findFavCard(item);
      if (card) { card.click(); return; }
      if (idx + 1 < tries.length) {
        setTimeout(function () { attempt(idx + 1); }, tries[idx + 1] - tries[idx]);
      } else {
        toast(item.kind === 'team'
          ? 'No match for ' + item.name + ' on Home right now'
          : item.name + ' is not in the current list');
      }
    };
    attempt(0);
  }

  /* ---------------- player lock + tap chrome ----------------
     Tap-to-hide/show itself is player.js (video tap toggles the
     .idle chrome; mobile auto-hide is ~3.5 s there). This layer
     adds the lock button (fullscreen AND portrait watch,
     bottom-left in the removed volume button's place —
     player-mobile.css owns the look) and, while locked, swallows
     every player gesture in the capture phase so seek/play/
     fullscreen/double-tap/swipes cannot fire. A tap while locked
     toggles the unlock button's visibility (tap shows, tap again
     hides — no auto-hide); unlocking restores the chrome. Back
     is handled in handleBack below via
     window.__vertexPlayerLocked(). */
  var LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var UNLOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.7-1.5"/></svg>';
  var playerRoot = $('player-root');
  var playerLocked = false;
  var lockBtn = null;
  function showUnlock() {
    if (playerRoot) playerRoot.classList.add('m-show-unlock');
  }
  function toggleUnlock() {
    if (playerRoot) playerRoot.classList.toggle('m-show-unlock');
  }
  function paintLockBtn() {
    if (!lockBtn) return;
    lockBtn.innerHTML = playerLocked ? UNLOCK_SVG : LOCK_SVG;
    lockBtn.setAttribute('aria-label', playerLocked ? 'Unlock player' : 'Lock player');
    lockBtn.setAttribute('aria-pressed', String(playerLocked));
    lockBtn.title = playerLocked ? 'Unlock' : 'Lock';
  }
  function setPlayerLocked(on) {
    if (!playerRoot) return;
    playerLocked = !!on;
    playerRoot.classList.toggle('m-locked', playerLocked);
    playerRoot.classList.remove('m-show-unlock');
    if (playerLocked) {
      /* An open settings sheet must not stay interactive. */
      if (window.VertexPlayer && window.VertexPlayer.menuOpen &&
          window.VertexPlayer.closeMenu) {
        window.VertexPlayer.closeMenu();
      }
      toast('Player locked — tap to show unlock');
    } else {
      /* Unlock restores chrome (and its auto-hide timer). */
      playerRoot.classList.remove('idle');
      if (window.VertexPlayer && window.VertexPlayer._wake) {
        window.VertexPlayer._wake();
      }
    }
    paintLockBtn();
  }
  window.__vertexPlayerLocked = function () { return playerLocked; };
  /* For the native layer / screenshots: show the unlock button
     exactly as a tap while locked would. */
  window.__vertexShowUnlock = function () { if (playerLocked) showUnlock(); };
  if (playerRoot) {
    var shell = playerRoot.querySelector('.player-shell') || playerRoot;
    lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'm-lock-btn';
    lockBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setPlayerLocked(!playerLocked);
    });
    shell.appendChild(lockBtn);
    paintLockBtn();

    /* Chrome buttons answer on FIRST PRESS (Shihab 2026-12-23:
       "player a button kaj korche na"). Back already worked this
       way in player.js; every other chrome button waited for the
       compatibility click, which Android WebView can swallow
       behind the tap-to-hide / gesture layers — the press looked
       dead. Activate on pointerdown (capture, before tap-toggle
       and swipe arming), then swallow the real click that
       follows so nothing toggles twice. Locked: the swallow
       below owns everything except unlock, which is in the list.
       Seek track is not a button and keeps its drag handling. */
    var PRESS_FIRST = '#p-back, #p-play, #p-back10, #p-fwd10, #p-multiview, ' +
      '#p-settings-top, #p-aspect, #p-mini, #p-full, .m-lock-btn, ' +
      '.p-behind button, #p-mini-play, #p-mini-restore, ' +
      '#p-mini-close, #sheetClose';
    var pressActivatedAt = 0;
    var pressActivating = false;
    var pressPoint = null; // { x, y } of the press-first tap
    playerRoot.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var btn = e.target.closest && e.target.closest(PRESS_FIRST);
      if (!btn || btn.disabled) return;
      if (playerLocked && !btn.classList.contains('m-lock-btn')) return;
      e.preventDefault();
      e.stopPropagation();
      pressActivatedAt = Date.now();
      pressPoint = { x: e.clientX || 0, y: e.clientY || 0 };
      pressActivating = true;
      try { btn.click(); } finally { pressActivating = false; }
    }, { capture: true, passive: false });
    /* Tap-through (Shihab 2026-12-25): the button already acted
       on pointerdown — mini close hides the box, expand moves
       it — so when the finger lifts, the compatibility click
       is hit-tested against whatever is NOW under the finger:
       the match card below the mini, which then opened. The
       old swallow lived on playerRoot and only matched clicks
       still landing on a player button, so it never saw that
       click. Swallow the first click after a press-first tap
       at WINDOW capture, wherever it lands, as long as it is
       the same tap (soon + same spot); a real later tap
       elsewhere is untouched. System PiP needs none of this:
       its controls are native chrome, touches never reach
       the page under it. */
    window.addEventListener('click', function (e) {
      if (pressActivating || !pressPoint) return;
      if (Date.now() - pressActivatedAt > 700) { pressPoint = null; return; }
      var dx = (e.clientX || 0) - pressPoint.x;
      var dy = (e.clientY || 0) - pressPoint.y;
      if (Math.hypot(dx, dy) > 48) return;
      pressPoint = null;
      e.preventDefault();
      e.stopPropagation();
    }, { capture: true, passive: false });

    /* Locked: nothing inside the player reacts except the unlock
       button. Capture phase on the root runs before player.js
       bubble handlers (tap toggle, seek, double-tap, wheel) and
       before the swipe gestures below. A tap toggles the unlock
       button: pointerdown owns the toggle; the compatibility
       click that follows it must not toggle back, so a click only
       toggles when no pointerdown toggle just happened (synthetic
       clicks with no pointerdown still work). */
    var lastUnlockToggleAt = 0;
    var swallow = function (e) {
      if (!playerLocked) return;
      if (e.target.closest && e.target.closest('.m-lock-btn')) return;
      e.stopPropagation();
      e.preventDefault();
      if (e.type === 'pointerdown') {
        lastUnlockToggleAt = Date.now();
        toggleUnlock();
      } else if (e.type === 'click' &&
          Date.now() - lastUnlockToggleAt > 600) {
        lastUnlockToggleAt = Date.now();
        toggleUnlock();
      }
    };
    ['pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick',
     'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend']
      .forEach(function (type) {
        playerRoot.addEventListener(type, swallow,
          { capture: true, passive: false });
      });
    /* Closing/mini while locked must not leave a stale lock on
       the next open: unlock silently when the root hides or
       shrinks to mini. */
    new MutationObserver(function () {
      /* Lock is fullscreen-only: leaving fullscreen unlocks, so
         portrait can never sit locked with tap doing nothing
         but toggling an invisible unlock button. */
      if (playerLocked && !playerRoot.classList.contains('m-native-fs') &&
          !document.fullscreenElement) {
        playerLocked = false;
        playerRoot.classList.remove('m-locked', 'm-show-unlock', 'idle');
        paintLockBtn();
        if (window.VertexPlayer && window.VertexPlayer._wake) window.VertexPlayer._wake();
        return;
      }
      if (playerLocked && (playerRoot.hidden ||
          playerRoot.classList.contains('mini'))) {
        playerLocked = false;
        playerRoot.classList.remove('m-locked', 'm-show-unlock');
        paintLockBtn();
      }
    }).observe(playerRoot, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }

  /* ---------------- volume / brightness swipe ----------------
     Vertical swipe on the RIGHT half of the video = volume (up
     louder, down quieter), LEFT half = brightness. There is no
     volume button on mobile any more (player-mobile.css hides
     .vol-wrap; the lock button took its place), and MainActivity
     exposes no native brightness bridge (only
     VertexNative.setPlayerFullscreen), so brightness is a black
     dim overlay over the video only, below the chrome.
     Volume persists exactly like desktop: merged into the
     vertex.player.prefs {volume, muted} pref player.js reads on
     boot. Brightness is session-only (a dimmed player on next
     launch with no indicator would read as a bug).
     The gesture only arms on picture/chrome-background presses —
     buttons, seek track, sheet, error card and the lock button
     keep their own handling — and only takes over once the drag
     is clearly vertical, so tap hide/show, double-tap seek/
     fullscreen and seekbar drags are untouched (player.js
     already rejects taps that drift >16px). Locked/mini: off
     (locked presses never reach here — the capture swallow
     above stops them). */
  var VOL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor" stroke="none"/><path d="M15.5 9.2a4 4 0 0 1 0 5.6"/><path d="M18 6.8a7.4 7.4 0 0 1 0 10.4"/></svg>';
  var VOL_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" fill="currentColor" stroke="none"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>';
  var BRIGHT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/></svg>';
  var brightnessLevel = 1;
  if (playerRoot) {
    var gShell = playerRoot.querySelector('.player-shell') || playerRoot;
    var dimEl = document.createElement('div');
    dimEl.className = 'm-bright-dim';
    dimEl.setAttribute('aria-hidden', 'true');
    gShell.appendChild(dimEl);
    var indEl = document.createElement('div');
    indEl.className = 'm-gesture-ind right';
    indEl.setAttribute('aria-hidden', 'true');
    indEl.innerHTML = '<span class="m-gi-icon"></span>' +
      '<span class="m-gi-track"><span class="m-gi-fill"></span></span>' +
      '<span class="m-gi-pct">0%</span>';
    gShell.appendChild(indEl);
    var indIcon = indEl.querySelector('.m-gi-icon');
    var indFill = indEl.querySelector('.m-gi-fill');
    var indPct = indEl.querySelector('.m-gi-pct');
    var indHideTimer = 0;
    var clamp01 = function (n) { return Math.min(1, Math.max(0, n)); };
    var paintIndicator = function (kind, level) {
      /* Indicator sides are swapped vs gesture sides (Shihab
         2026-12-23): swipe right = volume, indicator shows
         LEFT; swipe left = brightness, indicator shows RIGHT. */
      indEl.classList.toggle('right', kind === 'brightness');
      indEl.classList.toggle('left', kind !== 'brightness');
      indIcon.innerHTML = kind === 'brightness' ? BRIGHT_SVG
        : (level <= 0 ? VOL_OFF_SVG : VOL_SVG);
      indFill.style.height = Math.round(level * 100) + '%';
      indPct.textContent = Math.round(level * 100) + '%';
      indEl.classList.add('on');
      clearTimeout(indHideTimer);
    };
    var fadeIndicatorSoon = function () {
      clearTimeout(indHideTimer);
      indHideTimer = setTimeout(function () {
        indEl.classList.remove('on');
      }, 650);
    };
    var applyBrightness = function (level) {
      brightnessLevel = clamp01(level);
      /* 0% still leaves a faint picture (never pure black). */
      dimEl.style.opacity = String((1 - brightnessLevel) * 0.88);
    };
    var applyVolume = function (level) {
      var v = $('video');
      if (!v) return;
      v.volume = clamp01(level);
      v.muted = v.volume === 0;
      if (window.VertexPlayer && window.VertexPlayer._paintMute) {
        window.VertexPlayer._paintMute();
      }
    };
    var persistVolume = function () {
      var v = $('video');
      if (!v) return;
      try {
        var prefs = JSON.parse(
          localStorage.getItem('vertex.player.prefs')) || {};
        prefs.volume = v.volume;
        prefs.muted = v.muted;
        localStorage.setItem('vertex.player.prefs', JSON.stringify(prefs));
      } catch (e) { /* quota/private mode: level still applied */ }
    };
    /* For screenshots/tests: show an indicator exactly as a swipe
       would, and read/set the brightness level. */
    window.__vertexPlayerGesture = {
      show: function (kind, level) {
        paintIndicator(kind, clamp01(level));
        fadeIndicatorSoon();
      },
      brightness: function () { return brightnessLevel; },
      setBrightness: function (level) { applyBrightness(level); },
    };
    var gesture = null;
    playerRoot.addEventListener('pointerdown', function (e) {
      if (playerLocked || playerRoot.hidden ||
          playerRoot.classList.contains('mini')) return;
      if (e.button != null && e.button !== 0) return;
      if (gesture) { gesture = null; return; } /* second finger cancels */
      if (e.target.closest && e.target.closest(
          'button, input, select, a, #p-track, #pSheet, #pSheetPop, ' +
          '#playerError, .p-mini-bar, .quality-badge, .p-behind')) return;
      var sheet = $('pSheet');
      if (sheet && !sheet.classList.contains('hidden')) return;
      var err = $('playerError');
      if (err && !err.classList.contains('hidden')) return;
      var r = gShell.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var v = $('video');
      var kind = (e.clientX - r.left) < r.width / 2
        ? 'brightness' : 'volume';
      gesture = {
        id: e.pointerId != null ? e.pointerId : 'mouse',
        kind: kind,
        startX: e.clientX || 0,
        startY: e.clientY || 0,
        range: Math.max(120, r.height * 0.65),
        startLevel: kind === 'brightness' ? brightnessLevel
          : (v ? (v.muted ? 0 : v.volume) : 1),
        active: false,
      };
    });
    playerRoot.addEventListener('pointermove', function (e) {
      if (!gesture) return;
      var id = e.pointerId != null ? e.pointerId : 'mouse';
      if (id !== gesture.id) return;
      if (playerLocked) { gesture = null; indEl.classList.remove('on'); return; }
      var dx = (e.clientX || 0) - gesture.startX;
      var dy = (e.clientY || 0) - gesture.startY;
      if (!gesture.active) {
        if (Math.abs(dx) > 16 && Math.abs(dx) >= Math.abs(dy)) {
          gesture = null; /* horizontal: not ours */
          return;
        }
        if (Math.abs(dy) <= 12 || Math.abs(dy) < Math.abs(dx) * 1.2) return;
        gesture.active = true;
      }
      if (e.preventDefault) e.preventDefault();
      var level = clamp01(gesture.startLevel - dy / gesture.range);
      if (gesture.kind === 'brightness') applyBrightness(level);
      else applyVolume(level);
      paintIndicator(gesture.kind, level);
    }, { passive: false });
    var endGesture = function (e) {
      if (!gesture) return;
      var id = e.pointerId != null ? e.pointerId : 'mouse';
      if (id !== gesture.id) return;
      var wasActive = gesture.active;
      var kind = gesture.kind;
      gesture = null;
      if (wasActive) {
        if (kind === 'volume') persistVolume();
        fadeIndicatorSoon();
      }
    };
    playerRoot.addEventListener('pointerup', endGesture);
    playerRoot.addEventListener('pointercancel', endGesture);
  }

  /* ---------------- Android back: in-app first, double-back exits ---------------- */
  function toast(msg) {
    if (window.VertexAniFam && window.VertexAniFam.toast) {
      window.VertexAniFam.toast(msg, 2000);
      return;
    }
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.add('hidden'); }, 2000);
  }
  function visible(el) {
    return !!(el && !el.hidden && !el.classList.contains('hidden'));
  }
  var exitArmedUntil = 0;
  function exitApp() {
    try {
      var win = window.__TAURI__ && window.__TAURI__.window &&
        window.__TAURI__.window.getCurrentWindow &&
        window.__TAURI__.window.getCurrentWindow();
      if (win && win.close) { win.close(); return; }
    } catch (e) { /* fall through */ }
    window.close();
  }
  function handleBack() {
    /* Back steps out one layer at a time (Shihab 2026-12-23):
       player settings sheet -> fullscreen (back to portrait
       watch, playback continues) -> watch -> Home. Never
       fullscreen -> Home in one press. */
    /* 0a. Player settings sheet closes first. */
    if (window.VertexPlayer && window.VertexPlayer.menuOpen &&
        window.VertexPlayer.closeMenu) {
      window.VertexPlayer.closeMenu();
      return 'handled';
    }
    /* 0b. Locked player swallows back and shows the unlock button. */
    if (window.__vertexPlayerLocked && window.__vertexPlayerLocked()) {
      if (window.__vertexShowUnlock) window.__vertexShowUnlock();
      return true;
    }
    /* 0c. Fullscreen exits to the portrait watch view. */
    var fsRoot = $('player-root');
    if (fsRoot && fsRoot.classList.contains('m-native-fs') &&
        window.VertexPlayer && window.VertexPlayer._toggleFullscreen) {
      window.VertexPlayer._toggleFullscreen();
      return 'handled';
    }
    /* 0d. Portrait watch: back goes to the Home page with the
       match in the in-app mini player (YouTube style; Shihab
       2026-12-25: system PiP here read as leaving the app, no
       homepage behind it). Fullscreen already returned to
       portrait above, so its next back lands here. System PiP
       is for minimize only (MainActivity onUserLeaveHint),
       including from this mini player. */
    var pipRoot = $('player-root');
    if (visible(pipRoot) && !pipRoot.classList.contains('mini') &&
        window.VertexPlayer && window.VertexPlayer.ctx) {
      if (clickSideTab('home')) {
        // goTab('home') navigate-away already enters mini; if the
        // player had no nav entry, enter it directly so playback
        // never keeps covering Home full-size.
        if (!pipRoot.classList.contains('mini') &&
            window.VertexPlayer.enterMini) {
          window.VertexPlayer.enterMini();
        }
        syncChromeSoon();
        return 'handled';
      }
    }
    /* 1. Favourites page, then our own sheet. */
    if (favsOpen()) { closeFavourites(); syncChrome(); return true; }
    if (sourcePickerOpen()) { closeSourcePicker(); return true; }
    var compPopup = document.querySelector(
      '.score-comp-backdrop:not([hidden])');
    if (compPopup) {
      compPopup.hidden = true;
      var compBtn = compPopup.parentElement &&
        compPopup.parentElement.querySelector('.score-comp-select');
      if (compBtn) compBtn.setAttribute('aria-expanded', 'false');
      return true;
    }
    if (moreOpen()) { closeMore(); syncChrome(); return true; }
    var iptvMenu = document.querySelector('.iptv-menu-wrap.open');
    if (iptvMenu) {
      iptvMenu.classList.remove('open');
      var iptvMenuBtn = $('btnIptvMenu');
      if (iptvMenuBtn) iptvMenuBtn.setAttribute('aria-expanded', 'false');
      return true;
    }
    /* 1b. Open search (Scores suggestions / Channels / other page
       searches) closes first: query cleared, keyboard down,
       list back — never jump tab with search still open. */
    if (window.__vertexCloseOpenSearch &&
        window.__vertexCloseOpenSearch()) return true;
    /* 2. Settings: category page -> option list -> closed. */
    if (settingsOpen()) {
      var sheet = $('view-settings');
      var backBtn = $('settingsBack');
      if (sheet && sheet.dataset.mode === 'narrow-page' &&
          backBtn && !backBtn.hidden) {
        backBtn.click();
      } else {
        closeSettings();
      }
      syncChromeSoon();
      return true;
    }
    /* 3. Global search bar. */
    var form = $('searchform');
    if (form && form.classList.contains('open')) {
      var closeBtn = $('searchClose');
      if (closeBtn) closeBtn.click();
      return true;
    }
    /* 4. Multi-view, then Scores sub-pages (their own back). */
    if (visible($('multiview'))) {
      var mvClose = $('multiviewClose');
      if (mvClose) mvClose.click();
      return true;
    }
    if (visible($('scoreSubView'))) { $('scoreSubBack').click(); return true; }
    if (visible($('scoreMatchView'))) { $('scoreMatchBack').click(); return true; }
    /* 5. The app's own history (transient layers first, then the
       nav stack) via its Back button, while it has somewhere to go. */
    var btnBack = $('btnBack');
    if (btnBack && !btnBack.disabled) { btnBack.click(); syncChromeSoon(); return true; }
    /* 6. Full player at the root of the stack: its own back. */
    var player = $('player-root');
    if (visible(player) && !player.classList.contains('mini')) {
      var pBack = $('p-back');
      if (pBack) { pBack.click(); return true; }
    }
    /* 7. A leftover favourites-only filter (restored state) clears
       before exit is armed; mobile itself never sets it. */
    if (favOnly()) {
      clearFavFilter();
      syncChromeSoon();
      return true;
    }
    /* 8. Any other tab goes Home; Home is the root. */
    if (currentTab() !== 'home') {
      clickSideTab('home');
      syncChromeSoon();
      return true;
    }
    /* 9. Root: double-back to exit. */
    var now = Date.now();
    if (now < exitArmedUntil) {
      exitArmedUntil = 0;
      exitApp();
      return 'exit';
    }
    exitArmedUntil = now + 2000;
    toast('Press back again to exit');
    return 'handled';
  }
  /* Android copy: no computer/sidebar wording, no collapse row. */
  try {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (node.nodeValue.includes('on this computer')) node.nodeValue = node.nodeValue.replace(/on this computer/g, 'on this phone');
      if (node.nodeValue.includes('Sidebar, notifications')) node.nodeValue = node.nodeValue.replace('Sidebar, notifications and storage on this phone.', 'Notifications and storage on this phone.');
      if (node.nodeValue.includes('The sidebar switch')) node.nodeValue = node.nodeValue.replace('The sidebar switch changes the same setting.', 'The source box in the header changes the same setting.');
    }
    var collapse = document.getElementById('collapseSidebar');
    if (collapse) { var row = collapse.closest('.pf-sw-row,.set-row,li,div'); if (row) row.style.display = 'none'; }
  } catch (e) {}
  window.__vertexMobileBack = handleBack;
  /* MainActivity evaluates window.__vertexNativeBack and expects
     'handled' / 'exit' — this name was never defined, so phone
     back fell through to the native double-back toast and never
     reached the app (Shihab 2026-12-23). */
  window.__vertexNativeBack = function () {
    var r = handleBack();
    return r === 'exit' ? 'exit' : 'handled';
  };

  /* Native event, if the Android layer emits one. */
  try {
    var listen = window.__TAURI__ && window.__TAURI__.event &&
      window.__TAURI__.event.listen;
    if (listen) {
      ['android-back', 'back-button', 'vertex:back'].forEach(function (name) {
        var p = listen(name, function () { handleBack(); });
        if (p && p.catch) p.catch(function () {});
      });
    }
  } catch (e) { /* history trap below still covers it */ }
  window.addEventListener('vertex:android-back', handleBack);

  /* History trap: if the WebView handles system back itself, it
     pops this entry instead of leaving the app; we re-arm it and
     run the same in-app back logic. The app uses no history API
     of its own, so nothing else is affected. */
  try {
    history.pushState({ vertexMobile: true }, '', location.href);
    window.addEventListener('popstate', function () {
      var wasArmed = Date.now() < exitArmedUntil &&
        currentTab() === 'home' && !moreOpen() && !settingsOpen();
      handleBack();
      /* Re-arm unless this press was the confirmed exit (the
         window is closing; in a plain browser it cannot, so the
         trap goes back on and the next press starts over). */
      history.pushState({ vertexMobile: true }, '', location.href);
      if (wasArmed) exitArmedUntil = 0;
    });
  } catch (e) { /* native interception path still works */ }

  /* Resume instant (Shihab 2026-12-23): other apps reopen on the
     same page after a long minimize; ours showed black then
     loaded Home. Android kills the process on low-memory phones,
     so the page must survive in storage: snapshot tab + filters +
     scroll on hide/pagehide (and a cheap change-check interval),
     restore it on cold boot before the boot skeleton drops. */
  var SESSION_KEY = 'vertex.session.v1';
  var RESTORE_TABS = ['home', 'channels', 'scores', 'highlights', 'iptv'];
  var lastSessionJson = '';
  function saveSession(force) {
    try {
      var st = appState() || {};
      var tab = currentTab();
      if (RESTORE_TABS.indexOf(tab) < 0) tab = 'home';
      var main = document.querySelector('.app-main');
      var snap = {
        tab: tab,
        scroll: main ? Math.round(main.scrollTop || 0) : 0,
        statusFilter: st.statusFilter || 'live',
        sportFilter: st.sportFilter || 'all',
        scoreFilter: st.scoreFilter || 'all',
        scoreDateOffset: st.scoreDateOffset || 0,
        ts: Date.now(),
      };
      var json = JSON.stringify(snap);
      var stable = json.replace(/"ts":\d+/, '"ts":0');
      // Interval saves skip unchanged state, but hide/pagehide
      // force: ts must be the minimize moment, not whenever the
      // tab last changed, or the restore window is measured
      // from the wrong time.
      if (!force && stable === lastSessionJson) return;
      lastSessionJson = stable;
      localStorage.setItem(SESSION_KEY, json);
    } catch (e) { /* best-effort */ }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) saveSession(true);
  });
  window.addEventListener('pagehide', function () { saveSession(true); });
  setInterval(function () { if (!document.hidden) saveSession(); }, 5000);

  var restoredTab = 'home';
  var restoredScroll = 0;
  (function restoreSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return;
      var snap = JSON.parse(raw);
      // Fresh launch = Home, always (Shihab 2026-12-24: first
      // open landed on Channels, then again on Scores). The old
      // time-only gate could not tell a fresh icon tap / first
      // open after install from a minimize, so any snapshot
      // under 30 minutes old hijacked the boot tab. Now the
      // native side decides: isColdLaunch() is true for a brand
      // -new task (close, swipe-away, install/update) and those
      // boots drop the snapshot and stay on Home. Restore only
      // runs when Android recreated the activity after killing
      // the process during a minimize, and only if that was
      // recent (5 minutes); consumed once either way. No bridge
      // (browser/desktop harness) counts as cold = Home.
      localStorage.removeItem(SESSION_KEY);
      var coldLaunch = true;
      try {
        coldLaunch = !(window.VertexNative
          && typeof window.VertexNative.isColdLaunch === 'function'
          && window.VertexNative.isColdLaunch() === false);
      } catch (e) { coldLaunch = true; }
      if (coldLaunch) return;
      if (!snap || Date.now() - (snap.ts || 0) > 5 * 60 * 1000) return;
      var st = appState();
      if (st) {
        if (snap.statusFilter) st.statusFilter = snap.statusFilter;
        if (snap.sportFilter) st.sportFilter = snap.sportFilter;
        if (snap.scoreFilter) st.scoreFilter = snap.scoreFilter;
        if (typeof snap.scoreDateOffset === 'number') st.scoreDateOffset = snap.scoreDateOffset;
      }
      restoredScroll = snap.scroll || 0;
      if (snap.tab && snap.tab !== 'home' && RESTORE_TABS.indexOf(snap.tab) >= 0
          && window.VertexNav && window.VertexNav.goTab) {
        restoredTab = snap.tab;
        window.VertexNav.goTab(snap.tab);
      }
      if (restoredScroll > 0) {
        var tries = 0;
        var applyScroll = function () {
          var main = document.querySelector('.app-main');
          if (main && main.scrollHeight > restoredScroll + 200) {
            main.scrollTop = restoredScroll;
            return;
          }
          if (++tries < 20) setTimeout(applyScroll, 250);
        };
        setTimeout(applyScroll, 60);
      }
    } catch (e) { /* fresh start */ }
  })();


  /* ---------------- pull to refresh (whole app) ----------------
     Drag down from the very top of the page (Shihab 2026-12-24,
     like Sofascore): spinner follows the finger, past the
     threshold release refreshes the current page. Only arms at
     scrollTop 0 with a clearly vertical pull, so normal scroll,
     horizontal shelves and player gestures never fight it.
     Watch/player/settings/More own their surfaces: no pull. */
  var ptr = document.createElement('div');
  ptr.className = 'm-ptr';
  ptr.setAttribute('aria-hidden', 'true');
  ptr.innerHTML = '<span class="m-ptr-spin"></span>';
  document.body.appendChild(ptr);
  var ptrState = null;
  function ptrBlocked() {
    return document.body.classList.contains('watch-mode') ||
      document.body.classList.contains('player-mode') ||
      document.body.classList.contains('m-multiview-open') ||
      settingsOpen() || moreOpen() ||
      (window.__vertexPlayerLocked && window.__vertexPlayerLocked());
  }
  function ptrSet(dy, spinning) {
    var pull = Math.min(dy, 110);
    ptr.style.transform = 'translate(-50%, ' + (pull - 52) + 'px)';
    ptr.style.opacity = dy > 6 ? '1' : '0';
    ptr.classList.toggle('m-ptr-ready', dy >= 64);
    ptr.classList.toggle('m-ptr-spinning', !!spinning);
    var spin = ptr.firstChild;
    if (!spinning) spin.style.transform = 'rotate(' + Math.min(dy * 3, 300) + 'deg)';
    else spin.style.transform = '';
  }
  function ptrReset() { ptrState = null; ptrSet(0, false); }
  function ptrAttach(scroller, onRefresh) {
    if (!scroller) return;
    scroller.addEventListener('touchstart', function (e) {
      if (ptrState || e.touches.length !== 1 || ptrBlocked()) return;
      if (scroller.scrollTop > 0) return;
      ptrState = { x: e.touches[0].clientX, y: e.touches[0].clientY, dy: 0, active: false, scroller: scroller, onRefresh: onRefresh };
    }, { passive: true });
    scroller.addEventListener('touchmove', function (e) {
      if (!ptrState || ptrState.scroller !== scroller || e.touches.length !== 1) return;
      var dx = e.touches[0].clientX - ptrState.x;
      var dy = e.touches[0].clientY - ptrState.y;
      if (!ptrState.active) {
        if (dy < 10) { if (dy < -6 || Math.abs(dx) > 14) ptrReset(); return; }
        if (Math.abs(dx) > dy * 0.7) { ptrReset(); return; }
        if (scroller.scrollTop > 0) { ptrReset(); return; }
        ptrState.active = true;
      }
      ptrState.dy = Math.max(0, dy * 0.7);
      if (e.cancelable) e.preventDefault();
      ptrSet(ptrState.dy, false);
    }, { passive: false });
    function ptrEnd() {
      if (!ptrState || ptrState.scroller !== scroller) return;
      var st = ptrState;
      if (!st.active || st.dy < 64) { ptrReset(); return; }
      ptrState = { busy: true, scroller: scroller };
      ptrSet(68, true);
      var done = function () { ptrReset(); };
      try {
        var r = st.onRefresh();
        if (r && r.then) r.then(done, done); else setTimeout(done, 600);
      } catch (e) { done(); }
      setTimeout(function () { if (ptrState && ptrState.busy) ptrReset(); }, 8000);
    }
    scroller.addEventListener('touchend', ptrEnd, { passive: true });
    scroller.addEventListener('touchcancel', function () {
      if (ptrState && !ptrState.busy) ptrReset();
    }, { passive: true });
  }
  ptrAttach(document.querySelector('.app-main'), function () {
    return window.__vertexPullRefresh ? window.__vertexPullRefresh() : null;
  });
  ptrAttach(favPage, function () {
    renderFavourites();
    return window.__vertexPullRefresh ? window.__vertexPullRefresh() : null;
  });
  window.__vertexPtrState = function () { return ptrState; };

  /* Boot layout stays until real home content paints (Shihab
     2026-12-23 video: boot skeleton -> black -> a second, different
     home skeleton -> content). One skeleton only: .m-boot covers
     the app skeleton underneath, then fades straight to content.
     Fallbacks: home empty/error state, or 6s if data never lands,
     so the overlay can never trap the app. */
  var boot = document.querySelector('.m-boot');
  if (boot) {
    var bootDone = false;
    var dropBoot = function () {
      if (bootDone) return;
      bootDone = true;
      document.documentElement.classList.remove('m-booting');
      boot.classList.add('m-boot-done');
      setTimeout(function () { boot.remove(); }, 200);
    };
    var homeReady = function () {
      var list = document.getElementById('eventList');
      if (list && list.querySelector('.featured:not(.sk-featured), .event-row')) return true;
      var empty = document.getElementById('homeEmpty');
      return !!(empty && !empty.classList.contains('hidden') && empty.textContent.trim());
    };
    if (restoredTab !== 'home') setTimeout(dropBoot, 350);
    else if (homeReady()) dropBoot();
    else {
      var bootObs = new MutationObserver(function () {
        if (homeReady()) { bootObs.disconnect(); dropBoot(); }
      });
      bootObs.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { bootObs.disconnect(); dropBoot(); }, 6000);
    }
  } else {
    document.documentElement.classList.remove('m-booting');
  }
})();
