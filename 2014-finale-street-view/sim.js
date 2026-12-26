/*
 * Lecture des fichiers et simulation de "Street View Routing" (finale 2014).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps : en secondes. Un trajet parti a l'instant s et de cout c arrive a l'instant s + c ;
 * la rue est photographiee a l'arrivee, et le trajet doit finir au plus tard a l'instant T.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.StreetViewSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var MAX_VISITS = 1000000; // regle de l'enonce
  /* Garde-fous memoire du navigateur (pas des regles du probleme). */
  var MAX_NODES = 200000, MAX_STREETS = 500000, MAX_TOTAL_VISITS = 3000000;

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(5, '@what.header');
    var N = f.range(h[0], 1, 1e9, '@what.junctions');
    var M = f.range(h[1], 0, 1e9, '@what.streets');
    if (N > MAX_NODES || M > MAX_STREETS) throw base.InputError('in.big', {});
    var T = f.range(h[2], 1, 1e9, '@what.duration');
    var C = f.range(h[3], 1, 1000, '@what.cars');
    var S = f.range(h[4], 0, N - 1, '@what.start');

    function decimal(s, limit, what) {
      if (!/^-?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(s)) f.fail('in.number', { value: s.slice(0, 20), what: what });
      return f.range(Number(s), -limit, limit, what);
    }

    var junctions = [];
    for (var i = 0; i < N; i++) {
      var p = base.tokens(f.line('@what.junction'));
      if (p.length !== 2) f.fail('in.count', { expected: 2, found: p.length, what: '@what.junction' });
      junctions.push({ lat: decimal(p[0], 90, '@what.latitude'), lon: decimal(p[1], 180, '@what.longitude') });
    }

    var streets = [], links = junctions.map(function () { return []; }), length = 0;
    for (var j = 0; j < M; j++) {
      var v = f.ints(5, '@what.street');
      var street = {
        a: f.range(v[0], 0, N - 1, '@what.junction'), b: f.range(v[1], 0, N - 1, '@what.junction'),
        both: f.range(v[2], 1, 2, '@what.direction') === 2,
        cost: f.range(v[3], 0, 1e9, '@what.cost'), length: f.range(v[4], 0, 1e9, '@what.length')
      };
      if (street.a === street.b) f.fail('in.loop', {});
      if (find(links, street.a, street.b) >= 0) f.fail('in.twice', {});
      links[street.a].push(street.b, j);
      links[street.b].push(street.a, j);
      length += street.length;
      streets.push(street);
    }
    f.end();
    return { N: N, M: M, T: T, C: C, S: S, junctions: junctions, streets: streets, links: links, length: length };
  }

  /* Rue entre deux carrefours voisins (links : liste [voisin, rue, ...] par carrefour), ou -1. */
  function find(links, a, b) {
    var list = links[a];
    for (var i = 0; i < list.length; i += 2) if (list[i] === b) return list[i + 1];
    return -1;
  }

  /*
   * Parcours de chaque voiture : { line, street, from, to, start, end }. Un trajet impossible
   * (street = -1) est un saut sans duree ; une rue prise a contresens ne compte pas (counts).
   */
  function readRoutes(problem, text, log) {
    var lines = base.splitLines(text);
    var cars = [];
    for (var i = 0; i < problem.C; i++) cars.push({ moves: [], end: 0, visits: 0 });
    var pos = 0, spacing = false, total = 0;

    /* Entier seul sur la ligne suivante ; null : la lecture s'arrete la. */
    function next(car) {
      while (pos < lines.length && !lines[pos].trim()) {
        log.report('warning', 'out.blank', {}, { line: pos + 1 });
        pos++;
      }
      if (pos >= lines.length) {
        log.report('error', car === null ? 'out.header' : 'out.end', { car: String(car) }, { line: pos + 1 });
        return null;
      }
      var line = lines[pos++], s = line.trim();
      if (!spacing && line !== s) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: pos });
      }
      if (!/^\d+$/.test(s)) {
        log.report('error', 'out.int', { value: s.slice(0, 20) }, { line: pos });
        return null;
      }
      return Number(s);
    }

    var count = next(null);
    if (count === null) return cars;
    if (count !== problem.C) log.report('error', 'out.fleet', { expected: problem.C, found: count }, { line: pos });

    for (var id = 0; id < Math.min(count, problem.C); id++) {
      var visits = next(id);
      if (visits === null) return cars;
      if (visits < 1 || visits > MAX_VISITS || (total += visits) > MAX_TOTAL_VISITS) {
        log.report('error', 'out.visits', { car: String(id), value: visits, max: MAX_VISITS }, { line: pos });
        return cars;
      }
      if (!readRoute(cars[id], id, visits)) return cars;
    }
    if (count <= problem.C) {
      while (pos < lines.length && !lines[pos].trim()) pos++;
      if (pos < lines.length) log.report('error', 'out.extra', {}, { line: pos + 1 });
    }
    return cars;

    function readRoute(car, id, visits) {
      var at = problem.S, now = 0, late = false;
      for (var k = 0; k < visits; k++) {
        var to = next(id);
        if (to === null) return false;
        car.visits++;
        var place = { line: pos, time: now, focus: { kind: 'car', id: id } };
        if (to >= problem.N) {
          log.report('error', 'sim.unknown', { car: String(id), value: String(to), max: String(problem.N - 1) }, place);
          continue;
        }
        if (k === 0) {
          if (to === problem.S) continue;
          // Depart oublie ou faux : la voiture part quand meme de S.
          log.report('error', 'sim.start', { car: String(id), value: String(to), start: String(problem.S) }, place);
          if (find(problem.links, problem.S, to) < 0) { at = to; car.moves.push({ line: pos, street: -1, from: problem.S, to: to, start: 0, end: 0, counts: false }); continue; }
        }
        if (late) continue;
        var index = find(problem.links, at, to), street = problem.streets[index];
        var move = { line: pos, street: index, from: at, to: to, start: now, end: now, counts: false };
        if (index < 0) log.report('error', 'sim.nostreet', { car: String(id), from: String(at), to: String(to) }, place);
        else {
          move.end = now + street.cost;
          if (move.end > problem.T) {
            log.report('error', 'sim.late', { car: String(id), end: move.end, max: problem.T, ignored: visits - k }, place);
            late = true;
            continue;
          }
          move.counts = street.both || street.a === at;
          if (!move.counts) log.report('error', 'sim.oneway', { car: String(id), from: String(at), to: String(to) }, place);
        }
        car.moves.push(move);
        at = to;
        now = move.end;
      }
      car.end = now;
      return true;
    }
  }

  function simulate(problem, text) {
    var log = base.journal();
    var cars = text === null ? readRoutes(problem, idle(problem), base.journal()) : readRoutes(problem, text, log);

    // Premiere photo de chaque rue : la plus ancienne arrivee, puis la voiture de plus petit numero.
    var first = new Array(problem.M).fill(Infinity), by = new Int32Array(problem.M).fill(-1);
    cars.forEach(function (car, id) {
      car.gain = 0;
      car.distance = 0;
      car.moves.forEach(function (move) {
        if (move.street < 0) return;
        car.distance += problem.streets[move.street].length;
        if (move.counts && move.end < first[move.street]) {
          first[move.street] = move.end;
          by[move.street] = id;
        }
      });
      car.end = car.moves.length ? car.moves[car.moves.length - 1].end : 0;
    });

    var covered = [];
    for (var s = 0; s < problem.M; s++) if (by[s] >= 0) covered.push(s);
    covered.sort(function (a, b) { return first[a] - first[b]; });
    var score = 0;
    var totals = [0].concat(covered.map(function (s) {
      cars[by[s]].gain += problem.streets[s].length;
      return (score += problem.streets[s].length);
    }));

    return {
      duration: problem.T, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      cars: cars, first: first, by: by,
      coveredTimes: covered.map(function (s) { return first[s]; }), totals: totals
    };
  }

  /* Solution vide : chaque voiture reste au depart. */
  function idle(problem) {
    return problem.C + '\n' + ('1\n' + problem.S + '\n').repeat(problem.C);
  }

  /* Rues photographiees et score a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.coveredTimes, time);
    return { streets: n, score: result.totals[n] };
  }

  /* Voiture a l'instant `time` : carrefours encadrants, fraction parcourue, trajet en cours. */
  function carAt(problem, result, id, time) {
    var moves = result.cars[id].moves;
    var lo = 0, hi = moves.length; // dernier trajet commence
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (moves[mid].start <= time) lo = mid + 1; else hi = mid;
    }
    var move = moves[lo - 1];
    if (!move) return { from: problem.S, to: problem.S, k: 0, move: null, index: -1, driving: false };
    var driving = time < move.end;
    return {
      from: move.from, to: move.to, k: driving ? (time - move.start) / (move.end - move.start) : 1,
      move: move, index: lo - 1, driving: driving
    };
  }

  /* Passages dans une rue, dans l'ordre du temps : { car, move }. */
  function passes(result, street) {
    var list = [];
    result.cars.forEach(function (car, id) {
      car.moves.forEach(function (move) { if (move.street === street) list.push({ car: id, move: move }); });
    });
    return list.sort(function (a, b) { return a.move.end - b.move.end || a.car - b.car; });
  }

  return { parse: parse, simulate: simulate, progress: progress, carAt: carAt, passes: passes, find: find };
});
