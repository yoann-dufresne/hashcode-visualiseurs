/*
 * Lecture des fichiers et simulation de "Traffic signaling" (qualification 2021).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps : l'instant k (0..D) est l'etat apres k secondes, voitures de l'instant k deja passees.
 * Un feu vert laisse passer une voiture par seconde. Deux voitures n'arrivent jamais ensemble au bout
 * d'une rue (une seule y entre par seconde), sauf au depart ou l'ordre du fichier les range : l'ordre
 * d'une file est donc toujours fixe, et l'heure de passage d'une voiture est connue des son arrivee.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.SignalSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(5, '@what.header');
    var D = f.range(h[0], 1, 10000, '@what.duration');
    var I = f.range(h[1], 2, 100000, '@what.junctions');
    var S = f.range(h[2], 2, 100000, '@what.streets');
    var V = f.range(h[3], 1, 1000, '@what.cars');
    var F = f.range(h[4], 1, 1000, '@what.bonus');

    function int(value, min, max, what) {
      if (!/^-?\d+$/.test(value)) f.fail('in.int', { value: value.slice(0, 20), what: what });
      return f.range(Number(value), min, max, what);
    }

    var streets = [], byName = new Map();
    for (var s = 0; s < S; s++) {
      var v = base.tokens(f.line('@what.street'));
      if (v.length !== 4) f.fail('in.fields', { expected: 4, found: v.length, what: '@what.street' });
      var name = v[2];
      if (!/^[a-z-]{3,30}$/.test(name)) f.fail('in.name', { name: name.slice(0, 40) });
      if (byName.has(name)) f.fail('in.twice', { name: name });
      byName.set(name, s);
      streets.push({
        from: int(v[0], 0, I - 1, '@what.junction'), to: int(v[1], 0, I - 1, '@what.junction'),
        name: name, length: int(v[3], 1, D, '@what.length')
      });
    }

    var cars = [];
    for (var c = 0; c < V; c++) {
      var p = base.tokens(f.line('@what.car'));
      var count = int(p[0] || '', 2, 1000, '@what.path');
      if (p.length !== count + 1) f.fail('in.fields', { expected: count + 1, found: p.length, what: '@what.car' });
      var path = new Int32Array(count);
      for (var k = 0; k < count; k++) {
        var id = byName.get(p[k + 1]);
        if (id === undefined) f.fail('in.unknown', { name: p[k + 1].slice(0, 40) });
        if (k && streets[path[k - 1]].to !== streets[id].from) f.fail('in.path', { a: p[k], b: p[k + 1] });
        path[k] = id;
      }
      cars.push(path);
    }
    f.end();
    return { D: D, I: I, S: S, V: V, F: F, streets: streets, cars: cars, byName: byName };
  }

  /*
   * Programmes des feux : une liste de { street, duration } par carrefour, ou null.
   * Une ligne fautive est retiree ; un carrefour inconnu ou deja regle est lu, mais ignore.
   */
  function readSchedules(problem, text, log) {
    var lines = base.splitLines(text), pos = 0, spacing = false;
    var schedules = new Array(problem.I).fill(null);

    /* Prochaine ligne non vide, ou null a la fin du fichier. */
    function next() {
      while (pos < lines.length) {
        var t = base.tokens(lines[pos++]);
        if (t.length) {
          if (!spacing && lines[pos - 1] !== t.join(' ')) {
            spacing = true;
            log.report('warning', 'out.spacing', {}, { line: pos });
          }
          return t;
        }
        // Des lignes vides apres la derniere ne derangent pas.
        if (lines.slice(pos).some(function (l) { return l.trim() !== ''; })) log.report('warning', 'out.blank', {}, { line: pos });
      }
      return null;
    }

    /* Une ligne d'un seul entier ; null si elle manque ou si elle est illisible : la lecture s'arrete. */
    function single(what) {
      var t = next();
      if (!t) log.report('error', 'out.end', { what: what }, {});
      else if (t.length !== 1 || !/^\d+$/.test(t[0])) {
        log.report('error', 'out.single', { what: what, value: t.join(' ').slice(0, 40) }, { line: pos });
      } else return Number(t[0]);
      return null;
    }

    var announced = single('@what.count');
    if (announced === null) return schedules;
    if (announced > problem.I) log.report('error', 'out.toomany', { found: announced, max: problem.I }, { line: pos });

    for (var i = 0; i < announced; i++) {
      var id = single('@what.id');
      if (id === null) return schedules;
      var focus = id < problem.I ? { kind: 'junction', id: id } : undefined;
      var place = function () { return { line: pos, time: 0, focus: focus }; };
      var list = [];
      if (!focus) log.report('error', 'sim.junction', { id: String(id), max: String(problem.I - 1) }, place());
      else if (schedules[id]) log.report('error', 'sim.again', { id: String(id) }, place());
      else schedules[id] = list;
      var count = single('@what.lights');
      if (count === null) return schedules;
      if (!count) log.report('error', 'sim.empty', { id: String(id) }, place());

      var seen = new Set();
      for (var k = 0; k < count; k++) {
        var t = next();
        if (!t) { log.report('error', 'out.end', { what: '@what.light' }, {}); return schedules; }
        if (t.length === 1 && /^\d+$/.test(t[0])) { // le programme suivant commence deja
          log.report('error', 'out.short', { id: String(id), expected: count, found: k }, place());
          return schedules;
        }
        if (t.length !== 2) { log.report('error', 'out.light', { value: t.join(' ').slice(0, 40) }, place()); continue; }
        var street = problem.byName.get(t[0]), name = t[0].slice(0, 40), duration = Number(t[1]);
        if (street === undefined) log.report('error', 'sim.street', { name: name }, place());
        else if (focus && problem.streets[street].to !== id) log.report('error', 'sim.elsewhere', { name: name, id: String(id) }, place());
        else if (seen.has(street)) log.report('error', 'sim.twice', { name: name, id: String(id) }, place());
        else if (!/^\d+$/.test(t[1]) || duration < 1 || duration > problem.D) {
          log.report('error', 'sim.duration', { name: name, value: t[1].slice(0, 20), max: problem.D }, place());
        } else {
          seen.add(street);
          list.push({ street: street, duration: duration });
        }
      }
    }
    if (next()) log.report('error', 'out.more', { expected: announced }, { line: pos });
    return schedules;
  }

  /* Premier instant >= time ou le feu est vert. light : { start, duration, cycle }. */
  function nextGreen(light, time) {
    var phase = time % light.cycle;
    if (phase < light.start) return time + light.start - phase;
    if (phase >= light.start + light.duration) return time + light.cycle - phase + light.start;
    return time;
  }

  function isGreen(light, time) { return !!light && nextGreen(light, Math.floor(time)) === Math.floor(time); }

  function simulate(problem, text) {
    var log = base.journal(), D = problem.D;
    var schedules = text === null ? new Array(problem.I).fill(null) : readSchedules(problem, text, log);

    var lights = new Array(problem.S).fill(null); // null : toujours rouge
    schedules.forEach(function (list) {
      if (!list) return;
      var cycle = list.reduce(function (sum, x) { return sum + x.duration; }, 0), start = 0;
      list.forEach(function (x) {
        lights[x.street] = { start: start, duration: x.duration, cycle: cycle };
        start += x.duration;
      });
    });

    // Par voiture et par rue du trajet : arrivee au bout, puis passage du carrefour ; -1 : pas avant D.
    var journeys = problem.cars.map(function (path, id) {
      return { id: id, path: path, arrive: new Int32Array(path.length).fill(-1), cross: new Int32Array(path.length).fill(-1), end: -1, points: 0, wait: 0 };
    });
    var streetWait = new Float64Array(problem.S), junctionWait = new Float64Array(problem.I);
    var streetPassed = new Int32Array(problem.S);
    var free = new Int32Array(problem.S); // premier instant ou la voiture suivante peut passer
    var total = { wait: 0, arrived: 0, blocked: 0, late: 0 };

    if (text !== null) {
      var agenda = Array.from({ length: D }, function () { return []; }); // arrivees au bout d'une rue
      journeys.forEach(function (j) { agenda[0].push({ j: j, k: 0 }); });
      for (var now = 0; now < D; now++) {
        agenda[now].forEach(function (event) {
          var j = event.j, k = event.k, street = j.path[k], light = lights[street];
          j.arrive[k] = now;
          var at = light ? nextGreen(light, Math.max(now, free[street])) : D;
          if (light) free[street] = at + 1;
          var wait = Math.min(at, D) - now;
          j.wait += wait;
          total.wait += wait;
          streetWait[street] += wait;
          junctionWait[problem.streets[street].to] += wait;
          if (at >= D) return;
          j.cross[k] = at;
          streetPassed[street]++;
          var then = at + problem.streets[j.path[k + 1]].length;
          if (k + 2 < j.path.length) {
            if (then < D) agenda[then].push({ j: j, k: k + 1 });
          } else if (then <= D) {
            j.arrive[k + 1] = j.end = then;
            j.points = problem.F + D - then;
          }
        });
        agenda[now] = null;
      }
    }

    var done = journeys.filter(function (j) { return j.end >= 0; }).sort(function (a, b) { return a.end - b.end; });
    var totals = [0], score = 0;
    done.forEach(function (j) { totals.push(score += j.points); });
    total.arrived = done.length;
    journeys.forEach(function (j) {
      if (j.end >= 0) return;
      var at = carAt(problem, j, D);
      if (at.phase === 'queue' && !lights[at.street]) total.blocked++; else total.late++;
    });

    return {
      duration: text === null ? 0 : D, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      schedules: schedules, lights: lights, journeys: journeys, total: total,
      streetWait: streetWait, streetPassed: streetPassed, junctionWait: junctionWait,
      doneTimes: done.map(function (j) { return j.end; }), totals: totals
    };
  }

  /* Voitures arrivees et score, a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.doneTimes, time);
    return { cars: n, score: result.totals[n] };
  }

  /*
   * Voiture a l'instant `time` : phase (queue : au bout de la rue, drive, done), rue et son rang
   * dans le trajet, since (debut de la phase), part (fraction de la rue parcourue).
   */
  function carAt(problem, j, time) {
    var lo = 0, hi = j.path.length - 1; // nombre de carrefours passes
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (j.cross[mid] >= 0 && j.cross[mid] <= time) lo = mid + 1; else hi = mid;
    }
    var street = j.path[lo], entered = lo ? j.cross[lo - 1] : 0;
    var out = { phase: 'drive', street: street, index: lo, since: entered, part: 1 };
    if (j.end >= 0 && time >= j.end) { out.phase = 'done'; out.since = j.end; return out; }
    var length = problem.streets[street].length;
    if (lo && time < entered + length) out.part = (time - entered) / length;
    else { out.phase = 'queue'; out.since = lo ? entered + length : 0; }
    return out;
  }

  /* Total si aucune voiture n'attendait jamais. */
  function ceiling(problem) {
    return problem.cars.reduce(function (sum, path) {
      var time = 0;
      for (var k = 1; k < path.length; k++) time += problem.streets[path[k]].length;
      return sum + (time <= problem.D ? problem.F + problem.D - time : 0);
    }, 0);
  }

  return { parse: parse, simulate: simulate, nextGreen: nextGreen, isGreen: isGreen, progress: progress, carAt: carAt, ceiling: ceiling };
});
