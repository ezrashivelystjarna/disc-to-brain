/* Fournée panel loader. Copied into an app as load-panel.js by delivery/scripts/vendor-panel.mjs.
   FourneePanel.load(baseUrl) → Promise: reads baseUrl + 'panel-files.json', adds its stylesheets, then loads its scripts
   one after another in order. An app that uses this never needs a new <script> tag when Fournée adds a file.
     <script src="/theme/panel/load-panel.js"></script>
     <script>FourneePanel.load('/theme/panel/').then(() => KitchenSteps.mount(...));</script>
   Resolves with the list it loaded; rejects (with the file named) if the list or a script fails to load.
   Loading twice with the same baseUrl reuses the first load. */
(function (root) {
  'use strict';
  var loads = {};

  function join(base, name) {
    if (!base) return name;
    return base.charAt(base.length - 1) === '/' ? base + name : base + '/' + name;
  }

  function addStyle(doc, href) {
    var links = doc.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < links.length; i++) if (links[i].getAttribute('href') === href) return;
    var l = doc.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.setAttribute('data-fournee-panel-file', '');
    doc.head.appendChild(l);
  }

  function addScript(doc, src) {
    return new Promise(function (resolve, reject) {
      var s = doc.createElement('script');
      s.src = src;
      s.async = false;
      s.setAttribute('data-fournee-panel-file', '');
      s.onload = function () { resolve(src); };
      s.onerror = function () { reject(new Error('Fournée panel: could not load ' + src)); };
      doc.head.appendChild(s);
    });
  }

  function load(baseUrl, opts) {
    opts = opts || {};
    var base = baseUrl == null ? '' : String(baseUrl);
    if (loads[base]) return loads[base];
    var doc = opts.document || root.document;
    var get = opts.fetch || root.fetch;
    var listUrl = join(base, 'panel-files.json');
    var p = Promise.resolve()
      .then(function () { return get(listUrl, { cache: 'no-cache' }); })
      .then(function (res) {
        if (!res || !res.ok) throw new Error('Fournée panel: could not read ' + listUrl + (res ? ' (' + res.status + ')' : ''));
        return res.json();
      })
      .then(function (list) {
        var styles = list.styles || [], scripts = list.scripts || [];
        styles.forEach(function (n) { addStyle(doc, join(base, n)); });
        return scripts.reduce(function (chain, n) {
          return chain.then(function () { return addScript(doc, join(base, n)); });
        }, Promise.resolve()).then(function () { return list; });
      });
    loads[base] = p;
    p.catch(function () { delete loads[base]; });
    return p;
  }

  var api = { load: load };
  root.FourneePanel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
