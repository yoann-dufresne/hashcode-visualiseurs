/*
 * Lecture des fichiers et calcul du score de "More pizza" (entrainement 2020).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * L'instant k est la commande apres les k premieres pizzas retenues.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.MoreSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function parse(text) {
    var f = base.reader(text);
    var head = f.ints(2, '@what.header');
    var M = f.range(head[0], 1, 1e9, '@what.max'), N = f.range(head[1], 1, 100000, '@what.types');
    var sizes = f.ints(N, '@what.sizes'), total = 0;
    for (var i = 0; i < N; i++) {
      f.range(sizes[i], 1, M, '@what.size');
      if (i && sizes[i] < sizes[i - 1]) f.fail('in.order', {});
      total += sizes[i];
    }
    f.end();
    return { M: M, N: N, sizes: sizes, total: total };
  }

  /* Pizzas retenues : types dans l'ordre de la solution. Une pizza fautive est ecartee. */
  function order(problem, text, log) {
    var picks = [], lines = base.solutionLines(text, log);
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return picks; }
    var head = lines[0];
    if (head.v.length !== 1 || !/^\d+$/.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return picks;
    }
    var announced = Number(head.v[0]);
    if (announced > problem.N) log.report('error', 'out.toomany', { found: announced, max: problem.N }, { line: head.line });
    var list = lines[1] ? lines[1].v : [], line = lines[1] ? lines[1].line : head.line;
    if (lines.length > 2) log.report('error', 'out.more', {}, { line: lines[2].line });
    if (list.length !== announced) log.report('error', 'out.count', { expected: announced, found: list.length }, { line: line });

    var used = new Uint8Array(problem.N), sum = 0;
    for (var i = 0; i < list.length; i++) {
      var place = { line: line, time: picks.length };
      var k = /^\d+$/.test(list[i]) ? Number(list[i]) : problem.N;
      if (k >= problem.N) {
        log.report('error', 'sim.type', { value: list[i].slice(0, 20), max: problem.N - 1 }, place);
        continue;
      }
      place.focus = k;
      if (used[k]) { log.report('error', 'sim.used', { type: k }, place); continue; }
      if (sum + problem.sizes[k] > problem.M) {
        log.report('error', 'sim.over', { type: k, size: problem.sizes[k], left: problem.M - sum }, place);
        continue;
      }
      used[k] = 1;
      sum += problem.sizes[k];
      picks.push(k);
    }
    return picks;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var picks = text === null ? [] : order(problem, text, log);
    var sums = new Float64Array(picks.length + 1);
    var rank = new Int32Array(problem.N).fill(-1); // place de chaque type dans la commande
    picks.forEach(function (k, i) {
      sums[i + 1] = sums[i] + problem.sizes[k];
      rank[k] = i;
    });
    return {
      duration: picks.length, score: sums[picks.length],
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      picks: picks, sums: sums, rank: rank
    };
  }

  return { parse: parse, simulate: simulate };
});
