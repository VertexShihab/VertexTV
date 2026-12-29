/* VertexTV — AniFam final port slice (3B).
   REFERENCE AniFam v2.3.53 (accent.js, dom.js, modal.js,
   gamepad.js, diagnostics.js, icons.js,
   virtual-list.js) -> TARGET VertexTV. Loaded in <head> after
   shell.js so diagnostics + accent paint before first frame; DOM
   wiring runs on DOMContentLoaded. Everything hangs off
   window.VertexAniFam; app.js/shell.js/multiview.js call it when
   present and keep their old path when it is absent (vm tests). */
(function () {
  'use strict';

  /* ---------------- 7. icon system (icons.js, verbatim bodies) -------- */
  var STROKE = 1.75;
  var ICON_SIZES = { chrome: 12, check: 14, meta: 16, nav: 18, player: 20, skip: 22, empty: 24, emptyLarge: 28, playBig: 34 };
  function solid(d) { return '<path d="' + d + '" fill="currentColor" stroke="none" />'; }
  var BODIES = {
    home: '<path d="M4 11.5 12 4l8 7.5" /><path d="M6 10.5V20h12v-9.5" /><path d="M10 20v-5.5h4V20" />',
    compass: '<circle cx="12" cy="12" r="8.4" />' + solid('m15.5 8.5-2 5-5 2 2-5z'),
    user: '<circle cx="12" cy="8" r="3.4" /><path d="M5 20a7 7 0 0 1 14 0" />',
    sun: '<circle cx="12" cy="12" r="4" /><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19" />',
    moon: '<path d="M20 13.5A8 8 0 1 1 10.5 4 6.5 6.5 0 0 0 20 13.5z" />',
    menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16" />',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 3.5V8h-4.5" />',
    play: solid('M7 4.6v14.8L19.5 12z'),
    playOutline: '<path d="M7.8 5.2v13.6L18.2 12z" />',
    pause: solid('M8 5h2.8v14H8zM13.2 5H16v14h-2.8z'),
    prev: solid('M18.5 5.4v13.2L9.2 12z') + solid('M5 5.4h2.4v13.2H5z'),
    next: solid('M5.5 5.4v13.2L14.8 12z') + solid('M16.6 5.4H19v13.2h-2.4z'),
    fullscreen: '<path d="M8.5 3.5H3.5v5M15.5 3.5h5v5M15.5 20.5h5v-5M8.5 20.5h-5v-5" />',
    close: '<path d="m6 6 12 12M18 6 6 18" />',
    check: '<path d="m5 12.5 4.6 4.6L19 6.5" />',
    download: '<path d="M12 3.5v11.5M7.2 10.6 12 15.4l4.8-4.8M4 20h16" />',
    edit: '<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17z" /><path d="m14.4 6.6 3 3" />',
    bolt: '<path d="M13 3 5.5 13.5H11l-.5 7.5L18.5 10H13z" />',
    bookmark: '<path d="M6.2 3.8h11.6v17l-5.8-3.9-5.8 3.9z" />',
    search: '<circle cx="11" cy="11" r="6.2" /><path d="m16 16 4.5 4.5" />',
    listView: '<circle cx="5" cy="6.5" r="1.2" fill="currentColor" stroke="none" /><circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" /><circle cx="5" cy="17.5" r="1.2" fill="currentColor" stroke="none" /><path d="M10 6.5h10M10 12h10M10 17.5h10" />',
    gridView: '<rect x="3.6" y="3.6" width="6.8" height="6.8" rx="1.6" /><rect x="13.6" y="3.6" width="6.8" height="6.8" rx="1.6" /><rect x="3.6" y="13.6" width="6.8" height="6.8" rx="1.6" /><rect x="13.6" y="13.6" width="6.8" height="6.8" rx="1.6" />',
    more: '<circle cx="12" cy="5.4" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="18.6" r="1.5" fill="currentColor" stroke="none" />',
    star: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 17l-5.2 2.8 1-5.9-4.3-4.1 5.9-.9z" />',
    starSolid: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 17l-5.2 2.8 1-5.9-4.3-4.1 5.9-.9z" fill="currentColor" />',
    chevronUp: '<path d="m6 14.5 6-6 6 6" />',
    chevronDown: '<path d="m6 9.5 6 6 6-6" />',
    chevronLeft: '<path d="m14.5 5.5-7 6.5 7 6.5" />',
    chevronRight: '<path d="m9.5 5.5 7 6.5-7 6.5" />',
    trash: '<path d="M4 6.8h16M9.4 6.8V4.6h5.2v2.2" /><path d="M6.4 6.8l.9 12.3a1.8 1.8 0 0 0 1.8 1.7h5.8a1.8 1.8 0 0 0 1.8-1.7l.9-12.3" />',
    clock: '<circle cx="12" cy="12" r="8.2" /><path d="M12 7.4V12l3.1 1.9" />',
    gear: '<circle cx="12" cy="12" r="3" /><path d="M19.5 14.6a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.55v.17a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.11-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.64 9.4a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1.03-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.55 1.03H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1.03z" />',
    film: '<rect x="2.8" y="4.4" width="18.4" height="15.2" rx="2.4" /><path d="M7.4 4.4v15.2M16.6 4.4v15.2M2.8 9.4h4.6M16.6 9.4h4.6M2.8 14.6h4.6M16.6 14.6h4.6" />',
    sort: '<path d="M7 4.4v13.2" /><path d="m3.6 14.2 3.4 3.4 3.4-3.4" /><path d="M17 19.6V6.4" /><path d="m13.6 9.8 3.4-3.4 3.4 3.4" />',
    chart: '<rect x="4" y="12.4" width="4" height="7.6" rx="1.1" /><rect x="10" y="6" width="4" height="14" rx="1.1" /><rect x="16" y="9.2" width="4" height="10.8" rx="1.1" />',
    droplet: '<path d="M12 3.6c2.7 3.5 5.8 7 5.8 10.2a5.8 5.8 0 1 1-11.6 0C6.2 10.6 9.3 7.1 12 3.6Z" />',
    gamepad: '<path d="M7.2 8h9.6a5 5 0 0 1 5 5v.9a3.4 3.4 0 0 1-6 2.2L14.4 15H9.6l-1.4 1.1a3.4 3.4 0 0 1-6-2.2V13a5 5 0 0 1 5-5Z" /><path d="M7.6 10.9v3.2M6 12.5h3.2" /><circle cx="15.8" cy="11.2" r="0.7" fill="currentColor" stroke="none" /><circle cx="18.2" cy="13.6" r="0.7" fill="currentColor" stroke="none" />',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6" />',
    info: '<circle cx="12" cy="12" r="9" /><path d="M12 16v-4M12 8h.01" />',
    /* VertexTV additions on the same 24 grid / 1.75 stroke. */
    tv: '<rect x="2" y="7" width="20" height="13" rx="2" /><path d="M8 2l4 5 4-5" />',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6" /><path d="M10 20a2.2 2.2 0 0 0 4 0" />',
    swap: '<path d="M4 7h13" /><path d="m13.5 3.5 3.5 3.5-3.5 3.5" /><path d="M20 17H7" /><path d="m10.5 13.5-3.5 3.5 3.5 3.5" />',
    sidebar: '<rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9.5 4v16" />',
    plus: '<path d="M12 5v14M5 12h14" />',
    alert: '<path d="M12 3.5 22 20H2z" /><path d="M12 9.5v5" /><path d="M12 17.5h.01" />'
  };
  function icon(name, size) {
    var s = size || 16;
    return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" ' +
      'stroke-width="' + STROKE + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (BODIES[name] || '') + '</svg>';
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function theme() { return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'; }
  function reducedMotion() {
    return document.body.classList.contains('reduce-motion') ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ---------------- 1. colour derivation (accent.js) ------------------ */
  function hslToRgb(h, s, l) {
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = l - c / 2, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function parseColour(colour) {
    if (!colour) return null;
    var hex = String(colour).match(/#(..)(..)(..)/);
    if (hex) return [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)];
    var hsl = String(colour).match(/hsl\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)/i);
    if (hsl) return hslToRgb(+hsl[1], +hsl[2] / 100, +hsl[3] / 100);
    return null;
  }
  function rgbToHex(r, g, b) {
    function p(v) { return Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'); }
    return '#' + p(r) + p(g) + p(b);
  }
  /* ytm-rs analyse, mirrored from accent.js analysePixels. */
  function analysePixels(data) {
    function smoothstep(a, b, x) {
      var t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    }
    function lift(c, cap) {
      var max = Math.max(c[0], c[1], c[2], 1);
      var k = Math.min(cap, Math.max(1, 220 / max));
      return c.map(function (v) { return Math.min(255, Math.trunc(v * k)); });
    }
    var sum = [0, 0, 0], bins = [], n = 0, chroma = 0, bucketN = 0, brightness = 0, i;
    for (i = 0; i < 12; i++) bins.push([0, 0, 0, 0, 0]);
    for (i = 0; i < data.length; i += 4) {
      var rgb = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      sum[0] += rgb[0]; sum[1] += rgb[1]; sum[2] += rgb[2]; n += 1;
      brightness += 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
      var max = Math.max(rgb[0], rgb[1], rgb[2]), min = Math.min(rgb[0], rgb[1], rgb[2]);
      chroma += max - min;
      if (max <= 0.45) continue;
      var sat = (max - min) / max;
      var score = sat * sat * (1 - Math.abs(max - 0.75)) * smoothstep(0.45, 0.6, max);
      if (score <= 0.05) continue;
      var d = max - min, h;
      if (max === rgb[0]) h = (((rgb[1] - rgb[2]) / d) % 6 + 6) % 6;
      else if (max === rgb[1]) h = (rgb[2] - rgb[0]) / d + 2;
      else h = (rgb[0] - rgb[1]) / d + 4;
      var bin = bins[Math.min(11, Math.trunc(h / 6 * 12))];
      bin[0] += rgb[0] * score; bin[1] += rgb[1] * score; bin[2] += rgb[2] * score;
      bin[3] += score; bin[4] += 1; bucketN += 1;
    }
    if (!n) return null;
    var mean = sum.map(function (v) { return v / n; });
    var raw = Math.min(1, Math.max(0, chroma / n + bucketN / n * 0.35));
    var colourAmt = smoothstep(0.05, 0.26, raw);
    var luma = 0.299 * mean[0] + 0.587 * mean[1] + 0.114 * mean[2];
    var neutral = luma > 0.6 ? 140 : 210;
    function group(idx) {
      var g = [0, 0, 0, 0, 0];
      [11, 0, 1].forEach(function (dd) {
        var bin = bins[(idx + dd) % 12];
        for (var c = 0; c < 5; c++) g[c] += bin[c];
      });
      return g;
    }
    var vivid = null;
    for (i = 0; i < 12; i++) {
      var g = group(i);
      if (bins[i][3] * 4 < g[3] || g[4] / n < 0.015) continue;
      if (!vivid || g[3] > vivid[3]) vivid = g;
    }
    var accent;
    if (vivid) {
      accent = lift([vivid[0] / vivid[3] * 255, vivid[1] / vivid[3] * 255, vivid[2] / vivid[3] * 255], 3.5);
    } else if (colourAmt <= 0) {
      accent = [neutral, neutral, neutral];
    } else {
      accent = lift(mean.map(function (v) { return v * 255; }), 3.0);
      var keep = Math.min(1, colourAmt * 2);
      if (keep < 1) accent = accent.map(function (v) { return Math.trunc(neutral + (v - neutral) * keep); });
    }
    var al = 0.299 * accent[0] + 0.587 * accent[1] + 0.114 * accent[2];
    var t = Math.min(1, Math.max(0, (90 - al) / (255 - al)));
    accent = accent.map(function (v) { return Math.trunc(v + (255 - v) * t); });
    var hex = rgbToHex(accent[0], accent[1], accent[2]);
    return { accent: hex, dominant: hex, brightness: brightness / Math.max(1, n), colour: colourAmt };
  }
  function dominantFromImage(img) {
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      var w = img.naturalWidth || img.width, hgt = img.naturalHeight || img.height;
      var side = Math.min(w, hgt);
      if (!side) return null;
      ctx.drawImage(img, (w - side) / 2, (hgt - side) / 2, side, side, 0, 0, 64, 64);
      return analysePixels(ctx.getImageData(0, 0, 64, 64).data);
    } catch (e) { return null; } /* CORS-tainted: league tint fallback */
  }
  function pageDimFor(brightness) {
    var dim = 0.5;
    if (!isFinite(brightness)) return dim;
    var shown = brightness * dim * (1 - 0.335);
    if (shown <= 0.2) return dim;
    var room = 0.3 - 0.2;
    var eased = 0.2 + room * (1 - Math.exp(-(shown - 0.2) / room));
    return dim * (eased / shown);
  }
  function luminance(rgb) {
    function f(v) { var s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); }
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function contrast(a, b) {
    var la = luminance(a), lb = luminance(b);
    var hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }
  function mixRgb(rgb, target, t) {
    return rgb.map(function (v, i) { return v + (target[i] - v) * t; });
  }
  function rgba(rgb, a) {
    return 'rgba(' + Math.round(rgb[0]) + ', ' + Math.round(rgb[1]) + ', ' + Math.round(rgb[2]) + ', ' + a + ')';
  }
  var DEFAULT_TINT = '#0c0a0e';
  function usableAccentSource(colour, th) {
    if (!colour || String(colour).toLowerCase() === DEFAULT_TINT) return null;
    var rgb = parseColour(colour);
    if (!rgb) return null;
    if (th === 'light') {
      var max = Math.max(rgb[0], rgb[1], rgb[2]);
      var min = Math.min(rgb[0], rgb[1], rgb[2]);
      if (max < 56 || min > 232 || max - min < 24) return null;
    }
    return rgb;
  }
  function deriveAccentVars(rgb, th) {
    if (th === 'light') {
      var accent = rgb, i;
      for (i = 0; i < 40 && contrast(accent, [255, 255, 255]) < 4.5; i++) {
        accent = mixRgb(accent, [0, 0, 0], 0.07);
      }
      var soft = mixRgb(accent, [0, 0, 0], 0.12);
      return {
        '--accent': rgbToHex(accent[0], accent[1], accent[2]),
        '--accent-soft': rgbToHex(soft[0], soft[1], soft[2]),
        '--accent-dim': rgba(accent, 0.1),
        '--accent-edge': rgba(accent, 0.45)
      };
    }
    var hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
    return {
      '--accent': hex, '--accent-soft': hex,
      '--accent-dim': rgba(rgb, 0.18), '--accent-edge': rgba(rgb, 0.35)
    };
  }
  var ACCENT_VARS = ['--accent', '--accent-soft', '--accent-dim', '--accent-edge'];
  var currentTint = null, currentMeta = null, bgCurrent = '', bgFront = 0, themeSeq = 0;
  var paletteCache = new Map();

  function accentMode() {
    var m = lsGet('vertex.accent-mode');
    return ['art', 'red', 'custom'].indexOf(m) >= 0 ? m : 'art'; /* AniFam default: poster/art */
  }
  function customAccent() {
    var c = lsGet('vertex.accent-custom');
    return /^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : '#ff3048';
  }
  function presetApplied() {
    var p = lsGet('vertex.theme-preset');
    return !!(p && p !== 'poster');
  }
  /* Paint accent vars. Preset accent (shell.js) wins; otherwise the
     picker mode: art follows currentTint, red = stylesheet defaults,
     custom = picked colour. Light darkens to 4.5:1 (accent.js). */
  function paintAccent(presetColour) {
    var root = document.documentElement;
    var th = theme(), source = null, modeName = null;
    if (presetColour) {
      source = parseColour(presetColour); modeName = 'custom';
    } else if (presetApplied()) {
      return; /* shell painted the preset accent; derive below via call */
    } else {
      var mode = accentMode();
      if (mode === 'custom') { source = usableAccentSource(customAccent(), th) || parseColour(customAccent()); modeName = 'custom'; }
      else if (mode === 'art') { source = usableAccentSource(currentTint, th); modeName = 'art'; }
    }
    if (!source) {
      ACCENT_VARS.forEach(function (name) { root.style.removeProperty(name); });
      delete root.dataset.accentMode;
      return;
    }
    var vars = deriveAccentVars(source, th);
    Object.keys(vars).forEach(function (name) { root.style.setProperty(name, vars[name]); });
    root.dataset.accentMode = modeName;
  }
  function ensureBackdrop() {
    var bg = document.getElementById('bg-art');
    if (!bg) {
      bg = el('div'); bg.id = 'bg-art'; bg.setAttribute('aria-hidden', 'true');
      if (document.body) document.body.prepend(bg);
    }
    var layers = bg.querySelectorAll('.bg-layer');
    if (layers.length < 2) {
      var scrim = document.getElementById('bg-scrim');
      for (var i = layers.length; i < 2; i++) {
        var layer = el('div', 'bg-layer');
        if (scrim) bg.insertBefore(layer, scrim); else bg.appendChild(layer);
      }
    }
    if (!document.getElementById('bg-scrim')) {
      var s = el('div'); s.id = 'bg-scrim'; bg.appendChild(s);
    }
    return bg;
  }
  function setBackdropLayer(url, colourOnly) {
    var key = colourOnly ? 'colour:' + currentTint : url;
    if (!key || key === bgCurrent) return;
    bgCurrent = key;
    var bg = ensureBackdrop();
    var layers = bg.querySelectorAll('.bg-layer');
    if (layers.length < 2) return;
    var back = layers[1 - bgFront];
    back.classList.toggle('colour', !!colourOnly);
    back.style.backgroundImage = colourOnly ? '' :
      'url("' + String(url).replace(/"/g, '%22') + '")';
    back.classList.add('on');
    layers[bgFront].classList.remove('on');
    bgFront = 1 - bgFront;
  }
  function clearBackdrop() {
    bgCurrent = '';
    var bg = document.getElementById('bg-art');
    if (bg) bg.querySelectorAll('.bg-layer').forEach(function (l) { l.classList.remove('on'); });
  }
  function setTint(colour, meta) {
    var root = document.documentElement;
    currentTint = colour || null;
    currentMeta = meta || null;
    if (!colour) {
      root.style.removeProperty('--tint');
      root.style.removeProperty('--tint-rgb');
      root.style.removeProperty('--bg-dim');
      root.removeAttribute('data-tinted');
      paintAccent();
      return;
    }
    root.style.setProperty('--bg-dim', String(pageDimFor(meta && meta.brightness)));
    root.style.setProperty('--tint', colour);
    var rgb = parseColour(colour);
    if (rgb) root.style.setProperty('--tint-rgb', rgb.join(' '));
    root.setAttribute('data-tinted', '1');
    paintAccent();
  }
  function clearTint() { setTint(null); }
  /* Context entry point: {url, colour, label}. Art URL blurs as the
     backdrop and is sampled for the tint (canvas; CORS falls back to
     the supplied league/channel colour). Colour-only contexts paint
     the tint wash layer. No context = idle plum gradient. */
  function setArtContext(ctx) {
    var seq = ++themeSeq;
    if (!ctx || (!ctx.url && !ctx.colour)) {
      clearBackdrop(); clearTint();
      return Promise.resolve(null);
    }
    if (ctx.colour) setTint(ctx.colour, null);
    if (!ctx.url) { setBackdropLayer('', true); return Promise.resolve(currentTint); }
    setBackdropLayer(ctx.url, false);
    if (paletteCache.has(ctx.url)) {
      var cached = paletteCache.get(ctx.url);
      if (cached) setTint(cached.accent, cached);
      return Promise.resolve(currentTint);
    }
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      var done = false;
      function finish(palette) {
        if (done) return; done = true;
        paletteCache.set(ctx.url, palette || null);
        if (seq === themeSeq && palette) setTint(palette.accent, palette);
        resolve(currentTint);
      }
      img.onload = function () { finish(dominantFromImage(img)); };
      img.onerror = function () { finish(null); };
      img.src = ctx.url;
      setTimeout(function () { finish(null); }, 4000);
    });
  }
  function clearArtContext() { themeSeq++; clearBackdrop(); clearTint(); }

  /* ---------------- 3. feedback components (dom.js/modal.js) ---------- */
  function toast(msg, ms) {
    var stack = document.getElementById('toast-stack');
    if (!stack) {
      stack = el('div'); stack.id = 'toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    var node = el('div', 'toast', String(msg == null ? '' : msg));
    stack.appendChild(node);
    /* Keep the legacy #toast mirror in sync (tests + older callers
       read its text); the stack node is the visible one. */
    var legacy = document.getElementById('toast');
    if (legacy) { legacy.textContent = node.textContent; legacy.classList.add('hidden'); }
    setTimeout(function () { node.remove(); }, ms || 3400);
    return node;
  }

  var modalOnClose = null, modalReturnFocus = null;
  function modalRoot() {
    var root = document.getElementById('modal-root');
    if (!root) {
      root = el('div'); root.id = 'modal-root'; root.hidden = true;
      document.body.appendChild(root);
    }
    return root;
  }
  function isModalOpen() {
    var root = document.getElementById('modal-root');
    return !!(root && !root.hidden && root.childElementCount);
  }
  function closeModal() {
    var root = modalRoot();
    root.hidden = true;
    root.replaceChildren();
    var done = modalOnClose; modalOnClose = null;
    if (modalReturnFocus && modalReturnFocus.focus) modalReturnFocus.focus();
    modalReturnFocus = null;
    if (done) done();
  }
  /* Generic modal: {title, sub, size:'small'|'wide', body:Node|Node[],
     actions:[{label, primary, danger, onClick}], onClose, initialFocus} */
  function openModal(opts) {
    opts = opts || {};
    var root = modalRoot();
    modalReturnFocus = document.activeElement;
    modalOnClose = opts.onClose || null;
    var card = el('div', 'modal' + (opts.size ? ' ' + opts.size : ''));
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    if (opts.title) {
      var h = el('h2', 'm-title', opts.title); h.id = 'modal-title';
      card.setAttribute('aria-labelledby', 'modal-title');
      card.appendChild(h);
    }
    if (opts.sub) card.appendChild(el('p', 'm-sub', opts.sub));
    (Array.isArray(opts.body) ? opts.body : [opts.body]).forEach(function (n) {
      if (n) card.appendChild(n);
    });
    if (opts.actions && opts.actions.length) {
      var row = el('div', 'm-row right');
      opts.actions.forEach(function (a) {
        var b = el('button', 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''), a.label);
        b.type = 'button';
        b.addEventListener('click', function () {
          if (a.onClick) a.onClick();
          if (!a.keepOpen) closeModal();
        });
        row.appendChild(b);
      });
      card.appendChild(row);
    }
    var backdrop = el('div', 'modal-backdrop');
    backdrop.appendChild(card);
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });
    root.replaceChildren(backdrop);
    root.hidden = false;
    var focusTarget = opts.initialFocus ||
      card.querySelector('input, textarea, select, .btn.primary, .btn');
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 40);
    return card;
  }
  function field(label, input, hint) {
    var wrap = el('label', 'field');
    wrap.appendChild(el('span', 'flabel', label));
    wrap.appendChild(input);
    if (hint) wrap.appendChild(el('span', 'fhint', hint));
    return wrap;
  }
  function formError() {
    var box = el('div', 'form-error'); box.hidden = true;
    box.setError = function (message) {
      box.textContent = message || '';
      box.hidden = !message;
    };
    return box;
  }

  /* Anchored menu (dom.js openAt): right-aligned, clamp 12,
     max-height viewport-24, drag-lock, outside click closes. */
  var openMenuEl = null;
  function closeMenus() {
    if (openMenuEl && openMenuEl.dataset && openMenuEl.dataset.vafMenu === '1') openMenuEl.remove();
    else if (openMenuEl) openMenuEl.classList.add('hidden');
    openMenuEl = null;
    document.removeEventListener('click', closeMenus);
  }
  function isMenuOpen() { return !!openMenuEl; }
  function openAt(menu, anchor, opts) {
    closeMenus();
    var width = (opts && opts.width) || 252;
    var r = anchor.getBoundingClientRect();
    menu.style.position = 'fixed';
    menu.style.width = width + 'px';
    menu.style.left = Math.max(12, Math.min(r.right - width, window.innerWidth - width - 12)) + 'px';
    menu.style.maxHeight = Math.max(160, window.innerHeight - 24) + 'px';
    menu.style.overflowY = 'auto';
    menu.style.overflowX = 'hidden';
    menu.style.overscrollBehavior = 'contain';
    document.body.appendChild(menu);
    menu.classList.remove('hidden');
    menu.style.top = Math.max(12, Math.min(r.bottom + 8, window.innerHeight - menu.offsetHeight - 16)) + 'px';
    openMenuEl = menu;
    setTimeout(function () { document.addEventListener('click', closeMenus); }, 0);
    return menu;
  }
  function menuItem(item) {
    var b = el('button', 'menu-item' + (item.danger ? ' danger' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    var ico = el('span', 'mi-ico');
    ico.innerHTML = item.icon || icon('chevronRight', 16);
    ico.setAttribute('aria-hidden', 'true');
    var body = el('span', 'mi-body');
    body.appendChild(el('span', 'mi-label', item.label));
    if (item.hint) body.appendChild(el('span', 'mi-hint', item.hint));
    b.appendChild(ico); b.appendChild(body);
    b.addEventListener('click', function () {
      closeMenus();
      if (item.onSelect) item.onSelect();
    });
    return b;
  }
  function openMenu(anchor, items, opts) {
    var menu = el('div', 'popover');
    menu.dataset.vafMenu = '1';
    menu.setAttribute('role', 'menu');
    items.forEach(function (item) { menu.appendChild(menuItem(item)); });
    return openAt(menu, anchor, opts);
  }

  function quietEmpty(opts) {
    opts = opts || {};
    var node = el('div', 'quiet-empty');
    var ico = el('div', 'qe-icon');
    ico.innerHTML = icon(opts.iconName || 'compass', 24);
    node.appendChild(ico);
    node.appendChild(el('h2', '', opts.title || 'Nothing here'));
    if (opts.sub) node.appendChild(el('p', '', opts.sub));
    if (opts.actionLabel) {
      var b = el('button', 'btn primary', opts.actionLabel);
      b.type = 'button';
      b.addEventListener('click', function () { if (opts.onAction) opts.onAction(); });
      node.appendChild(b);
    }
    return node;
  }
  function paintQuietEmpty(host, opts) {
    if (!host) return;
    host.replaceChildren(quietEmpty(opts));
    host.classList.remove('hidden');
  }
  function emptyNode(text) { return el('div', 'empty', text); }
  function loader(text) { return el('div', 'loader', text || 'Loading...'); }

  /* Backoff, capped at 2 min (2026-12-23: a 5 s loop against a
     challenging scores upstream only keeps the challenge
     alive). The step is remembered per host across repaints —
     a fresh error node used to reset it to step 0, so a feed
     that kept failing retried every 5 s forever. A manual
     Retry click resets the step: that one is the user's. */
  var RETRY_STEPS = [10, 30, 60, 120];
  var retryStepByHost = new WeakMap();
  function errorState(opts) {
    opts = opts || {};
    var node = el('div', 'state');
    node.setAttribute('role', 'alert');
    var ico = el('div', 'state-icon');
    ico.innerHTML = icon(opts.offline ? 'bolt' : 'alert', 24);
    node.appendChild(ico);
    node.appendChild(el('h2', '', opts.title || 'Something went wrong'));
    node.appendChild(el('p', 'muted',
      opts.message || "This page couldn't load. Check your connection and try again."));
    var retryLine = null, timer = null;
    var step = (opts.host && retryStepByHost.get(opts.host)) || 0;
    function stopCountdown() { if (timer) { clearInterval(timer); timer = null; } }
    if (opts.retry) {
      var btn = el('button', 'btn primary state-retry');
      btn.type = 'button';
      var bIco = el('span', 'state-retry-ico');
      bIco.innerHTML = icon('refresh', 16);
      var bLabel = el('span', '', 'Retry');
      btn.appendChild(bIco); btn.appendChild(bLabel);
      btn.addEventListener('click', function () {
        stopCountdown();
        step = 0;
        if (opts.host) retryStepByHost.set(opts.host, 0);
        btn.disabled = true;
        bLabel.textContent = 'Retrying…';
        opts.retry();
      });
      node.appendChild(btn);
      if (opts.offline) {
        retryLine = el('p', 'muted');
        retryLine.setAttribute('data-retry', '');
        node.appendChild(retryLine);
        /* Offline auto-retry countdown 10/30/60/120, then 120. */
        var arm = function () {
          var left = RETRY_STEPS[Math.min(step, RETRY_STEPS.length - 1)];
          step++;
          if (opts.host) retryStepByHost.set(opts.host, step);
          var paint = function () {
            retryLine.textContent = 'Retrying in ' + left + 's…';
          };
          paint();
          timer = setInterval(function () {
            if (!node.isConnected) { stopCountdown(); return; }
            left--;
            if (left <= 0) {
              stopCountdown();
              retryLine.textContent = 'Retrying…';
              btn.disabled = true;
              bLabel.textContent = 'Retrying…';
              opts.retry();
              /* If the retry fails again the caller repaints this
                 state; re-arm only while this node stays up. */
              setTimeout(function () {
                if (node.isConnected && !node.dataset.vafDone) {
                  btn.disabled = false; bLabel.textContent = 'Retry'; arm();
                }
              }, 4000);
            } else paint();
          }, 1000);
        };
        arm();
      }
    }
    node._stopCountdown = stopCountdown;
    return node;
  }
  function paintError(host, opts) {
    if (!host) return null;
    opts = opts || {};
    opts.host = host;
    var node = errorState(opts);
    host.replaceChildren(node);
    host.classList.remove('hidden');
    return node;
  }
  function setOffline(on, label) {
    var chip = document.getElementById('netChip');
    if (!chip) return;
    chip.hidden = !on;
    chip.textContent = label || 'Offline';
  }

  /* Skeletons shaped like the final layout (AniFam dom.js round 46:
     each route paints the skeleton shaped like its final layout, and
     skeleton cards are direct grid children — appending a whole
     skeleton grid inside the real grid made one narrow column).
     Round 10 (user PC screenshot 2026-12-23): the loading host was
     itself a .grid and paintSkeleton nested one .sk-wrap inside it,
     so Channels loaded as a single column of huge blank boxes, then
     jumped to the 2-col genre boxes. Every route/source now mirrors
     its loaded geometry: same grid class, columns and box sizes. */
  function sk(cls) { return el('div', cls); }
  function skLines(widths) {
    var frag = document.createDocumentFragment();
    widths.forEach(function (w) { frag.appendChild(sk('sk-line sk ' + w)); });
    return frag;
  }
  function skEventGroup(rows) {
    var g = el('div', 'tournament-group sk-group');
    var head = el('div', 't-head');
    head.appendChild(sk('sk-line sk sk-w180'));
    g.appendChild(head);
    var list = el('div', 'event-rows');
    for (var i = 0; i < rows; i++) {
      var r = el('div', 'event-row sk-event-row');
      r.appendChild(sk('sk sk-time'));
      var teams = el('div', 'mc-teams');
      teams.appendChild(sk('sk-line sk sk-w55'));
      teams.appendChild(sk('sk-line sk sk-w40'));
      r.appendChild(teams);
      r.appendChild(sk('sk-line sk sk-w64'));
      list.appendChild(r);
    }
    g.appendChild(list);
    return g;
  }
  function skCatBox(source) {
    var b = el('div', 'cat-box sk-box');
    if (source === 'meda') {
      b.classList.add('meda-genre-box');
      var main = el('span', 'meda-genre-main');
      main.appendChild(sk('sk-line sk sk-w120'));
      main.appendChild(sk('sk-line sk sk-w72'));
      b.appendChild(main);
    } else {
      b.appendChild(sk('cat-box-logo sk-circle sk'));
      var m = el('span', 'cat-box-main');
      m.appendChild(sk('sk-line sk sk-w120'));
      b.appendChild(m);
    }
    return b;
  }
  function skTile(poster) {
    if (poster) {
      var p = el('div', 'poster-tile sk-box');
      p.appendChild(sk('poster-img sk'));
      p.appendChild(sk('sk-line sk sk-w70'));
      return p;
    }
    var t = el('div', 'chan-tile sk-box');
    t.appendChild(sk('tile-logo sk-circle sk'));
    t.appendChild(sk('sk-line sk sk-w90'));
    return t;
  }
  /* Direct grid children for hosts that already are the final grid
     (lazy category tiles, watch servers). */
  function skeletonItems(route, opts) {
    opts = opts || {};
    var items = [], i;
    if (route === 'channels-list') {
      for (i = 0; i < 12; i++) items.push(skTile(!!opts.poster));
    } else if (route === 'broadcasters') {
      for (i = 0; i < 9; i++) {
        var bb = el('div', 'broadcaster-box sk-box');
        bb.appendChild(sk('broadcaster-logo sk-circle sk'));
        bb.appendChild(sk('sk-line sk sk-w120'));
        bb.appendChild(sk('sk-line sk sk-w72'));
        items.push(bb);
      }
    } else if (route === 'watch-servers') {
      for (i = 0; i < 6; i++) {
        var ep = el('div', 'eprow sk-box');
        ep.appendChild(sk('eprow-thumb sk'));
        var body = el('span', 'eprow-body');
        body.appendChild(sk('sk-line sk sk-w55'));
        body.appendChild(sk('sk-line sk sk-w35'));
        ep.appendChild(body);
        items.push(ep);
      }
    }
    return items;
  }
  function skeleton(route, opts) {
    opts = opts || {};
    var source = opts.source || '';
    var wrap = el('div', 'sk-wrap');
    wrap.setAttribute('aria-hidden', 'true');
    var i, grid;
    if (route === 'home') {
      var hero = el('div', 'featured sk-featured sk-box');
      var info = el('div', 'featured-info sk-featured-info');
      info.appendChild(sk('sk-line sk sk-w120'));
      info.appendChild(sk('sk-line wide sk'));
      info.appendChild(sk('sk-line sk sk-w40'));
      hero.appendChild(info);
      wrap.appendChild(hero);
      if (opts.sections !== false) {
        var head = el('div', 'home-section-head');
        head.appendChild(sk('sk-line title sk'));
        wrap.appendChild(head);
      }
      var list = el('div', 'event-list sk-event-list');
      list.appendChild(skEventGroup(4));
      list.appendChild(skEventGroup(3));
      wrap.appendChild(list);
    } else if (route === 'channels') {
      grid = el('div', 'cat-box-grid src-' + source);
      var n = source === 'playz' ? 12 : 10;
      for (i = 0; i < n; i++) grid.appendChild(skCatBox(source));
      wrap.appendChild(grid);
    } else if (route === 'channels-list' || route === 'broadcasters') {
      grid = el('div', route === 'broadcasters' ? 'broadcaster-grid'
        : (opts.poster ? 'poster-grid' : 'chan-tile-grid'));
      skeletonItems(route, opts).forEach(function (n2) { grid.appendChild(n2); });
      wrap.appendChild(grid);
    } else if (route === 'highlights') {
      grid = el('div', 'grid hl-grid');
      for (i = 0; i < 6; i++) {
        var c = el('div', 'card hl-card sk-box');
        c.appendChild(sk('hl-thumb sk'));
        c.appendChild(sk('sk-line sk sk-w85'));
        c.appendChild(sk('sk-line sk sk-w55'));
        grid.appendChild(c);
      }
      wrap.appendChild(grid);
    } else if (route === 'scores') {
      var slist = el('div', 'score-list');
      for (var g2 = 0; g2 < 2; g2++) {
        var grp = el('div', 'score-group');
        var gh = el('div', 'score-group-head');
        gh.appendChild(sk('sk-line sk sk-w180'));
        grp.appendChild(gh);
        for (i = 0; i < 4; i++) {
          var sr = el('div', 'score-row sk-box');
          sr.appendChild(sk('score-crest sk-circle sk'));
          var st = el('div', 'score-teams');
          st.appendChild(sk('sk-line sk sk-w55'));
          sr.appendChild(st);
          sr.appendChild(sk('sk-line sk sk-w40px'));
          grp.appendChild(sr);
        }
        slist.appendChild(grp);
      }
      wrap.appendChild(slist);
    } else if (route === 'iptv') {
      for (i = 0; i < 8; i++) {
        var cat = el('div', 'iptv-cat sk-box');
        var nm = el('span', 'iptv-cat-name');
        nm.appendChild(sk('sk-line sk sk-w180'));
        cat.appendChild(nm);
        cat.appendChild(sk('sk-line sk sk-w40px'));
        wrap.appendChild(cat);
      }
    } else if (route === 'watch-schedule') {
      for (i = 0; i < 5; i++) {
        var rec = el('div', 'wp-rec sk-box');
        rec.appendChild(sk('wp-rec-thumb sk'));
        var rb = el('span', 'wp-rec-body');
        rb.appendChild(sk('sk-line sk sk-w85'));
        rb.appendChild(sk('sk-line sk sk-w55'));
        rb.appendChild(sk('sk-line sk sk-w40'));
        rec.appendChild(rb);
        wrap.appendChild(rec);
      }
    } else if (route === 'watch-servers') {
      grid = el('div', 'an-eps');
      skeletonItems(route, opts).forEach(function (n3) { grid.appendChild(n3); });
      wrap.appendChild(grid);
    } else {
      wrap.appendChild(loader('Loading...'));
    }
    return wrap;
  }
  function skeletonHtml(route, opts) {
    return skeleton(route, opts).outerHTML;
  }
  function paintSkeleton(host, route, opts) {
    if (!host) return;
    host.replaceChildren(skeleton(route, opts));
    host.classList.remove('hidden');
  }

  /* Image fade-in (dom.js img): lazy/async, broken plate, cached
     art shows instantly. Applied to crests/logos/thumbs by observer. */
  function imgFade(img) {
    if (!img || img.dataset.vafFade) return;
    img.dataset.vafFade = '1';
    if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.classList.add('img-fade');
    function done() { img.classList.add('loaded'); }
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', function () {
      img.classList.add('img-broken'); done();
    }, { once: true });
    if (img.complete && img.naturalWidth) done();
    else if (img.complete && img.src) { img.classList.add('img-broken'); done(); }
  }
  function enhanceImages(root) {
    (root || document).querySelectorAll(
      'img.mc-crest, img.hero-crest, img.logo, img.hl-thumb, img.t-logo, ' +
      'img.wp-crest, img.ch-logo, .card img, .hl-card img'
    ).forEach(imgFade);
  }

  /* Page-enter + arrive cascade (styles-glass.css two layers).
     Tags top-level blocks + first 14 cards/rows; skeletons never
     animate; classes drop when the animation ends. */
  function pageEnter(section) {
    if (!section || reducedMotion()) return;
    var blocks = Array.prototype.filter.call(section.children, function (n) {
      return !n.classList.contains('hidden') &&
        !n.querySelector('.sk-wrap, .loader') &&
        n.id !== 'view-settings';
    });
    blocks.forEach(function (n) { n.classList.add('page-enter'); });
    var items = section.querySelectorAll(
      '.hero-card, .event-row, .card, .score-row, .iptv-cat, .tournament-group');
    var tagged = 0;
    // Round26: stop scanning once 14 are tagged — a page with
    // hundreds of rows paid a full closest() walk per switch.
    for (var ii = 0; ii < items.length && tagged < 14; ii++) {
      var n = items[ii];
      if (n.closest('.sk-wrap')) continue;
      n.style.setProperty('--arrive-i', String(tagged));
      n.classList.add('arrive');
      if (n.classList.contains('event-row') || n.classList.contains('score-row')) {
        n.classList.add('arrive-row');
      }
      tagged++;
    }
    setTimeout(function () {
      section.querySelectorAll('.page-enter, .arrive').forEach(function (n) {
        n.classList.remove('page-enter', 'arrive', 'arrive-row');
        n.style.removeProperty('--arrive-i');
      });
    }, 559 + 14 * 45.5 + 120);
  }

  /* ---------------- 5. gamepad (gamepad.js adapted) ------------------- */
  var BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };
  var DIRS = ['up', 'down', 'left', 'right'];
  var REPEAT_DELAY = 350, REPEAT_EVERY = 120, STICK_ON = 0.35, STICK_OFF = 0.25;
  var FOCUS_SEL = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
  var gpApi = {}, gpRaf = 0, gpEl = null, gpInit = false, gpLastMouse = null;
  var gpControl = new Map(), gpStick = { x: 0, y: 0 };
  function gpClearRing() {
    document.querySelectorAll('.gp-focus').forEach(function (n) { n.classList.remove('gp-focus'); });
    gpEl = null;
  }
  function gpFocusEl(n) {
    if (!n) return;
    if (gpEl && gpEl !== n) gpEl.classList.remove('gp-focus');
    gpEl = n;
    n.classList.add('gp-focus');
    if (n.focus) n.focus({ preventScroll: true });
    if (n.scrollIntoView) n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function gpVisible(n) {
    if (n.disabled || n.closest('[hidden]') || n.closest('.hidden')) return false;
    if (n.getAttribute('tabindex') === '-1') return false;
    if (n.tagName === 'INPUT' && ['hidden', 'checkbox', 'radio', 'file'].indexOf(n.type) >= 0) return false;
    if (n.closest('.win-controls')) return false;
    var r = n.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    var cs = getComputedStyle(n);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
  }
  function gpFocusables(scope) {
    return Array.prototype.filter.call(scope.querySelectorAll(FOCUS_SEL), function (n) {
      if (!gpVisible(n)) return false;
      if (scope === document) {
        if (n.closest('#player-root') || n.closest('#modal-root') ||
            n.closest('#view-settings') || n.closest('.stg-overlay')) return false;
      }
      return true;
    });
  }
  function gpNeighbour(from, dir, candidates) {
    var fr = from.getBoundingClientRect();
    var fx = fr.left + fr.width / 2, fy = fr.top + fr.height / 2;
    var best = null, bestScore = Infinity;
    candidates.forEach(function (n) {
      if (n === from) return;
      var r = n.getBoundingClientRect();
      var dx = r.left + r.width / 2 - fx, dy = r.top + r.height / 2 - fy;
      var primary, perp;
      if (dir === 'right') { primary = dx; perp = Math.abs(dy); }
      else if (dir === 'left') { primary = -dx; perp = Math.abs(dy); }
      else if (dir === 'down') { primary = dy; perp = Math.abs(dx); }
      else { primary = -dy; perp = Math.abs(dx); }
      if (primary < 4) return;
      var overlap = (dir === 'left' || dir === 'right')
        ? Math.max(0, Math.min(fr.bottom, r.bottom) - Math.max(fr.top, r.top))
        : Math.max(0, Math.min(fr.right, r.right) - Math.max(fr.left, r.left));
      var score = primary + Math.max(0, perp - overlap / 2) * 2.5;
      if (score < bestScore) { bestScore = score; best = n; }
    });
    return best;
  }
  function gpMove(dir, scope) {
    var candidates = gpFocusables(scope);
    if (!candidates.length) return;
    var from = (gpEl && gpEl.isConnected && candidates.indexOf(gpEl) >= 0 && gpEl) ||
      (candidates.indexOf(document.activeElement) >= 0 && document.activeElement) || null;
    if (!from) {
      var inView = candidates.filter(function (n) { return n.closest('#main'); })[0] || candidates[0];
      gpFocusEl(inView);
      return;
    }
    var next = gpNeighbour(from, dir, candidates);
    if (next) gpFocusEl(next);
  }
  function gpActivate(scope) {
    var candidates = gpFocusables(scope);
    var n = (gpEl && gpEl.isConnected && candidates.indexOf(gpEl) >= 0 && gpEl) ||
      (candidates.indexOf(document.activeElement) >= 0 && document.activeElement) || null;
    if (!n) { gpMove('down', scope); return; }
    gpFocusEl(n);
    if (n.click) n.click();
    setTimeout(function () {
      if (!gpRaf || (gpEl && gpEl.isConnected)) return;
      if (gpContext() !== 'browse') return;
      var next = gpFocusables(document).filter(function (x) { return x.closest('#main'); })[0];
      if (next) gpFocusEl(next); else gpClearRing();
    }, 80);
  }
  function gpSettingsRoot() {
    var sheet = document.getElementById('view-settings');
    return sheet && !sheet.classList.contains('hidden') &&
      document.body.classList.contains('settings-open') ? sheet : null;
  }
  function gpContext() {
    if (isModalOpen()) return 'modal';
    if (gpApi.isPlayerOpen && gpApi.isPlayerOpen()) return gpApi.isMini && gpApi.isMini() ? 'mini' : 'player';
    if (gpApi.isWatchOpen && gpApi.isWatchOpen()) return 'watch';
    if (gpSettingsRoot()) return 'settings';
    return 'browse';
  }
  function gpCycleNav(step) {
    var sections = Array.prototype.slice.call(
      document.querySelectorAll('#sidebar .side-item[data-tab]'))
      .filter(function (n) { return gpVisible(n); });
    if (!sections.length) return;
    var i = sections.findIndex(function (n) { return n.classList.contains('active'); });
    var next = sections[(i + step + sections.length) % sections.length] || sections[0];
    gpFocusEl(next);
    if (next.click) next.click();
  }
  function gpDismiss() {
    document.dispatchEvent(new KeyboardEvent('keydown',
      { key: 'Escape', bubbles: true, cancelable: true }));
  }
  function gpFire(id) {
    var ctx = gpContext();
    if (ctx === 'modal') {
      if (DIRS.indexOf(id) >= 0) gpMove(id, modalRoot());
      else if (id === 'a') gpActivate(modalRoot());
      else if (id === 'b' || id === 'back') gpDismiss();
      return ctx;
    }
    if (ctx === 'settings') {
      if (DIRS.indexOf(id) >= 0) gpMove(id, gpSettingsRoot());
      else if (id === 'a') gpActivate(gpSettingsRoot());
      else if (id === 'b' || id === 'back') gpDismiss();
      return ctx;
    }
    if (ctx === 'mini') {
      if (id === 'a' && gpApi.playerToggle) gpApi.playerToggle();
      else if (id === 'b' && gpApi.playerClose) gpApi.playerClose();
      else if (id === 'lb' && gpApi.playerPrev) gpApi.playerPrev();
      else if (id === 'rb' && gpApi.playerNext) gpApi.playerNext();
      return ctx;
    }
    if (ctx === 'player' || ctx === 'watch') {
      /* Watch page: pad drives the page controls; player keys below
         still apply for transport/zap (LB/RB zap, X multiview/aspect). */
      if (ctx === 'watch' && DIRS.indexOf(id) >= 0) { gpMove(id, document); return ctx; }
      if (id === 'a') { if (ctx === 'watch') gpActivate(document); else if (gpApi.playerToggle) gpApi.playerToggle(); }
      else if (id === 'b' || id === 'back') {
        if (document.fullscreenElement) { if (document.exitFullscreen) document.exitFullscreen().catch(function () {}); }
        else if (gpApi.goBack) gpApi.goBack();
        else if (gpApi.playerClose) gpApi.playerClose();
      }
      else if (id === 'left' && gpApi.playerSeek) gpApi.playerSeek(-10);
      else if (id === 'right' && gpApi.playerSeek) gpApi.playerSeek(10);
      else if (id === 'up' && gpApi.playerVolume) gpApi.playerVolume(0.05);
      else if (id === 'down' && gpApi.playerVolume) gpApi.playerVolume(-0.05);
      else if (id === 'lb' && gpApi.playerPrev) gpApi.playerPrev();
      else if (id === 'rb' && gpApi.playerNext) gpApi.playerNext();
      else if (id === 'x' && gpApi.playerExtra) gpApi.playerExtra();
      else if (id === 'y' && gpApi.playerSettings) gpApi.playerSettings();
      else if (id === 'start' && gpApi.playerFullscreen) gpApi.playerFullscreen();
      return ctx;
    }
    if (DIRS.indexOf(id) >= 0) gpMove(id, document);
    else if (id === 'a') gpActivate(document);
    else if (id === 'b' || id === 'back') { if (gpApi.goBack) gpApi.goBack(); }
    else if (id === 'lb') gpCycleNav(-1);
    else if (id === 'rb') gpCycleNav(1);
    else if (id === 'y') {
      var tog = document.getElementById('searchToggle');
      var inp = document.getElementById('globalSearchInput');
      if (tog) tog.click();
      if (inp) gpFocusEl(inp);
    } else if (id === 'start') {
      var btn = document.querySelector('.side-item[data-tab="settings"]');
      if (btn) { gpFocusEl(btn); btn.click(); }
    }
    return ctx;
  }
  function gpAxisDir(value, prev) {
    if (value > STICK_ON) return 1;
    if (value < -STICK_ON) return -1;
    if (Math.abs(value) < STICK_OFF) return 0;
    return prev;
  }
  function gpPoll(now) {
    gpRaf = requestAnimationFrame(gpPoll);
    var pads = navigator.getGamepads ? navigator.getGamepads() : [];
    var pad = Array.prototype.filter.call(pads, function (p) { return p && p.connected; })[0];
    if (!pad) { gpStop(); return; }
    gpStick.x = gpAxisDir(pad.axes[0] || 0, gpStick.x);
    gpStick.y = gpAxisDir(pad.axes[1] || 0, gpStick.y);
    var down = {
      left: !!(pad.buttons[BTN.left] && pad.buttons[BTN.left].pressed) || gpStick.x < 0,
      right: !!(pad.buttons[BTN.right] && pad.buttons[BTN.right].pressed) || gpStick.x > 0,
      up: !!(pad.buttons[BTN.up] && pad.buttons[BTN.up].pressed) || gpStick.y < 0,
      down: !!(pad.buttons[BTN.down] && pad.buttons[BTN.down].pressed) || gpStick.y > 0
    };
    ['a', 'b', 'x', 'y', 'lb', 'rb', 'back', 'start'].forEach(function (id) {
      down[id] = !!(pad.buttons[BTN[id]] && pad.buttons[BTN[id]].pressed);
    });
    Object.keys(down).forEach(function (id) {
      var st = gpControl.get(id) || { down: false, nextRepeat: 0 };
      if (down[id] && !st.down) { gpFire(id); st.nextRepeat = now + REPEAT_DELAY; }
      else if (down[id] && DIRS.indexOf(id) >= 0 && now >= st.nextRepeat) {
        gpFire(id); st.nextRepeat = now + REPEAT_EVERY;
      }
      st.down = down[id];
      gpControl.set(id, st);
    });
  }
  function gpStart() {
    if (gpRaf) return;
    gpControl.clear(); gpStick.x = 0; gpStick.y = 0;
    gpRaf = requestAnimationFrame(gpPoll);
  }
  function gpStop() {
    if (gpRaf) cancelAnimationFrame(gpRaf);
    gpRaf = 0; gpControl.clear(); gpClearRing();
  }
  function initGamepad(api) {
    gpApi = api || {};
    if (gpInit) return;
    gpInit = true;
    /* Zero cost with no pad: the rAF loop only runs while connected. */
    window.addEventListener('gamepadconnected', gpStart);
    window.addEventListener('gamepaddisconnected', function () {
      var any = navigator.getGamepads &&
        Array.prototype.some.call(navigator.getGamepads(), function (p) { return p && p.connected; });
      if (!any) gpStop();
    });
    document.addEventListener('focusin', function (e) {
      if (e.target instanceof Element && e.target !== gpEl) {
        if (gpEl) gpEl.classList.remove('gp-focus');
        gpEl = e.target;
      }
    });
    document.addEventListener('mousemove', function (e) {
      if (gpLastMouse &&
          Math.hypot(e.clientX - gpLastMouse.x, e.clientY - gpLastMouse.y) > 4) gpClearRing();
      gpLastMouse = { x: e.clientX, y: e.clientY };
    }, { passive: true });
  }

  /* ---------------- 9. diagnostics (diagnostics.js adapted) ----------- */
  var MAX_ERRORS = 120, MAX_ATTEMPTS = 40, MAX_ATTEMPT_EVENTS = 24, MAX_TEXT = 600;
  var diagErrors = [], diagAttempts = [], diagSeq = 0, diagInstalled = false;
  var diagTimings = {};
  function markTiming(name, ms) {
    if (!name) return null;
    var value = ms == null ? performance.now() : Number(ms);
    if (!isFinite(value) || value < 0) return null;
    diagTimings[sanitizeText(name, 60)] = Math.round(value);
    return diagTimings[sanitizeText(name, 60)];
  }
  function timingSummary() { return Object.assign({}, diagTimings); }
  var SENSITIVE_KEY = /^(?:.*[_-])?(?:token|access[_-]?token|refresh[_-]?token|id[_-]?token|cookie|set-cookie|password|passwd|secret|authorization|auth|api[_-]?key|session|signature|sig|credential|private[_-]?key)$/i;
  function stripUrl(raw) {
    var trailing = (/[.,;:!?]+$/.exec(raw) || [''])[0];
    var core = trailing ? raw.slice(0, -trailing.length) : raw;
    try {
      var u = new URL(core);
      return u.origin + u.pathname + trailing;
    } catch (e) { return core.split(/[?#]/)[0] + trailing; }
  }
  function sanitizeText(value, max) {
    max = max || MAX_TEXT;
    var s;
    if (value instanceof Error) s = value.message || String(value);
    else if (typeof value === 'string') s = value;
    else if (value == null) s = '';
    else {
      try { s = JSON.stringify(value) || String(value); }
      catch (e) { s = String(value); }
    }
    s = s
      .replace(/https?:\/\/[^\s"'<>)}\]]+/gi, function (m) { return stripUrl(m); })
      .replace(/([?&](?:u|url|src|redirect|next)=)[^\s&"']+/gi, '$1[redacted]')
      .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
      .replace(/\b(access[_-]?token|refresh[_-]?token|id[_-]?token|token|cookie|set-cookie|password|passwd|secret|authorization|api[_-]?key|session|signature|credential)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}&]+)/gi, '$1$2[redacted]')
      .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[redacted]')
      .replace(/\?[^\s"'<>]*/g, '');
    if (s.length > max) s = s.slice(0, max) + '…';
    return s;
  }
  function sanitizeValue(value, depth) {
    depth = depth || 0;
    if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'string') return sanitizeText(value);
    if (value instanceof Error) {
      var out = {
        name: sanitizeText(value.name || 'Error', 80),
        message: sanitizeText(value.message || String(value))
      };
      if (value.status != null) out.status = value.status;
      if (value.code != null) out.code = sanitizeText(String(value.code), 80);
      return out;
    }
    if (depth >= 3) return sanitizeText(String(value), 200);
    if (Array.isArray(value)) {
      return value.slice(0, 24).map(function (v) { return sanitizeValue(v, depth + 1); });
    }
    if (typeof value === 'object') {
      var obj = {};
      Object.keys(value).slice(0, 32).forEach(function (k) {
        if (SENSITIVE_KEY.test(k)) return;
        obj[sanitizeText(k, 80)] = sanitizeValue(value[k], depth + 1);
      });
      return obj;
    }
    return sanitizeText(String(value), 200);
  }
  function logError(kind, message, details) {
    var entry = {
      at: new Date().toISOString(),
      kind: sanitizeText(kind || 'error', 60),
      message: sanitizeText(message)
    };
    if (details != null) {
      var clean = sanitizeValue(details);
      if (clean && typeof clean === 'object' && !Array.isArray(clean)) {
        if (clean.code != null) entry.code = clean.code;
        if (clean.status != null) entry.status = clean.status;
        var rest = {};
        Object.keys(clean).forEach(function (k) {
          if (k !== 'code' && k !== 'status') rest[k] = clean[k];
        });
        if (Object.keys(rest).length) entry.details = rest;
      } else if (clean !== '' && clean != null) entry.details = clean;
    }
    diagErrors.push(entry);
    if (diagErrors.length > MAX_ERRORS) diagErrors.splice(0, diagErrors.length - MAX_ERRORS);
    return entry;
  }
  function installDiagnostics() {
    if (diagInstalled) return;
    diagInstalled = true;
    window.addEventListener('error', function (e) {
      var target = e.target;
      if (target && target !== window && target.tagName) {
        if (['SCRIPT', 'LINK', 'VIDEO', 'AUDIO'].indexOf(target.tagName) < 0) return;
        logError('resource', target.tagName.toLowerCase() + ' failed to load',
          { url: target.src || target.href || '' });
        return;
      }
      logError('uncaught', e.message || 'Uncaught error',
        { source: e.filename ? e.filename + ':' + (e.lineno || 0) : undefined });
    }, true);
    window.addEventListener('unhandledrejection', function (e) {
      var r = e.reason;
      logError('unhandled-rejection', (r && r.message) || String(r == null ? 'Unhandled rejection' : r),
        { status: r && r.status, code: r && r.code });
    });
    ['error', 'warn'].forEach(function (level) {
      var original = console[level].bind(console);
      console[level] = function () {
        try {
          logError('console-' + level,
            Array.prototype.map.call(arguments, function (a) { return sanitizeText(a, 300); }).join(' '));
        } catch (e) { /* logging must never break the caller */ }
        original.apply(null, arguments);
      };
    });
  }
  function startPlaybackAttempt(fields) {
    var attempt = {
      id: ++diagSeq, at: new Date().toISOString(),
      startedMs: Date.now(), outcome: 'opening', events: []
    };
    var clean = sanitizeValue(fields || {});
    Object.keys(clean || {}).forEach(function (k) { attempt[k] = clean[k]; });
    diagAttempts.push(attempt);
    if (diagAttempts.length > MAX_ATTEMPTS) diagAttempts.splice(0, diagAttempts.length - MAX_ATTEMPTS);
    return attempt.id;
  }
  function findAttempt(id) {
    return diagAttempts.filter(function (a) { return a.id === id; })[0] || null;
  }
  function notePlayback(id, type, fields) {
    var attempt = findAttempt(id);
    if (!attempt) return;
    var clean = sanitizeValue(fields || {});
    var last = attempt.events[attempt.events.length - 1];
    if (last && last.type === type) {
      var a = Object.assign({}, last, { at: 0, count: 0 });
      var b = Object.assign({ type: type }, clean, { at: 0, count: 0 });
      if (JSON.stringify(a) === JSON.stringify(b)) {
        last.count = (last.count || 1) + 1;
        last.at = new Date().toISOString();
        return;
      }
    }
    attempt.events.push(Object.assign(
      { at: new Date().toISOString(), type: sanitizeText(type, 60) }, clean));
    if (attempt.events.length > MAX_ATTEMPT_EVENTS) {
      attempt.events.splice(0, attempt.events.length - MAX_ATTEMPT_EVENTS);
    }
  }
  function updatePlaybackAttempt(id, fields) {
    var attempt = findAttempt(id);
    if (!attempt) return;
    var clean = sanitizeValue(fields || {});
    Object.keys(clean || {}).forEach(function (k) { attempt[k] = clean[k]; });
  }
  function markPlaybackPlaying(id) {
    var attempt = findAttempt(id);
    if (!attempt || attempt.playedAt) return;
    attempt.playedAt = new Date().toISOString();
    attempt.msToFirstFrame = Date.now() - attempt.startedMs;
    attempt.outcome = 'playing';
    markTiming('firstFrameMs', attempt.msToFirstFrame);
    notePlayback(id, 'playing', { msToFirstFrame: attempt.msToFirstFrame });
  }
  function failPlayback(id, code, message, fields) {
    var attempt = findAttempt(id);
    var cleanMessage = sanitizeText(message || 'Playback failed');
    if (attempt) {
      attempt.outcome = 'error';
      attempt.error = Object.assign({
        at: new Date().toISOString(),
        message: cleanMessage
      }, sanitizeValue(fields || {}));
      if (code != null && code !== '') attempt.error.code = sanitizeText(String(code), 120);
      notePlayback(id, 'error', { code: attempt.error.code, message: cleanMessage });
    }
    logError('playback', cleanMessage, Object.assign({ code: code }, fields || {}));
  }
  function diagnosticsCounts() {
    return { errors: diagErrors.length, attempts: diagAttempts.length };
  }
  function logFileName(date) {
    date = date || new Date();
    function p(n) { return String(n).padStart(2, '0'); }
    return 'vertextv-log-' + date.getFullYear() + p(date.getMonth() + 1) + p(date.getDate()) +
      '-' + p(date.getHours()) + p(date.getMinutes()) + p(date.getSeconds()) + '.log';
  }
  /* Allowlisted settings only — callers pass named values, never raw
     storage; everything is re-sanitised on the way out. */
  function buildLogReport(opts) {
    opts = opts || {};
    var report = {
      generatedAt: new Date().toISOString(),
      app: { name: 'VertexTV', version: sanitizeText(opts.appVersion || '2.0.20', 40) },
      webView: {
        userAgent: sanitizeText(navigator.userAgent || '', 400),
        platform: sanitizeText(navigator.platform || '', 80),
        language: sanitizeText(navigator.language || '', 40),
        online: navigator.onLine !== false,
        hardwareConcurrency: navigator.hardwareConcurrency || null,
        windowSize: window.innerWidth + 'x' + window.innerHeight,
        devicePixelRatio: window.devicePixelRatio || 1,
        mseSupported: typeof window.MediaSource !== 'undefined'
      },
      settings: sanitizeValue(opts.settings || {}),
      timingsMs: timingSummary(),
      playbackAttempts: diagAttempts.map(function (a) {
        var copy = {};
        Object.keys(a).forEach(function (k) { if (k !== 'startedMs') copy[k] = a[k]; });
        return copy;
      }),
      appErrors: diagErrors.slice()
    };
    try { report.webView.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; }
    catch (e) { report.webView.timezone = ''; }
    return [
      'VertexTV diagnostics log',
      'Generated: ' + report.generatedAt,
      'App version: ' + report.app.version,
      'Privacy: no account, cookie, password or stream link is included, and URL query strings are stripped.',
      '',
      JSON.stringify(report, null, 2),
      ''
    ].join('\n');
  }
  function exportLogs(opts) {
    var text = buildLogReport(opts);
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = logFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return diagnosticsCounts();
  }

  /* ---------------- 8. virtual list (virtual-list.js adapted) --------- */
  /* Single-column windowed list: below threshold every row renders;
     above it only rows near the viewport exist, spacers keep total
     height, rows are keyed/reused, the focused row is never removed. */
  function createVirtualList(opts) {
    var container = opts.container;
    var gap = opts.gap || 0;
    var threshold = opts.threshold || 80;
    var overscan = opts.overscan || 700;
    var estimate = opts.estimateHeight || function () { return 44; };
    var renderItem = opts.renderItem;
    var keyOf = opts.keyOf || function (item, i) { return i; };
    var items = [], heights = [], tops = [], total = 0;
    var measured = new Map(), rendered = new Map();
    var windowed = false, destroyed = false, rafQueued = false;
    var topSpacer = el('div', 'vl-spacer'); topSpacer.setAttribute('aria-hidden', 'true');
    var bottomSpacer = el('div', 'vl-spacer'); bottomSpacer.setAttribute('aria-hidden', 'true');
    function scroller() {
      var node = container.parentElement;
      while (node && node !== document.body) {
        var oy = getComputedStyle(node).overflowY;
        if (oy === 'auto' || oy === 'scroll') return node;
        node = node.parentElement;
      }
      return document.scrollingElement || document.documentElement;
    }
    function recompute() {
      tops = new Array(items.length);
      var y = 0;
      for (var i = 0; i < items.length; i++) { tops[i] = y; y += heights[i] + gap; }
      total = items.length ? y - gap : 0;
    }
    function windowRange() {
      if (!windowed) return [0, items.length];
      var sc = scroller();
      var cRect = container.getBoundingClientRect();
      var sRect = sc === document.scrollingElement
        ? { top: 0 } : sc.getBoundingClientRect();
      var top = (sc.scrollTop || 0) + (cRect.top - sRect.top);
      var viewTop = (sc.scrollTop || 0) - overscan - top;
      var viewBottom = (sc.scrollTop || 0) + (sc.clientHeight || window.innerHeight) + overscan - top;
      var start = 0, end = items.length;
      while (start < items.length && tops[start] + heights[start] < viewTop) start++;
      while (end > start && tops[end - 1] > viewBottom) end--;
      /* Focused row is never removed from under focus. */
      var active = document.activeElement;
      if (active && container.contains(active)) {
        rendered.forEach(function (rec) {
          if (rec.el === active || rec.el.contains(active)) {
            start = Math.min(start, rec.index);
            end = Math.max(end, rec.index + 1);
          }
        });
      }
      return [start, end];
    }
    function paint() {
      rafQueued = false;
      if (destroyed) return;
      var range = windowRange(), start = range[0], end = range[1];
      var keep = new Set();
      var frag = document.createDocumentFragment();
      var ordered = [];
      for (var i = start; i < end; i++) {
        var key = keyOf(items[i], i);
        keep.add(key);
        var rec = rendered.get(key);
        if (!rec) {
          rec = { el: renderItem(items[i], i), index: i };
          rendered.set(key, rec);
        }
        rec.index = i;
        ordered.push(rec.el);
      }
      rendered.forEach(function (rec, key) {
        if (!keep.has(key)) { rec.el.remove(); rendered.delete(key); }
      });
      container.replaceChildren();
      if (windowed) {
        topSpacer.style.height = (start ? tops[start] - gap : 0) + 'px';
        bottomSpacer.style.height = (end < items.length ? total - tops[end] : 0) + 'px';
        container.appendChild(topSpacer);
      }
      ordered.forEach(function (n) { frag.appendChild(n); });
      container.appendChild(frag);
      if (windowed) container.appendChild(bottomSpacer);
      /* Correct estimates from measured heights once rendered. */
      var changed = false;
      rendered.forEach(function (rec, key) {
        var h = rec.el.offsetHeight;
        if (h && measured.get(key) !== h) {
          measured.set(key, h);
          if (heights[rec.index] !== h) { heights[rec.index] = h; changed = true; }
        }
      });
      if (changed) { recompute(); queuePaint(); }
      if (opts.onWindow) opts.onWindow(start, end, items.length);
    }
    function queuePaint() {
      if (rafQueued || destroyed) return;
      rafQueued = true;
      requestAnimationFrame(paint);
    }
    function onScroll() { if (windowed) queuePaint(); }
    var sc = null;
    return {
      setItems: function (next) {
        items = next || [];
        windowed = items.length > threshold;
        container.classList.toggle('vl-on', windowed);
        heights = items.map(function (item, i) {
          return measured.get(keyOf(item, i)) || estimate(item, i);
        });
        recompute();
        if (windowed && !sc) {
          sc = scroller();
          sc.addEventListener('scroll', onScroll, { passive: true });
          window.addEventListener('resize', onScroll, { passive: true });
        }
        paint();
      },
      refresh: queuePaint,
      destroy: function () {
        destroyed = true;
        if (sc) sc.removeEventListener('scroll', onScroll);
        window.removeEventListener('resize', onScroll);
        rendered.clear();
      },
      stats: function () {
        return { total: items.length, rendered: rendered.size, windowed: windowed, threshold: threshold, overscan: overscan };
      }
    };
  }

  /* ---------------- boot wiring --------------------------------------- */
  installDiagnostics();
  function boot() {
    ensureBackdrop();
    paintAccent();
    enhanceImages(document);
    if (window.MutationObserver) {
      var imgTimer = 0;
      new MutationObserver(function () {
        clearTimeout(imgTimer);
        imgTimer = setTimeout(function () { enhanceImages(document); }, 60);
      }).observe(document.body, { childList: true, subtree: true });
      /* Theme flip re-derives the accent (light contrast rule). */
      new MutationObserver(function () { paintAccent(); })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    try { var paintEntry = performance.getEntriesByType('paint').filter(function (e) { return e.name === 'first-contentful-paint'; })[0]; if (paintEntry) markTiming('firstPaintMs', paintEntry.startTime); } catch (e) {}
    if (timingSummary().firstPaintMs == null && window.PerformanceObserver) { try { new PerformanceObserver(function (list) { list.getEntries().forEach(function (e) { if (e.name === 'first-contentful-paint') { markTiming('firstPaintMs', e.startTime); paintCounts(); } }); }).observe({ type: 'paint', buffered: true }); } catch (e) {} }
    markTiming('firstPaintMs'); paintCounts();
    requestAnimationFrame(function () { requestAnimationFrame(function () { paintCounts(); }); });
    /* Offline chip: browser offline shows it; coming back online
       clears it only when no feed error state is on screen (feed
       failures drive it from app.js via setOffline, and a boot-time
       sync must never clear a chip a feed already raised). */
    function syncOnline() {
      if (navigator.onLine === false) setOffline(true, 'Offline');
      else if (!document.querySelector('.state')) setOffline(false, 'Offline');
    }
    window.addEventListener('offline', syncOnline);
    window.addEventListener('online', syncOnline);
    syncOnline();
    /* Diagnostics row (Settings > About). */
    var exportBtn = document.getElementById('exportLogsBtn');
    var exportStatus = document.getElementById('exportLogsStatus');
    function paintCounts() {
      if (!exportStatus) return;
      var c = diagnosticsCounts(); var t = timingSummary();
      exportStatus.textContent = 'First paint ' + (t.firstPaintMs == null ? '—' : t.firstPaintMs + ' ms') + ' · first frame ' + (t.firstFrameMs == null ? '—' : t.firstFrameMs + ' ms') + ' · ' + c.errors + (c.errors === 1 ? ' error' : ' errors') + ' · ' + c.attempts +
        (c.attempts === 1 ? ' playback attempt' : ' playback attempts') + ' recorded this session. No account or stream links included.';
    }
    paintCounts();
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        var counts = exportLogs({
          appVersion: '2.0.20',
          settings: {
            theme: document.documentElement.dataset.themePref || theme(),
            resolvedTheme: theme(),
            accentMode: accentMode(),
            source: lsGet('vertex.source') || 'crexify',
            quality: lsGet('vertex.quality') || 'auto',
            buffer: lsGet('vertex.bufferPref') || 'balanced',
            reduceMotion: document.body.classList.contains('reduce-motion')
          }
        });
        if (exportStatus) {
          exportStatus.textContent = 'Exported ' + counts.errors + (counts.errors === 1 ? ' error' : ' errors') + ' · ' +
            counts.attempts + (counts.attempts === 1 ? ' playback attempt.' : ' playback attempts.');
        }
        toast('Diagnostics log exported.');
      });
    }
    document.addEventListener('vertex:settings-opened', paintCounts);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else boot();

  window.VertexAniFam = {
    icon: icon, ICON_SIZES: ICON_SIZES,
    toast: toast,
    openModal: openModal, closeModal: closeModal, isModalOpen: isModalOpen,
    field: field, formError: formError,
    openAt: openAt, openMenu: openMenu, menuItem: menuItem,
    closeMenus: closeMenus, isMenuOpen: isMenuOpen,
    quietEmpty: quietEmpty, paintQuietEmpty: paintQuietEmpty,
    emptyNode: emptyNode, loader: loader,
    errorState: errorState, paintError: paintError, setOffline: setOffline,
    skeleton: skeleton, paintSkeleton: paintSkeleton,
    skeletonItems: skeletonItems, skeletonHtml: skeletonHtml,
    imgFade: imgFade, enhanceImages: enhanceImages,
    pageEnter: pageEnter,
    setArtContext: setArtContext, clearArtContext: clearArtContext,
    setTint: setTint, clearTint: clearTint, clearBackdrop: clearBackdrop,
    paintAccent: paintAccent, accentMode: accentMode,
    analysePixels: analysePixels, parseColour: parseColour,
    deriveAccentVars: deriveAccentVars, pageDimFor: pageDimFor,
    initGamepad: initGamepad, gamepadFire: gpFire, gamepadContext: gpContext,
    logError: logError, sanitizeText: sanitizeText, sanitizeValue: sanitizeValue,
    startPlaybackAttempt: startPlaybackAttempt, notePlayback: notePlayback,
    updatePlaybackAttempt: updatePlaybackAttempt,
    markPlaybackPlaying: markPlaybackPlaying, failPlayback: failPlayback,
    diagnosticsCounts: diagnosticsCounts, buildLogReport: buildLogReport,
    markTiming: markTiming, timingSummary: timingSummary,
    exportLogs: exportLogs, logFileName: logFileName,
    createVirtualList: createVirtualList,
    currentTint: function () { return currentTint; }
  };
})();
