/*
 * Lecture des fichiers et simulation de "Self-driving rides" (qualification 2018).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps : l'instant k (0..T) est l'etat apres k pas. Une course partie a l'instant s et
 * longue de d blocs arrive a l'instant s + d ; elle compte si s + d <= echeance.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.RidesSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function distance(a, b) { return Math.abs(a.r - b.r) + Math.abs(a.c - b.c); }

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(6, '@what.header');
    var R = f.range(h[0], 1, 10000, '@what.rows');
    var C = f.range(h[1], 1, 10000, '@what.columns');
    var F = f.range(h[2], 1, 1000, '@what.vehicles');
    var N = f.range(h[3], 1, 10000, '@what.rides');
    var B = f.range(h[4], 1, 10000, '@what.bonus');
    var T = f.range(h[5], 1, 1e9, '@what.steps');

    var rides = [];
    for (var i = 0; i < N; i++) {
      var v = f.ints(6, '@what.ride');
      var from = { r: f.range(v[0], 0, R - 1, '@what.rows'), c: f.range(v[1], 0, C - 1, '@what.columns') };
      var to = { r: f.range(v[2], 0, R - 1, '@what.rows'), c: f.range(v[3], 0, C - 1, '@what.columns') };
      var length = distance(from, to);
      if (!length) f.fail('in.samecell', {});
      rides.push({
        from: from, to: to, length: length,
        earliest: f.range(v[4], 0, T - 1, '@what.earliest'),
        // L'enonce annonce aussi f >= s + distance : une course impossible a tenir reste lisible.
        latest: f.range(v[5], 0, T, '@what.latest')
      });
    }
    f.end();
    return { R: R, C: C, F: F, N: N, B: B, T: T, rides: rides };
  }

  /* Listes de courses de chaque vehicule. Une course inconnue ou deja prise est retiree. */
  function readRoutes(problem, text, log) {
    var lines = base.splitLines(text);
    var routes = [], taken = new Map(), spacing = false;

    lines.forEach(function (line, index) {
      var place = { line: index + 1 };
      var t = base.tokens(line);
      if (!t.length) {
        // Des lignes vides apres la derniere ne derangent pas.
        if (routes.length < problem.F) log.report('warning', 'out.blank', {}, place);
        return;
      }
      if (!spacing && line !== t.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, place);
      }
      var id = routes.length;
      if (id >= problem.F) {
        routes.push(null);
        return;
      }
      var list = [];
      routes.push(list);
      var at = { line: index + 1, time: 0, focus: { kind: 'vehicle', id: id } };
      var bad = t.find(function (s) { return !/^\d+$/.test(s); });
      if (bad !== undefined) return log.report('error', 'out.int', { value: bad.slice(0, 20) }, at);
      var announced = Number(t[0]);
      if (announced !== t.length - 1) log.report('error', 'out.count', { expected: announced, found: t.length - 1 }, at);
      for (var i = 1; i < t.length; i++) {
        var ride = Number(t[i]);
        if (ride >= problem.N) log.report('error', 'sim.unknown', { value: t[i].slice(0, 20), max: String(problem.N - 1), vehicle: String(id) }, at);
        else if (taken.has(ride)) {
          log.report('error', 'sim.twice', { ride: String(ride), vehicle: String(id), other: String(taken.get(ride)) },
            { line: index + 1, time: 0, focus: { kind: 'ride', id: ride } });
        } else {
          taken.set(ride, id);
          list.push(ride);
        }
      }
    });

    if (routes.length !== problem.F) log.report('error', 'out.fleet', { expected: problem.F, found: routes.length }, {});
    routes.length = Math.min(routes.length, problem.F);
    while (routes.length < problem.F) routes.push([]);
    return routes;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var routes = text === null
      ? Array.from({ length: problem.F }, function () { return []; })
      : readRoutes(problem, text, log);

    var owner = new Int32Array(problem.N).fill(-1); // vehicule de chaque course
    var trips = new Array(problem.N).fill(null);    // { vehicle, leave, start, end, bonus, points }
    var done = [];                                  // courses terminees avant T
    var total = { distance: 0, bonus: 0, onTime: 0, late: 0, ignored: 0, unassigned: 0 };

    var vehicles = routes.map(function (list, id) {
      var at = { r: 0, c: 0 }, now = 0, out = { rides: list, trips: [], score: 0 };
      list.forEach(function (i) {
        var ride = problem.rides[i];
        owner[i] = id;
        if (now >= problem.T) { total.ignored++; return; }
        var start = Math.max(ride.earliest, now + distance(at, ride.from));
        var trip = { ride: i, vehicle: id, from: at, leave: now, start: start, end: start + ride.length, points: 0, bonus: 0 };
        if (trip.end <= ride.latest) {
          trip.bonus = start === ride.earliest ? problem.B : 0;
          trip.points = ride.length + trip.bonus;
          total.distance += ride.length;
          total.bonus += trip.bonus;
          total.onTime++;
          out.score += trip.points;
        } else total.late++;
        if (trip.end <= problem.T) done.push(trip);
        trips[i] = trip;
        out.trips.push(trip);
        at = ride.to;
        now = trip.end;
      });
      return out;
    });
    total.unassigned = owner.reduce(function (n, v) { return n + (v < 0 ? 1 : 0); }, 0);

    done.sort(function (a, b) { return a.end - b.end; });
    var score = 0, served = 0;
    var totals = [0], servedCounts = [0];
    done.forEach(function (trip) {
      totals.push(score += trip.points);
      servedCounts.push(served += trip.points ? 1 : 0);
    });

    return {
      duration: problem.T, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      vehicles: vehicles, trips: trips, owner: owner, total: total,
      doneTimes: done.map(function (t) { return t.end; }), totals: totals, served: servedCounts
    };
  }

  /* Courses reussies et score, a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.doneTimes, time);
    return { rides: result.served[n], score: result.totals[n] };
  }

  /* Point a `k` blocs sur le chemin de a vers b : les rangees d'abord, puis les colonnes. */
  function along(a, b, k) {
    var rows = Math.abs(b.r - a.r), cols = Math.abs(b.c - a.c);
    if (k <= rows) return { r: a.r + Math.sign(b.r - a.r) * k, c: a.c };
    return { r: b.r, c: a.c + Math.sign(b.c - a.c) * Math.min(k - rows, cols) };
  }

  /* Vehicule a l'instant `time` : position, phase (idle, go, wait, ride, end), course en cours. */
  function vehicleAt(problem, result, id, time) {
    var trips = result.vehicles[id].trips;
    var lo = 0, hi = trips.length; // derniere course preparee
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (trips[mid].leave <= time) lo = mid + 1; else hi = mid;
    }
    var trip = trips[lo - 1];
    if (!trip) return { r: 0, c: 0, phase: 'idle', trip: null, index: -1 };
    var ride = problem.rides[trip.ride], place, phase;
    if (time >= trip.end) { place = ride.to; phase = 'end'; }
    else if (time >= trip.start) { place = along(ride.from, ride.to, time - trip.start); phase = 'ride'; }
    else {
      var approach = distance(trip.from, ride.from), k = time - trip.leave;
      place = along(trip.from, ride.from, k);
      phase = k < approach ? 'go' : 'wait';
    }
    return { r: place.r, c: place.c, phase: phase, trip: trip, index: lo - 1 };
  }

  /* Course a l'instant `time` : waiting (a servir), going (a bord), done (a l'heure), late. */
  function rideState(result, id, time) {
    var trip = result.trips[id];
    if (!trip || time < trip.start) return 'waiting';
    if (time < trip.end) return 'going';
    return trip.points ? 'done' : 'late';
  }

  return {
    parse: parse, simulate: simulate, distance: distance, progress: progress,
    along: along, vehicleAt: vehicleAt, rideState: rideState
  };
});
