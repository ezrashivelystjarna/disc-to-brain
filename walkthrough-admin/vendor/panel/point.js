/* kitchen · point at it, change it (v1.8.0)
   While the Fournée panel is open, hover anything on the page: a small label beside the pointer names the colour
   role(s) it wears ("Progress fill", "Accent text · Tag 1") and the panel highlights those rows. Right-click opens the
   colour popover for that role; when several roles share the colour, a tiny menu asks which one. Shift+right-click
   gives the browser's own menu, and outside the open panel right-click is never touched.
   How it knows: the nearest [data-fr-role="tag-1 accent"] wins; otherwise the element's computed colours (text when it
   has its own text, background, borders and outline that show, SVG fill and stroke) are matched against the roles'
   current values, walking up until something matches (a transparent element shows its parent's background).
   Leaves alone: anything inside the panel container or [data-fournee-panel]; any button held down (hold to compare);
   the page while it shows "before" (html[data-fournee-peek]); touch and pen (v1.8 is mouse only).
   Off: localStorage 'fournee.pointlabel' = 'off', or setEnabled(false).

   KitchenPoint.mount({
     container,            the panel's element (events inside it are ignored)
     frost,                the Frosting panel, or a function returning it. Uses, when they are there:
                             roles() → [{ name, label, hex }], highlight(names | null), openPicker(name, anchor), focusRole(name)
     target?,              where the --fr-* values are painted (default frost.target or <html>); read when frost.roles is missing
     isOpen?() → bool      default: container is connected and has client rects
     prefix?: 'fr'
   }) → { destroy(), setEnabled(on), enabled(), match(el) → [names] }
   Styles: kitchen/src/shell.css (.mise-pointlabel, .mise-pointmenu). */
(function (root) {
  'use strict';
  var LSKEY = 'fournee.pointlabel', MAXNAMES = 4;
  var LS = function (k) { try { return root.localStorage ? root.localStorage.getItem(k) : null; } catch (e) { return null; } };
  var h2 = function (n) { n = Math.max(0, Math.min(255, Math.round(n))); return (n < 16 ? '0' : '') + n.toString(16); };

  /* any CSS colour string → '#rrggbb', or null when it is transparent / unreadable */
  var cvs = null;
  function norm(s) {
    if (!s) return null;
    s = String(s).trim().toLowerCase();
    if (s === 'transparent' || s === 'none' || s === 'currentcolor') return null;
    var m = /^#([0-9a-f]{6})$/.exec(s); if (m) return '#' + m[1];
    m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s); if (m) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(s);
    if (m) { if (m[4] != null && parseFloat(m[4]) === 0) return null; return '#' + h2(+m[1]) + h2(+m[2]) + h2(+m[3]); }
    m = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(s);
    if (m) { if (m[4] != null && parseFloat(m[4]) === 0) return null; return '#' + h2(m[1] * 255) + h2(m[2] * 255) + h2(m[3] * 255); }
    // anything else (oklch, lab, named colours): paint one pixel and read it back
    try {
      if (!cvs) { cvs = document.createElement('canvas'); cvs.width = cvs.height = 1; }
      var ctx = cvs.getContext('2d', { willReadFrequently: true }); if (!ctx) return null;
      ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = s; ctx.fillRect(0, 0, 1, 1);
      var d = ctx.getImageData(0, 0, 1, 1).data; if (!d[3]) return null;
      return '#' + h2(d[0]) + h2(d[1]) + h2(d[2]);
    } catch (e) { return null; }
  }
  function ownText(el) {
    if (/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName)) return true;
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true;
    return false;
  }
  /* the colours an element shows, in the order they matter */
  function colours(el) {
    var cs = getComputedStyle(el), out = [];
    var isSvg = typeof SVGElement !== 'undefined' && el instanceof SVGElement;
    out.push(cs.backgroundColor);
    if (!isSvg && ownText(el)) out.push(cs.color);
    ['Top', 'Right', 'Bottom', 'Left'].forEach(function (side) {
      if (parseFloat(cs['border' + side + 'Width']) > 0 && cs['border' + side + 'Style'] !== 'none' && cs['border' + side + 'Style'] !== 'hidden') out.push(cs['border' + side + 'Color']);
    });
    if (cs.outlineStyle && cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) out.push(cs.outlineColor);
    if (isSvg) {
      if (cs.fill && cs.fill !== 'none' && !/^url/.test(cs.fill)) out.push(cs.fill);
      if (cs.stroke && cs.stroke !== 'none' && !/^url/.test(cs.stroke) && parseFloat(cs.strokeWidth) > 0) out.push(cs.stroke);
    }
    return out.map(norm).filter(Boolean);
  }

  function mount(o) {
    o = o || {};
    var container = o.container, pfx = '--' + (o.prefix || 'fr') + '-';
    var F = typeof o.frost === 'function' ? o.frost : function () { return o.frost; };
    var isOpen = o.isOpen || function () { return !!(container && container.isConnected && container.getClientRects().length); };
    var html = document.documentElement, on = LS(LSKEY) !== 'off', dead = false;
    var label = null, shownAt = [0, 0], menu = null, menuBack = null, lastKey = '', frame = 0, pending = null;

    function target() { var f = F(); return o.target || (f && f.target) || html; }
    function roles() {
      var f = F();
      if (f && typeof f.roles === 'function') { try { return f.roles() || []; } catch (e) { return []; } }
      // fallback (a panel without roles()): the role list and the values painted on the target
      var G = root.FrostingGallery, list = G ? G.roles() : [], cs = getComputedStyle(target()), d = f && f.draft ? f.draft() : {};
      return list.map(function (r) { return { name: r.name, label: r.label, hex: (typeof d[r.name] === 'string' && d[r.name]) || cs.getPropertyValue(pfx + r.name).trim() }; });
    }
    function labelOf(name, list) {
      for (var i = 0; i < list.length; i++) if (list[i].name === name) return list[i].label || name;
      return name.replace(/-/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
    }
    function onPanel(el) { return !!(el && ((container && container.contains(el)) || (el.closest && el.closest('[data-fournee-panel]')))); }

    /* the role names an element wears: its own tag first, then colour matching up the tree */
    function match(el) {
      if (!el || !(el instanceof Element)) return [];
      var tagged = el.closest('[data-fr-role]');
      if (tagged) { var t = (tagged.getAttribute('data-fr-role') || '').split(/\s+/).filter(Boolean); if (t.length) return t; }
      var list = roles(), byHex = {};
      list.forEach(function (r) { var x = norm(r.hex); if (x) (byHex[x] = byHex[x] || []).push(r.name); });
      for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
        var got = [];
        colours(n).forEach(function (x) { (byHex[x] || []).forEach(function (name) { if (got.indexOf(name) < 0) got.push(name); }); });
        if (got.length) return got;
        if (n === html) break;
      }
      return [];
    }

    function showLabel(names, x, y) {
      var list = roles(), words = names.map(function (n) { return labelOf(n, list); });
      var text = words.slice(0, MAXNAMES).join(' · ') + (words.length > MAXNAMES ? ' · +' + (words.length - MAXNAMES) + ' more' : '');
      if (!label) {
        label = document.createElement('div'); label.className = 'mise-pointlabel'; label.setAttribute('aria-hidden', 'true'); label.setAttribute('data-fournee-panel', '');
      }
      if (!label.parentNode) document.body.appendChild(label);
      if (label.textContent !== text) label.textContent = text;
      shownAt = [root.scrollX, root.scrollY];
      var w = label.offsetWidth, h = label.offsetHeight, vw = html.clientWidth || innerWidth, vh = html.clientHeight || innerHeight, gap = 16;
      var lx = x + gap, ly = y + gap;
      if (lx + w > vw - 4) lx = x - gap - w;
      if (ly + h > vh - 4) ly = y - gap - h;
      label.style.left = Math.max(4, lx) + 'px'; label.style.top = Math.max(4, ly) + 'px';
    }
    function hideLabel() { if (label && label.parentNode) label.parentNode.removeChild(label); }
    function highlight(names) {
      var key = names ? names.join(' ') : '';
      if (key === lastKey) return; lastKey = key;
      var f = F(); if (!f || typeof f.highlight !== 'function') return;
      // the panel may scroll its row into view; the page itself must never move under the pointer
      var sx = root.scrollX, sy = root.scrollY;
      try { f.highlight(names && names.length ? names : null); } catch (e) { /* the panel's own problem */ }
      if (root.scrollX !== sx || root.scrollY !== sy) root.scrollTo(sx, sy);
    }
    function clear() { hideLabel(); highlight(null); }

    function live() { return on && !dead && isOpen() && !html.hasAttribute('data-fournee-peek'); }
    function run() {
      frame = 0; var e = pending; pending = null;
      if (!e || menu) return;
      if (!live()) return clear();
      var t = e.target;
      if (!(t instanceof Element) || onPanel(t)) return clear();
      var names = match(t);
      if (!names.length) return clear();
      showLabel(names, e.x, e.y); highlight(names);
    }
    // a left press starts hold-to-compare or a drag: the label goes at once, not on the next move
    function onDown(e) { if (e.button === 0 && label && label.parentNode) clear(); }
    function onMove(e) {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      if (e.buttons) { if (label && label.parentNode) clear(); return; }   // a button held down: hold to compare, a drag
      pending = { target: e.target, x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(run);
    }
    function onOut(e) { if (!e.relatedTarget) { pending = null; clear(); } }

    /* the chooser: several roles share this colour */
    function closeMenu(refocus) {
      if (!menu) return; var m = menu; menu = null;
      if (m.parentNode) m.parentNode.removeChild(m);
      document.removeEventListener('pointerdown', outside, true);
      if (refocus && menuBack && menuBack.focus) { try { menuBack.focus(); } catch (e) { /* gone */ } }
      menuBack = null;
    }
    function outside(e) { if (menu && !menu.contains(e.target)) closeMenu(false); }
    function pick(name, at) {
      var f = F(); if (!f) return;
      if (typeof f.openPicker === 'function') f.openPicker(name, at);
      else if (typeof f.focusRole === 'function') f.focusRole(name);
    }
    function openMenu(names, at) {
      closeMenu(false);
      var list = roles();
      menuBack = document.activeElement;
      menu = document.createElement('div');
      menu.className = 'mise-pointmenu'; menu.setAttribute('data-fournee-panel', ''); menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Which colour?');
      menu.innerHTML = '<p class="mise-pointmenu__q">Which colour?</p>';
      names.forEach(function (n) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'mise-pointmenu__item'; b.setAttribute('role', 'menuitem'); b.setAttribute('data-pointrole', n);
        var hx = ''; list.forEach(function (r) { if (r.name === n) hx = norm(r.hex) || ''; });
        var sw = document.createElement('span'); sw.className = 'mise-pointmenu__sw'; sw.setAttribute('aria-hidden', 'true'); sw.style.setProperty('background', 'var(' + pfx + n + ')');
        b.appendChild(sw); b.appendChild(document.createTextNode(labelOf(n, list))); if (hx) b.title = hx;
        menu.appendChild(b);
      });
      document.body.appendChild(menu);
      var w = menu.offsetWidth, h = menu.offsetHeight, vw = html.clientWidth || innerWidth, vh = html.clientHeight || innerHeight;
      menu.style.left = Math.max(4, Math.min(at.x, vw - w - 4)) + 'px'; menu.style.top = Math.max(4, Math.min(at.y, vh - h - 4)) + 'px';
      var m = menu, items = function () { return Array.prototype.slice.call(m.querySelectorAll('[data-pointrole]')); };
      m.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-pointrole]'); if (!b) return;
        var n = b.getAttribute('data-pointrole'); closeMenu(false); pick(n, at);
      });
      m.addEventListener('keydown', function (e) {
        if (menu !== m) return;
        var all = items(), i = all.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); all[(i + 1) % all.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); all[(i - 1 + all.length) % all.length].focus(); }
        else if (e.key === 'Home') { e.preventDefault(); all[0].focus(); }
        else if (e.key === 'End') { e.preventDefault(); all[all.length - 1].focus(); }
        else if (e.key === 'Tab') { closeMenu(false); }
      });
      setTimeout(function () { document.addEventListener('pointerdown', outside, true); }, 0);
      var first = items()[0]; if (first) first.focus();
    }
    function onMenu(e) {
      if (e.shiftKey || !live()) return;                                   // Shift: the browser's own menu; panel shut: never touched
      if (e.pointerType && e.pointerType !== 'mouse') return;
      var t = e.target; if (!(t instanceof Element) || onPanel(t)) return;
      var names = match(t); if (!names.length) return;
      e.preventDefault();
      var at = { x: e.clientX, y: e.clientY };
      clear();
      if (names.length === 1) pick(names[0], at); else openMenu(names, at);
    }
    // Esc with the menu open closes only the menu: taken at window capture, like the colour popover, so a drawer's Esc never sees it
    function onKey(e) { if (e.key === 'Escape' && menu) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); closeMenu(true); } }
    function onScroll(e) {   // the page scrolled under the pointer (the panel scrolling to a highlighted row doesn't count)
      var t = e && e.target; if (t && t.nodeType === 1 && onPanel(t)) return;
      if ((!t || t.nodeType !== 1) && root.scrollX === shownAt[0] && root.scrollY === shownAt[1]) return;   // put back by highlight()
      if (label && label.parentNode) clear();
    }
    function onBlur() { pending = null; clear(); }

    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('mouseout', onOut, true);
    document.addEventListener('contextmenu', onMenu, true);
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    root.addEventListener('blur', onBlur);

    return {
      match: match,
      enabled: function () { return on; },
      setEnabled: function (b) { on = !!b; if (!on) { pending = null; clear(); closeMenu(false); } },
      destroy: function () {
        if (dead) return; dead = true;
        if (frame) cancelAnimationFrame(frame);
        clear(); closeMenu(false); label = null;
        document.removeEventListener('pointermove', onMove, true);
        document.removeEventListener('pointerdown', onDown, true);
        document.removeEventListener('mouseout', onOut, true);
        document.removeEventListener('contextmenu', onMenu, true);
        window.removeEventListener('keydown', onKey, true);
        document.removeEventListener('scroll', onScroll, { capture: true, passive: true });
        root.removeEventListener('blur', onBlur);
      },
    };
  }

  var api = { mount: mount, norm: norm, KEY: LSKEY };
  root.KitchenPoint = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
