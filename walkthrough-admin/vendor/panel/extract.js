/* frosting · the picture reader (v1.9)
   Reads the main colours out of a logo, screenshot or picture, in the browser: nothing is uploaded.
   fromPixels() is pure maths (Node-testable); fromImage() draws the picture on a small canvas and calls it.
   Loaded as a plain script (window.FrostingExtract) or require()-able from Node. No dependencies.

   How a picture is read:
   1. Pixels with alpha below 0.5 are dropped.
   2. When the four corners agree (within ΔE 3), that colour is the backdrop and every pixel within ΔE 3 of it
      is set aside. A near-white or near-black neutral backdrop is paper and is not returned (unless it is the
      only colour); any other backdrop (a navy, say) is the design's background and comes back as a chip.
   3. The rest is grouped with OKLab k-means (k = 8, deterministic seeding from the heaviest colour).
   4. Small groups that sit between two bigger ones are anti-aliased edges and are dropped.
   5. Near-identical groups are merged, specks under 1% dropped, then the closest are merged down to `max`.
   6. Guesses: a dark or light area over 45% that really fills the picture (reaches all four sides) is 'bg';
      of the others, the most saturated is 'a' and the next 'b'. Any further chips have guess null.
   ΔE here is OKLab distance × 100. */
(function (root) {
  'use strict';

  var K = 8, BACKDROP_DE = 3, SAME_DE = 6, EDGE_DE = 5, SPECK = 0.01, FILL = 0.45;
  var MAX_BYTES = 10 * 1024 * 1024, MAX_WIDTH = 256;

  /* ── colour maths ── */
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function oklab(r, g, b) {
    r = lin(r); g = lin(g); b = lin(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
      m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
      s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
  }
  function dE(p, q) { var a = p[0] - q[0], b = p[1] - q[1], c = p[2] - q[2]; return Math.sqrt(a * a + b * b + c * c) * 100; }
  function chroma(p) { return Math.sqrt(p[1] * p[1] + p[2] * p[2]); }
  function toHex(rgb) {
    return '#' + rgb.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join('').toUpperCase();
  }
  // distance (ΔE) from p to the segment a→b, counting only the middle of it (t in 0.05..0.95); Infinity outside
  function toSegment(p, a, b) {
    var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    if (!len) return Infinity;
    var t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / len;
    if (t < 0.05 || t > 0.95) return Infinity;
    return dE(p, [a[0] + t * d[0], a[1] + t * d[1], a[2] + t * d[2]]);
  }
  function isPaper(lab) { return chroma(lab) < 0.03 && (lab[0] > 0.9 || lab[0] < 0.2); }

  /* ── groups: a group is a set of colour bins with their pixel counts ── */
  function group(bins, idx) {
    var w = 0, L = 0, A = 0, B = 0, sides = [0, 0, 0, 0], best = idx[0];
    idx.forEach(function (i) {
      var b = bins[i]; w += b.n; L += b.lab[0] * b.n; A += b.lab[1] * b.n; B += b.lab[2] * b.n;
      for (var s = 0; s < 4; s++) sides[s] += b.sides[s];
      if (b.n > bins[best].n) best = i;
    });
    var top = bins[best];
    return { idx: idx, n: w, lab: [L / w, A / w, B / w], sides: sides, hex: toHex([top.r / top.n, top.g / top.n, top.b / top.n]) };
  }
  function merge(bins, g, h) { return group(bins, g.idx.concat(h.idx)); }

  function kmeans(bins) {
    var k = Math.min(K, bins.length), seeds = [], i, j;
    // deterministic seeding: the heaviest bin, then each time the bin with the most weight × distance² to the seeds
    var first = 0;
    for (i = 1; i < bins.length; i++) if (bins[i].n > bins[first].n) first = i;
    seeds.push(bins[first].lab);
    var near = bins.map(function (b) { return dE(b.lab, seeds[0]); });
    while (seeds.length < k) {
      var pick = -1, score = 0;
      for (i = 0; i < bins.length; i++) { var sc = bins[i].n * near[i] * near[i]; if (sc > score) { score = sc; pick = i; } }
      if (pick < 0) break;
      seeds.push(bins[pick].lab);
      for (i = 0; i < bins.length; i++) near[i] = Math.min(near[i], dE(bins[i].lab, bins[pick].lab));
    }
    // Lloyd's iterations on flat arrays with squared distances (a noisy photo can have ~30 000 bins)
    var nb = bins.length, kc = seeds.length, P = new Float64Array(nb * 3), W = new Float64Array(nb), C = new Float64Array(kc * 3), assign = new Int32Array(nb).fill(-1);
    for (i = 0; i < nb; i++) { P[i * 3] = bins[i].lab[0]; P[i * 3 + 1] = bins[i].lab[1]; P[i * 3 + 2] = bins[i].lab[2]; W[i] = bins[i].n; }
    for (j = 0; j < kc; j++) { C[j * 3] = seeds[j][0]; C[j * 3 + 1] = seeds[j][1]; C[j * 3 + 2] = seeds[j][2]; }
    var acc = new Float64Array(kc * 4);
    for (var it = 0; it < 24; it++) {
      var moved = false;
      for (i = 0; i < nb; i++) {
        var bi = 0, bd = Infinity, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        for (j = 0; j < kc; j++) {
          var dx = x - C[j * 3], dy = y - C[j * 3 + 1], dz = z - C[j * 3 + 2], d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; bi = j; }
        }
        if (assign[i] !== bi) { assign[i] = bi; moved = true; }
      }
      if (!moved) break;
      acc.fill(0);
      for (i = 0; i < nb; i++) {
        var a = assign[i] * 4, n = W[i];
        acc[a] += P[i * 3] * n; acc[a + 1] += P[i * 3 + 1] * n; acc[a + 2] += P[i * 3 + 2] * n; acc[a + 3] += n;
      }
      for (j = 0; j < kc; j++) if (acc[j * 4 + 3]) { C[j * 3] = acc[j * 4] / acc[j * 4 + 3]; C[j * 3 + 1] = acc[j * 4 + 1] / acc[j * 4 + 3]; C[j * 3 + 2] = acc[j * 4 + 2] / acc[j * 4 + 3]; }
    }
    var centres = seeds;
    var lists = centres.map(function () { return []; });
    for (i = 0; i < bins.length; i++) lists[assign[i]].push(i);
    return lists.filter(function (l) { return l.length; }).map(function (l) { return group(bins, l); });
  }

  // reaches all four sides: at least a fifth of each side's counted pixels
  function fills(g, sideTotals) {
    for (var s = 0; s < 4; s++) if (!sideTotals[s] || g.sides[s] < sideTotals[s] * 0.2) return false;
    return true;
  }

  /* ── the reader ── */
  function fromPixels(data, width, height, opts) {
    opts = opts || {};
    var max = Math.max(1, Math.min(K, Math.round(opts.max || 5)));
    width = width | 0; height = height | 0;
    if (!data || width <= 0 || height <= 0 || data.length < width * height * 4) throw new Error('FrostingExtract.fromPixels needs RGBA pixels and their width and height');
    var cache = new Map();
    function labAt(o) {
      var key = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2], v = cache.get(key);
      if (!v) { v = oklab(data[o], data[o + 1], data[o + 2]); cache.set(key, v); }
      return v;
    }

    // the backdrop: the four corners, if they are opaque and agree
    var cornerOffs = [0, (width - 1) * 4, (height - 1) * width * 4, ((height - 1) * width + width - 1) * 4], backdrop = null;
    if (cornerOffs.every(function (o) { return data[o + 3] >= 128; })) {
      var cl = cornerOffs.map(labAt), agree = true;
      for (var a = 0; a < 4; a++) for (var b = a + 1; b < 4; b++) if (dE(cl[a], cl[b]) > BACKDROP_DE) agree = false;
      if (agree) {
        backdrop = { lab: [0, 1, 2].map(function (c) { return (cl[0][c] + cl[1][c] + cl[2][c] + cl[3][c]) / 4; }), n: 0, r: 0, g: 0, b: 0, sides: [0, 0, 0, 0] };
      }
    }

    // bin the rest by 5-bit RGB, keeping counts, RGB sums and how often each bin touches each side
    var binMap = new Map(), bins = [], sideTotals = [0, 0, 0, 0];
    for (var y = 0; y < height; y++) {
      for (var x = 0; x < width; x++) {
        var o = (y * width + x) * 4;
        if (data[o + 3] < 128) continue;
        var side0 = y === 0, side1 = y === height - 1, side2 = x === 0, side3 = x === width - 1;
        if (side0) sideTotals[0]++; if (side1) sideTotals[1]++; if (side2) sideTotals[2]++; if (side3) sideTotals[3]++;
        var lab = labAt(o), into;
        if (backdrop && dE(lab, backdrop.lab) <= BACKDROP_DE) into = backdrop;
        else {
          var key = ((data[o] >> 3) << 10) | ((data[o + 1] >> 3) << 5) | (data[o + 2] >> 3);
          into = binMap.get(key);
          if (!into) { into = { n: 0, r: 0, g: 0, b: 0, sides: [0, 0, 0, 0] }; binMap.set(key, into); bins.push(into); }
        }
        into.n++; into.r += data[o]; into.g += data[o + 1]; into.b += data[o + 2];
        if (side0) into.sides[0]++; if (side1) into.sides[1]++; if (side2) into.sides[2]++; if (side3) into.sides[3]++;
      }
    }
    bins.forEach(function (b) { b.lab = oklab(b.r / b.n, b.g / b.n, b.b / b.n); });
    var bd = null;
    if (backdrop && backdrop.n) {
      bd = { idx: [], n: backdrop.n, lab: backdrop.lab, sides: backdrop.sides, hex: toHex([backdrop.r / backdrop.n, backdrop.g / backdrop.n, backdrop.b / backdrop.n]), backdrop: true };
    }
    if (!bins.length) return bd ? [{ hex: bd.hex, share: 1, guess: 'bg' }] : [];

    var groups = kmeans(bins), i, j;

    // anti-aliased edges: a small group lying between two bigger ones (or a bigger one and the backdrop)
    var ends = bd ? groups.concat([bd]) : groups;
    groups = groups.filter(function (g) {
      for (var p = 0; p < ends.length; p++) for (var q = p + 1; q < ends.length; q++) {
        var P = ends[p], Q = ends[q];
        if (P === g || Q === g) continue;
        if (g.n < 0.5 * Math.min(P.n, Q.n) && toSegment(g.lab, P.lab, Q.lab) < EDGE_DE) return false;
      }
      return true;
    });

    function closest() {
      var bi = -1, bj = -1, best = Infinity;
      for (i = 0; i < groups.length; i++) for (j = i + 1; j < groups.length; j++) {
        var d = dE(groups[i].lab, groups[j].lab); if (d < best) { best = d; bi = i; bj = j; }
      }
      return { i: bi, j: bj, d: best };
    }
    function mergeAt(c) { var m = merge(bins, groups[c.i], groups[c.j]); groups.splice(c.j, 1); groups[c.i] = m; }
    // the same ink with noise is one ink
    for (var c = closest(); c.i >= 0 && c.d < SAME_DE; c = closest()) mergeAt(c);
    // specks
    var total = groups.reduce(function (s, g) { return s + g.n; }, 0) + (bd ? bd.n : 0);
    var big = groups.filter(function (g) { return g.n >= total * SPECK; });
    if (big.length) groups = big;

    // the backdrop comes back only if it is not paper (or nothing else is left)
    // a near-black backdrop that fills the picture is a dark site's background, not paper: it comes back
    var keepBd = bd && (!groups.length || !isPaper(bd.lab) || (bd.lab[0] < 0.2 && bd.n / total > FILL));
    while (groups.length + (keepBd ? 1 : 0) > max && groups.length > 1) mergeAt(closest());
    if (keepBd && groups.length + 1 > max) keepBd = false;   // max 1 and a backdrop: the ink wins
    var all = keepBd ? groups.concat([bd]) : groups.slice();
    var sum = all.reduce(function (s, g) { return s + g.n; }, 0);
    all.sort(function (p, q) { return q.n - p.n || (p.hex < q.hex ? -1 : 1); });

    // guesses
    var bgGroup = null;
    for (i = 0; i < all.length && !bgGroup; i++) {
      var g = all[i];
      if (g.n / sum <= FILL) break;
      var darkOrLight = g.lab[0] < 0.4 || g.lab[0] > 0.85;
      if ((g.backdrop || darkOrLight) && fills(g, sideTotals)) bgGroup = g;
    }
    if (all.length === 1 && all[0].backdrop) bgGroup = all[0];
    var rest = all.filter(function (g) { return g !== bgGroup; })
      .sort(function (p, q) { return chroma(q.lab) - chroma(p.lab) || q.n - p.n; });
    var guess = new Map();
    if (bgGroup) guess.set(bgGroup, 'bg');
    if (rest[0]) guess.set(rest[0], 'a');
    if (rest[1]) guess.set(rest[1], 'b');

    return all.map(function (g) {
      return { hex: g.hex, share: Math.round(g.n / sum * 1000) / 1000, guess: guess.has(g) ? guess.get(g) : null };
    });
  }

  /* ── from a picture: an <img>, canvas, ImageBitmap, Blob/File or URL ── */
  function fail(msg) { return Promise.reject(new Error(msg)); }
  function checkBlob(blob) {
    if (blob.size > MAX_BYTES) return 'That file is over 10 MB. Try a smaller picture or a screenshot of the logo.';
    if (blob.type && !/^image\//.test(blob.type)) return 'That file is not a picture. Use a PNG, JPEG, WebP, GIF or SVG.';
    if (!blob.type) return 'That file is not a picture. Use a PNG, JPEG, WebP, GIF or SVG.';
    return '';
  }
  function decode(blob) {
    var msg = 'That picture could not be read. It may be damaged, or in a format this browser cannot open.';
    var hasImg = typeof document !== 'undefined' && typeof Image !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL;
    // through a blob: address; a strict Content-Security-Policy (img-src without blob:) refuses it
    function viaImg() {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(blob), img = new Image();
        img.onload = function () { resolve({ src: img, w: img.naturalWidth || img.width, h: img.naturalHeight || img.height, done: function () { URL.revokeObjectURL(url); } }); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error(msg)); };
        img.src = url;
      });
    }
    // straight from the bytes: no address, so no CSP rule applies (PNG, JPEG, WebP, GIF; not SVG), so it goes first
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(blob).then(function (bm) { return { src: bm, w: bm.width, h: bm.height, done: function () { if (bm.close) bm.close(); } }; },
        function () { if (hasImg) return viaImg(); throw new Error(msg); });
    }
    if (hasImg) return viaImg();
    return fail('Pictures cannot be read here: this browser has no canvas.');
  }
  function draw(pic, opts) {
    if (!pic.w || !pic.h) { pic.done(); throw new Error('That picture is empty.'); }
    var w = Math.min(MAX_WIDTH, pic.w), h = Math.max(1, Math.round(pic.h * w / pic.w)), canvas;
    if (typeof document !== 'undefined') { canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; }
    else if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(w, h);
    else { pic.done(); throw new Error('Pictures cannot be read here: this browser has no canvas.'); }
    var ctx = canvas.getContext('2d', { willReadFrequently: true }), pixels;
    try {
      ctx.drawImage(pic.src, 0, 0, w, h);
      pixels = ctx.getImageData(0, 0, w, h).data;
    } catch (e) {
      throw new Error(e && e.name === 'SecurityError'
        ? 'That picture comes from another site that does not allow reading it. Save it and drop the file, or use a screenshot.'
        : 'That picture could not be read.');
    } finally { pic.done(); }
    return fromPixels(pixels, w, h, opts);
  }
  function fromImage(source, opts) {
    try {
      if (!source) return fail('No picture was given.');
      if (typeof source === 'string') {
        if (typeof fetch !== 'function') return fail('Pictures cannot be fetched here.');
        return fetch(source).then(function (r) {
          if (!r.ok) throw new Error('That picture could not be fetched (' + r.status + ').');
          return r.blob();
        }, function () {
          throw new Error('That picture could not be fetched. The site may not allow it: save it and drop the file, or use a screenshot.');
        }).then(function (blob) { return fromImage(blob, opts); });
      }
      if (typeof Blob !== 'undefined' && source instanceof Blob) {
        var bad = checkBlob(source);
        if (bad) return fail(bad);
        return decode(source).then(function (pic) { return draw(pic, opts); });
      }
      var w = source.naturalWidth || source.videoWidth || source.width, h = source.naturalHeight || source.videoHeight || source.height;
      if (!w || !h) return fail('That is not a picture, or it has not loaded yet.');
      if (source.complete === false) return fail('That picture has not loaded yet.');
      return Promise.resolve(draw({ src: source, w: w, h: h, done: function () {} }, opts));
    } catch (e) { return fail(e && e.message ? e.message : 'That picture could not be read.'); }
  }

  var api = { fromPixels: fromPixels, fromImage: fromImage, oklab: oklab, MAX_BYTES: MAX_BYTES, MAX_WIDTH: MAX_WIDTH };
  root.FrostingExtract = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
