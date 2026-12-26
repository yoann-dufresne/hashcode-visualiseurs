/*
 * Plan de la ville : l'enonce ne donne aucune coordonnee, ce fichier en invente a partir des rues.
 * Deux carrefours sont dessines d'autant plus loin qu'il faut de rues pour aller de l'un a l'autre.
 * Sans hasard : une meme ville a toujours le meme plan. Aucun acces au DOM.
 *
 * Methode, par morceau de ville d'un seul tenant : distances depuis quelques carrefours reperes,
 * placement initial par PivotMDS (Brandes et Pich, 2007), retouches par reduction de la contrainte
 * (Ortmann, Klimenta et Brandes, 2016), puis ecartement des carrefours superposes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SignalPlan = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PIVOTS = 60;    // reperes du placement initial, et au moins autant pour les retouches
  var BUDGET = 600000; // distances retouchees a chaque tour : les petites villes ont plus de reperes
  var ROUNDS = 40, SPREAD = 25;
  var ROOM = 1.6;  // cote moyen du carre donne a un carrefour ; l'unite est la case de HC.carte
  var APART = 0.8; // ecart voulu entre deux carrefours

  /* Voisins de chaque carrefour, dans les deux sens : ceux de i sont en list[first[i]..first[i + 1][. */
  function neighbours(problem) {
    var first = new Int32Array(problem.I + 1);
    problem.streets.forEach(function (s) { first[s.from + 1]++; first[s.to + 1]++; });
    for (var i = 0; i < problem.I; i++) first[i + 1] += first[i];
    var fill = first.slice(), list = new Int32Array(first[problem.I]);
    problem.streets.forEach(function (s) { list[fill[s.from]++] = s.to; list[fill[s.to]++] = s.from; });
    return { first: first, list: list };
  }

  /* Nombre de rues depuis `start` ; -1 hors d'atteinte. Remplit `queue` et rend le nombre d'atteints. */
  function distances(graph, start, dist, queue) {
    dist.fill(-1);
    dist[start] = 0;
    queue[0] = start;
    var size = 1;
    for (var head = 0; head < size; head++) {
      var u = queue[head];
      for (var e = graph.first[u]; e < graph.first[u + 1]; e++) {
        var v = graph.list[e];
        if (dist[v] < 0) { dist[v] = dist[u] + 1; queue[size++] = v; }
      }
    }
    return size;
  }

  /* Reperes : chacun est le carrefour le plus loin des precedents. */
  function choosePivots(graph, nodes, dist, queue) {
    var near = new Map(), pivots = [], next = nodes[0];
    nodes.forEach(function (i) { near.set(i, Infinity); });
    var count = Math.min(nodes.length, Math.max(PIVOTS, Math.floor(BUDGET / nodes.length)));
    while (pivots.length < count) {
      distances(graph, next, dist, queue);
      var d = dist.slice();
      pivots.push({ id: next, dist: d, region: 0 });
      var far = -1;
      nodes.forEach(function (i) {
        if (d[i] < near.get(i)) near.set(i, d[i]);
        if (near.get(i) > far) { far = near.get(i); next = i; }
      });
    }
    // Un repere compte pour les carrefours dont il est le plus proche.
    nodes.forEach(function (i) {
      var best = pivots[0];
      pivots.forEach(function (p) { if (p.dist[i] < best.dist[i]) best = p; });
      best.region++;
    });
    return pivots;
  }

  /* PivotMDS : deux axes principaux des distances aux reperes, centrees. */
  function initial(nodes, pivots, x, y) {
    var k = pivots.length, n = nodes.length;
    var m = pivots.map(function (p) { return Float64Array.from(nodes, function (i) { return -p.dist[i] * p.dist[i] / 2; }); });
    var rows = new Float64Array(n), all = 0;
    m.forEach(function (col) {
      var mean = col.reduce(function (a, b) { return a + b; }, 0) / n;
      for (var i = 0; i < n; i++) { rows[i] += col[i] / k; col[i] -= mean; }
      all += mean / k;
    });
    m.forEach(function (col) { for (var i = 0; i < n; i++) col[i] += all - rows[i]; });
    var gram = m.map(function (a) {
      return m.map(function (b) { var s = 0; for (var i = 0; i < n; i++) s += a[i] * b[i]; return s; });
    });
    var axes = [];
    [x, y].forEach(function (out, axis) {
      var v = Array.from({ length: k }, function (_, i) { return Math.sin(1 + i * (axis + 1)); });
      for (var round = 0; round < 60; round++) {
        axes.forEach(function (a) {
          var dot = a.reduce(function (s, q, i) { return s + q * v[i]; }, 0);
          v = v.map(function (q, i) { return q - dot * a[i]; });
        });
        v = gram.map(function (row) { return row.reduce(function (s, q, i) { return s + q * v[i]; }, 0); });
        var norm = Math.sqrt(v.reduce(function (s, q) { return s + q * q; }, 0)) || 1;
        v = v.map(function (q) { return q / norm; });
      }
      axes.push(v);
      nodes.forEach(function (id, i) {
        out[id] = m.reduce(function (s, col, j) { return s + col[i] * v[j]; }, 0);
      });
    });
    // Remise a l'echelle : une rue vaut a peu pres 1.
    var drawn = 0, wanted = 0;
    pivots.forEach(function (p) {
      nodes.forEach(function (i) { drawn += Math.hypot(x[i] - x[p.id], y[i] - y[p.id]); wanted += p.dist[i]; });
    });
    var scale = drawn ? wanted / drawn : 1;
    // Les carrefours aux memes distances de tout seraient superposes : un leger decalage les separe.
    nodes.forEach(function (id, i) {
      x[id] = x[id] * scale + 0.05 * Math.cos(i * 2.4);
      y[id] = y[id] * scale + 0.05 * Math.sin(i * 2.4);
    });
  }

  /* Rapproche chaque distance dessinee de la distance en rues : voisins et reperes. */
  function refine(graph, nodes, pivots, x, y) {
    for (var round = 0; round < ROUNDS; round++) {
      nodes.forEach(function (i) {
        var sx = 0, sy = 0, sw = 0, xi = x[i], yi = y[i];
        function pull(j, d, w) {
          var dx = xi - x[j], dy = yi - y[j], now = Math.sqrt(dx * dx + dy * dy) || 1e-6;
          sx += w * (x[j] + d * dx / now);
          sy += w * (y[j] + d * dy / now);
          sw += w;
        }
        for (var e = graph.first[i]; e < graph.first[i + 1]; e++) if (graph.list[e] !== i) pull(graph.list[e], 1, 1);
        for (var p = 0; p < pivots.length; p++) {
          var d = pivots[p].dist[i];
          if (d > 0) pull(pivots[p].id, d, pivots[p].region / (d * d));
        }
        if (sw) { x[i] = sx / sw; y[i] = sy / sw; }
      });
    }
  }

  /* Ecarte les carrefours trop proches, sans toucher aux autres. */
  function spread(nodes, x, y) {
    for (var round = 0; round < SPREAD; round++) {
      var cells = new Map(), moved = false;
      nodes.forEach(function (i) {
        var key = Math.floor(x[i] / APART) * 100003 + Math.floor(y[i] / APART);
        if (cells.has(key)) cells.get(key).push(i); else cells.set(key, [i]);
      });
      nodes.forEach(function (i) {
        var cx = Math.floor(x[i] / APART), cy = Math.floor(y[i] / APART);
        for (var a = cx - 1; a <= cx + 1; a++) for (var b = cy - 1; b <= cy + 1; b++) {
          (cells.get(a * 100003 + b) || []).forEach(function (j) {
            if (j <= i) return;
            var dx = x[j] - x[i], dy = y[j] - y[i], d = Math.sqrt(dx * dx + dy * dy);
            if (d >= APART) return;
            if (d < 1e-6) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; }
            var push = (APART - Math.min(d, APART)) / 2 + 0.01;
            x[i] -= dx / d * push; y[i] -= dy / d * push;
            x[j] += dx / d * push; y[j] += dy / d * push;
            moved = true;
          });
        }
      });
      if (!moved) return;
    }
  }

  /* { x, y, width, height } : places dans [0, width] x [0, height]. */
  function plan(problem) {
    var graph = neighbours(problem), n = problem.I;
    var x = new Float64Array(n), y = new Float64Array(n);
    var dist = new Int32Array(n), queue = new Int32Array(n), seen = new Uint8Array(n), parts = [];

    for (var s = 0; s < n; s++) {
      if (seen[s]) continue;
      var nodes = Array.from(queue.subarray(0, distances(graph, s, dist, queue)));
      nodes.forEach(function (i) { seen[i] = 1; });
      if (nodes.length > 1) {
        var pivots = choosePivots(graph, nodes, dist, queue);
        initial(nodes, pivots.slice(0, PIVOTS), x, y);
        refine(graph, nodes, pivots, x, y);
      }
      var box = bounds(nodes, x, y);
      var wide = box.x1 - box.x0, high = box.y1 - box.y0, longest = Math.max(wide, high, 1e-6);
      // Une ville presque en ligne droite ne doit pas s'allonger sans fin.
      var scale = ROOM * Math.sqrt(nodes.length / Math.max(wide * high, longest * longest / 8));
      nodes.forEach(function (i) { x[i] *= scale; y[i] *= scale; });
      spread(nodes, x, y);
      box = bounds(nodes, x, y);
      parts.push({ nodes: nodes, box: box, w: box.x1 - box.x0 + 2, h: box.y1 - box.y0 + 2 });
    }

    // Les morceaux de ville, du plus haut au plus bas, sont ranges en etageres.
    parts.sort(function (a, b) { return b.h - a.h; });
    var area = parts.reduce(function (sum, p) { return sum + p.w * p.h; }, 0);
    var limit = Math.max(parts.reduce(function (m, p) { return Math.max(m, p.w); }, 0), Math.sqrt(area * 1.8));
    var left = 0, top = 0, tall = 0, width = 0;
    parts.forEach(function (p) {
      if (left && left + p.w > limit) { left = 0; top += tall; tall = 0; }
      p.nodes.forEach(function (i) { x[i] += left + 1 - p.box.x0; y[i] += top + 1 - p.box.y0; });
      left += p.w;
      tall = Math.max(tall, p.h);
      width = Math.max(width, left);
    });
    return { x: x, y: y, width: width, height: top + tall };
  }

  function bounds(nodes, x, y) {
    var b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    nodes.forEach(function (i) {
      b.x0 = Math.min(b.x0, x[i]); b.x1 = Math.max(b.x1, x[i]);
      b.y0 = Math.min(b.y0, y[i]); b.y1 = Math.max(b.y1, y[i]);
    });
    return b;
  }

  return { plan: plan };
});
