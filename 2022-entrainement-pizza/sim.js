/*
 * Lecture des fichiers et calcul du score de "One pizza" (entrainement 2022).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Le sujet n'a pas de temps : une solution est la liste des ingredients de la pizza.
 * state[client] : 0 s'il vient ; 1 il manque un ingredient aime ; 2 la pizza en a un deteste ; 3 les deux.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.OneSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var NAME = /^[a-z0-9]{1,15}$/;

  function parse(text) {
    var f = base.reader(text);
    var C = f.range(f.ints(1, '@what.header')[0], 1, 100000, '@what.clients');
    var names = [], ids = new Map(), likes = [], dislikes = [];

    function list(min, what) {
      var v = base.tokens(f.line(what));
      if (!/^\d+$/.test(v[0])) f.fail('in.int', { value: String(v[0] || '').slice(0, 20), what: what });
      var count = f.range(Number(v[0]), min, 5, what);
      if (v.length !== count + 1) f.fail('in.ingredients', { expected: count, found: v.length - 1 });
      return v.slice(1).map(function (name) {
        var id = ids.get(name);
        if (id === undefined) {
          if (!NAME.test(name)) f.fail('in.name', { name: name.slice(0, 40) });
          id = names.length;
          names.push(name);
          ids.set(name, id);
        }
        return id;
      });
    }

    for (var c = 0; c < C; c++) {
      likes.push(list(1, '@what.likes'));
      dislikes.push(list(0, '@what.dislikes'));
    }
    f.end();
    return { C: C, likes: likes, dislikes: dislikes, names: names, ids: ids };
  }

  /* Ingredients retenus sur la pizza. */
  function pizza(problem, text, log) {
    var chosen = [], lines = base.solutionLines(text, log);
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return chosen; }
    var v = lines[0].v, line = lines[0].line;
    if (lines.length > 1) log.report('error', 'out.more', {}, { line: lines[1].line });
    if (!/^\d+$/.test(v[0])) {
      log.report('error', 'out.header', { value: v[0].slice(0, 40) }, { line: line });
      return chosen;
    }
    if (v.length - 1 !== Number(v[0])) log.report('error', 'out.count', { expected: Number(v[0]), found: v.length - 1 }, { line: line });
    var seen = new Set();
    for (var i = 1; i < v.length; i++) {
      var id = problem.ids.get(v[i]);
      if (id === undefined) log.report('error', 'sim.unknown', { name: v[i].slice(0, 40) }, { line: line });
      else if (seen.has(id)) log.report('error', 'sim.twice', { name: v[i] }, { line: line, focus: id });
      else { seen.add(id); chosen.push(id); }
    }
    return chosen;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var chosen = text === null ? [] : pizza(problem, text, log);
    var on = new Uint8Array(problem.names.length);
    chosen.forEach(function (k) { on[k] = 1; });
    var state = new Uint8Array(problem.C), counts = [0, 0, 0, 0];
    var has = function (k) { return on[k] === 1; };
    for (var c = 0; c < problem.C; c++) {
      state[c] = (problem.likes[c].every(has) ? 0 : 1) | (problem.dislikes[c].some(has) ? 2 : 0);
      counts[state[c]]++;
    }
    return {
      duration: 0, score: text === null ? 0 : counts[0],
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      chosen: chosen, on: on, state: state, counts: counts
    };
  }

  return { parse: parse, simulate: simulate };
});
