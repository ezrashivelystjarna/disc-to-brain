/* frosting · the colour popover (v1.8.0)
   One popover for picking a role's colour, shared by the panel's swatches and by pointing at the page (kitchen/src/point.js).
   It holds the browser's colour input and a hex field, a vertical lighter/darker bar (OKLCH lightness only, hue and chroma
   kept) marked where the colour stops passing its checks, and a ◐ colour-theory strip (complement, split complement, triad,
   analogous), each suggestion fitted until it passes or shown faded with the reason.
   Plain script: window.FrostingPicker, or require()-able (harmonies and lighten need no DOM). Uses FrostingFills' OKLCH
   maths when loaded, else its own copy, so it needs nothing else.

   FrostingPicker.harmonies(hex) -> { complement: [hex], split: [hex, hex], triad: [hex, hex], analogous: [hex, hex] }
   FrostingPicker.lighten(hex, L) -> hex with OKLCH lightness L (0..1), hue kept, chroma lowered only to stay in sRGB
   FrostingPicker.open({ anchor, hex, label, check, fit, onInput, onPreview, onCommit, onClose, returnFocus }) -> { close(), el }
     anchor: an Element or { x, y } (viewport pixels); check(hex) -> { ok, reason? }; fit(hex) -> hex | null (optional);
     returnFocus: optional Element or function returning one, used when the anchor is gone by the time it closes.
   FrostingPicker.close() closes the one that is open; FrostingPicker.isOpen() says whether one is. */
(function (root) {
  'use strict';
  var HEX = /^#[0-9a-fA-F]{6}$/;
  /* OKLCH: FrostingFills' when it is loaded, else the same maths here (Björn Ottosson's matrices, as CSS Color 4), so the
     popover also works on pages that load the panel without fills.js */
  var own = (function () {
    function toLin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    function fromLin(v) { v = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; return Math.max(0, Math.min(255, v * 255)); }
    function toHex(c) { return '#' + c.map(function (v) { v = Math.round(v); return (v < 16 ? '0' : '') + v.toString(16); }).join('').toUpperCase(); }
    function lms(o) { return [Math.pow(o[0] + 0.3963377774 * o[1] + 0.2158037573 * o[2], 3), Math.pow(o[0] - 0.1055613458 * o[1] - 0.0638541728 * o[2], 3), Math.pow(o[0] - 0.0894841775 * o[1] - 1.2914855480 * o[2], 3)]; }
    function lin(o) { var q = lms(o); return [4.0767416621 * q[0] - 3.3077115913 * q[1] + 0.2309699292 * q[2], -1.2684380046 * q[0] + 2.6097574011 * q[1] - 0.3413193965 * q[2], -0.0041960863 * q[0] - 0.7034186147 * q[1] + 1.7076147010 * q[2]]; }
    function oklch(hex) {
      var c = [1, 3, 5].map(function (i) { return toLin(parseInt(hex.substr(i, 2), 16)); });
      var l = Math.cbrt(0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]), m = Math.cbrt(0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]), s = Math.cbrt(0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]);
      var L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, b = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
      return [L, Math.hypot(a, b), (Math.atan2(b, a) * 180 / Math.PI + 360) % 360];
    }
    function ab(o, c) { var h = o[2] * Math.PI / 180; return [o[0], c * Math.cos(h), c * Math.sin(h)]; }
    function inGamut(o) {
      var c = o[1];
      while (c > 0 && !lin(ab(o, c)).every(function (v) { return v >= -1e-4 && v <= 1 + 1e-4; })) c -= 0.002;
      return toHex(lin(ab(o, Math.max(0, c))).map(fromLin));
    }
    return { oklch: oklch, inGamut: inGamut };
  })();
  function F() { var f = root.FrostingFills; return f && f.oklch && f.inGamut ? f : own; }
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var clamp01 = function (v) { return Math.max(0, Math.min(1, v)); };

  /* ── colour theory: rotate the OKLCH hue at the same lightness and chroma, into sRGB by lowering chroma ── */
  function lch(L, c, h) { L = clamp01(L); return L <= 0 ? '#000000' : L >= 1 ? '#FFFFFF' : F().inGamut([L, c, h]); }   // black and white have no chroma
  function rotate(o, deg) { return lch(o[0], o[1], ((o[2] + deg) % 360 + 360) % 360); }
  function harmonies(hex) {
    if (!HEX.test(hex || '')) throw new Error('frosting picker: harmonies needs a #RRGGBB colour, not ' + hex);
    var o = F().oklch(hex);
    return {
      complement: [rotate(o, 180)],
      split: [rotate(o, 150), rotate(o, -150)],
      triad: [rotate(o, 120), rotate(o, -120)],
      analogous: [rotate(o, 30), rotate(o, -30)],
    };
  }
  function lighten(hex, L) {
    var o = F().oklch(hex);
    return lch(+L || 0, o[1], o[2]);
  }
  var GROUPS = [['complement', 'Complement'], ['split', 'Split complement'], ['triad', 'Triad'], ['analogous', 'Analogous']];

  /* ── the popover ── */
  var openOne = null;
  function close() { if (openOne) openOne.close(); }

  function open(opts) {
    if (typeof document === 'undefined') throw new Error('frosting picker: open() needs a browser');
    close();
    opts = opts || {};
    var noop = function () {};
    var check = opts.check || function () { return { ok: true }; };
    var onInput = opts.onInput || noop, onPreview = opts.onPreview || noop, onCommit = opts.onCommit || noop, onClose = opts.onClose || noop;
    var label = opts.label || 'Colour';
    var opener = document.activeElement;
    var hex = HEX.test(opts.hex || '') ? opts.hex.toUpperCase() : '#808080';
    var base = F().oklch(hex);   // hue and chroma the bar keeps; changes only when the colour is chosen another way
    var L = base[0], previewing = false, closed = false, stripOpen = false;

    var pop = document.createElement('div');
    pop.className = 'fr-pick';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', label + ' colour');
    pop.setAttribute('data-fournee-panel', '');
    pop.setAttribute('data-fr-picker', '');
    pop.innerHTML =
      '<div class="fr-pick__head"><strong class="fr-pick__title">' + esc(label) + '</strong>' +
      '<button type="button" class="fr-pick__x" data-pick-close aria-label="Close">✕</button></div>' +
      '<div class="fr-pick__body">' +
      '  <div class="fr-pick__main">' +
      '    <div class="fr-pick__row"><input type="color" data-pick-native aria-label="' + esc(label) + ' colour">' +
      '      <input type="text" maxlength="7" spellcheck="false" data-pick-hex aria-label="' + esc(label) + ' hex"></div>' +
      '    <p class="fr-pick__status" data-pick-status aria-live="polite"></p>' +
      '    <button type="button" class="fr-pick__harm" data-pick-harm aria-pressed="false" aria-label="Colour theory suggestions" title="Colour theory: complement, split complement, triad, analogous">◐</button>' +
      '  </div>' +
      '  <div class="fr-pick__lwrap"><span class="fr-pick__lend" aria-hidden="true">Lighter</span>' +
      '    <div class="fr-pick__bar" role="slider" tabindex="0" aria-orientation="vertical" aria-label="Lighter or darker" aria-valuemin="0" aria-valuemax="100" data-pick-bar>' +
      '      <div class="fr-pick__track" data-pick-track></div><div class="fr-pick__fails" data-pick-fails></div><div class="fr-pick__thumb" data-pick-thumb></div></div>' +
      '    <span class="fr-pick__lend" aria-hidden="true">Darker</span><span class="fr-pick__lval" data-pick-lval></span></div>' +
      '</div>' +
      '<div class="fr-pick__strip" data-pick-strip hidden></div>';
    // Inside a modal dialog the page behind is inert, so the popover lives in the dialog the swatch is in (or the open modal)
    var host = (opts.anchor && opts.anchor.nodeType === 1 && opts.anchor.closest && opts.anchor.closest('dialog[open]')) || null;
    if (!host) { try { host = document.querySelector('dialog:modal'); } catch (err) { host = null; } }
    (host || document.body).appendChild(pop);
    var q = function (s) { return pop.querySelector(s); };
    var native = q('[data-pick-native]'), hexIn = q('[data-pick-hex]'), status = q('[data-pick-status]'), bar = q('[data-pick-bar]'),
      track = q('[data-pick-track]'), fails = q('[data-pick-fails]'), thumb = q('[data-pick-thumb]'), lval = q('[data-pick-lval]'),
      harmBtn = q('[data-pick-harm]'), strip = q('[data-pick-strip]');

    function verdict(h) { var r; try { r = check(h) || { ok: true }; } catch (e) { r = { ok: false, reason: e.message }; } return r; }
    function paintStatus() {
      var r = verdict(hex);
      status.textContent = r.ok ? 'Passes its checks' : (r.reason || 'Does not pass its checks');
      status.classList.toggle('is-bad', !r.ok);
    }
    function paintBar() {   // the track (this hue and chroma from black to white) and the stretches that fail
      var stops = [];
      for (var i = 0; i <= 10; i++) stops.push(lch(i / 10, base[1], base[2]) + ' ' + (i * 10) + '%');
      track.style.background = 'linear-gradient(to top, ' + stops.join(', ') + ')';
      var N = 50, runs = [], start = null;
      for (var j = 0; j <= N; j++) {
        var bad = !verdict(lch(j / N, base[1], base[2])).ok;
        if (bad && start == null) start = j;
        if ((!bad || j === N) && start != null) { runs.push([start, bad ? j : j - 1]); start = null; }
      }
      fails.innerHTML = runs.map(function (r) {
        var lo = Math.max(0, (r[0] - 0.5) / N * 100), hi = Math.min(100, (r[1] + 0.5) / N * 100);
        return '<span class="fr-pick__fail" style="bottom:' + lo.toFixed(2) + '%;height:' + (hi - lo).toFixed(2) + '%"></span>';
      }).join('');
      fails.setAttribute('title', runs.length ? 'Hatched: lightness where this colour stops passing its checks' : '');
    }
    function paintL() {
      var pct = Math.round(L * 100);
      thumb.style.bottom = (L * 100).toFixed(2) + '%';
      thumb.style.background = hex;
      bar.setAttribute('aria-valuenow', String(pct));
      var r = verdict(hex);
      bar.setAttribute('aria-valuetext', 'Lightness ' + pct + ', ' + hex + (r.ok ? '' : ', fails: ' + (r.reason || 'its checks')));
      lval.textContent = 'L ' + pct;
    }
    function paintFields() { if (document.activeElement !== hexIn) hexIn.value = hex; native.value = hex.toLowerCase(); }
    function paintStrip() {
      if (!stripOpen) { strip.hidden = true; strip.innerHTML = ''; return; }
      strip.hidden = false;
      var hs = harmonies(hex);
      strip.innerHTML = GROUPS.map(function (g) {
        return '<div class="fr-pick__group"><span class="fr-pick__gname">' + g[1] + '</span><span class="fr-pick__chips">' +
          hs[g[0]].map(function (raw, i) {
            var use = raw, note = '', failed = false;
            if (opts.fit) {
              var f = null; try { f = opts.fit(raw); } catch (e) { f = null; }
              if (f && HEX.test(f)) { use = f.toUpperCase(); if (use !== raw) note = ' (fitted from ' + raw + ')'; }
              else { failed = true; note = ': ' + (verdict(raw).reason || 'can\'t be made readable here'); }
            } else {
              var r = verdict(raw);
              if (!r.ok) { failed = true; note = ': ' + (r.reason || 'does not pass its checks'); }
            }
            var name = g[1] + (hs[g[0]].length > 1 ? ' ' + (i + 1) : '');
            var text = name + ' ' + use + note;
            return '<button type="button" class="fr-pick__chip' + (failed ? ' is-failed' : '') + '" style="background:' + use + '" data-pick-chip="' + use + '"' +
              (failed ? ' aria-disabled="true"' : '') + ' title="' + esc(text) + '" aria-label="' + esc(text) + '"></button>';
          }).join('') + '</span></div>';
      }).join('');
    }
    function paintAll() { paintFields(); paintStatus(); paintL(); }

    function preview(h) {
      if (h) { previewing = true; onPreview(h); }
      else if (previewing) { previewing = false; onPreview(null); }
    }
    function set(h, how) {   // how: 'pick' (a new colour: new hue and chroma for the bar) or 'light' (the bar)
      h = h.toUpperCase();
      if (how !== 'light') { base = F().oklch(h); L = base[0]; }
      hex = h;
      paintAll();
      if (how !== 'light') { paintBar(); }
    }
    function commit(keepStrip) { onCommit(hex); if (stripOpen && !keepStrip) paintStrip(); }   // a chip keeps the strip put, so others stay where they were

    native.addEventListener('input', function () { if (!HEX.test(native.value)) return; preview(null); set(native.value, 'pick'); onInput(hex); });
    native.addEventListener('change', function () { if (!HEX.test(native.value)) return; set(native.value, 'pick'); commit(); });
    hexIn.addEventListener('input', function () { var v = hexIn.value.trim(); if (!HEX.test(v)) return; preview(null); set(v, 'pick'); onInput(hex); });
    hexIn.addEventListener('change', function () { var v = hexIn.value.trim(); if (HEX.test(v)) commit(); else hexIn.value = hex; });
    hexIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); var v = hexIn.value.trim(); if (HEX.test(v)) { set(v, 'pick'); onInput(hex); commit(); } } });

    // the bar: drag, click or keys; only lightness moves
    function setL(v, final) {
      v = clamp01(Math.round(v * 1000) / 1000);
      if (v === L && !final) return;
      L = v; preview(null);
      set(lch(L, base[1], base[2]), 'light');
      onInput(hex);
      if (final) commit();
    }
    function fromY(y) { var r = bar.getBoundingClientRect(); return r.height ? 1 - (y - r.top) / r.height : L; }
    var dragging = false;
    bar.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault(); dragging = true; bar.focus({ preventScroll: true });
      try { bar.setPointerCapture(e.pointerId); } catch (x) { /* not capturable */ }
      setL(fromY(e.clientY), false);
    });
    bar.addEventListener('pointermove', function (e) { if (dragging) setL(fromY(e.clientY), false); });
    var endDrag = function (e) { if (!dragging) return; dragging = false; setL(e && e.clientY != null ? fromY(e.clientY) : L, true); };
    bar.addEventListener('pointerup', endDrag);
    bar.addEventListener('pointercancel', function () { if (dragging) { dragging = false; commit(); } });
    bar.addEventListener('keydown', function (e) {
      var k = e.key, d = null;
      if (k === 'ArrowUp' || k === 'ArrowRight') d = 0.01; else if (k === 'ArrowDown' || k === 'ArrowLeft') d = -0.01;
      else if (k === 'PageUp') d = 0.1; else if (k === 'PageDown') d = -0.1;
      if (d != null) { e.preventDefault(); setL((Math.round(L * 100) + Math.round(d * 100)) / 100, true); return; }   // whole steps of the shown value
      if (k === 'Home') { e.preventDefault(); setL(0, true); } else if (k === 'End') { e.preventDefault(); setL(1, true); }
    });

    // the colour-theory strip
    harmBtn.addEventListener('click', function () { stripOpen = !stripOpen; harmBtn.setAttribute('aria-pressed', String(stripOpen)); paintStrip(); });
    strip.addEventListener('mouseover', function (e) { var c = e.target.closest('[data-pick-chip]'); if (c && !c.classList.contains('is-failed')) preview(c.getAttribute('data-pick-chip')); });
    strip.addEventListener('mouseout', function (e) { var c = e.target.closest('[data-pick-chip]'); if (c && !c.contains(e.relatedTarget)) preview(null); });
    strip.addEventListener('focusin', function (e) { var c = e.target.closest('[data-pick-chip]'); if (c && !c.classList.contains('is-failed')) preview(c.getAttribute('data-pick-chip')); });
    strip.addEventListener('focusout', function (e) { if (!strip.contains(e.relatedTarget)) preview(null); });
    strip.addEventListener('click', function (e) {
      var c = e.target.closest('[data-pick-chip]'); if (!c || c.classList.contains('is-failed')) return;
      var v = c.getAttribute('data-pick-chip'); preview(null); set(v, 'pick'); onInput(hex); commit(true);
      strip.querySelectorAll('[data-pick-chip]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
    });

    // closing: ✕, Esc, or a pointer down outside it (the opener's own swatch is left to the opener, so it can toggle)
    q('[data-pick-close]').addEventListener('click', function () { handle.close(); });
    function onKey(e) { if (e.key === 'Escape' && !closed) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); handle.close(); } }
    function onDown(e) {
      if (closed || pop.contains(e.target)) return;
      var a = opts.anchor; if (a && a.nodeType === 1 && a.contains(e.target)) return;
      var rf = typeof opts.returnFocus === 'function' ? opts.returnFocus() : opts.returnFocus; if (rf && rf.nodeType === 1 && rf.contains(e.target)) return;
      handle.close();
    }
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);

    function place() {
      var a = opts.anchor, vw = window.innerWidth, vh = window.innerHeight, M = 8;
      var w = pop.offsetWidth, h = pop.offsetHeight, x, y;
      if (a && a.nodeType === 1 && a.getBoundingClientRect) {
        var r = a.getBoundingClientRect();
        x = r.left - w - M; y = r.top;                       // beside it, to the left first (the panel sits on the right)
        if (x < M) x = r.right + M;
        if (x + w > vw - M) { x = r.left; y = r.bottom + M; }  // no room either side: below
      } else {
        var px = a && isFinite(a.x) ? a.x : vw / 2, py = a && isFinite(a.y) ? a.y : vh / 2;
        x = px + M; y = py + M;
        if (x + w > vw - M) x = px - w - M;
        if (y + h > vh - M) y = py - h - M;
      }
      x = Math.max(M, Math.min(x, vw - w - M)); y = Math.max(M, Math.min(y, vh - h - M));
      pop.style.left = Math.round(x) + 'px'; pop.style.top = Math.round(y) + 'px';
    }

    var handle = {
      el: pop,
      close: function () {
        if (closed) return; closed = true;
        preview(null);
        window.removeEventListener('keydown', onKey, true);
        document.removeEventListener('pointerdown', onDown, true);
        var hadFocus = pop.contains(document.activeElement);
        if (pop.parentNode) pop.parentNode.removeChild(pop);
        if (openOne === handle) openOne = null;
        if (hadFocus || document.activeElement === document.body || !document.activeElement) {
          var a = opts.anchor, rf = typeof opts.returnFocus === 'function' ? opts.returnFocus() : opts.returnFocus;
          var to = [a && a.nodeType === 1 ? a : null, rf, opener].filter(function (n) { return n && n.nodeType === 1 && n.isConnected && n !== document.body; })[0];
          if (to && to.focus) to.focus({ preventScroll: true });
          else if (document.activeElement && document.activeElement.blur && pop.contains(document.activeElement)) document.activeElement.blur();
        }
        onClose();
      },
    };
    openOne = handle;
    paintAll(); paintBar();
    place();
    hexIn.focus({ preventScroll: true }); hexIn.select();
    return handle;
  }

  var api = { harmonies: harmonies, lighten: lighten, open: open, close: close, isOpen: function () { return !!openOne; } };
  root.FrostingPicker = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
