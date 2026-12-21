/* SPDX-License-Identifier: Apache-2.0
   Private admin page: Fournee settings button, right-hand drawer, the four-step panel.
   Same shape as Front Desk's fournee-panel.ts: the panel loads only when the drawer opens, its storage is text under
   short keys, Publish keeps the look as CSS (here: walkthrough/look.css, written by scripts/admin_server.py). */
(function () {
  'use strict';
  var BASE = 'vendor/panel/';
  // Same order as SCRIPTS in scripts/vendor_admin.mjs (a test keeps them in step); apply.js comes last.
  var SCRIPTS = ['tokens.js', 'readability.js', 'gallery.js', 'fills.js', 'store.js', 'panel.js', 'type-tokens.js', 'library.js',
    'fontface.js', 'typecheck.js', 'licence.js', 'fd-gallery.js', 'emit.js', 'recipe.js', 'fd-panel.js', 'sprinkles.js',
    'standards.js', 'pass.js', 'passview.js', 'shell.js', 'steps.js', 'apply.js'];
  var STYLES = ['panel.css', 'fd-panel.css', 'shell.css', 'passview.css'];
  var FONTS_ADMIN = '/walkthrough-admin/vendor/fontdant/fonts';   // where this page serves the whole font library
  var FONTS_PUBLIC = 'vendor/fontdant/fonts';                      // how walkthrough/look.css names the font files
  var DEFAULT_W = 840, MIN_W = 560, KEEP = 48;

  var $ = function (id) { return document.getElementById(id); };
  var btn = $('fournee-btn'), drawer = $('drawer'), scrim = $('scrim'), frame = $('preview'), statusEl = $('status');
  var loading = null, mounted = null, mounting = false;

  function say(msg, bad) { statusEl.textContent = msg; statusEl.classList.toggle('is-error', !!bad); }

  function addScript(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script'); s.src = src; s.async = false;
      s.onload = function () { ok(); }; s.onerror = function () { bad(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function loadPanel() {
    if (!loading) {
      loading = (function () {
        STYLES.forEach(function (c) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = BASE + c; document.head.appendChild(l); });
        return SCRIPTS.reduce(function (p, s) { return p.then(function () { return addScript(BASE + s); }); }, Promise.resolve());
      })().catch(function (e) { loading = null; throw e; });
    }
    return loading;
  }

  /* storage adapter: text under short keys in this browser's localStorage, promises both ways */
  var adapter = {
    get: function (k) { return Promise.resolve(localStorage.getItem('dtb:' + k)); },
    set: function (k, v) { localStorage.setItem('dtb:' + k, v); return Promise.resolve(); }
  };
  function hasSaved() { for (var i = 0; i < localStorage.length; i++) if (localStorage.key(i).indexOf('dtb:') === 0) return true; return false; }

  function previewDoc() { return frame.contentDocument; }
  function whenPreviewReady() {
    return new Promise(function (ok) {
      var d = frame.contentDocument;
      if (d && d.readyState === 'complete' && d.documentElement) return ok();
      frame.addEventListener('load', function () { ok(); }, { once: true });
    });
  }
  /* the type panel writes its live CSS into <style id="fontdant-live"> of this page; mirror it into the preview */
  function mirrorType(css) {
    var d = previewDoc(), s = d.getElementById('fontdant-live');
    if (!s) { s = d.createElement('style'); s.id = 'fontdant-live'; d.head.appendChild(s); }
    s.textContent = css;
  }
  /* put the published look back on the preview: drop the draft, reload from look.css */
  function restorePublished() {
    var own = document.getElementById('fontdant-live'); if (own) own.textContent = '';
    frame.contentWindow.location.reload();
  }

  function publish(steps) {
    var recipe = steps.recipe(), css;
    try { css = window.MiseApply.css(recipe, { baseUrl: FONTS_PUBLIC }); } catch (e) { say('Not published: ' + e.message, true); return; }
    var body = JSON.stringify({ files: { 'look.css': '/* The published look (written by the admin tool). Do not edit by hand. */\n' + css + '\n', 'look.json': JSON.stringify(recipe, null, 2) + '\n' } });
    fetch('/api/look', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'the tool said no (' + r.status + ')'); return j; }); })
      .then(function (j) { say('Published to walkthrough/look.css (fonts kept: ' + (j.fonts || []).join(', ') + '). The page you see is the published look.'); document.body.setAttribute('data-published', String(Date.now())); })
      .catch(function (e) { say('Not saved to the page: ' + e.message + '. Is the tool still running?', true); });
  }

  function mountSteps() {
    if (mounted || mounting) return;
    mounting = true;
    Promise.all([loadPanel(), whenPreviewReady()]).then(function () {
      var w = window, target = previewDoc().documentElement;
      var base = w.FrostingTokens.light;
      var holder = {};
      var steps = w.KitchenSteps.mount($('panel'), {
        colours: { store: w.FrostingStore.createStore(adapter, base), target: target },
        type: { store: w.FontdantPanel.createStore(adapter), fontShelf: w.FontdantPanel.createShelf(adapter), client: 'Disc to Brain',
                baseUrl: FONTS_ADMIN, metricsUrl: BASE + 'metrics.js', target: target, onApply: mirrorType },
        sprinkles: w.KitchenSprinkles.store(adapter),
        name: 'Disc to Brain', client: 'Disc to Brain',
        designColors: function () { return base; },
        handoff: true, handoffName: 'Disc to Brain look',
        onPublished: function () { publish(holder.steps); }
      });
      holder.steps = steps; mounted = steps;
      if (hasSaved()) return;
      return fetch('../walkthrough/look.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { if (j && j.frosting && steps.load) steps.load(j); }).catch(function () {});
    }).catch(function (e) { say('The settings panel did not load: ' + e.message, true); })
      .then(function () { mounting = false; });
  }

  /* ---- drawer ---- */
  var width = Math.max(MIN_W, parseInt(localStorage.getItem('dtb-drawer-w'), 10) || DEFAULT_W);
  function clamp(w) { return Math.round(Math.max(MIN_W, Math.min(w, window.innerWidth - KEEP))); }
  function setWidth(w) { width = clamp(w); drawer.style.width = width + 'px'; localStorage.setItem('dtb-drawer-w', String(width)); $('resize').setAttribute('aria-valuenow', String(width)); }
  function open() {
    setWidth(width); scrim.hidden = false; drawer.hidden = false; btn.setAttribute('aria-expanded', 'true');
    say(''); mountSteps(); $('close-btn').focus();
  }
  function close() {
    if (drawer.hidden) return;
    drawer.hidden = true; scrim.hidden = true; btn.setAttribute('aria-expanded', 'false');
    // closing without Publish: remove the draft, show the published look again, and start the panel fresh next time
    $('panel').textContent = ''; mounted = null; say('');
    restorePublished();
    btn.focus();
  }
  btn.addEventListener('click', open);
  $('close-btn').addEventListener('click', close);
  var downOnScrim = false;
  scrim.addEventListener('pointerdown', function () { downOnScrim = true; });
  document.addEventListener('pointerup', function () { setTimeout(function () { downOnScrim = false; }, 0); });
  scrim.addEventListener('click', function () { if (downOnScrim) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !drawer.hidden) close(); });

  var edge = $('resize'), dragging = false;
  edge.addEventListener('pointerdown', function (e) { if (e.button !== 0) return; e.preventDefault(); edge.setPointerCapture(e.pointerId); dragging = true; edge.classList.add('dragging'); document.body.classList.add('dragging-page'); });
  edge.addEventListener('pointermove', function (e) { if (dragging) setWidth(window.innerWidth - e.clientX); });
  function up(e) { dragging = false; edge.classList.remove('dragging'); document.body.classList.remove('dragging-page'); if (edge.hasPointerCapture(e.pointerId)) edge.releasePointerCapture(e.pointerId); }
  edge.addEventListener('pointerup', up); edge.addEventListener('pointercancel', up);
  edge.addEventListener('dblclick', function () { setWidth(DEFAULT_W); });
  edge.addEventListener('keydown', function (e) {
    var step = e.shiftKey ? 160 : 40;
    if (e.key === 'ArrowLeft') setWidth(width + step); else if (e.key === 'ArrowRight') setWidth(width - step);
    else if (e.key === 'Home') setWidth(MIN_W); else if (e.key === 'End') setWidth(window.innerWidth); else if (e.key === 'Enter') setWidth(DEFAULT_W);
    else return;
    e.preventDefault();
  });
  edge.setAttribute('aria-valuemin', String(MIN_W));
})();
