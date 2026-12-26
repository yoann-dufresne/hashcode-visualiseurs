/*
 * Lecture des fichiers et calcul du score de "Photo slideshow" (qualification 2019).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * L'instant k est le diaporama arrive a la diapositive k : k transitions ont rapporte leurs points.
 * Les etiquettes d'une photo ou d'une diapositive sont des numeros tries, ce qui permet de compter
 * les communes en parcourant les deux listes ensemble.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.PhotoSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var TAG = /^[a-z0-9]{1,10}$/;

  function parse(text) {
    var f = base.reader(text);
    var N = f.range(f.ints(1, '@what.header')[0], 1, 100000, '@what.photos');
    var vertical = new Uint8Array(N), start = new Int32Array(N + 1), all = [];
    var names = [], ids = new Map();

    for (var p = 0; p < N; p++) {
      var v = base.tokens(f.line('@what.photo'));
      if (v[0] !== 'H' && v[0] !== 'V') f.fail('in.orientation', { value: String(v[0] || '').slice(0, 20) });
      if (!/^\d+$/.test(v[1])) f.fail('in.int', { value: String(v[1] || '').slice(0, 20), what: '@what.tagcount' });
      var M = f.range(Number(v[1]), 1, 100, '@what.tagcount');
      if (v.length !== M + 2) f.fail('in.tags', { expected: M, found: v.length - 2 });
      var mine = [];
      for (var i = 2; i < v.length; i++) {
        var tag = ids.get(v[i]);
        if (tag === undefined) {
          if (!TAG.test(v[i])) f.fail('in.tag', { name: v[i].slice(0, 40) });
          tag = names.length;
          names.push(v[i]);
          ids.set(v[i], tag);
        }
        mine.push(tag);
      }
      mine.sort(function (a, b) { return a - b; });
      for (var k = 0; k < mine.length; k++) {
        if (k && mine[k] === mine[k - 1]) f.fail('in.twice', { name: names[mine[k]] });
        all.push(mine[k]);
      }
      vertical[p] = v[0] === 'V' ? 1 : 0;
      start[p + 1] = all.length;
    }
    f.end();
    return { N: N, vertical: vertical, start: start, tags: Int32Array.from(all), names: names };
  }

  /* Etiquettes (triees) d'une diapositive d'une ou deux photos : leur union. */
  function slideTags(problem, photos) {
    var tags = problem.tags, i = problem.start[photos[0]], iEnd = problem.start[photos[0] + 1], out = [];
    if (photos.length === 1) return tags.subarray(i, iEnd);
    var j = problem.start[photos[1]], jEnd = problem.start[photos[1] + 1];
    while (i < iEnd || j < jEnd) {
      if (j >= jEnd || (i < iEnd && tags[i] < tags[j])) out.push(tags[i++]);
      else if (i >= iEnd || tags[j] < tags[i]) out.push(tags[j++]);
      else { out.push(tags[i++]); j++; }
    }
    return Int32Array.from(out);
  }

  /* Trois parts de deux diapositives : propres a la premiere, communes, propres a la seconde. */
  function split(a, b) {
    var only = [], common = [], next = [], i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (j >= b.length || (i < a.length && a[i] < b[j])) only.push(a[i++]);
      else if (i >= a.length || b[j] < a[i]) next.push(b[j++]);
      else { common.push(a[i++]); j++; }
    }
    return { only: only, common: common, next: next };
  }

  /* Interet d'une transition : le plus petit des trois nombres. */
  function interest(a, b) {
    var i = 0, j = 0, common = 0;
    while (i < a.length && j < b.length) {
      if (a[i] < b[j]) i++;
      else if (b[j] < a[i]) j++;
      else { common++; i++; j++; }
    }
    return Math.min(common, a.length - common, b.length - common);
  }

  /* Lignes non vides de la solution, avec leur numero. */
  function solutionLines(text, log) {
    var lines = base.splitLines(text), out = [], spacing = false, blank = 0;
    lines.forEach(function (line, i) {
      var v = base.tokens(line);
      if (!v.length) { blank = blank || i + 1; return; }
      if (blank) { log.report('warning', 'out.blank', {}, { line: blank }); blank = 0; }
      if (!spacing && line !== v.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: i + 1 });
      }
      out.push({ line: i + 1, v: v });
    });
    return out;
  }

  /* Diapositives retenues : { photos, line, tags }. Une diapositive fautive est ecartee. */
  function slideshow(problem, text, log) {
    var slides = [], lines = solutionLines(text, log);
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return slides; }
    var head = lines[0];
    if (head.v.length !== 1 || !/^\d+$/.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return slides;
    }
    var announced = Number(head.v[0]);
    if (announced < 1) log.report('error', 'out.none', {}, { line: head.line });
    if (announced > problem.N) log.report('error', 'out.toomany', { found: announced, max: problem.N }, { line: head.line });
    if (lines.length - 1 < announced) log.report('error', 'out.short', { expected: announced, found: lines.length - 1 }, {});
    if (lines.length - 1 > announced) log.report('error', 'out.more', { expected: announced }, { line: lines[announced + 1].line });

    var used = new Uint8Array(problem.N);
    for (var i = 1; i < lines.length && i <= announced; i++) {
      var line = lines[i].line, v = lines[i].v;
      // Ou le signaler : la derniere diapositive retenue avant la ligne fautive.
      var place = { line: line, time: Math.max(0, slides.length - 1) };
      if (v.length > 2) { log.report('error', 'sim.count', { found: v.length }, place); continue; }
      var photos = [], ok = true;
      for (var k = 0; k < v.length; k++) {
        var p = /^\d+$/.test(v[k]) ? Number(v[k]) : problem.N;
        if (p >= problem.N) {
          ok = false;
          log.report('error', 'sim.photo', { value: v[k].slice(0, 20), max: problem.N - 1 }, place);
        } else if (used[p] || photos.indexOf(p) >= 0) {
          ok = false;
          log.report('error', 'sim.used', { photo: p }, Object.assign({ focus: { kind: 'photo', id: p } }, place));
        }
        photos.push(p);
      }
      if (!ok) continue;
      var wrong = photos.length === 1 ? (problem.vertical[photos[0]] ? photos[0] : -1)
        : photos.find(function (x) { return !problem.vertical[x]; });
      if (wrong !== undefined && wrong >= 0) {
        log.report('error', photos.length === 1 ? 'sim.alone' : 'sim.horizontal', { photo: wrong }, Object.assign({ focus: { kind: 'photo', id: wrong } }, place));
        continue;
      }
      photos.forEach(function (x) { used[x] = 1; });
      slides.push({ photos: photos, line: line, tags: slideTags(problem, photos) });
    }
    return slides;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var slides = text === null ? [] : slideshow(problem, text, log);
    var count = Math.max(0, slides.length - 1);
    var factors = new Uint8Array(count), sums = new Float64Array(count + 1), zeros = new Int32Array(count + 1);
    var best = 0, photos = 0, slideOf = new Int32Array(problem.N).fill(-1);
    for (var i = 0; i < count; i++) {
      var x = interest(slides[i].tags, slides[i + 1].tags);
      factors[i] = x;
      sums[i + 1] = sums[i] + x;
      zeros[i + 1] = zeros[i] + (x ? 0 : 1);
      best = Math.max(best, x);
    }
    slides.forEach(function (s, i) {
      photos += s.photos.length;
      s.photos.forEach(function (p) { slideOf[p] = i; });
    });
    return {
      duration: count, score: sums[count],
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      slides: slides, factors: factors, sums: sums, zeros: zeros, best: best, photos: photos, slideOf: slideOf
    };
  }

  /*
   * Plafond du score : une transition vaut au plus la moitie des etiquettes de chacune de ses deux
   * diapositives ; on compte chaque photo horizontale une fois, les verticales ensemble.
   */
  function ceiling(problem) {
    var sum = 0, vertical = 0;
    for (var p = 0; p < problem.N; p++) {
      var M = problem.start[p + 1] - problem.start[p];
      if (problem.vertical[p]) vertical += M; else sum += M >> 1;
    }
    return sum + (vertical >> 1);
  }

  return { parse: parse, simulate: simulate, slideTags: slideTags, split: split, interest: interest, ceiling: ceiling };
});
