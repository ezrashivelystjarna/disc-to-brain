/* fontdant · the Fontdant tab
   Frosting's panel, mirrored for type: presets and your saved looks, ‹ › and 🎲 lucky, the mode, one picker per
   face slot (library shelves + this client's own fonts), text size, fine-tune dials, live preview on the page,
   Save draft / Publish / Reset, and Add a font. Every pick goes through FontdantCheck.fit, so floors, order and
   missing weights are fitted and badged, never saved silently. Frosted: --fr-* roles only (panel.css), and it
   reuses frosting's .fr-btn / .fr-pal__card styles when frosting's panel.css is on the page.

   Fine-tune (folded, closed by default) holds the whole scale (size steps, weights) and One style: a base style's face,
   weight, size, line spacing, letter spacing and case (As typed / UPPERCASE / lowercase / Each Word), written to
   look.roles. Clicking a line in the live preview opens it on that style; the summary counts the styles changed.

   mount(el, opts) → { ready, draft(), apply(look), refresh(), editStyle(name) }
     opts.store        a type store: FontdantPanel.createStore(adapter[, base]) (published / draft / favorites);
                       base = the project's own look (its recipe's fontdant half), what an empty store starts from
     opts.fontShelf    { load() → {id: entry}, save(map) } for added fonts; FontdantPanel.createShelf(adapter)
     opts.client       the recipe's client: added fonts are offered only in that client's recipes
     opts.baseUrl      where library font folders are served ('fonts')
     opts.metricsUrl   dist/metrics.js, loaded when Add a font opens
     opts.saveFontFile(file, name) → Promise<url>   optional; without it added files are kept as data: URLs
     opts.target       element that gets data-fd-mode (document.documentElement)
     opts.onChange(look), opts.onApply(css, look) (mirror the live CSS elsewhere), opts.flash(msg, isError)
     opts.onPublish() / opts.onReset() → Promise   optional: publish or reset other drafts with the type (Sprinkles)
     opts.steps        step 2 of the Fournée steps (KitchenSteps): type presets with 🎲 first, then Faces, Size, Mode and
                       Add a font; no Publish here (Expo publishes everything), so the steps call save() / publish()
   Plain script (window.FontdantPanel). Needs the fontdant scripts, KitchenStore and KitchenRecipe. */
(function (root) {
  'use strict';
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var SLOTS = ['display', 'text', 'mono'];
  var SLOT_LABEL = { display: 'Headings', text: 'Body', mono: 'Code' };
  /* a font the user added has no curated tab: its category says where it sits (brief rule 6) */
  var CATEGORY_TAB = { serif: 'serif', mono: 'mono' };
  var WEIGHT_WORDS = /[\s-]+(Thin|Hairline|ExtraLight|UltraLight|Light|Regular|Book|Normal|Medium|SemiBold|DemiBold|Bold|ExtraBold|UltraBold|Heavy|Black)?\s*(Italic|Oblique)?$/i;

  /* the type store: KitchenStore with fontdant's own keys; values are the recipe's fontdant half */
  function createStore(adapter, base) {
    var R = root.KitchenRecipe;
    return root.KitchenStore.createStore(adapter, {
      defaults: base ? R.cleanFontdant(base) : {},
      clean: function (v, d) { return R.cleanFontdant(v && typeof v === 'object' && Object.keys(v).length ? v : d); },   // nothing saved → the project's look
      keys: { theme: 'type', draft: 'type.draft', favorites: 'type.favorites' }, favoriteKey: 'look', favoriteName: 'Saved type',
    });
  }
  /* the shelf of added fonts, across clients: { id: entry } under 'type.fonts' */
  function createShelf(adapter) {
    return {
      load: function () { return adapter.get('type.fonts').then(function (raw) { var v = root.KitchenStore.parse(raw, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }); },
      save: function (map) { return adapter.set('type.fonts', JSON.stringify(map)); },
    };
  }
  function slug(s) { return String(s || 'font').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'font'; }
  function familyOf(name) { return String(name || '').replace(WEIGHT_WORDS, '').trim() || name; }
  function round(n, d) { var k = Math.pow(10, d || 2); return Math.round(n * k) / k; }

  function mount(el, opts) {
    opts = opts || {};
    var T = root.FontdantTokens, L = root.FontdantLibrary, F = root.FontdantFonts, C = root.FontdantCheck, G = root.FontdantGallery, E = root.FontdantEmit;
    var p = T.prefix, target = opts.target || document.documentElement, store = opts.store, shelfStore = opts.fontShelf;
    var state = { theme: {}, draft: {}, favorites: [], shelf: {}, notes: [], current: null, tab: {}, seen: {}, slot: 'display', style: 'heading' };
    var presets = G.presets();

    var tipi = function (t) { return '<button type="button" class="mise-tipi" aria-label="About this">i<span role="tooltip">' + esc(t) + '</span></button>'; };
    var pickerBox = '      <div class="fd-pick" data-pick data-slot="display" role="group" aria-label="Faces"></div>';
    /* the live preview. Each line names the style it shows (data-fd-role): clicking one opens Fine-tune on that style */
    var preview =
      '    <div class="fd-pal__preview" data-preview>' +
      '      <div class="' + p + '-eyebrow" data-fd-role="eyebrow">Today’s specials</div><div class="' + p + '-heading-xl" data-fd-role="heading">Corner Bakery opens at seven</div>' +
      '      <p class="' + p + '-body" data-fd-role="body">Our sourdough rests for two days before it is baked. Ask at the counter which loaves are still warm.</p>' +
      '      <p class="' + p + '-caption" data-fd-role="caption">Updated 8 Nov 2026 · prices include tax</p><div class="' + p + '-ui--button fd-pal__btnsample" data-fd-role="ui">Add to order</div> <code class="' + p + '-mono-inline" data-fd-role="mono">order #9f2c4b</code>' +
      '      <div class="' + p + '-metric" data-fd-role="metric">$1,284.50</div>' +
      '    </div>';
    /* Fine-tune, folded: the whole scale (size steps, weights) and one style at a time. Its summary says when styles are changed */
    var fine =
      '      <details class="fd-pal__fine" data-fine><summary>Fine-tune: size steps, weights and styles<span class="fd-pal__finesum" data-finesum></span></summary>' +
      '<h4 class="fd-pal__fineh">Whole scale</h4><div class="fd-pal__dials" data-dials></div>' +
      '<h4 class="fd-pal__fineh">One style ' + tipi('Change one style: its face, weight, size, line spacing, letter spacing and case. Clicking a line in the preview picks its style. A style\'s other sizes follow it, unless they set that field themselves.') + '</h4>' +
      '<div class="fd-styles" data-styles></div></details>';
    if (opts.steps) el.innerHTML =
      '<div class="fd-pal fd-pal--steps">' +
      '  <div hidden><button type="button" data-prev></button><button type="button" data-next></button><strong data-name></strong><span data-faces></span>' +
      '    <button type="button" data-save></button><button type="button" data-publish></button><button type="button" data-reset></button></div>' +
      '  <h3>Type presets ' + tipi('Pick a pairing to start from, or roll a random one with 🎲. Your saved looks come after the presets.') + '</h3>' +
      '  <div class="fd-pal__cards" data-cards role="list" aria-label="Type presets"></div>' +
      '  <h3>Faces</h3>' + pickerBox +
      '  <div class="fd-pal__grid">' +
      '    <div class="fd-pal__controls">' +
      '      <h3>Size</h3>' +
      '      <label class="fd-pal__row"><span class="fd-pal__label">Text size</span><input type="range" min="' + T.scalingRange[0] + '" max="' + T.scalingRange[1] + '" step="0.05" data-scaling><output data-scaling-out></output></label>' +
      fine +
      '      <h3>Mode</h3>' +
      '      <div class="fd-pal__row"><span class="fd-pal__label" id="fd-mode-l">Mode</span><div class="fd-seg" role="radiogroup" aria-labelledby="fd-mode-l" data-modes></div></div>' +
      '      <div class="fd-pal__notes" data-notes aria-live="polite"></div>' +
      '      <h3>Add a font</h3>' +
      '      <div class="fd-pal__actions"><button type="button" class="fr-btn fr-btn--ghost" data-add>＋ Add a font</button><button type="button" class="fr-btn fr-btn--ghost" data-fav>★ Save to my looks</button></div>' +
      '      <p class="fd-pal__flash" data-flash role="status"></p>' +
      '    </div>' + preview +
      '  </div>' +
      '  <section class="fd-add" data-addbox hidden aria-label="Add a font"></section>' +
      '</div>';
    else el.innerHTML =
      '<div class="fd-pal">' +
      '  <div class="fd-pal__top">' +
      '    <div class="fd-pal__nav"><button type="button" class="fr-btn fr-btn--ghost" aria-label="Previous look" data-prev>‹</button>' +
      '      <div class="fd-pal__now"><strong data-name>Your current type</strong><span class="fd-muted" data-faces></span></div>' +
      '      <button type="button" class="fr-btn fr-btn--ghost" aria-label="Next look" data-next>›</button></div>' +
      '    <button type="button" class="fr-btn" data-lucky>🎲 I\'m feeling lucky</button>' +
      '  </div>' +
      '  <div class="fd-pal__cards" data-cards role="list" aria-label="Type presets"></div>' +
      pickerBox +
      '  <div class="fd-pal__grid">' +
      '    <div class="fd-pal__controls">' +
      '      <div class="fd-pal__row"><span class="fd-pal__label" id="fd-mode-l">Mode</span><div class="fd-seg" role="radiogroup" aria-labelledby="fd-mode-l" data-modes></div></div>' +
      '      <label class="fd-pal__row"><span class="fd-pal__label">Text size</span><input type="range" min="' + T.scalingRange[0] + '" max="' + T.scalingRange[1] + '" step="0.05" data-scaling><output data-scaling-out></output></label>' +
      fine +
      '      <div class="fd-pal__notes" data-notes aria-live="polite"></div>' +
      '      <div class="fd-pal__actions"><button type="button" class="fr-btn fr-btn--ghost" data-save>Save draft</button><button type="button" class="fr-btn" data-publish>Publish</button>' +
      '        <button type="button" class="fr-btn fr-btn--ghost" data-fav>★ Save to my looks</button><button type="button" class="fr-btn fr-btn--ghost" data-add>＋ Add a font</button>' +
      '        <button type="button" class="fr-link" data-reset>Reset draft to defaults</button></div>' +
      '      <p class="fd-pal__flash" data-flash role="status"></p>' +
      '    </div>' + preview +
      '  </div>' +
      '  <section class="fd-add" data-addbox hidden aria-label="Add a font"></section>' +
      '</div>';
    var $ = function (s) { return el.querySelector(s); };
    var ui = { name: $('[data-name]'), faces: $('[data-faces]'), cards: $('[data-cards]'), modes: $('[data-modes]'), scaling: $('[data-scaling]'), scalingOut: $('[data-scaling-out]'), dials: $('[data-dials]'), styles: $('[data-styles]'), finesum: $('[data-finesum]'), fine: $('[data-fine]'), preview: $('[data-preview]'), notes: $('[data-notes]'), flash: $('[data-flash]'), add: $('[data-addbox]') };

    function flash(msg, isError) { ui.flash.textContent = msg; ui.flash.classList.toggle('is-error', !!isError); clearTimeout(flash.t); flash.t = setTimeout(function () { ui.flash.textContent = ''; }, isError ? 7000 : 3500); if (opts.flash) opts.flash(msg, isError); }
    function clientFonts() {
      var out = {}; Object.keys(state.shelf).forEach(function (id) { var e = state.shelf[id]; if (!e.client || !opts.client || String(e.client).toLowerCase() === String(opts.client).toLowerCase()) out[id] = e; });
      return out;
    }
    /* keep look.fonts to the added fonts the faces actually use */
    function withFonts(look) {
      var avail = clientFonts(), used = {};
      SLOTS.forEach(function (s) { var id = look.faces && look.faces[s]; if (id && (avail[id] || (look.fonts && look.fonts[id]))) used[id] = avail[id] || look.fonts[id]; });
      if (Object.keys(used).length) look.fonts = used; else delete look.fonts;
      return look;
    }
    function fitted(look) { var f = C.fit(withFonts(JSON.parse(JSON.stringify(look || {})))); state.notes = f.notes; return withFonts(f.look); }

    /* live preview: the same CSS the server emits before first paint */
    var live = document.getElementById('fontdant-live');
    if (!live) { live = document.createElement('style'); live.id = 'fontdant-live'; document.head.appendChild(live); }
    function apply(look) {
      live.textContent = E.css(look, { baseUrl: opts.baseUrl });
      E.kits(look).forEach(function (u) { if (!document.querySelector('link[href="' + u + '"]')) { var k = document.createElement('link'); k.rel = 'stylesheet'; k.href = u; document.head.appendChild(k); } });
      if (look.mode && look.mode !== T.defaultMode) target.setAttribute('data-' + p + '-mode', look.mode); else target.removeAttribute('data-' + p + '-mode');
      if (opts.onApply) opts.onApply(live.textContent, look);   // e.g. mirror into a preview iframe
      if (opts.onChange) opts.onChange(look);
    }
    /* card faces: one alias per preset display face, for the "Aa" samples */
    var cardCss = document.getElementById('fontdant-cards') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'fontdant-cards' }));
    function cardFaces() {
      var seen = {}, css = [];
      presets.map(function (x) { return x.look; }).concat(state.favorites.map(function (f) { return f.look; })).forEach(function (l) {
        var id = F.facesOf(l).display; if (seen[id] || !F.entryOf(id)) return; seen[id] = 1; css.push(F.faceBlocks(id, 'display', { baseUrl: opts.baseUrl, display: 'swap' }).css);
      });
      cardCss.textContent = css.join('\n');
    }
    function famName(id) { var e = F.entryOf(id); return e ? e.family : id; }
    function card(item, i, kind) {
      var f = F.facesOf(item.look), on = state.current && state.current.kind === kind && state.current.i === i;
      return '<button type="button" role="listitem" class="fd-card" aria-pressed="' + on + '" data-fd' + kind + '="' + i + '">' +
        '<b class="fd-card__aa" style="font-family:' + esc(F.faceStack(f.display, 'display')) + '">Aa</b><span class="fd-card__name">' + esc(item.name) + '</span>' +
        '<span class="fd-card__faces">' + esc(famName(f.display) + (f.text !== f.display ? ' / ' + famName(f.text) : '')) + (item.look.mode === 'dense' ? ' · dense' : '') + '</span></button>';
    }
    function paintCards() {
      var lucky = opts.steps ? '<button type="button" role="listitem" class="fd-card fd-card--lucky" aria-pressed="' + !!(state.current && state.current.kind === 'lucky') + '" data-lucky>' +
        '<b class="fd-card__aa" aria-hidden="true">🎲</b><span class="fd-card__name">I\'m feeling lucky</span><span class="fd-card__faces">A random pairing</span></button>' : '';
      ui.cards.innerHTML = lucky + presets.map(function (x, i) { return card(x, i, 'pick'); }).join('') + state.favorites.map(function (x, i) { return card(x, i, 'favpick'); }).join('');
    }
    /* the face pickers: per slot an ARIA tablist over preview cards. Only the open tab's cards are drawn, and their
       @font-face blocks are added when the tab is first opened, so ~60 families are never loaded up front. */
    var pickCss = document.getElementById('fontdant-picker') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'fontdant-picker' }));
    var pickLoaded = {};
    function tabOf(id) {
      var e = L.fonts[id] || clientFonts()[id]; if (!e) return null;
      return e.tab || CATEGORY_TAB[e.category] || 'sans';
    }
    function slotTabs(slot) { return Object.keys(L.tabs || {}).filter(function (t) { return L.tabs[t].slots.indexOf(slot) >= 0; }); }
    /* the fonts of one tab that can serve one slot: the library's, then this client's own */
    function tabFonts(slot, tab) {
      var out = [], own = clientFonts();
      Object.keys(L.fonts).forEach(function (id) { var e = L.fonts[id]; if (e.tab === tab && e.slots.indexOf(slot) >= 0) out.push({ e: e, own: false }); });
      Object.keys(own).forEach(function (id) { var e = own[id]; if (!L.fonts[id] && tabOf(id) === tab && (e.slots || []).indexOf(slot) >= 0) out.push({ e: e, own: true }); });
      return out;
    }
    function withOwn(fn) {   // the face helpers only know this client's added fonts through F.use
      var prev = F.clientFonts(); F.use(Object.assign({}, prev, clientFonts()));
      try { return fn(); } finally { F.use(prev); }
    }
    function loadTab(slot, tab) {
      var key = slot + '/' + tab; if (pickLoaded[key]) return; pickLoaded[key] = 1;
      withOwn(function () {
        var css = pickCss.textContent ? [pickCss.textContent] : [];
        tabFonts(slot, tab).forEach(function (x) { css.push(F.faceBlocks(x.e.id, slot, { baseUrl: opts.baseUrl, display: 'swap' }).css); });
        pickCss.textContent = css.join('\n');
      });
    }
    function faceCard(x, slot, cur) {
      var e = x.e, stack = withOwn(function () { return F.faceStack(e.id, slot); });
      return '<button type="button" class="fd-face" data-face="' + esc(e.id) + '" aria-pressed="' + (e.id === cur) + '">' +
        '<b class="fd-face__aa" aria-hidden="true" style="font-family:' + esc(stack) + '">Aa Gg</b>' +
        '<span class="fd-face__name" style="font-family:' + esc(stack) + '">' + esc(e.family) + (x.own || e.lucky ? '' : ' <i class="fd-face__maybe">(maybe)</i>') + '</span></button>';
    }
    /* library cards first, then this client's own fonts in a labelled group */
    function panelCards(slot, tab, cur) {
      var all = tabFonts(slot, tab), lib = all.filter(function (x) { return !x.own; }), mine = all.filter(function (x) { return x.own; });
      var gid = 'fd-g-' + slot + '-' + tab;
      return lib.map(function (x) { return faceCard(x, slot, cur); }).join('') + (mine.length ?
        '<div class="fd-pick__own" role="group" aria-labelledby="' + gid + '"><span class="fd-pick__own-h" id="' + gid + '">Your fonts' + (opts.client ? ' · ' + esc(opts.client) : '') + '</span>' +
        mine.map(function (x) { return faceCard(x, slot, cur); }).join('') + '</div>' : '');
    }
    /* the one Faces picker: "Choosing for" (Headings, Body, Code) over one row of four tabs over a grid of cards.
       A tab the chosen slot cannot use stays visible but disabled. state.slot is the slot a card click sets. */
    function paintPickers() {
      var active = document.activeElement, box = active && el.contains(active) && active.closest('.fd-pick'), keep = null;
      if (box) keep = active.hasAttribute('data-face') ? '[data-face="' + active.getAttribute('data-face') + '"]' : active.hasAttribute('data-tab') ? '[data-tab="' + active.getAttribute('data-tab') + '"]' : active.hasAttribute('data-dice') ? '[data-dice]' : active.hasAttribute('data-slotsel') ? '[data-slotsel="' + active.getAttribute('data-slotsel') + '"]' : null;
      var faces = F.facesOf(state.draft), slot = state.slot, cur = faces[slot], tabs = slotTabs(slot), all = Object.keys(L.tabs || {});
      SLOTS.forEach(function (s) {   // a new face in any slot: that slot's tab follows it
        if (state.seen[s] !== faces[s]) { state.seen[s] = faces[s]; var home = tabOf(faces[s]); if (slotTabs(s).indexOf(home) >= 0) state.tab[s] = home; }
        if (slotTabs(s).indexOf(state.tab[s]) < 0) state.tab[s] = slotTabs(s)[0];
      });
      var open = state.tab[slot]; loadTab(slot, open);
      var who = withOwn(function () { return SLOTS.map(function (s) { return famName(faces[s]); }); });
      var head = '<div class="fd-pick__for"><span class="fd-pal__label" id="fd-for">Choosing for</span><div class="fd-seg fd-pick__slots" role="radiogroup" aria-labelledby="fd-for">' + SLOTS.map(function (s, i) {
        return '<button type="button" role="radio" data-slotsel="' + s + '" aria-checked="' + (s === slot) + '"><span>' + SLOT_LABEL[s] + '</span><small>' + esc(who[i]) + '</small></button>';
      }).join('') + '</div></div>' +
        '<div class="fd-pick__head"><div class="fd-pick__tabs" role="tablist" aria-labelledby="fd-for">' + all.map(function (t) {
          var ok = tabs.indexOf(t) >= 0;
          return '<button type="button" role="tab" class="fd-pick__tab" id="fd-t-' + t + '" data-tab="' + t + '" aria-selected="' + (t === open) + '" aria-controls="fd-p" tabindex="' + (t === open ? 0 : -1) + '"' +
            (ok ? '' : ' aria-disabled="true" title="' + esc(SLOT_LABEL[slot] + ' cannot use ' + L.tabs[t].label + ' fonts') + '"') + '>' + esc(L.tabs[t].label) + '</button>';
        }).join('') +
        '<button type="button" class="fr-btn fr-btn--ghost fd-pick__dice" data-dice aria-label="Pick a random ' + esc(L.tabs[open].label) + ' font for ' + SLOT_LABEL[slot] + '">🎲</button></div></div>';
      var panel = '<div class="fd-pick__panel" role="tabpanel" id="fd-p" aria-labelledby="fd-t-' + open + '">' + panelCards(slot, open, cur) + '</div>';
      var pick = $('[data-pick]'); pick.setAttribute('data-slot', slot); pick.innerHTML = head + panel;
      if (keep) { var again = $('[data-pick] ' + keep); if (again) again.focus(); }
    }
    /* 🎲 in a tab: any library font of this tab for this slot (lucky flag ignored), still licence-filtered */
    function rollTab(slot, tab) {
      var cur = F.facesOf(state.draft)[slot], ctx = { client: opts.client, domain: opts.domain };
      var ids = tabFonts(slot, tab).filter(function (x) { return !x.own && (!root.FontdantLicence || root.FontdantLicence.covers(x.e, ctx)); }).map(function (x) { return x.e.id; });
      var pool = ids.length > 1 ? ids.filter(function (id) { return id !== cur; }) : ids;
      if (!pool.length) { flash('Nothing to roll in ' + L.tabs[tab].label + ' for this project.', true); return; }
      pickFace(slot, pool[Math.floor(Math.random() * pool.length)]);
    }
    function pickFace(slot, id) { var d = JSON.parse(JSON.stringify(state.draft)); d.faces = d.faces || {}; d.faces[slot] = id; wear(d); }
    function paintDials() {
      var R = C.resolve(state.draft);
      ui.dials.innerHTML = '<div class="fd-pal__dialgrid">' + T.stepOrder.map(function (s) {
        return '<label><span>' + esc(s) + '</span><input type="number" min="8" max="96" step="1" value="' + round(R.stepPx[s], 1) + '" data-step="' + esc(s) + '" aria-label="size step ' + esc(s) + ' in px"> px</label>';
      }).join('') + '</div><div class="fd-pal__dialgrid">' + Object.keys(T.weights).filter(function (k) { return k !== 'about'; }).map(function (k) {
        return '<label><span>' + esc(k) + '</span><select data-weight="' + esc(k) + '">' + [300, 400, 500, 600, 700, 800, 900].map(function (w) { return '<option' + (w === R.weights[k] ? ' selected' : '') + '>' + w + '</option>'; }).join('') + '</select></label>';
      }).join('') + '</div>';
    }
    /* ── One style (inside Fine-tune) ── a base style's face, weight, size, line spacing, letter spacing and case, written
       to look.roles[name] the way a hand-edited recipe would. A field set back to the default is no override. Its steps
       and variants follow it unless they set the field themselves (resolve and cssVars), and the editor says which don't. */
    var CASES = [['none', 'As typed'], ['upper', 'UPPERCASE'], ['lower', 'lowercase'], ['capitalize', 'Each Word']];
    var FIELD_LABEL = { face: 'Face', weight: 'Weight', size: 'Size', leading: 'Line spacing', tracking: 'Letter spacing', case: 'Case' };
    function coreRoles() { return T.roles.filter(function (r) { return !r.extension; }); }
    function roleOf(name) { return coreRoles().filter(function (r) { return r.name === name; })[0] || null; }
    function familyKeys(role) {   // the recipe keys that belong to a base style: itself, its steps, its variants
      return [role.name].concat(Object.keys(role.steps || {}).concat(Object.keys(role.variants || {})).map(function (k) { return role.name + '-' + k; }));
    }
    function changedRoles(look) {
      var r = (look && look.roles) || {};
      return coreRoles().filter(function (role) { return familyKeys(role).some(function (k) { return r[k] && Object.keys(r[k]).length; }); });
    }
    function styleValues(s) {   // a resolved style as the editor's field values
      return { face: s.face, weight: s.weightDial || s.weight, size: s.step || '', leading: Number(s.leading), tracking: isNaN(s.trackingEm) ? 0 : s.trackingEm, case: s.case || 'none' };
    }
    function capital(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
    function paintStyles() {
      if (!ui.styles) return;
      var active = document.activeElement, keep = active && ui.styles.contains(active) ? (active.getAttribute('data-rolefield') ? '[data-rolefield="' + active.getAttribute('data-rolefield') + '"]' : active.getAttribute('data-stylerole') ? '[data-stylerole="' + active.getAttribute('data-stylerole') + '"]' : null) : null;
      var role = roleOf(state.style) || coreRoles()[0]; state.style = role.name;
      var R = C.resolve(state.draft), plain = JSON.parse(JSON.stringify(state.draft)); delete plain.roles;
      var R0 = C.resolve(plain), find = function (res) { return res.styles.filter(function (x) { return x.name === role.name; })[0]; };
      var v = styleValues(find(R)), v0 = styleValues(find(R0)), own = ((state.draft.roles || {})[role.name]) || {};
      var changed = changedRoles(state.draft), faces = F.facesOf(state.draft);
      var n = changed.length;
      ui.finesum.textContent = n ? ' · ' + n + (n === 1 ? ' style' : ' styles') + ' changed' : '';
      // which of this style's sizes keep their own value for a field (so a change here does not reach them)
      var keepOwn = function (f) {
        var key = f === 'weight' ? 'weight' : f;
        return Object.keys(role.steps || {}).filter(function (k) { return key in (role.steps[k] || {}) && k !== role.defaultStep; }).concat(Object.keys(role.variants || {}).filter(function (k) { return key in (role.variants[k] || {}); }));
      };
      var opt = function (list, cur) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); };
      var wk = Object.keys(T.weights).filter(function (k) { return k !== 'about'; });
      var weights = wk.map(function (k) { return [k, capital(k) + ' · ' + R.weights[k]]; });
      if (typeof v.weight === 'number' && wk.indexOf(v.weight) < 0) weights.push([v.weight, String(v.weight)]);
      var sizes = T.stepOrder.map(function (k) { return [k, k + ' · ' + round(R.stepPx[k], 0) + 'px']; });
      if (!v.size) sizes.unshift(['', 'Its own size (' + find(R).sizeExpr + ')']);
      var control = function (f, html) {
        var on = f in own, others = keepOwn(f);
        return '<label class="fd-styles__f' + (on ? ' is-changed' : '') + '"><span class="fd-pal__label">' + FIELD_LABEL[f] + (on ? ' <b class="fd-styles__dot" aria-label="changed">●</b>' : '') + '</span>' + html +
          (on ? '<button type="button" class="fr-link fd-styles__undo" data-fieldreset="' + f + '" aria-label="Put ' + FIELD_LABEL[f].toLowerCase() + ' back to ' + esc(String(f === 'tracking' ? v0[f] + ' em' : v0[f])) + '">↺</button>' : '') +
          (others.length ? '<small class="fd-styles__keep">' + esc(others.join(', ')) + (others.length === 1 ? ' keeps its own' : ' keep their own') + '</small>' : '') + '</label>';
      };
      ui.styles.innerHTML =
        '<div class="fd-styles__roles" role="group" aria-label="Style">' + coreRoles().map(function (r) {
          var on = changed.indexOf(r) >= 0;
          return '<button type="button" class="fd-styles__role" data-stylerole="' + esc(r.name) + '" aria-pressed="' + (r.name === role.name) + '">' + esc(r.label || r.name) + (on ? ' <span class="fd-styles__dot" aria-label="changed">●</span>' : '') + '</button>';
        }).join('') + '</div>' +
        '<p class="fd-styles__use">' + esc(role.use || '') + '</p>' +
        '<div class="fd-styles__fields">' +
        control('face', '<select data-rolefield="face">' + opt(SLOTS.map(function (sl) { return [sl, SLOT_LABEL[sl] + ' · ' + withOwn(function () { return famName(faces[sl]); })]; }), v.face) + '</select>') +
        control('weight', '<select data-rolefield="weight">' + opt(weights, v.weight) + '</select>') +
        control('size', '<select data-rolefield="size">' + opt(sizes, v.size) + '</select>') +
        control('leading', '<input type="number" min="0.8" max="2.5" step="0.05" value="' + round(v.leading, 2) + '" data-rolefield="leading">') +
        control('tracking', '<span class="fd-styles__unit"><input type="number" min="-0.1" max="0.3" step="0.01" value="' + round(v.tracking, 3) + '" data-rolefield="tracking"> em</span>') +
        control('case', '<select data-rolefield="case">' + opt(CASES, v.case) + '</select>') +
        '</div>' + styleChecks() +
        '<div class="fd-styles__acts"><button type="button" class="fr-link" data-stylereset' + (changed.indexOf(role) >= 0 ? '' : ' disabled') + '>Back to default for ' + esc(role.label || role.name) + '</button>' +
        (n ? '<button type="button" class="fr-link" data-stylesreset>Reset all styles</button>' : '') + '</div>';
      if (keep) { var again = ui.styles.querySelector(keep); if (again) again.focus(); }
    }
    /* the readability checks that fail for this look, in plain words, so a style change that breaks one says so here */
    function styleChecks() {
      var bad = C.check(state.draft).filter(function (c) { return !c.ok && !c.pending; });
      return bad.length ? '<ul class="fd-styles__checks" aria-live="polite">' + bad.map(function (c) { return '<li data-level="' + esc(c.level) + '">' + esc(c.label) + (c.detail ? ': ' + esc(c.detail) : '') + '</li>'; }).join('') + '</ul>' : '';
    }
    function setStyleField(field, raw) {
      var role = roleOf(state.style); if (!role) return;
      var d = JSON.parse(JSON.stringify(state.draft)), plain = JSON.parse(JSON.stringify(state.draft)); delete plain.roles;
      var v0 = styleValues(C.resolve(plain).styles.filter(function (x) { return x.name === role.name; })[0]);
      var val = raw;
      if (field === 'weight') val = /^\d+$/.test(raw) ? Number(raw) : raw;
      if (field === 'leading') { val = Number(raw); if (!(val > 0)) return; }
      if (field === 'tracking') { val = Number(raw); if (isNaN(val)) return; }
      d.roles = d.roles || {}; var o = d.roles[role.name] = d.roles[role.name] || {};
      var same = field === 'leading' || field === 'tracking' ? Math.abs(val - v0[field]) < 1e-9 : String(val) === String(v0[field]);
      if (same || val === '') delete o[field]; else o[field] = field === 'tracking' ? (val === 0 ? '0' : round(val, 3) + 'em') : val;
      if (!Object.keys(o).length) delete d.roles[role.name];
      if (!Object.keys(d.roles).length) delete d.roles;
      wear(d, state.current);
    }
    function resetStyles(all) {
      var d = JSON.parse(JSON.stringify(state.draft)); if (!d.roles) return;
      if (all) delete d.roles;
      else { familyKeys(roleOf(state.style)).forEach(function (k) { delete d.roles[k]; }); if (!Object.keys(d.roles).length) delete d.roles; }
      wear(d, state.current);
    }
    function openStyle(name) {
      if (!roleOf(name)) return;
      state.style = name; if (ui.fine) ui.fine.open = true; paintStyles();
      var first = ui.styles.querySelector('[data-rolefield]'); if (first) { first.focus({ preventScroll: true }); ui.styles.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    }
    function paint() {
      var d = state.draft, f = F.facesOf(d), mode = d.mode || T.defaultMode;
      ui.name.textContent = state.current ? (state.current.kind === 'pick' ? presets[state.current.i].name : (state.favorites[state.current.i] || {}).name || 'Your look') : 'Your current type';
      ui.faces.textContent = famName(f.display) + ' · ' + famName(f.text) + ' · ' + famName(f.mono);
      ui.modes.innerHTML = Object.keys(T.modes).map(function (m) { return '<button type="button" role="radio" aria-checked="' + (m === mode) + '" data-mode="' + esc(m) + '">' + esc(m.charAt(0).toUpperCase() + m.slice(1)) + '</button>'; }).join('');
      paintPickers();
      ui.scaling.value = d.scaling == null ? 1 : d.scaling; ui.scalingOut.textContent = Number(ui.scaling.value).toFixed(2) + '×';
      ui.notes.innerHTML = state.notes.map(function (n) { return '<span class="fd-tag">' + esc(n) + '</span>'; }).join('');
      paintCards(); paintDials(); paintStyles();
    }
    function wear(look, current) { state.draft = fitted(look); state.current = current || null; apply(state.draft); paint(); }

    el.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t || !el.contains(t)) return;
      if (t.hasAttribute('data-fdpick')) { var i = +t.getAttribute('data-fdpick'); wear(presets[i].look, { kind: 'pick', i: i }); }
      else if (t.hasAttribute('data-fdfavpick')) { var j = +t.getAttribute('data-fdfavpick'); wear(state.favorites[j].look, { kind: 'favpick', i: j }); }
      else if (t.hasAttribute('data-next') || t.hasAttribute('data-prev')) {
        var n = presets.length, at = state.current && state.current.kind === 'pick' ? state.current.i : -1;
        var k = ((at + (t.hasAttribute('data-next') ? 1 : -1)) % n + n) % n; wear(presets[k].look, { kind: 'pick', i: k });
      }
      else if (t.hasAttribute('data-lucky')) { var l = G.lucky({ client: opts.client, domain: opts.domain }); wear(l.look, { kind: 'lucky' }); state.notes = ['🎲 rolled ' + famName(l.look.faces.display) + ' / ' + famName(l.look.faces.text) + ' / ' + famName(l.look.faces.mono)].concat(l.notes); paint(); }
      else if (t.hasAttribute('data-mode')) { var d = JSON.parse(JSON.stringify(state.draft)); d.mode = t.getAttribute('data-mode'); if (d.mode === T.defaultMode) delete d.mode; if (d.dials) delete d.dials.steps; wear(d, state.current); }
      else if (t.hasAttribute('data-save')) store.saveDraft(state.draft).then(function () { flash('Draft saved.'); }, function (err) { flash('Could not save: ' + err.message, true); });
      else if (t.hasAttribute('data-publish')) store.saveDraft(state.draft).then(function () { return store.publish(); }).then(function () { return opts.onPublish && opts.onPublish(); }).then(function () { state.theme = JSON.parse(JSON.stringify(state.draft)); flash('Published. Visitors see this type now.'); }, function (err) { flash('Could not publish: ' + err.message, true); });
      else if (t.hasAttribute('data-reset')) resetDraft().then(function () { flash('Draft reset to the default type.'); });
      else if (t.hasAttribute('data-fav')) {
        var name = (state.current && state.current.kind === 'pick' ? presets[state.current.i].name + ' (mine)' : 'Saved type ' + (state.favorites.length + 1));
        store.saveFavorites(state.favorites.concat([{ name: name, look: state.draft }])).then(function (list) { state.favorites = list; cardFaces(); paint(); flash('Saved to your looks.'); });
      }
      else if (t.hasAttribute('data-add')) openAdd();
      else if (t.hasAttribute('data-face')) pickFace(t.closest('.fd-pick').getAttribute('data-slot'), t.getAttribute('data-face'));
      else if (t.hasAttribute('data-slotsel')) { state.slot = t.getAttribute('data-slotsel'); paintPickers(); }
      else if (t.hasAttribute('data-tab')) { if (t.getAttribute('aria-disabled') === 'true') return; var sl = t.closest('.fd-pick').getAttribute('data-slot'); state.tab[sl] = t.getAttribute('data-tab'); paintPickers(); }
      else if (t.hasAttribute('data-stylerole')) { state.style = t.getAttribute('data-stylerole'); paintStyles(); }
      else if (t.hasAttribute('data-fieldreset')) { var f0 = t.getAttribute('data-fieldreset'), d0 = JSON.parse(JSON.stringify(state.draft)); if (d0.roles && d0.roles[state.style]) { delete d0.roles[state.style][f0]; if (!Object.keys(d0.roles[state.style]).length) delete d0.roles[state.style]; if (!Object.keys(d0.roles).length) delete d0.roles; wear(d0, state.current); } var back = ui.styles.querySelector('[data-rolefield="' + f0 + '"]'); if (back) back.focus(); }
      else if (t.hasAttribute('data-stylereset')) resetStyles(false);
      else if (t.hasAttribute('data-stylesreset')) resetStyles(true);
      else if (t.hasAttribute('data-dice')) { var sl2 = t.closest('.fd-pick').getAttribute('data-slot'); rollTab(sl2, state.tab[sl2]); }
    });
    el.addEventListener('keydown', function (e) {   // the tablist's arrow keys (wrapping), Home and End; focus follows the tab
      var t = e.target.closest && e.target.closest('[role="tab"]'); if (!t || !el.contains(t) || t.getAttribute('aria-disabled') === 'true') return;
      var tabs = [].slice.call(t.parentNode.querySelectorAll('[role="tab"]:not([aria-disabled="true"])')), i = tabs.indexOf(t), n = tabs.length;
      var to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (to < 0) return; e.preventDefault();
      var sl = t.closest('.fd-pick').getAttribute('data-slot'); state.tab[sl] = tabs[to].getAttribute('data-tab'); paintPickers();
      $('[data-pick] [data-tab="' + state.tab[sl] + '"]').focus();
    });
    el.addEventListener('change', function (e) {
      var t = e.target, d = JSON.parse(JSON.stringify(state.draft));
      if (t.hasAttribute('data-step')) { d.dials = d.dials || {}; d.dials.steps = d.dials.steps || {}; d.dials.steps[t.getAttribute('data-step')] = round(Number(t.value) / 16 / (d.scaling || 1), 4) + 'rem'; wear(d, state.current); }
      else if (t.hasAttribute('data-rolefield')) setStyleField(t.getAttribute('data-rolefield'), t.value);
      else if (t.hasAttribute('data-weight')) { d.dials = d.dials || {}; d.dials.weights = d.dials.weights || {}; d.dials.weights[t.getAttribute('data-weight')] = Number(t.value); wear(d, state.current); }
    });
    // the preview is the way in: a line names its style, and clicking it opens Fine-tune on that style
    if (ui.preview) {
      ui.preview.addEventListener('click', function (e) { var r = e.target.closest && e.target.closest('[data-fd-role]'); if (r) openStyle(r.getAttribute('data-fd-role')); });
      [].forEach.call(ui.preview.querySelectorAll('[data-fd-role]'), function (n) { var r = roleOf(n.getAttribute('data-fd-role')); n.title = 'Edit this style' + (r ? ': ' + (r.label || r.name) : ''); });
    }
    ui.scaling.addEventListener('input', function () { var d = JSON.parse(JSON.stringify(state.draft)); var v = Number(ui.scaling.value); if (v === 1) delete d.scaling; else d.scaling = v; wear(d, state.current); });

    /* ── Add a font ── 1 drop files or a kit id · 2 read metrics · 3 licence (optional, H3) · 4 add */
    var pending = null;
    function loadMetrics() {
      if (root.FontdantMetrics) return Promise.resolve(root.FontdantMetrics);
      return new Promise(function (ok, bad) {
        var s = document.createElement('script'); s.src = opts.metricsUrl || 'dist/metrics.js';
        s.onload = function () { ok(root.FontdantMetrics); }; s.onerror = function () { bad(new Error('could not load the font reader')); }; document.head.appendChild(s);
      });
    }
    function openAdd() {
      ui.add.hidden = false; pending = null;
      ui.add.innerHTML = '<div class="fd-add__head"><h3>Add a font</h3><button type="button" class="fr-btn fr-btn--ghost" data-add-close aria-label="Close Add a font">✕</button></div>' +
        '<ol class="fd-add__steps">' +
        '<li><strong>Drop the font files</strong> (.woff2, .woff, .ttf, .otf; several weights at once)<label class="fd-add__drop" data-drop><input type="file" multiple accept=".woff2,.woff,.ttf,.otf" data-add-files><span>Drop files here or click to choose</span></label>' +
        '<p class="fd-muted">or an Adobe Fonts kit: <input type="text" data-kit placeholder="kit id" size="10"> <input type="text" data-kit-family placeholder="family name" size="16"> <button type="button" class="fr-btn fr-btn--ghost" data-kit-go>Use kit</button></p></li>' +
        '<li data-add-read><strong>Read automatically</strong><p class="fd-muted">Metrics, weights and the fit appear here.</p></li>' +
        '<li><strong>Licence</strong> <span class="fd-muted">(all optional)</span><div class="fd-add__lic">' +
        '<label>Client <input type="text" data-lic="client" value="' + esc(opts.client || '') + '"></label>' +
        '<label>Licence <select data-lic="id"><option value="commercial">Commercial / own licence</option><option value="OFL-1.1">Open (OFL)</option><option value="unknown">Not sure</option></select></label>' +
        '<label>Licensee <input type="text" data-lic="licensee" value="' + esc(opts.client || '') + '"></label>' +
        '<label>Domains <input type="text" data-lic="domains" placeholder="example.com, shop.example.com"></label>' +
        '<label>Self-hosting <select data-lic="self_host"><option value="allowed">allowed</option><option value="forbidden">not allowed</option></select></label>' +
        '<label>Fit (metric overrides) <select data-lic="metric"><option value="allowed">allowed</option><option value="forbidden">not allowed</option></select></label>' +
        '<label>Expires <input type="date" data-lic="expires"></label>' +
        '<label>Proof (link or note) <input type="text" data-lic="proof"></label></div>' +
        '<p class="fd-muted">You only add fonts you hold, so blanks are fine. Using it for another client later shows a warning, not a block.</p></li>' +
        '<li><strong>Add</strong><p class="fd-muted" data-add-scope>Offered only in ' + esc(opts.client || 'this project') + '’s recipes. Lucky never picks it.</p><button type="button" class="fr-btn" data-add-go disabled>Add font</button></li></ol>';
    }
    function closeAdd() { ui.add.hidden = true; ui.add.innerHTML = ''; pending = null; }
    function readFiles(files) {
      var read = ui.add.querySelector('[data-add-read]');
      read.innerHTML = '<strong>Read automatically</strong><p class="fd-muted">Reading ' + files.length + ' file(s)…</p>';
      return loadMetrics().then(function (M) {
        return Promise.all([].map.call(files, function (file) {
          return file.arrayBuffer().then(function (buf) { var m = M.fromBuffer(buf); return { file: file, buf: buf, m: m }; });
        })).then(function (items) {
          // a variable file covers the static files of its style, so those are left out (#3)
          var plan = M.planFiles(items.map(function (x) { return { name: x.file.name, metrics: x.m, bytes: x.file.size }; }));
          var fam = familyOf(plan.metrics.names.family), base = plan.metrics;
          var entry = M.makeEntry({ id: 'own', family: fam, files: plan.files, metrics: plan.metrics, shelf: 'own' });
          pending = { items: plan.used.map(function (i) { return items[i]; }), entry: entry };
          var fileWeight = {}; plan.files.forEach(function (f) { fileWeight[f.file] = f.weight.replace(' ', '–'); });
          var k = { display: F.fitFactor(entry, 'display'), text: F.fitFactor(entry, 'text') };
          read.innerHTML = '<strong>Read automatically</strong><dl class="fd-add__kv">' +
            '<dt>Family</dt><dd><input type="text" data-add-family value="' + esc(fam) + '"></dd>' +
            '<dt>Files</dt><dd>' + items.map(function (x, i) { return plan.dropped.indexOf(i) >= 0 ? '<span class="fd-muted">' + esc(x.file.name) + ' (not used: the variable file covers it)</span>'
              : esc(x.file.name) + ' (' + (x.m.axes.wght ? 'variable ' : '') + fileWeight[x.file.name] + (x.m.italic ? ' italic' : '') + ')'; }).join('<br>') + '</dd>' +
            '<dt>Weights</dt><dd>' + esc(entry.weights.kind === 'variable' ? entry.weights.min + '–' + entry.weights.max : entry.weights.available.join(', ')) + '</dd>' +
            '<dt>Cap / x</dt><dd>' + round(base.ratios.cap, 3) + ' / ' + round(base.ratios.x, 3) + ' → fit ×' + round(k.display) + ' (display), ×' + round(k.text) + ' (text)</dd>' +
            '<dt>Offered for</dt><dd>' + esc(entry.slots.join(', ')) + (entry.slots.indexOf('text') < 0 && entry.category !== 'mono' ? ' (the text slot needs weights 400–700)' : '') + '</dd>' +
            '<dt>Metrics</dt><dd>' + (base.metricTablesDisagree ? '<span class="fd-tag">hhea and typo differ: fit uses hhea (F5)</span>' : 'hhea = typo ✓') + '</dd>' +
            '<dt>Fallback</dt><dd>' + esc((L.systemFallbacks[entry.fallback] || {}).family || 'generic') + ', metric-matched</dd></dl>';
          ui.add.querySelector('[data-add-go]').disabled = false;
        });
      }).catch(function (err) { read.innerHTML = '<strong>Read automatically</strong><p class="fd-pal__flash is-error">Could not read that file: ' + esc(err.message) + '</p>'; });
    }
    function dataUrl(file) { return new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = function () { bad(r.error); }; r.readAsDataURL(file); }); }
    function lic() { var v = function (k) { var i = ui.add.querySelector('[data-lic="' + k + '"]'); return i ? i.value.trim() : ''; };
      var domains = v('domains') ? v('domains').split(/[\s,]+/).filter(Boolean) : null;
      return { client: v('client') || null, licence: { id: v('id') || 'unknown', licensee: v('licensee') || null, domains: domains, self_host: v('self_host') || 'allowed', modify: { subset: null, convert: null, metric_override_css: v('metric') || 'allowed', rename_required: null }, term: v('expires') ? { type: 'term', expires: v('expires') } : { type: null }, proof: v('proof') || null, checked: new Date().toISOString().slice(0, 10), uses: ['web'] } };
    }
    function addFont() {
      if (!pending) return;
      var fam = (ui.add.querySelector('[data-add-family]') || {}).value || pending.entry.family, l = lic();
      var id = slug(fam); if (L.fonts[id]) id += '-own'; while (state.shelf[id] && state.shelf[id].client !== l.client) id += '-2';
      var save = opts.saveFontFile || function (file) { return dataUrl(file); };
      return Promise.all(pending.items.map(function (x) { return save(x.file, id + '/' + x.file.name); })).then(function (urls) {
        var e = JSON.parse(JSON.stringify(pending.entry));
        e.id = id; e.family = fam; e.added = true; e.client = l.client; e.provider = opts.saveFontFile ? 'own file (served)' : 'own file (inline)';
        e.files.forEach(function (f, i) { f.src = urls[i]; });
        e.licence = Object.assign(e.licence, l.licence);
        state.shelf[id] = e;
        return (shelfStore ? shelfStore.save(state.shelf) : Promise.resolve()).then(function () {
          closeAdd(); paint();
          flash('Added ' + fam + '. Pick it under “Your fonts”' + (l.client ? ' (' + l.client + ' only)' : '') + '.');
          return e;
        });
      }).catch(function (err) { flash('Could not add the font: ' + err.message, true); });
    }
    /* an Adobe Fonts kit: no files to read, so metrics are measured from the rendered family once the kit loads */
    function addKit() {
      var kit = ui.add.querySelector('[data-kit]').value.trim(), fam = ui.add.querySelector('[data-kit-family]').value.trim();
      if (!/^[a-z0-9]{5,10}$/i.test(kit) || !fam) { flash('Enter the kit id and the family name.', true); return; }
      var link = document.createElement('link'); link.rel = 'stylesheet'; link.href = 'https://use.typekit.net/' + kit + '.css'; document.head.appendChild(link);
      (document.fonts ? document.fonts.load('700 40px "' + fam + '"').then(function () { return document.fonts.load('400 40px "' + fam + '"'); }) : Promise.resolve()).then(function () {
        var m = measure(fam), l = lic(), id = slug(fam) + '-kit';
        var e = { id: id, family: fam, shelf: 'own', slots: ['display', 'text'], lucky: false, category: 'sans', fallback: 'sans', provider: 'adobe-kit', kit: kit, variable: false, added: true, client: l.client,
          files: [], weights: { kind: 'static', available: [400, 500, 600, 700, 800] }, italics: { kind: 'none', available: [] }, axes: {}, metrics: m, licence: Object.assign({ id: 'adobe-fonts', licensee: l.client, self_host: 'forbidden' }, l.licence, { self_host: 'forbidden' }), note: 'Adobe Fonts kit: loads from Adobe, may flash' };
        state.shelf[id] = e;
        return (shelfStore ? shelfStore.save(state.shelf) : Promise.resolve()).then(function () { closeAdd(); paint(); flash('Added ' + fam + ' from the Adobe kit (may flash: it loads from Adobe).'); });
      });
    }
    function measure(fam) {
      var c = document.createElement('canvas').getContext('2d'), size = 200; c.font = '400 ' + size + 'px "' + fam + '"';
      var H = c.measureText('H'), x = c.measureText('x'), sample = c.measureText('the quick brown fox jumps over a lazy dog'), M = c.measureText('Hxg');
      var asc = (M.fontBoundingBoxAscent || H.actualBoundingBoxAscent * 1.35) / size, desc = (M.fontBoundingBoxDescent || size * 0.25) / size;
      return { names: { family: fam }, unitsPerEm: 1000, hhea: { ascent: round(asc * 1000, 0), descent: -round(desc * 1000, 0), lineGap: 0 }, typo: {}, win: {}, metricTablesDisagree: false, axes: {},
        ratios: { cap: round(H.actualBoundingBoxAscent / size, 4), x: round(x.actualBoundingBoxAscent / size, 4), xWidthAvg: round(sample.width / 41 / size, 4), ascent: round(asc, 4), descent: round(desc, 4), lineGap: 0 }, measured: 'canvas' };
    }
    ui.add.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.hasAttribute('data-add-close')) closeAdd(); else if (t.hasAttribute('data-add-go')) addFont(); else if (t.hasAttribute('data-kit-go')) addKit();
    });
    ui.add.addEventListener('change', function (e) { if (e.target.hasAttribute('data-add-files') && e.target.files.length) readFiles(e.target.files); });
    ui.add.addEventListener('dragover', function (e) { if (e.target.closest('[data-drop]')) { e.preventDefault(); } });
    ui.add.addEventListener('drop', function (e) { if (e.target.closest('[data-drop]') && e.dataTransfer.files.length) { e.preventDefault(); readFiles(e.dataTransfer.files); } });

    function resetDraft() { return store.reset().then(function () { return !opts.steps && opts.onReset && opts.onReset(); }).then(function () { wear({}); }); }
    var ready = Promise.all([store.load(), shelfStore ? shelfStore.load() : Promise.resolve({})]).then(function (r) {
      state.favorites = r[0].favorites; state.shelf = r[1] || {};
      state.theme = withFonts(C.fit(withFonts(JSON.parse(JSON.stringify(r[0].theme || {})))).look);   // fitted like the draft, so an untouched look isn't 'pending'
      cardFaces(); wear(r[0].draft);
    });
    /* the steps drive the panel from outside: Expo saves and publishes, a Fix link opens the size controls */
    function save() { return store.saveDraft(state.draft); }
    function publish() { return save().then(function () { return store.publish(); }).then(function () { state.theme = JSON.parse(JSON.stringify(state.draft)); }); }
    function focus() {
      var fine = el.querySelector('[data-fine]'), box = el.querySelector('.fd-pal__controls'); if (fine) fine.open = true;
      if (box) { box.classList.add('is-flash'); box.scrollIntoView({ block: 'start', behavior: 'smooth' }); clearTimeout(focus.t); focus.t = setTimeout(function () { box.classList.remove('is-flash'); }, 4000); }
    }
    /* paintLook(look): the look's type on the page and nothing else (no state, no onChange), for hold to compare */
    function paintLook(look) {
      live.textContent = E.css(look || {}, { baseUrl: opts.baseUrl });
      if (look && look.mode && look.mode !== T.defaultMode) target.setAttribute('data-' + p + '-mode', look.mode); else target.removeAttribute('data-' + p + '-mode');
    }
    return { ready: ready, paintLook: paintLook, published: function () { return state.theme; }, target: target, modeAttr: 'data-' + p + '-mode', draft: function () { return state.draft; }, apply: apply, wear: wear, addFont: addFont, refresh: paint, shelf: function () { return state.shelf; },
      save: save, publish: publish, reset: resetDraft, focus: focus, editStyle: openStyle, pending: function () { return stable(state.draft) !== stable(state.theme); } };
    function stable(v) { return JSON.stringify(v, function (k, x) { return x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce(function (o, key) { o[key] = x[key]; return o; }, {}) : x; }); }
  }

  var api = { mount: mount, createStore: createStore, createShelf: createShelf, familyOf: familyOf };
  root.FontdantPanel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
