/*
 * Place les fichiers du graphe des dependances sur une grille : un fichier par case.
 * Chaque morceau independant du graphe forme un bloc ; dans un bloc, un fichier est sous ses
 * dependances (un niveau par longueur de la plus longue chaine), pres de leur moyenne.
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CompilePlan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function plan(problem) {
    var files = problem.files, C = files.length;
    var parent = new Int32Array(C), level = new Int32Array(C);
    for (var i = 0; i < C; i++) parent[i] = i;
    function top(a) {
      while (parent[a] !== a) a = parent[a] = parent[parent[a]];
      return a;
    }
    files.forEach(function (f, id) {
      f.deps.forEach(function (d) {
        level[id] = Math.max(level[id], level[d] + 1);
        parent[top(d)] = top(id);
      });
    });

    var groups = new Map();
    for (var id = 0; id < C; id++) {
      var key = top(id);
      if (!groups.has(key)) groups.set(key, []);
      var levels = groups.get(key);
      (levels[level[id]] = levels[level[id]] || []).push(id);
    }

    var x = new Float64Array(C), y = new Float64Array(C);
    /* Un bloc : ses niveaux l'un sous l'autre, replies a `wide` cases, avec une rangee vide entre deux. */
    var blocks = Array.from(groups.values(), function (levels) {
      var size = levels.reduce(function (n, l) { return n + l.length; }, 0);
      var widest = levels.reduce(function (n, l) { return Math.max(n, l.length); }, 0);
      var wide = Math.min(widest, Math.ceil(Math.sqrt(size * 2)));
      var row = 0;
      levels.forEach(function (list) {
        var centre = new Map(list.map(function (f) {
          var deps = files[f].deps;
          return [f, deps.length ? deps.reduce(function (s, d) { return s + x[d]; }, 0) / deps.length : 0];
        }));
        list.sort(function (a, b) { return centre.get(a) - centre.get(b) || a - b; });
        for (var from = 0; from < list.length; from += wide) {
          var part = list.slice(from, from + wide), shift = (wide - part.length) / 2;
          part.forEach(function (f, k) { x[f] = shift + k; y[f] = row; });
          row++;
        }
        row++;
      });
      return { levels: levels, w: wide, h: row - 1 };
    });

    /* Les blocs en etageres, les plus hauts d'abord, pour un dessin a peu pres deux fois plus large que haut. */
    blocks.sort(function (a, b) { return b.h - a.h || b.w - a.w; });
    var area = blocks.reduce(function (s, b) { return s + (b.w + 2) * (b.h + 2); }, 0);
    var limit = blocks.reduce(function (s, b) { return Math.max(s, b.w); }, Math.ceil(Math.sqrt(area * 2)));
    var left = 0, shelf = 0, tall = 0, width = 0;
    blocks.forEach(function (b) {
      if (left && left + b.w > limit) { shelf += tall + 2; left = 0; tall = 0; }
      b.levels.forEach(function (list) {
        list.forEach(function (f) { x[f] += left + 1; y[f] += shelf + 1; });
      });
      left += b.w + 2;
      tall = Math.max(tall, b.h);
      width = Math.max(width, left);
    });
    return { x: x, y: y, width: width, height: shelf + tall + 2 };
  }

  return { plan: plan };
});
