/*
 * Lecture des fichiers et calcul du score de "Even more pizza" (entrainement 2021).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * L'instant k est la tournee apres les k premieres livraisons retenues.
 * Les ingredients d'une pizza sont des numeros ; une livraison vaut le carre du nombre d'ingredients
 * differents de ses pizzas.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.EvenSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var NAME = /^[a-z-]{1,20}$/;

  function parse(text) {
    var f = base.reader(text);
    var head = f.ints(4, '@what.header');
    var M = f.range(head[0], 1, 100000, '@what.pizzas');
    var teams = [0, 0];
    for (var k = 1; k <= 3; k++) teams[k + 1] = f.range(head[k], 0, 50000, '@what.teams');
    var start = new Int32Array(M + 1), all = [], names = [], ids = new Map(), seen = [];

    for (var p = 0; p < M; p++) {
      var v = base.tokens(f.line('@what.pizza'));
      if (!/^\d+$/.test(v[0])) f.fail('in.int', { value: String(v[0] || '').slice(0, 20), what: '@what.count' });
      var I = f.range(Number(v[0]), 1, 10000, '@what.count');
      if (v.length !== I + 1) f.fail('in.ingredients', { expected: I, found: v.length - 1 });
      for (var i = 1; i < v.length; i++) {
        var id = ids.get(v[i]);
        if (id === undefined) {
          if (!NAME.test(v[i])) f.fail('in.name', { name: v[i].slice(0, 40) });
          id = names.length;
          names.push(v[i]);
          seen.push(-1);
          ids.set(v[i], id);
        }
        if (seen[id] === p) f.fail('in.twice', { name: v[i] });
        seen[id] = p;
        all.push(id);
      }
      start[p + 1] = all.length;
    }
    f.end();
    // teams[L] : nombre d'equipes de L personnes, L de 2 a 4.
    return { M: M, teams: teams, start: start, ingredients: Int32Array.from(all), names: names };
  }

  /* Livraisons retenues. Une livraison fautive est ecartee en entier. */
  function deliver(problem, text, log, owner) {
    var list = [], lines = base.solutionLines(text, log);
    var T = problem.teams, teams = T[2] + T[3] + T[4];
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return list; }
    var head = lines[0];
    if (head.v.length !== 1 || !/^\d+$/.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return list;
    }
    var announced = Number(head.v[0]);
    if (announced < 1) log.report('error', 'out.none', {}, { line: head.line });
    if (announced > teams) log.report('error', 'out.toomany', { found: announced, max: teams }, { line: head.line });
    if (lines.length - 1 < announced) log.report('error', 'out.short', { expected: announced, found: lines.length - 1 }, {});
    if (lines.length - 1 > announced) log.report('error', 'out.more', { expected: announced }, { line: lines[announced + 1].line });

    var served = [0, 0, 0, 0, 0], seen = new Int32Array(problem.names.length);
    for (var i = 1; i < lines.length && i <= announced; i++) {
      var line = lines[i].line, v = lines[i].v;
      var place = { line: line, time: list.length };
      if (!v.every(function (s) { return /^\d+$/.test(s); })) {
        log.report('error', 'sim.format', { value: v.join(' ').slice(0, 40) }, place);
        continue;
      }
      var L = Number(v[0]);
      if (L < 2 || L > 4) { log.report('error', 'sim.team', { size: L }, place); continue; }
      if (v.length !== L + 1) { log.report('error', 'sim.count', { size: L, found: v.length - 1 }, place); continue; }
      var pizzas = [], ok = true;
      for (var k = 1; k <= L; k++) {
        var p = Number(v[k]);
        if (p >= problem.M) {
          ok = false;
          log.report('error', 'sim.pizza', { value: v[k].slice(0, 20), max: problem.M - 1 }, place);
        } else if (owner[p] >= 0 || pizzas.indexOf(p) >= 0) {
          ok = false;
          log.report('error', 'sim.used', { pizza: p }, Object.assign({ focus: p }, place));
        }
        pizzas.push(p);
      }
      if (!ok) continue;
      if (served[L] >= T[L]) { log.report('error', 'sim.teams', { size: L, max: T[L] }, place); continue; }
      served[L]++;
      var distinct = 0, total = 0;
      for (k = 0; k < L; k++) {
        owner[pizzas[k]] = list.length;
        for (var j = problem.start[pizzas[k]]; j < problem.start[pizzas[k] + 1]; j++) {
          total++;
          if (seen[problem.ingredients[j]] !== i) { seen[problem.ingredients[j]] = i; distinct++; }
        }
      }
      list.push({ size: L, pizzas: pizzas, line: line, distinct: distinct, total: total, score: distinct * distinct });
    }
    return list;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var owner = new Int32Array(problem.M).fill(-1); // livraison de chaque pizza, -1 sinon
    var list = text === null ? [] : deliver(problem, text, log, owner);
    var sums = new Float64Array(list.length + 1), best = 0;
    var served = [null, null, new Int32Array(list.length + 1), new Int32Array(list.length + 1), new Int32Array(list.length + 1)];
    var used = new Int32Array(list.length + 1);
    list.forEach(function (d, i) {
      sums[i + 1] = sums[i] + d.score;
      for (var L = 2; L <= 4; L++) served[L][i + 1] = served[L][i] + (d.size === L ? 1 : 0);
      used[i + 1] = used[i] + d.size;
      if (d.score > best) best = d.score;
    });
    return {
      duration: list.length, score: sums[list.length],
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      deliveries: list, sums: sums, served: served, used: used, owner: owner, best: best
    };
  }

  return { parse: parse, simulate: simulate };
});
