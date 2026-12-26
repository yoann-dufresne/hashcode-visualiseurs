/*
 * Lecture des fichiers et simulation du probleme "Delivery" (qualification 2016).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps : l'enonce numerote les tours de 0 a T - 1. L'instant k (0..T) est l'etat apres
 * k tours ecoules : une action faite pendant le tour n est visible a partir de l'instant n + 1.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.DeliverySim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  /* Garde-fou memoire du navigateur (pas une regle du probleme). */
  var MAX_STOCK = 2e7; // P * W

  function parse(text) {
    var f = base.reader(text);

    function one(min, max, what) { return f.range(f.ints(1, what)[0], min, max, what); }

    var h = f.ints(5, '@what.header');
    var R = f.range(h[0], 1, 10000, '@what.rows');
    var C = f.range(h[1], 1, 10000, '@what.columns');
    var D = f.range(h[2], 1, 1000, '@what.drones');
    var T = f.range(h[3], 1, 1000000, '@what.turns');
    var maxLoad = f.range(h[4], 1, 10000, '@what.load');

    var P = one(1, 10000, '@what.products');
    var weights = f.ints(P, '@what.weights');
    weights.forEach(function (w) { f.range(w, 1, maxLoad, '@what.weights'); });

    function cell(what) {
      var c = f.ints(2, what);
      return { r: f.range(c[0], 0, R - 1, what), c: f.range(c[1], 0, C - 1, what) };
    }

    var W = one(1, 10000, '@what.warehouses');
    if (P * W > MAX_STOCK) throw base.InputError('in.big', {});
    var warehouses = [], used = new Set();
    for (var w = 0; w < W; w++) {
      var warehouse = cell('@what.warehouse');
      var key = warehouse.r * C + warehouse.c;
      if (used.has(key)) f.fail('in.samecell', {});
      used.add(key);
      warehouse.stock = f.ints(P, '@what.stock');
      warehouse.stock.forEach(function (n) { f.range(n, 0, 10000, '@what.stock'); });
      warehouses.push(warehouse);
    }

    var N = one(1, 10000, '@what.orders');
    var orders = [];
    for (var o = 0; o < N; o++) {
      var order = cell('@what.order');
      if (used.has(order.r * C + order.c)) f.fail('in.ordercell', {});
      order.size = one(1, 9999, '@what.items');
      order.items = new Map(); // type de produit -> nombre commande
      f.ints(order.size, '@what.items').forEach(function (p) {
        f.range(p, 0, P - 1, '@what.type');
        order.items.set(p, (order.items.get(p) || 0) + 1);
      });
      orders.push(order);
    }
    f.end();

    return { R: R, C: C, D: D, T: T, maxLoad: maxLoad, weights: weights, warehouses: warehouses, orders: orders };
  }

  function flightTime(a, b) {
    var dr = a.r - b.r, dc = a.c - b.c;
    return Math.ceil(Math.sqrt(dr * dr + dc * dc));
  }

  /*
   * Commande : { line, drone, kind (L, U, D, W), target, type, count, start, act, end, from, to, ok, load }
   *   vol de l'instant start a act, action pendant le tour act (sauf W), fin a l'instant end ;
   *   ok : l'action a eu lieu ; load : charge du drone a la fin.
   */
  function readCommands(problem, text, log) {
    var lines = base.splitLines(text);
    var drones = [];
    for (var d = 0; d < problem.D; d++) drones.push({ commands: [], end: 0 });
    var limits = { L: problem.warehouses.length, U: problem.warehouses.length, D: problem.orders.length };
    var spacing = false, count = 0;

    function integer(s) { return /^\d+$/.test(s) ? Number(s) : -1; }

    function parseLine(line, number) {
      var place = { line: number };
      var t = base.tokens(line);
      if (!spacing && line !== t.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, place);
      }
      var kind = t[1];
      if (!/^[LUDW]$/.test(kind || '')) return log.report('error', 'out.kind', {}, place);
      var expected = kind === 'W' ? 3 : 5;
      if (t.length !== expected) return log.report('error', 'out.count', { expected: expected, found: t.length }, place);
      var drone = integer(t[0]);
      if (drone < 0 || drone >= problem.D) return log.report('error', 'out.drone', { value: t[0].slice(0, 20), max: String(problem.D - 1) }, place);
      var cmd = { line: number, drone: drone, kind: kind, target: -1, type: -1, count: integer(t[expected - 1]), ok: false };
      if (cmd.count < 1) return log.report('error', 'out.positive', { value: t[expected - 1].slice(0, 20) }, place);
      if (kind !== 'W') {
        cmd.target = integer(t[2]);
        if (cmd.target < 0 || cmd.target >= limits[kind]) {
          return log.report('error', kind === 'D' ? 'out.order' : 'out.warehouse', { value: t[2].slice(0, 20), max: String(limits[kind] - 1) }, place);
        }
        cmd.type = integer(t[3]);
        if (cmd.type < 0 || cmd.type >= problem.weights.length) {
          return log.report('error', 'out.type', { value: t[3].slice(0, 20), max: String(problem.weights.length - 1) }, place);
        }
      }
      drones[drone].commands.push(cmd);
    }

    if (!lines.length || !/^\d+$/.test(lines[0].trim())) {
      log.report('error', 'out.header', {}, { line: 1 });
      // Premiere ligne oubliee : on la lit alors comme une commande.
      if (lines.length && base.tokens(lines[0]).length > 1) { count++; parseLine(lines[0], 1); }
    }
    for (var i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '') { log.report('warning', 'out.blank', {}, { line: i + 1 }); continue; }
      count++;
      parseLine(lines[i], i + 1);
    }
    var announced = lines.length && /^\d+$/.test(lines[0].trim()) ? Number(lines[0]) : count;
    if (announced !== count) log.report('error', 'out.total', { expected: announced, found: count }, { line: 1 });
    return drones;
  }

  /* Horaires de chaque drone, qui ne dependent que de ses propres commandes. */
  function schedule(problem, drones, log) {
    drones.forEach(function (drone, id) {
      var at = problem.warehouses[0], now = 0;
      drone.commands.some(function (cmd, i) {
        cmd.start = now;
        cmd.from = at;
        if (cmd.kind === 'W') {
          cmd.to = at;
          cmd.act = now;
          cmd.end = now + cmd.count;
        } else {
          cmd.to = (cmd.kind === 'D' ? problem.orders : problem.warehouses)[cmd.target];
          cmd.act = now + flightTime(at, cmd.to);
          cmd.end = cmd.act + 1;
        }
        if (cmd.end > problem.T) {
          log.report('error', 'sim.late', { drone: String(id), end: cmd.end, max: problem.T, ignored: drone.commands.length - i },
            { line: cmd.line, time: cmd.start, focus: { kind: 'drone', id: id } });
          drone.commands.length = i;
          return true;
        }
        at = cmd.to;
        now = cmd.end;
        return false;
      });
      drone.end = now;
    });
  }

  function simulate(problem, text) {
    var log = base.journal();
    var drones = readCommands(problem, text === null ? '0\n' : text, log);
    schedule(problem, drones, log);

    var stock = problem.warehouses.map(function (w) { return w.stock.slice(); });
    var cargo = drones.map(function () { return new Map(); });
    var load = new Array(problem.D).fill(0);
    var orders = problem.orders.map(function (o) { return { left: new Map(o.items), missing: o.size, first: -1, done: -1, score: 0, deliveries: [] }; });
    var moves = problem.warehouses.map(function () { return []; });

    var actions = [];
    drones.forEach(function (d) { actions = actions.concat(d.commands); });
    // Dans un meme tour, les depots passent avant les chargements, comme le dit l'enonce.
    actions.sort(function (a, b) {
      return a.act - b.act || (a.kind === 'U' ? 0 : 1) - (b.kind === 'U' ? 0 : 1) || a.line - b.line;
    });

    actions.forEach(function (cmd) {
      var d = cmd.drone, p = cmd.type, n = cmd.count;

      function refuse(code, args) {
        log.report('error', code, Object.assign({ drone: String(d), turn: cmd.act, type: String(p), count: n, target: String(cmd.target) }, args),
          { line: cmd.line, time: cmd.end, focus: { kind: 'drone', id: d } });
      }

      var held = cargo[d].get(p) || 0;
      if (cmd.kind === 'W') cmd.ok = true;
      else if (cmd.kind === 'L') {
        var weight = load[d] + n * problem.weights[p];
        if (stock[cmd.target][p] < n) refuse('sim.stock', { have: stock[cmd.target][p] });
        else if (weight > problem.maxLoad) refuse('sim.heavy', { weight: weight, max: problem.maxLoad });
        else {
          cmd.ok = true;
          stock[cmd.target][p] -= n;
          cargo[d].set(p, held + n);
          load[d] = weight;
          moves[cmd.target].push(cmd);
        }
      } else if (held < n) refuse('sim.cargo', { have: held });
      else {
        var order = orders[cmd.target];
        var left = cmd.kind === 'D' ? order.left.get(p) || 0 : n;
        if (left < n) refuse('sim.toomany', { have: left });
        else {
          cmd.ok = true;
          cargo[d].set(p, held - n);
          load[d] -= n * problem.weights[p];
          if (cmd.kind === 'U') {
            stock[cmd.target][p] += n;
            moves[cmd.target].push(cmd);
          } else {
            order.left.set(p, left - n);
            order.missing -= n;
            order.deliveries.push(cmd);
            if (order.first < 0) order.first = cmd.act;
            if (!order.missing) {
              order.done = cmd.act;
              order.score = Math.ceil(100 * (problem.T - cmd.act) / problem.T);
            }
          }
        }
      }
      cmd.load = load[d];
    });

    var completed = orders.filter(function (o) { return o.done >= 0; }).sort(function (a, b) { return a.done - b.done; });
    var total = 0;
    var totals = [0].concat(completed.map(function (o) { return (total += o.score); }));

    return {
      duration: problem.T, score: total,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      drones: drones, orders: orders, moves: moves,
      doneTurns: completed.map(function (o) { return o.done; }), totals: totals
    };
  }

  /* Nombre de commandes livrees et score, apres `time` tours ecoules. */
  function progress(result, time) {
    var n = base.countUpTo(result.doneTurns, time - 1);
    return { orders: n, score: result.totals[n] };
  }

  /* Drone a l'instant `time` : position, commande en cours, phase (idle, fly, act, wait, end), charge. */
  function droneAt(problem, result, id, time) {
    var commands = result.drones[id].commands;
    var lo = 0, hi = commands.length; // derniere commande commencee
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (commands[mid].start <= time) lo = mid + 1; else hi = mid;
    }
    var index = lo - 1, cmd = commands[index];
    if (!cmd) return { r: problem.warehouses[0].r, c: problem.warehouses[0].c, phase: 'idle', load: 0, index: -1, cmd: null };
    if (time >= cmd.end) return { r: cmd.to.r, c: cmd.to.c, phase: 'end', load: cmd.load, index: index, cmd: cmd };
    var flying = time < cmd.act;
    var k = flying ? (time - cmd.start) / (cmd.act - cmd.start) : 1;
    return {
      r: cmd.from.r + (cmd.to.r - cmd.from.r) * k,
      c: cmd.from.c + (cmd.to.c - cmd.from.c) * k,
      phase: cmd.kind === 'W' ? 'wait' : flying ? 'fly' : 'act',
      load: index ? commands[index - 1].load : 0, index: index, cmd: cmd
    };
  }

  /* Produits a bord d'un drone : type -> nombre. */
  function cargoAt(result, id, time) {
    var cargo = new Map();
    result.drones[id].commands.forEach(function (cmd) {
      if (!cmd.ok || cmd.kind === 'W' || cmd.end > time) return;
      cargo.set(cmd.type, (cargo.get(cmd.type) || 0) + (cmd.kind === 'L' ? cmd.count : -cmd.count));
    });
    return cargo;
  }

  /* Stock d'un entrepot, par type de produit. */
  function stockAt(problem, result, id, time) {
    var stock = problem.warehouses[id].stock.slice();
    result.moves[id].forEach(function (cmd) {
      if (cmd.end <= time) stock[cmd.type] += cmd.kind === 'U' ? cmd.count : -cmd.count;
    });
    return stock;
  }

  /* Produits deja livres d'une commande : type -> nombre. */
  function deliveredAt(result, id, time) {
    var got = new Map();
    result.orders[id].deliveries.forEach(function (cmd) {
      if (cmd.end <= time) got.set(cmd.type, (got.get(cmd.type) || 0) + cmd.count);
    });
    return got;
  }

  return {
    parse: parse, simulate: simulate, flightTime: flightTime, progress: progress,
    droneAt: droneAt, cargoAt: cargoAt, stockAt: stockAt, deliveredAt: deliveredAt
  };
});
