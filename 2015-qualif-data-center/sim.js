/*
 * Lecture des fichiers et calcul du score de "Optimize a Data Center" (qualification 2015).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.DataCenterSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(5, '@what.header');
    var R = f.range(h[0], 1, 1000, '@what.rows');
    var S = f.range(h[1], 1, 1000, '@what.slots');
    var U = f.range(h[2], 0, R * S, '@what.unavailable');
    var P = f.range(h[3], 1, 1000, '@what.pools');
    var M = f.range(h[4], 1, R * S, '@what.servers');

    var blocked = new Uint8Array(R * S), count = 0;
    for (var u = 0; u < U; u++) {
      var cell = f.ints(2, '@what.slot');
      var index = f.range(cell[0], 0, R - 1, '@what.slot') * S + f.range(cell[1], 0, S - 1, '@what.slot');
      if (!blocked[index]) { blocked[index] = 1; count++; }
    }
    var servers = [];
    for (var m = 0; m < M; m++) {
      var server = f.ints(2, '@what.server');
      servers.push({ size: f.range(server[0], 1, S, '@what.size'), capacity: f.range(server[1], 1, 1000, '@what.capacity') });
    }
    f.end();
    return { R: R, S: S, P: P, blocked: blocked, unavailable: count, servers: servers };
  }

  /*
   * Placements lus : un par serveur, dans l'ordre de l'entree ; null si le serveur n'est pas place.
   * Un placement fautif est sans effet.
   */
  function place(problem, text, grid, log) {
    var R = problem.R, S = problem.S, M = problem.servers.length;
    var assign = new Array(M).fill(null);
    var lines = base.splitLines(text);
    var count = 0, spacing = false;

    function integer(s) { return /^\d+$/.test(s) ? Number(s) : -1; }

    lines.forEach(function (line, i) {
      var number = i + 1;
      if (line.trim() === '') { log.report('warning', 'out.blank', {}, { line: number }); return; }
      var id = count++;
      if (id >= M) return;
      var words = base.tokens(line);
      var where = { line: number, focus: { server: id } };
      if (!spacing && line !== words.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, where);
      }
      if (words.length === 1 && words[0] === 'x') return;
      if (words.length !== 3) return log.report('error', 'out.shape', { server: String(id) }, where);
      var row = integer(words[0]), slot = integer(words[1]), pool = integer(words[2]);
      var size = problem.servers[id].size;
      if (row < 0 || row >= R) return log.report('error', 'out.row', { server: String(id), value: words[0].slice(0, 20), max: String(R - 1) }, where);
      if (slot < 0 || slot >= S) return log.report('error', 'out.slot', { server: String(id), value: words[1].slice(0, 20), max: String(S - 1) }, where);
      if (pool < 0 || pool >= problem.P) return log.report('error', 'out.pool', { server: String(id), value: words[2].slice(0, 20), max: String(problem.P - 1) }, where);
      where.focus.row = row;
      where.focus.slot = slot;
      if (slot + size > S) return log.report('error', 'sim.beyond', { server: String(id), size: size, row: String(row), slot: String(slot) }, where);
      for (var s = slot; s < slot + size; s++) {
        var index = row * S + s;
        if (problem.blocked[index]) return log.report('error', 'sim.unavailable', { server: String(id), row: String(row), slot: String(s) }, where);
        if (grid[index] >= 0) return log.report('error', 'sim.overlap', { server: String(id), row: String(row), slot: String(s), other: String(grid[index]) }, where);
      }
      for (s = slot; s < slot + size; s++) grid[row * S + s] = id;
      assign[id] = { row: row, slot: slot, pool: pool, line: number };
    });

    if (count !== M) log.report('error', 'out.total', { expected: M, found: count }, {});
    return assign;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var R = problem.R, S = problem.S, P = problem.P;
    var grid = new Int32Array(R * S).fill(-1); // case -> serveur
    var assign = text === null ? new Array(problem.servers.length).fill(null) : place(problem, text, grid, log);

    var pools = [];
    for (var p = 0; p < P; p++) pools.push({ total: 0, servers: [], lost: 0, worstRow: -1, guaranteed: 0 });
    var rows = [];
    for (var r = 0; r < R; r++) rows.push({ servers: 0, capacity: 0, used: 0 });
    var byRow = new Float64Array(P * R);
    var placed = 0, used = 0, capacity = 0;

    assign.forEach(function (a, id) {
      if (!a) return;
      var server = problem.servers[id];
      placed++;
      used += server.size;
      capacity += server.capacity;
      pools[a.pool].total += server.capacity;
      pools[a.pool].servers.push(id);
      rows[a.row].servers++;
      rows[a.row].capacity += server.capacity;
      rows[a.row].used += server.size;
      byRow[a.pool * R + a.row] += server.capacity;
    });

    // Capacite garantie : ce qui reste quand tombe la rangee ou le groupe a le plus.
    var score = Infinity, sum = 0;
    pools.forEach(function (pool, p) {
      for (var r = 0; r < R; r++) {
        if (byRow[p * R + r] > pool.lost) { pool.lost = byRow[p * R + r]; pool.worstRow = r; }
      }
      pool.guaranteed = pool.total - pool.lost;
      sum += pool.guaranteed;
      score = Math.min(score, pool.guaranteed);
    });
    var limiting = [];
    pools.forEach(function (pool, p) { if (pool.guaranteed === score) limiting.push(p); });

    return {
      duration: 0, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      grid: grid, assign: assign, pools: pools, rows: rows, byRow: byRow,
      placed: placed, used: used, capacity: capacity, mean: sum / P, limiting: limiting
    };
  }

  return { parse: parse, simulate: simulate };
});
