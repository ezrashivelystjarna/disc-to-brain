/* Fournée update dot (v1.8, spec C3). Browser IIFE, global FourneeUpdate.
   FourneeUpdate.version            the Fournée version this copy is (a test keeps it equal to the root package.json)
   FourneeUpdate.check(opts)        → Promise<{ current, latest, newer, url } | null>; never rejects
   FourneeUpdate.mount(el, opts)    appends "Fournée 1.x is out" (with a dot) to el, only when a newer release is out → { destroy }
   Asks GitHub's latest-release API at most once a day (cached in localStorage 'fournee.update'), and is silent when offline,
   rate-limited or blocked. Turn it off with opts.off, or localStorage 'fournee.update.off' = '1'.
   opts (all optional): off, current (compare as this version), fetch, storage, now (ms), maxAge (ms, default a day), api (URL). */
(function (root) {
  'use strict';
  var VERSION = '1.8.1';
  var API = 'https://api.github.com/repos/fournee/fournee/releases/latest';
  var KEY = 'fournee.update', OFF = 'fournee.update.off', DAY = 24 * 60 * 60 * 1000;

  /** '1.8.0', 'v1.8.0', '1.9.0-beta.1' → { nums: [1,8,0], pre: ['beta', 1] }, else null. */
  function parse(v) {
    var m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    return {
      nums: [+m[1], +m[2], +m[3]],
      pre: m[4] ? m[4].split('.').map(function (p) { return /^\d+$/.test(p) ? +p : p; }) : []
    };
  }

  /** Semver order: -1, 0 or 1; null if either is not a version. */
  function compare(a, b) {
    var x = parse(a), y = parse(b);
    if (!x || !y) return null;
    for (var i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] < y.nums[i] ? -1 : 1;
    if (!x.pre.length && !y.pre.length) return 0;
    if (!x.pre.length) return 1;           // 1.8.0 is after 1.8.0-beta
    if (!y.pre.length) return -1;
    for (var j = 0; j < Math.max(x.pre.length, y.pre.length); j++) {
      var p = x.pre[j], q = y.pre[j];
      if (p === undefined) return -1;
      if (q === undefined) return 1;
      if (p === q) continue;
      var pn = typeof p === 'number', qn = typeof q === 'number';
      if (pn && qn) return p < q ? -1 : 1;
      if (pn) return -1;
      if (qn) return 1;
      return p < q ? -1 : 1;
    }
    return 0;
  }

  function storageOf(opts) {
    if (opts && 'storage' in opts) return opts.storage;
    try { return root.localStorage || null; } catch (e) { return null; }
  }
  function read(store, key) { try { return store ? store.getItem(key) : null; } catch (e) { return null; } }
  function write(store, key, val) { try { if (store) store.setItem(key, val); } catch (e) { /* private mode, quota */ } }

  function isOff(opts) {
    if (opts && opts.off) return true;
    return read(storageOf(opts), OFF) === '1';
  }

  function result(current, tag, url) {
    if (!tag) return null;
    var c = compare(tag, current);
    if (c === null) return null;
    return { current: current, latest: String(tag).replace(/^v/, ''), newer: c > 0, url: url || 'https://github.com/fournee/fournee/releases' };
  }

  function check(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      try {
        if (isOff(opts)) return resolve(null);
        var current = opts.current || VERSION;
        var store = storageOf(opts);
        var now = typeof opts.now === 'number' ? opts.now : Date.now();
        var maxAge = typeof opts.maxAge === 'number' ? opts.maxAge : DAY;
        var cached = null;
        try { cached = JSON.parse(read(store, KEY) || 'null'); } catch (e) { cached = null; }
        if (cached && typeof cached.at === 'number' && now - cached.at >= 0 && now - cached.at < maxAge) {
          return resolve(result(current, cached.tag, cached.url));
        }
        var get = opts.fetch || root.fetch;
        if (typeof get !== 'function') return resolve(null);
        Promise.resolve()
          .then(function () { return get.call(root, opts.api || API, { headers: { Accept: 'application/vnd.github+json' } }); })
          .then(function (res) {
            if (!res || !res.ok) {
              // rate-limited or refused: remember the try (keeping any earlier answer), so we wait a day before asking again
              if (res && res.status) write(store, KEY, JSON.stringify({ at: now, tag: cached && cached.tag, url: cached && cached.url }));
              return resolve(null);
            }
            return res.json().then(function (rel) {
              if (!rel || !rel.tag_name || rel.draft || rel.prerelease) return resolve(null);
              write(store, KEY, JSON.stringify({ at: now, tag: rel.tag_name, url: rel.html_url }));
              resolve(result(current, rel.tag_name, rel.html_url));
            });
          })
          .catch(function () { resolve(null); });   // offline: say nothing, ask again next load
      } catch (e) {
        resolve(null);
      }
    });
  }

  /** "1.9" for 1.9.0, "1.9.1" for a patch. */
  function label(v) {
    var p = parse(v);
    if (!p) return String(v);
    return p.nums[2] === 0 && !p.pre.length ? p.nums[0] + '.' + p.nums[1] : String(v).replace(/^v/, '');
  }

  function mount(el, opts) {
    var done = false, node = null;
    var handle = {
      destroy: function () {
        done = true;
        if (node && node.parentNode) node.parentNode.removeChild(node);
        node = null;
      }
    };
    if (!el) return handle;
    check(opts).then(function (r) {
      try {
        if (done || !r || !r.newer) return;
        var doc = el.ownerDocument || root.document;
        var a = doc.createElement('a');
        a.className = 'fournee-update';
        a.href = r.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.title = 'You have Fournée ' + r.current + '. See what is new in ' + r.latest + '.';
        var dot = doc.createElement('span');
        dot.className = 'fournee-update__dot';
        dot.setAttribute('aria-hidden', 'true');
        a.appendChild(dot);
        a.appendChild(doc.createTextNode('Fournée ' + label(r.latest) + ' is out'));
        el.appendChild(a);
        node = a;
      } catch (e) { /* never break the panel */ }
    });
    return handle;
  }

  var api = { version: VERSION, check: check, mount: mount, compare: compare, parse: parse, CACHE_KEY: KEY, OFF_KEY: OFF };
  root.FourneeUpdate = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
