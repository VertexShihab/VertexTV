/* VertexTV — AniFam shell layer (ported 2026-12-22 from AniFam
   v2.3.53 themes.js / fonts.js / settings sheet behaviour).
   Loaded in <head> so the saved preset + font paint before first
   frame; UI wiring runs on DOMContentLoaded. Keys are vertex.*
   so saved VertexTV state (theme, source, favourites, playlists)
   is untouched by the shell port. */
(function () {
  'use strict';
  var PRESET_KEY = 'vertex.theme-preset';
  var FONT_KEY = 'vertex.font';
  var SURFACE_VARS = ['--bg', '--bg-2', '--card', '--raised'];
  var THEME_PRESETS = [
   {
    "id": "poster",
    "name": "VertexTV (default)",
    "desc": "AniFam plum shell, red accent.",
    "accent": null,
    "dark": null,
    "light": null,
    "swatches": [
     "#0c0a0e",
     "#1c1820",
     "#8191dc",
     "#f6f4f8"
    ]
   },
   {
    "id": "crimson",
    "name": "Crimson Noir",
    "desc": "AniFam red over a warm near-black plum.",
    "accent": "#ff3048",
    "dark": {
     "--bg": "#0e0a0c",
     "--bg-2": "#160f13",
     "--card": "#1f161b",
     "--raised": "#2a1d24"
    },
    "light": {
     "--bg": "#f8f3f5",
     "--bg-2": "#f0e6ea",
     "--card": "#fdfafb",
     "--raised": "#f3e9ed"
    },
    "swatches": [
     "#0e0a0c",
     "#1f161b",
     "#ff3048",
     "#f8f3f5"
    ]
   },
   {
    "id": "violet",
    "name": "Violet Dusk",
    "desc": "Deep violet surfaces, bright violet accent.",
    "accent": "#8b5cf6",
    "dark": {
     "--bg": "#0b0a12",
     "--bg-2": "#120f1d",
     "--card": "#1a1628",
     "--raised": "#241d36"
    },
    "light": {
     "--bg": "#f5f3fa",
     "--bg-2": "#ebe7f5",
     "--card": "#fcfbfe",
     "--raised": "#efeaf8"
    },
    "swatches": [
     "#0b0a12",
     "#1a1628",
     "#8b5cf6",
     "#f5f3fa"
    ]
   },
   {
    "id": "ocean",
    "name": "Deep Ocean",
    "desc": "Blue-black depths with a clear-sky accent.",
    "accent": "#2f9bff",
    "dark": {
     "--bg": "#080d12",
     "--bg-2": "#0d141d",
     "--card": "#141e29",
     "--raised": "#1c2938"
    },
    "light": {
     "--bg": "#f2f6fa",
     "--bg-2": "#e6eef6",
     "--card": "#fbfdff",
     "--raised": "#eaf1f8"
    },
    "swatches": [
     "#080d12",
     "#141e29",
     "#2f9bff",
     "#f2f6fa"
    ]
   },
   {
    "id": "emerald",
    "name": "Emerald Night",
    "desc": "Forest-dark surfaces, fresh green accent.",
    "accent": "#2fbf71",
    "dark": {
     "--bg": "#08100c",
     "--bg-2": "#0d1711",
     "--card": "#14211a",
     "--raised": "#1c2d23"
    },
    "light": {
     "--bg": "#f2f7f3",
     "--bg-2": "#e6f0e8",
     "--card": "#fbfdfb",
     "--raised": "#eaf3ec"
    },
    "swatches": [
     "#08100c",
     "#14211a",
     "#2fbf71",
     "#f2f7f3"
    ]
   },
   {
    "id": "amber",
    "name": "Amber Ember",
    "desc": "Warm charcoal and a glowing amber accent.",
    "accent": "#f5a301",
    "dark": {
     "--bg": "#100c07",
     "--bg-2": "#181209",
     "--card": "#211a10",
     "--raised": "#2d2317"
    },
    "light": {
     "--bg": "#f9f5ee",
     "--bg-2": "#f1e9da",
     "--card": "#fdfaf4",
     "--raised": "#f4ecdd"
    },
    "swatches": [
     "#100c07",
     "#211a10",
     "#f5a301",
     "#f9f5ee"
    ]
   },
   {
    "id": "sakura",
    "name": "Sakura",
    "desc": "Soft pink accent over plum-dark surfaces.",
    "accent": "#ff4da6",
    "dark": {
     "--bg": "#100a0e",
     "--bg-2": "#180f16",
     "--card": "#22161f",
     "--raised": "#2e1e2a"
    },
    "light": {
     "--bg": "#faf3f7",
     "--bg-2": "#f4e6ef",
     "--card": "#fefafc",
     "--raised": "#f7ebf2"
    },
    "swatches": [
     "#100a0e",
     "#22161f",
     "#ff4da6",
     "#faf3f7"
    ]
   },
   {
    "id": "apple-music",
    "name": "Apple Music",
    "desc": "Apple Music pink-red over true black, from Aeri.",
    "accent": "#fa586a",
    "dark": {
     "--bg": "#000000",
     "--bg-2": "#0d0d0f",
     "--card": "#161618",
     "--raised": "#202023"
    },
    "light": {
     "--bg": "#fbf7f8",
     "--bg-2": "#f3e8ea",
     "--card": "#ffffff",
     "--raised": "#f6ecee"
    },
    "swatches": [
     "#000000",
     "#161618",
     "#fa586a",
     "#fbf7f8"
    ]
   },
   {
    "id": "appletify",
    "name": "AppleTify",
    "desc": "Apple Music meets Spotify: #fa243c on pure black.",
    "accent": "#fa243c",
    "dark": {
     "--bg": "#000000",
     "--bg-2": "#0a0a0a",
     "--card": "#141414",
     "--raised": "#1e1e1e"
    },
    "light": {
     "--bg": "#faf7f7",
     "--bg-2": "#f2e7e8",
     "--card": "#ffffff",
     "--raised": "#f5ebec"
    },
    "swatches": [
     "#000000",
     "#141414",
     "#fa243c",
     "#faf7f7"
    ]
   },
   {
    "id": "darky",
    "name": "Darky",
    "desc": "True-black frosted glass, Apple-style, from Aeri.",
    "accent": "#fa586a",
    "dark": {
     "--bg": "#000000",
     "--bg-2": "#08080a",
     "--card": "#101013",
     "--raised": "#19191d"
    },
    "light": {
     "--bg": "#f7f7f8",
     "--bg-2": "#ebebee",
     "--card": "#ffffff",
     "--raised": "#f0f0f3"
    },
    "swatches": [
     "#000000",
     "#101013",
     "#fa586a",
     "#f7f7f8"
    ]
   },
   {
    "id": "clarity",
    "name": "Clarity",
    "desc": "Clean glass with Spotify green, from Aeri.",
    "accent": "#1db954",
    "dark": {
     "--bg": "#0a0f0c",
     "--bg-2": "#101712",
     "--card": "#17211a",
     "--raised": "#202d24"
    },
    "light": {
     "--bg": "#f3f8f4",
     "--bg-2": "#e4f0e7",
     "--card": "#fbfefc",
     "--raised": "#e9f4ec"
    },
    "swatches": [
     "#0a0f0c",
     "#17211a",
     "#1db954",
     "#f3f8f4"
    ]
   },
   {
    "id": "fluent",
    "name": "Fluent",
    "desc": "Windows 11 Fluent surfaces #202020 / #f3f3f3.",
    "accent": "#4cc2ff",
    "dark": {
     "--bg": "#202020",
     "--bg-2": "#272727",
     "--card": "#2c2c2c",
     "--raised": "#383838"
    },
    "light": {
     "--bg": "#f3f3f3",
     "--bg-2": "#e9e9e9",
     "--card": "#fbfbfb",
     "--raised": "#efefef"
    },
    "swatches": [
     "#202020",
     "#2c2c2c",
     "#4cc2ff",
     "#f3f3f3"
    ]
   },
   {
    "id": "material3",
    "name": "Material 3",
    "desc": "Warm dark Material palette, peach accent, from Aeri.",
    "accent": "#ffb4a9",
    "dark": {
     "--bg": "#1a1110",
     "--bg-2": "#241816",
     "--card": "#2e201d",
     "--raised": "#3b2a26"
    },
    "light": {
     "--bg": "#fdf6f4",
     "--bg-2": "#f7e8e3",
     "--card": "#fffaf8",
     "--raised": "#faede8"
    },
    "swatches": [
     "#1a1110",
     "#2e201d",
     "#ffb4a9",
     "#fdf6f4"
    ]
   },
   {
    "id": "lyric-glow",
    "name": "Lyric Glow",
    "desc": "Dark stage #09090b with ice-blue glow, from Aeri.",
    "accent": "#67d9ff",
    "dark": {
     "--bg": "#09090b",
     "--bg-2": "#101014",
     "--card": "#17171d",
     "--raised": "#21212a"
    },
    "light": {
     "--bg": "#f4f8fb",
     "--bg-2": "#e5eff6",
     "--card": "#fcfdfe",
     "--raised": "#eaf2f8"
    },
    "swatches": [
     "#09090b",
     "#17171d",
     "#67d9ff",
     "#f4f8fb"
    ]
   },
   {
    "id": "graphite",
    "name": "Graphite Mono",
    "desc": "Neutral greys, no hue anywhere.",
    "accent": "#c9c4d4",
    "dark": {
     "--bg": "#0a0a0b",
     "--bg-2": "#121214",
     "--card": "#1a1a1d",
     "--raised": "#242428"
    },
    "light": {
     "--bg": "#f5f5f6",
     "--bg-2": "#ececee",
     "--card": "#fcfcfd",
     "--raised": "#efeff1"
    },
    "swatches": [
     "#0a0a0b",
     "#1a1a1d",
     "#c9c4d4",
     "#f5f5f6"
    ]
   }
  ];
  var FONTS = [
    { id: 'dm-sans', name: 'DM Sans', family: '"DM Sans"', desc: 'Default · clean and friendly' },
    { id: 'inter', name: 'Inter', family: '"Inter"', desc: 'Sharp and neutral, Aeri-style' },
    { id: 'plus-jakarta-sans', name: 'Plus Jakarta Sans', family: '"Plus Jakarta Sans"', desc: 'Modern with a premium feel' },
    { id: 'manrope', name: 'Manrope', family: '"Manrope"', desc: 'Soft, rounded and calm' },
    { id: 'outfit', name: 'Outfit', family: '"Outfit"', desc: 'Geometric and bold' },
    { id: 'poppins', name: 'Poppins', family: '"Poppins"', desc: 'Round and playful' },
    { id: 'sora', name: 'Sora', family: '"Sora"', desc: 'Futuristic and distinct' },
    { id: 'space-grotesk', name: 'Space Grotesk', family: '"Space Grotesk"', desc: 'Techy with a sharp edge' }
  ];

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} }
  function theme() { return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; }
  function presetById(id) {
    for (var i = 0; i < THEME_PRESETS.length; i++) if (THEME_PRESETS[i].id === id) return THEME_PRESETS[i];
    return null;
  }
  function appliedPreset() { return presetById(lsGet(PRESET_KEY)) || THEME_PRESETS[0]; }

  /* AniFam accent derivation, simplified: preset accent paints
     --accent (+dim/edge washes); light theme deepens via CSS
     color-mix on the same var, so one value serves both. */
  function paintPreset() {
    var root = document.documentElement;
    var preset = appliedPreset();
    var vars = preset[theme()] || null;
    SURFACE_VARS.forEach(function (name) {
      if (vars && vars[name]) root.style.setProperty(name, vars[name]);
      else root.style.removeProperty(name);
    });
    if (preset.accent) {
      /* Preset accent wins over the picker; slice 3B derives
         soft/dim/edge (and the light 4.5:1 rule) in anifam-final. */
      if (window.VertexAniFam) window.VertexAniFam.paintAccent(preset.accent);
      else {
        root.style.setProperty('--accent', preset.accent);
        root.dataset.accentMode = 'custom';
      }
    } else {
      paintAccent();
    }
    if (preset.id !== 'poster') root.dataset.themePreset = preset.id;
    else delete root.dataset.themePreset;
  }
  function applyPreset(id) {
    var preset = presetById(id);
    if (!preset) return;
    lsSet(PRESET_KEY, preset.id === 'poster' ? null : preset.id);
    paintPreset();
    syncPresetGrid();
    syncChromeValues();
  }

  var currentFont = 'dm-sans';
  if (FONTS.some(function (f) { return f.id === lsGet(FONT_KEY); })) currentFont = lsGet(FONT_KEY);
  function paintFont() {
    var f = FONTS.filter(function (x) { return x.id === currentFont; })[0] || FONTS[0];
    document.documentElement.style.setProperty('--app-font',
      f.family + ', "DM Sans", "Segoe UI", system-ui, sans-serif');
    document.documentElement.dataset.font = currentFont;
  }
  function setFont(id) {
    if (!FONTS.some(function (f) { return f.id === id; })) return;
    currentFont = id;
    lsSet(FONT_KEY, id);
    paintFont();
    syncFontGrid();
    syncChromeValues();
  }

  /* ---- theme preference (AniFam theme.js, slice 3A) ----
     Preference (auto/dark/light, vertex.theme) vs resolved theme
     (data-theme). Existing stored dark/light choices are kept; new
     installs default to auto and follow the OS live. The notch
     toggle flips the resolved theme explicitly, like AniFam. */
  var THEME_KEY = 'vertex.theme';
  var themePref = document.documentElement.dataset.themePref || lsGet(THEME_KEY);
  if (['auto', 'dark', 'light'].indexOf(themePref) < 0) themePref = 'auto';
  var systemLight = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function resolvedTheme() {
    return themePref === 'auto' ? (systemLight && systemLight.matches ? 'light' : 'dark') : themePref;
  }
  var themePaintedOnce = false;
  function paintTheme() {
    var next = resolvedTheme();
    var root = document.documentElement;
    if (themePaintedOnce && root.dataset.theme !== next) {
      root.classList.add('theme-switching');
      requestAnimationFrame(function () {
        requestAnimationFrame(function () { root.classList.remove('theme-switching'); });
      });
    }
    themePaintedOnce = true;
    root.dataset.themePref = themePref;
    root.dataset.theme = next;
    paintThemeBtn();
    syncThemeSeg();
  }
  function setThemePref(next) {
    if (['auto', 'dark', 'light'].indexOf(next) < 0) return;
    themePref = next;
    lsSet(THEME_KEY, next);
    paintTheme();
  }
  function toggleTheme() { setThemePref(resolvedTheme() === 'dark' ? 'light' : 'dark'); }
  if (systemLight && systemLight.addEventListener) {
    systemLight.addEventListener('change', function () { if (themePref === 'auto') paintTheme(); });
  }
  var SUN_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/></svg>';
  var MOON_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13.5A8 8 0 1 1 10.5 4 6.5 6.5 0 0 0 20 13.5z"/></svg>';
  function paintThemeBtn() {
    var btn = document.getElementById('btnTheme');
    if (!btn) return;
    var resolved = resolvedTheme();
    btn.innerHTML = resolved === 'dark' ? SUN_SVG : MOON_SVG;
    var label = 'Theme: ' + resolved + ' (click or Ctrl+D for ' + (resolved === 'dark' ? 'light' : 'dark') + ')';
    btn.title = label;
    btn.setAttribute('aria-label', label);
  }
  function syncThemeSeg() {
    [['themeAutoBtn', 'auto'], ['themeDarkBtn', 'dark'], ['themeLightBtn', 'light']].forEach(function (pair) {
      var b = document.getElementById(pair[0]);
      if (!b) return;
      var on = themePref === pair[1];
      b.classList.toggle('on', on);
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  /* ---- accent picker (AniFam settings.js accent row, slice 3A) ----
     Modes: art (tint follows the match/channel art — derivation is
     slice 3B; the mode + storage land now and the stock red shows
     until then), red (VertexTV red), custom (swatch / colour well).
     A hand-picked accent clears any applied theme preset, and an
     applied preset's accent wins over the picker, like AniFam. */
  var ACCENT_MODE_KEY = 'vertex.accent-mode';
  var ACCENT_CUSTOM_KEY = 'vertex.accent-custom';
  var ACCENT_PRESETS = [
    ['#ff3048', 'Red'], ['#ff7a00', 'Orange'], ['#f5b301', 'Amber'], ['#2fbf71', 'Green'],
    ['#12b5a5', 'Teal'], ['#2f7bff', 'Blue'], ['#7b2ff7', 'Violet'], ['#ff4da6', 'Pink']
  ];
  function accentMode() {
    var m = lsGet(ACCENT_MODE_KEY);
    return ['art', 'red', 'custom'].indexOf(m) >= 0 ? m : 'art';
  }
  function customAccent() {
    var c = lsGet(ACCENT_CUSTOM_KEY);
    return /^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : '#ff3048';
  }
  function paintAccent() {
    var root = document.documentElement;
    if (appliedPreset().id !== 'poster') return; /* preset accent already painted */
    /* Slice 3B: art mode derives from the current match/channel
       art or league tint; custom/red derive soft/dim/edge too. */
    if (window.VertexAniFam) {
      window.VertexAniFam.paintAccent();
    } else if (accentMode() === 'custom') {
      root.style.setProperty('--accent', customAccent());
      root.dataset.accentMode = 'custom';
    } else {
      root.style.removeProperty('--accent');
      if (accentMode() === 'art') root.dataset.accentMode = 'art';
      else delete root.dataset.accentMode;
    }
    markAccent();
  }
  function pickAccent(mode, colour) {
    if (appliedPreset().id !== 'poster') {
      lsSet(PRESET_KEY, null);
      syncPresetGrid();
    }
    lsSet(ACCENT_MODE_KEY, mode);
    if (colour) lsSet(ACCENT_CUSTOM_KEY, colour.toLowerCase());
    paintPreset();
    syncChromeValues();
  }
  var accentChips = [], accentSwatches = [], accentCustomSw = null, accentCustomInput = null;
  function markAccent() {
    var mode = accentMode();
    var custom = customAccent();
    accentChips.forEach(function (chip) {
      var on = chip.dataset.mode === mode;
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-pressed', String(on));
    });
    var presetHit = false;
    accentSwatches.forEach(function (sw) {
      var on = mode === 'custom' && sw.dataset.colour === custom;
      if (on) presetHit = true;
      sw.classList.toggle('on', on);
      sw.setAttribute('aria-pressed', String(on));
    });
    if (accentCustomSw) {
      accentCustomSw.classList.toggle('on', mode === 'custom' && !presetHit);
      accentCustomSw.style.setProperty('--sw', custom);
    }
    if (accentCustomInput && accentCustomInput.value !== custom) accentCustomInput.value = custom;
    var status = document.getElementById('accentStatus');
    if (status) {
      status.textContent = mode === 'art'
        ? 'Following the art of the match or channel on screen.'
        : mode === 'custom' ? 'Pinned to ' + custom + '.' : 'The classic VertexTV red, everywhere.';
    }
  }
  function buildAccentPicker() {
    var host = document.getElementById('accentPicker');
    if (!host || host.children.length) return;
    var check = '<span class="ac-sw-ok" aria-hidden="true"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.6 4.6L19 6.5"/></svg></span>';
    var modes = document.createElement('div');
    modes.className = 'ac-modes';
    modes.setAttribute('role', 'group');
    modes.setAttribute('aria-label', 'Accent mode');
    [['art', 'Art tint (auto)', 'linear-gradient(135deg,#8191dc,#8b5cf6)'],
     ['red', 'VertexTV red', '#ff3048']].forEach(function (m) {
      var chip = document.createElement('button');
      chip.className = 'ac-chip';
      chip.type = 'button';
      chip.dataset.mode = m[0];
      chip.innerHTML = '<span class="ac-dot" style="background:' + m[2] + '"></span><span></span>';
      chip.querySelector('span:last-child').textContent = m[1];
      chip.addEventListener('click', function () { pickAccent(m[0]); });
      modes.appendChild(chip);
      accentChips.push(chip);
    });
    var swatches = document.createElement('div');
    swatches.className = 'ac-swatches';
    swatches.setAttribute('role', 'group');
    swatches.setAttribute('aria-label', 'Accent colour presets');
    ACCENT_PRESETS.forEach(function (p) {
      var sw = document.createElement('button');
      sw.className = 'ac-sw';
      sw.type = 'button';
      sw.title = p[1] + ' ' + p[0];
      sw.setAttribute('aria-label', 'Accent colour ' + p[1]);
      sw.style.setProperty('--sw', p[0]);
      sw.dataset.colour = p[0];
      sw.innerHTML = check;
      sw.addEventListener('click', function () { pickAccent('custom', p[0]); });
      swatches.appendChild(sw);
      accentSwatches.push(sw);
    });
    accentCustomSw = document.createElement('label');
    accentCustomSw.className = 'ac-sw ac-custom';
    accentCustomSw.title = 'Custom colour';
    accentCustomInput = document.createElement('input');
    accentCustomInput.type = 'color';
    accentCustomInput.className = 'ac-custom-input';
    accentCustomInput.setAttribute('aria-label', 'Custom accent colour');
    accentCustomInput.value = customAccent();
    accentCustomInput.addEventListener('input', function () { pickAccent('custom', accentCustomInput.value); });
    accentCustomSw.appendChild(accentCustomInput);
    accentCustomSw.insertAdjacentHTML('beforeend', check +
      '<span class="ac-custom-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6c2.7 3.5 5.8 7 5.8 10.2a5.8 5.8 0 1 1-11.6 0C6.2 10.6 9.3 7.1 12 3.6Z"/></svg></span>');
    swatches.appendChild(accentCustomSw);
    host.appendChild(modes);
    host.appendChild(swatches);
    markAccent();
  }

  paintTheme();
  paintPreset();
  paintFont();
  /* Repaint preset surfaces on dark/light flips (OS auto follow,
     segmented pick, notch toggle all land on data-theme). */
  new MutationObserver(function () { paintPreset(); syncThemeSeg(); paintThemeBtn(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  /* ---- settings sheet (AniFam settings.js behaviour, slice 3A) ---- */
  var CAT_LABEL = {
    playback: 'Playback', network: 'Network', appearance: 'Appearance',
    themes: 'Theme presets', fonts: 'Font', general: 'General',
    backup: 'Backup', shortcuts: 'Shortcuts', about: 'About'
  };
  var settingsOpen = false, settingsClosing = false, closeTimer = 0;
  var activeCat = 'playback', narrowPage = false, settingsQuery = '';
  var returnFocus = null;
  var narrowMq = window.matchMedia ? window.matchMedia('(max-width: 859px)') : { matches: false };

  function gearBtn() { return document.querySelector('.side-item[data-tab="settings"]'); }
  function paintGear(on) {
    var btn = gearBtn();
    if (!btn) return;
    btn.classList.toggle('stg-open', on);
    btn.setAttribute('aria-expanded', String(on));
  }
  function syncChromeValues() {
    var presetName = appliedPreset().name.replace(' (default)', '');
    var fontName = (FONTS.filter(function (f) { return f.id === currentFont; })[0] || FONTS[0]).name;
    [['navPresetValue', presetName], ['jumpPresetValue', presetName],
     ['navFontValue', fontName], ['jumpFontValue', fontName]].forEach(function (pair) {
      var el = document.getElementById(pair[0]);
      if (el) el.textContent = pair[1];
    });
    markAccent();
  }
  function paintChrome() {
    var sheet = document.getElementById('view-settings');
    if (!sheet) return;
    var searching = settingsQuery.trim().length > 0;
    var narrow = !!narrowMq.matches;
    sheet.dataset.mode = !narrow ? 'wide'
      : searching ? 'narrow-search' : narrowPage ? 'narrow-page' : 'narrow-list';
    var crumb = document.getElementById('settingsCrumb');
    if (crumb) {
      crumb.textContent = narrow && !narrowPage ? 'Settings'
        : searching ? 'Search results'
        : (activeCat === 'themes' || activeCat === 'fonts')
          ? 'Appearance › ' + CAT_LABEL[activeCat] : CAT_LABEL[activeCat];
    }
    var back = document.getElementById('settingsBack');
    if (back) back.hidden = !(narrow && narrowPage && !searching);
    document.querySelectorAll('.stg-nav-row').forEach(function (row) {
      var on = !searching && row.dataset.cat === activeCat;
      row.classList.toggle('on', on);
      row.setAttribute('aria-current', String(on));
    });
    syncChromeValues();
  }
  var oneSpelling = function (s) {
    return String(s).toLowerCase()
      .replace(/centred/g, 'centered').replace(/centre/g, 'center').replace(/colour/g, 'color');
  };
  function renderSettingsBody() {
    var words = settingsQuery.toLowerCase().split(/\s+/).filter(Boolean);
    var searching = words.length > 0;
    var shown = 0;
    document.querySelectorAll('.stg-page').forEach(function (page) {
      var pageShown = 0;
      var head = page.querySelector('.stg-page-head');
      if (head) head.hidden = searching;
      page.querySelectorAll('.stg-section').forEach(function (section) {
        var sectionShown = 0;
        section.querySelectorAll('.stg-row, .stg-link-row').forEach(function (row) {
          var hay = [section.dataset.section || '', CAT_LABEL[page.dataset.page] || '',
            row.dataset.search || '', row.textContent || ''].map(oneSpelling);
          var match = !searching || words.every(function (w) {
            return hay.some(function (p) { return p.indexOf(oneSpelling(w)) >= 0; });
          });
          row.hidden = !match;
          if (match) { sectionShown++; pageShown++; shown++; }
        });
        section.querySelectorAll('.stg-divider').forEach(function (d) { d.hidden = searching; });
        var tab = section.querySelector('.stg-section-tab');
        if (tab) tab.hidden = !(searching && section.dataset.section !== CAT_LABEL[page.dataset.page]);
        section.hidden = searching ? sectionShown === 0 : false;
      });
      page.hidden = searching ? pageShown === 0 : page.dataset.page !== activeCat;
    });
    var count = document.getElementById('settingsSearchCount');
    if (count) {
      count.hidden = !(searching && shown > 0);
      if (searching && shown > 0) {
        count.textContent = shown + ' setting' + (shown === 1 ? '' : 's') +
          ' match "' + settingsQuery.trim() + '"';
      }
    }
    var empty = document.getElementById('settingsEmpty');
    if (empty) {
      empty.hidden = !(searching && shown === 0);
      var t = document.getElementById('settingsEmptyText');
      if (t && searching) t.textContent = 'No settings match "' + settingsQuery.trim() + '"';
    }
  }
  function paintSettings() { paintChrome(); renderSettingsBody(); }
  function goCat(cat) {
    if (!CAT_LABEL[cat]) return;
    activeCat = cat;
    narrowPage = true;
    if (settingsQuery) {
      settingsQuery = '';
      var input = document.getElementById('settingsSearchInput');
      if (input) input.value = '';
      paintSearchBox();
    }
    paintSettings();
    var body = document.getElementById('settingsBody');
    if (body) { body.scrollTop = 0; body.scrollLeft = 0; }
  }
  function paintSearchBox() {
    var input = document.getElementById('settingsSearchInput');
    if (!input) return;
    var has = input.value.length > 0;
    var clear = document.getElementById('settingsSearchClear');
    var key = document.getElementById('settingsSearchKey');
    if (clear) clear.hidden = !has;
    if (key) key.hidden = has || document.activeElement === input;
  }
  function syncSettingsControls() {
    syncThemeSeg(); syncPresetGrid(); syncFontGrid(); syncChromeValues();
    syncAllDropdowns();
    var rm = document.getElementById('reduceMotion');
    if (rm) rm.checked = document.body.classList.contains('reduce-motion');
    var cs = document.getElementById('collapseSidebar');
    if (cs) cs.checked = document.body.classList.contains('sidebar-collapsed');
    var src = document.getElementById('sourcePref');
    var activeSrc = document.querySelector('.source-menu-item.active');
    if (src && activeSrc) { src.value = activeSrc.dataset.source; syncAllDropdowns(); }
  }
  function openSettings() {
    var overlay = document.getElementById('settingsOverlay');
    var sheet = document.getElementById('view-settings');
    if (!overlay || !sheet) return;
    if (settingsOpen && !settingsClosing) return;
    if (settingsClosing) {
      clearTimeout(closeTimer);
      settingsClosing = false;
      overlay.classList.remove('closing');
      overlay.classList.add('open');
      document.body.classList.add('settings-open');
      paintGear(true);
      sheet.focus({ preventScroll: true });
      return;
    }
    settingsOpen = true;
    narrowPage = false;
    returnFocus = document.activeElement && document.activeElement !== document.body
      ? document.activeElement : gearBtn();
    overlay.classList.remove('hidden');
    sheet.classList.remove('hidden');
    document.body.classList.add('settings-open');
    paintGear(true);
    syncSettingsControls();
    paintSettings();
    document.dispatchEvent(new CustomEvent('vertex:settings-opened'));
    setTimeout(syncSettingsControls, 600);
    var show = function () { overlay.classList.add('open'); };
    requestAnimationFrame(function () { requestAnimationFrame(show); });
    setTimeout(show, 60);
    sheet.focus({ preventScroll: true });
  }
  function closeSettings() {
    var overlay = document.getElementById('settingsOverlay');
    if (!overlay || !settingsOpen || settingsClosing) return;
    settingsClosing = true;
    overlay.classList.remove('open');
    overlay.classList.add('closing');
    paintGear(false);
    var reduce = document.body.classList.contains('reduce-motion') ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    closeTimer = setTimeout(function () {
      settingsOpen = false;
      settingsClosing = false;
      overlay.classList.add('hidden');
      overlay.classList.remove('closing');
      document.body.classList.remove('settings-open');
      if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
    }, reduce ? 0 : 170);
  }

  function syncPresetGrid() {
    var grid = document.getElementById('presetGrid');
    if (!grid) return;
    var applied = appliedPreset().id;
    grid.querySelectorAll('.thm-card').forEach(function (card) {
      var on = card.dataset.preset === applied;
      card.classList.toggle('on', on);
      var b = card.querySelector('.thm-apply');
      if (b) { b.textContent = on ? 'Applied' : 'Apply'; b.disabled = on; }
    });
    syncChromeValues();
  }
  function syncFontGrid() {
    var grid = document.getElementById('fontGrid');
    if (!grid) return;
    grid.querySelectorAll('.thm-card').forEach(function (card) {
      var on = card.dataset.font === currentFont;
      card.classList.toggle('on', on);
      var b = card.querySelector('.thm-apply');
      if (b) { b.textContent = on ? 'Applied' : 'Apply'; b.disabled = on; }
    });
    syncChromeValues();
  }

  function buildPresetGrid() {
    var grid = document.getElementById('presetGrid');
    if (!grid || grid.children.length) return;
    THEME_PRESETS.forEach(function (preset) {
      var card = document.createElement('div');
      card.className = 'thm-card';
      card.dataset.preset = preset.id;
      var darkBg = preset.dark ? preset.dark['--bg'] : '#0c0a0e';
      var darkCard = preset.dark ? preset.dark['--card'] : '#1c1820';
      var lightBg = preset.light ? preset.light['--bg'] : '#f6f4f8';
      var accent = preset.accent || '#8191dc';
      card.innerHTML =
        '<div class="thm-preview" style="background:linear-gradient(135deg,' + darkBg + ' 0%,' + darkCard + ' 100%)">' +
          '<span class="thm-preview-bar"></span>' +
          '<span class="thm-preview-line wide"></span><span class="thm-preview-line"></span>' +
          '<span class="thm-preview-pill" style="background:' + accent + '"></span>' +
          '<span class="thm-preview-light" style="background:' + lightBg + '"><span style="background:' + accent + '"></span></span>' +
        '</div>' +
        '<div class="thm-meta"><b></b><em></em></div>' +
        '<div class="thm-foot"><span class="thm-swatches">' +
          preset.swatches.map(function (c) { return '<span class="thm-swatch" style="background:' + c + '"></span>'; }).join('') +
          '</span><button class="btn small thm-apply" type="button">Apply</button></div>';
      card.querySelector('b').textContent = preset.name;
      card.querySelector('em').textContent = preset.desc;
      card.querySelector('.thm-apply').addEventListener('click', function () { applyPreset(preset.id); });
      grid.appendChild(card);
    });
    syncPresetGrid();
  }
  function buildFontGrid() {
    var grid = document.getElementById('fontGrid');
    if (!grid || grid.children.length) return;
    FONTS.forEach(function (f) {
      var card = document.createElement('div');
      card.className = 'thm-card font-card';
      card.dataset.font = f.id;
      card.innerHTML =
        '<div class="fnt-preview" style="font-family:' + f.family + ',sans-serif"><span class="fnt-aa">Aa</span>' +
        '<span class="fnt-sample">Live matches, channels and scores</span></div>' +
        '<div class="thm-meta"><b></b><em></em></div>' +
        '<div class="thm-foot"><span></span><button class="btn small thm-apply" type="button">Apply</button></div>';
      card.querySelector('b').textContent = f.name;
      card.querySelector('em').textContent = f.desc;
      card.querySelector('.thm-apply').addEventListener('click', function () { setFont(f.id); });
      grid.appendChild(card);
    });
    syncFontGrid();
  }

  /* Custom dropdown (AniFam dropdown()): replaces the native select
     in settings; the hidden select keeps its id/value/change wiring. */
  var dropdownSyncers = [];
  function syncAllDropdowns() { dropdownSyncers.forEach(function (fn) { fn(); }); }
  function enhanceDropdown(select) {
    if (!select || select.dataset.stgDd) return;
    select.dataset.stgDd = '1';
    var wrap = document.createElement('span');
    wrap.className = 'pf-dd';
    wrap.dataset.open = 'false';
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    select.classList.add('stg-native-hidden');
    select.setAttribute('tabindex', '-1');
    select.setAttribute('aria-hidden', 'true');
    var btn = document.createElement('button');
    btn.className = 'pf-dd-btn stg-dd-btn';
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', select.getAttribute('aria-label') || 'Choose');
    btn.innerHTML = '<span class="pf-dd-text"></span><span class="pf-dd-chev" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9.5 6 6 6-6"/></svg></span>';
    var menu = document.createElement('div');
    menu.className = 'pf-dd-menu stg-dd-menu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = true;
    var items = [];
    Array.prototype.forEach.call(select.options, function (opt) {
      var item = document.createElement('button');
      item.className = 'pf-dd-item';
      item.type = 'button';
      item.setAttribute('role', 'option');
      item.dataset.value = opt.value;
      item.innerHTML = '<span></span><span class="pf-dd-ok" aria-hidden="true">' +
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.6 4.6L19 6.5"/></svg></span>';
      item.querySelector('span').textContent = opt.textContent;
      item.addEventListener('click', function () {
        close();
        if (select.value !== opt.value) {
          select.value = opt.value;
          mark();
          select.dispatchEvent(new Event('input', { bubbles: true }));
          select.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      menu.appendChild(item);
      items.push(item);
    });
    wrap.appendChild(btn);
    wrap.appendChild(menu);
    function mark() {
      var opt = select.options[select.selectedIndex] || select.options[0];
      btn.querySelector('.pf-dd-text').textContent = opt ? opt.textContent : '';
      items.forEach(function (item) {
        var on = item.dataset.value === select.value;
        item.classList.toggle('on', on);
        item.setAttribute('aria-selected', String(on));
      });
      btn.setAttribute('aria-expanded', String(!menu.hidden));
      wrap.dataset.open = String(!menu.hidden);
    }
    function close() { menu.hidden = true; mark(); }
    btn.addEventListener('click', function () { mark(); menu.hidden = !menu.hidden; mark(); });
    document.addEventListener('pointerdown', function (e) {
      if (!menu.hidden && !wrap.contains(e.target)) close();
    }, true);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); close(); btn.focus(); }
    }, true);
    select.addEventListener('change', mark);
    dropdownSyncers.push(mark);
    mark();
  }

  function isTextField(el) {
    if (!el) return false;
    if (el.isContentEditable) return true;
    var tag = (el.tagName || '').toLowerCase();
    if (tag === 'textarea') return true;
    if (tag === 'input') return !/^(button|checkbox|radio|range|file|submit|color)$/.test(el.type || 'text');
    return false;
  }
  function shellToast(msg) {
    if (window.VertexAniFam) { window.VertexAniFam.toast(msg); return; }
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(shellToast._t);
    shellToast._t = setTimeout(function () { t.classList.add('hidden'); }, 3400);
  }

  document.addEventListener('DOMContentLoaded', function () {
    buildPresetGrid();
    buildFontGrid();
    buildAccentPicker();
    paintThemeBtn();
    syncThemeSeg();
    syncChromeValues();

    /* Section-head category tab shown while searching (AniFam). */
    document.querySelectorAll('.stg-page').forEach(function (page) {
      page.querySelectorAll('.stg-section').forEach(function (section) {
        var head = section.querySelector('.stg-section-head');
        if (head && !head.querySelector('.stg-section-tab')) {
          var tab = document.createElement('span');
          tab.className = 'stg-section-tab';
          tab.textContent = CAT_LABEL[page.dataset.page] || '';
          tab.hidden = true;
          head.appendChild(tab);
        }
      });
    });
    document.querySelectorAll('#view-settings select.set-select').forEach(enhanceDropdown);

    /* Settings opens as a sheet over the current page (AniFam), not
       as a tab page. Capture phase so app.js tab wiring never sees
       the click; the page behind stays exactly as it was. */
    var settingsBtn = gearBtn();
    if (settingsBtn) {
      settingsBtn.setAttribute('aria-haspopup', 'dialog');
      settingsBtn.setAttribute('aria-expanded', 'false');
      settingsBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (settingsOpen && !settingsClosing) closeSettings(); else openSettings();
      }, true);
    }
    var closeBtn = document.getElementById('settingsClose');
    if (closeBtn) closeBtn.addEventListener('click', closeSettings);
    var bd = document.getElementById('settingsBackdrop');
    if (bd) bd.addEventListener('click', closeSettings);
    var backBtn = document.getElementById('settingsBack');
    if (backBtn) backBtn.addEventListener('click', function () { narrowPage = false; paintChrome(); });
    document.querySelectorAll('.stg-nav-row').forEach(function (row) {
      row.addEventListener('click', function () { goCat(row.dataset.cat); });
    });
    document.querySelectorAll('.stg-link-row[data-jump]').forEach(function (row) {
      row.addEventListener('click', function () { goCat(row.dataset.jump); });
    });
    if (narrowMq.addEventListener) narrowMq.addEventListener('change', paintChrome);

    /* Settings search: cross-category, every word, colour=color. */
    var searchInput = document.getElementById('settingsSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        settingsQuery = searchInput.value;
        paintSearchBox();
        paintSettings();
      });
      searchInput.addEventListener('focus', paintSearchBox);
      searchInput.addEventListener('blur', paintSearchBox);
      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && searchInput.value) {
          e.stopPropagation();
          settingsQuery = '';
          searchInput.value = '';
          paintSearchBox();
          paintSettings();
        }
      });
    }
    var searchClear = document.getElementById('settingsSearchClear');
    if (searchClear) searchClear.addEventListener('click', function () {
      settingsQuery = '';
      if (searchInput) { searchInput.value = ''; searchInput.focus(); }
      paintSearchBox();
      paintSettings();
    });
    document.addEventListener('keydown', function (e) {
      if (!settingsOpen || e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!searchInput || !searchInput.offsetParent) return;
      if (isTextField(e.target)) return;
      e.preventDefault();
      searchInput.focus();
    });

    /* Scroll relief (AniFam .stg-scrolling): blur off while panes move. */
    var sheet = document.getElementById('view-settings');
    var scrollTimer = 0;
    var onStgScroll = function (e) {
      var pane = e.currentTarget;
      if (pane && pane.scrollLeft) pane.scrollLeft = 0;
      if (sheet) sheet.classList.add('stg-scrolling');
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(function () {
        if (sheet) sheet.classList.remove('stg-scrolling');
      }, 140);
    };
    ['settingsBody', 'settingsNavScroll'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('scroll', onStgScroll, { passive: true });
    });

    /* Whole toggle row is the target; the switch itself toggles once. */
    document.querySelectorAll('.stg-row-toggle').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.closest('.stg-sw')) return;
        var input = row.querySelector('.stg-sw input[type="checkbox"]');
        if (!input) return;
        input.checked = !input.checked;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });

    /* Brand click-home with AniFam's >5px drag guard. */
    var brand = document.getElementById('sideBrand');
    var brandDown = null;
    function brandHome() {
      closeSettings();
      var home = document.querySelector('.side-item[data-tab="home"]');
      if (home) home.click();
    }
    if (brand) {
      brand.addEventListener('mousedown', function (e) { brandDown = [e.clientX, e.clientY]; });
      brand.addEventListener('click', function (e) {
        if (brandDown && Math.hypot(e.clientX - brandDown[0], e.clientY - brandDown[1]) > 5) return;
        brandHome();
      });
      brand.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); brandHome(); }
      });
    }

    var collapseBtn = document.getElementById('btnCollapse');
    function syncCollapse() {
      var collapsed = document.body.classList.contains('sidebar-collapsed');
      if (collapseBtn) {
        collapseBtn.setAttribute('aria-expanded', String(!collapsed));
        collapseBtn.title = collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)';
        var lbl = collapseBtn.querySelector('.nav-lbl');
        if (lbl) lbl.textContent = collapsed ? 'Expand' : 'Collapse';
      }
      var cs = document.getElementById('collapseSidebar');
      if (cs) cs.checked = collapsed;
      /* Detached player mode: the native deep drag region steps
         aside while the player owns the top bar, and app.js does
         the same double-click maximise toggle in JS. Double-click
         never means fullscreen (2026-12-27). */
      var topbar = document.getElementById('topbar');
      if (topbar) {
        if (document.body.classList.contains('player-mode')) topbar.removeAttribute('data-tauri-drag-region');
        else topbar.setAttribute('data-tauri-drag-region', 'deep');
      }
    }
    if (collapseBtn) collapseBtn.addEventListener('click', function () {
      var t = document.getElementById('btnSidebarToggle');
      if (t) t.click();
      syncCollapse();
    });
    syncCollapse();
    new MutationObserver(syncCollapse)
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });

    var collapseToggle = document.getElementById('collapseSidebar');
    if (collapseToggle) collapseToggle.addEventListener('change', function () {
      var collapsed = document.body.classList.contains('sidebar-collapsed');
      if (collapseToggle.checked !== collapsed && collapseBtn) collapseBtn.click();
    });
    var reduceToggle = document.getElementById('reduceMotion');
    if (reduceToggle) {
      reduceToggle.checked = document.body.classList.contains('reduce-motion');
      reduceToggle.addEventListener('change', function () {
        document.body.classList.toggle('reduce-motion', reduceToggle.checked);
        lsSet('vertex.reduce-motion', reduceToggle.checked ? '1' : '0');
      });
    }
    var sourcePref = document.getElementById('sourcePref');
    if (sourcePref) sourcePref.addEventListener('change', function () {
      var item = document.querySelector('.source-menu-item[data-source="' + sourcePref.value + '"]');
      if (item && !item.classList.contains('active')) item.click();
    });

    [['themeAutoBtn', 'auto'], ['themeDarkBtn', 'dark'], ['themeLightBtn', 'light']]
      .forEach(function (pair) {
        var b = document.getElementById(pair[0]);
        if (b) b.addEventListener('click', function () { setThemePref(pair[1]); });
      });

    /* Reset all settings, AniFam modal style. Data (favourites,
       playlists, loaded lists, source, proxy backend) stays. */
    var resetModal = document.getElementById('resetModal');
    function openReset() {
      if (!resetModal) return;
      resetModal.hidden = false;
      var c = document.getElementById('resetCancel');
      if (c) c.focus();
    }
    function closeReset() {
      if (resetModal) resetModal.hidden = true;
      var b = document.getElementById('resetSettingsBtn');
      if (b) b.focus();
    }
    var resetBtn = document.getElementById('resetSettingsBtn');
    if (resetBtn) resetBtn.addEventListener('click', openReset);
    var resetCancel = document.getElementById('resetCancel');
    if (resetCancel) resetCancel.addEventListener('click', closeReset);
    if (resetModal) resetModal.addEventListener('click', function (e) {
      if (e.target === resetModal) closeReset();
    });
    var resetConfirm = document.getElementById('resetConfirm');
    if (resetConfirm) resetConfirm.addEventListener('click', function () {
      ['vertex.theme', PRESET_KEY, FONT_KEY, ACCENT_MODE_KEY, ACCENT_CUSTOM_KEY,
       'vertex.reduce-motion', 'vertex.sidebarCollapsed', 'vertex.quality',
       'vertex.forceLow', 'vertex.bufferPref', 'vertex.favTeamNotify']
        .forEach(function (k) { lsSet(k, null); });
      document.body.classList.remove('reduce-motion');
      if (document.body.classList.contains('sidebar-collapsed') && collapseBtn) collapseBtn.click();
      currentFont = 'dm-sans';
      paintFont();
      setThemePref('auto');
      paintPreset();
      syncPresetGrid(); syncFontGrid(); syncSettingsControls();
      [['qualityPref', 'auto'], ['bufferPref', 'balanced']].forEach(function (pair) {
        var el = document.getElementById(pair[0]);
        if (el && el.value !== pair[1]) {
          el.value = pair[1];
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      [['forceLow', false], ['favTeamNotify', true]].forEach(function (pair) {
        var el = document.getElementById(pair[0]);
        if (el && el.checked !== pair[1]) {
          el.checked = pair[1];
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      syncAllDropdowns();
      if (resetModal) resetModal.hidden = true;
      shellToast('Settings reset');
    });

    /* AniFam shortcuts. Player keys stay player.js's; these are
       app-level only and yield while typing or in fullscreen. */
    var TAB_KEYS = { '1': 'home', '2': 'channels', '3': 'highlights', '4': 'iptv', '5': 'scores', '6': 'favourites' };
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && settingsOpen) {
        if (resetModal && !resetModal.hidden) {
          e.preventDefault(); e.stopPropagation(); closeReset(); return;
        }
        if (document.querySelector('.pf-dd[data-open="true"]')) return; /* dropdown takes Esc */
        var si = document.getElementById('settingsSearchInput');
        if (si && document.activeElement === si && si.value) return; /* search text takes Esc */
        e.preventDefault();
        e.stopPropagation();
        closeSettings();
        return;
      }
      if (e.key === 'Tab' && settingsOpen && sheet && sheet.contains(document.activeElement)) {
        var focusable = Array.prototype.filter.call(
          sheet.querySelectorAll('button:not([disabled]), input:not([disabled]):not([type="hidden"]):not([type="file"]), [href], select:not([disabled]), textarea:not([disabled])'),
          function (n) { return n.getClientRects().length > 0; });
        if (focusable.length) {
          var first = focusable[0], last = focusable[focusable.length - 1];
          if (e.shiftKey && (document.activeElement === first || document.activeElement === sheet)) {
            e.preventDefault(); last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault(); first.focus();
          }
        }
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      var k = (e.key || '').toLowerCase();
      if (k === ',') {
        e.preventDefault();
        if (settingsOpen && !settingsClosing) closeSettings(); else openSettings();
      } else if (k === 'b') {
        if (document.fullscreenElement) return;
        e.preventDefault();
        var t = document.getElementById('btnSidebarToggle');
        if (t) t.click();
      } else if (k === 'd') {
        e.preventDefault();
        toggleTheme();
      } else if (k === 'k') {
        e.preventDefault();
        var form = document.getElementById('searchform');
        var inp = document.getElementById('globalSearchInput');
        if (form) form.classList.add('open');
        var tog = document.getElementById('searchToggle');
        if (tog) tog.setAttribute('aria-expanded', 'true');
        if (inp) { inp.focus(); inp.select(); }
      } else if (k === 'r') {
        if (settingsOpen) return;
        e.preventDefault();
        var rb = document.getElementById('btnRefresh');
        if (rb) rb.click();
      } else if (TAB_KEYS[k]) {
        if (document.fullscreenElement || isTextField(document.activeElement)) return;
        e.preventDefault();
        closeSettings();
        var tabBtn = document.querySelector('.side-item[data-tab="' + TAB_KEYS[k] + '"]');
        if (tabBtn) tabBtn.click();
      }
    }, true);

    /* Whole-app drag-lock (AniFam app.js): no rubber drag, no
       horizontal scroll drift, no native drag/selection outside
       text fields. Intentional horizontal shelves keep theirs. */
    ['contextmenu', 'dragstart', 'selectstart', 'dragover', 'drop'].forEach(function (type) {
      document.addEventListener(type, function (e) {
        if (!isTextField(e.target)) e.preventDefault();
      });
    });
    /* Trending row + Scores tab/filter shelves are intentional
       horizontal scrollers too (Android v1.1.14 mirror) — missing
       here, the drag-lock reset their scrollLeft to 0 on every
       scroll, so they could never move. */
    var H_SHELVES = '.chips, .score-date-strip, .score-chips, .filter-row, '
      + '.score-trending-row, .score-tabbar, .score-search-filters, '
      + '.score-suggest-chips, .row-items, .shelf, .score-table-wrap, '
      + '.wp-chips, .score-comp-filter, .score-team-comp-filter';
    document.addEventListener('scroll', function (e) {
      var el = e.target;
      if (!el || el === document || isTextField(el)) return;
      if (!el.scrollLeft) return;
      if (el.closest && el.closest(H_SHELVES)) return;
      /* Sweep: a whitelist will always miss the next shelf. Any
         element actually styled as a horizontal scroller keeps
         its scroll; only drift on non-scrollers is locked. */
      var ox = '';
      try { ox = getComputedStyle(el).overflowX; } catch (err) { /* detached */ }
      if (ox === 'auto' || ox === 'scroll') return;
      el.scrollLeft = 0;
    }, true);
  });

  window.VertexShell = {
    openSettings: openSettings, closeSettings: closeSettings,
    applyPreset: applyPreset, setFont: setFont, presets: THEME_PRESETS, fonts: FONTS,
    getThemePref: function () { return themePref; },
    resolvedTheme: resolvedTheme, setThemePref: setThemePref, toggleTheme: toggleTheme,
    getAccentMode: accentMode, pickAccent: pickAccent,
    goSettingsCat: goCat, isSettingsOpen: function () { return settingsOpen && !settingsClosing; }
  };
})();
