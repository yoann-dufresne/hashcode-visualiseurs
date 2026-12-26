/*
 * Lecture des fichiers et calcul du score de "Pizza" (entrainement 2017).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * L'instant k est la pizza apres la decoupe des k premieres parts retenues.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.PizzaSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function parse(text) {
    var f = base.reader(text);
    var head = f.ints(4, '@what.header');
    var R = f.range(head[0], 1, 1000, '@what.rows'), C = f.range(head[1], 1, 1000, '@what.columns');
    var L = f.range(head[2], 1, 1000, '@what.min'), H = f.range(head[3], 1, 1000, '@what.max');
    var cells = new Uint8Array(R * C); // 1 : champignon, 0 : tomate
    var mushrooms = 0;
    for (var r = 0; r < R; r++) {
      var line = f.line('@what.row').trim();
      if (line.length !== C || /[^TM]/.test(line)) f.fail('in.row', { columns: C });
      for (var c = 0; c < C; c++) {
        if (line[c] === 'M') { cells[r * C + c] = 1; mushrooms++; }
      }
    }
    f.end();
    return { R: R, C: C, L: L, H: H, cells: cells, mushrooms: mushrooms };
  }

  /* Parts retenues. Une part fautive est ecartee. */
  function cut(problem, text, log, owner) {
    var slices = [], lines = base.solutionLines(text, log);
    var R = problem.R, C = problem.C;
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return slices; }
    var head = lines[0];
    if (head.v.length !== 1 || !/^\d+$/.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return slices;
    }
    var announced = Number(head.v[0]);
    if (announced > R * C) log.report('error', 'out.toomany', { found: announced, max: R * C }, { line: head.line });
    if (lines.length - 1 < announced) log.report('error', 'out.short', { expected: announced, found: lines.length - 1 }, {});
    if (lines.length - 1 > announced) log.report('error', 'out.more', { expected: announced }, { line: lines[announced + 1].line });

    for (var i = 1; i < lines.length && i <= announced; i++) {
      var line = lines[i].line, v = lines[i].v;
      var place = { line: line, time: slices.length };
      if (v.length !== 4 || !v.every(function (s) { return /^\d+$/.test(s); })) {
        log.report('error', 'sim.format', { value: v.join(' ').slice(0, 40) }, place);
        continue;
      }
      var a = v.map(Number);
      if (a[0] >= R || a[2] >= R || a[1] >= C || a[3] >= C) {
        log.report('error', 'sim.outside', { rows: R - 1, columns: C - 1 }, place);
        continue;
      }
      var s = { r1: Math.min(a[0], a[2]), c1: Math.min(a[1], a[3]), r2: Math.max(a[0], a[2]), c2: Math.max(a[1], a[3]), line: line };
      s.area = (s.r2 - s.r1 + 1) * (s.c2 - s.c1 + 1);
      place.focus = s;
      if (s.area > problem.H) { log.report('error', 'sim.big', { area: s.area, max: problem.H }, place); continue; }
      var mushrooms = 0, taken = -1, r, c;
      for (r = s.r1; r <= s.r2; r++) {
        for (c = s.c1; c <= s.c2; c++) {
          mushrooms += problem.cells[r * C + c];
          if (owner[r * C + c] >= 0) taken = owner[r * C + c];
        }
      }
      if (mushrooms < problem.L || s.area - mushrooms < problem.L) {
        log.report('error', 'sim.few', { mushrooms: mushrooms, tomatoes: s.area - mushrooms, min: problem.L }, place);
        continue;
      }
      if (taken >= 0) { log.report('error', 'sim.overlap', { other: slices[taken].line }, place); continue; }
      s.mushrooms = mushrooms;
      for (r = s.r1; r <= s.r2; r++) owner.fill(slices.length, r * C + s.c1, r * C + s.c2 + 1);
      slices.push(s);
    }
    return slices;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var owner = new Int32Array(problem.R * problem.C).fill(-1); // part de chaque case, -1 sinon
    var slices = text === null ? [] : cut(problem, text, log, owner);
    var sums = new Float64Array(slices.length + 1);
    slices.forEach(function (s, i) { sums[i + 1] = sums[i] + s.area; });
    return {
      duration: slices.length, score: sums[slices.length],
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      slices: slices, owner: owner, sums: sums
    };
  }

  return { parse: parse, simulate: simulate };
});
