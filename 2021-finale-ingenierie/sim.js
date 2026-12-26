/*
 * Lecture des fichiers et simulation de "Software engineering at scale" (finale 2021).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps en jours. Une tache commencee au jour s et longue de d jours occupe les jours s a s + d - 1 ;
 * son effet (service deplace, binaire cree, fonction codee) vaut a l'instant s + d. A chaque jour,
 * les taches finies prennent effet, puis les ingenieurs libres commencent la suivante, dans l'ordre
 * du fichier.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.EngineerSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var NAME = /^[a-z-]{1,20}$/, NUMBER = /^\d+$/;

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(6, '@what.header');
    var L = f.range(h[0], 1, 1000, '@what.days');
    var G = f.range(h[1], 1, 100000, '@what.engineers');
    var S = f.range(h[2], 1, 10000, '@what.services');
    var B = f.range(h[3], 1, 10000, '@what.binaries');
    var F = f.range(h[4], 1, 10000, '@what.features');
    var N = f.range(h[5], 1, 10, '@what.newdays');

    function int(value, min, max, what) {
      if (!NUMBER.test(value)) f.fail('in.int', { value: String(value).slice(0, 20), what: what });
      return f.range(Number(value), min, max, what);
    }
    function name(value, what) {
      if (!NAME.test(value)) f.fail('in.name', { name: String(value).slice(0, 40), what: what });
      return value;
    }

    var services = [], home = new Int32Array(S), byService = new Map();
    for (var s = 0; s < S; s++) {
      var v = base.tokens(f.line('@what.service'));
      if (v.length !== 2) f.fail('in.fields', { expected: 2, found: v.length, what: '@what.service' });
      if (byService.has(v[0])) f.fail('in.twice', { name: v[0] });
      byService.set(name(v[0], '@what.service'), s);
      services.push(v[0]);
      home[s] = int(v[1], 0, B - 1, '@what.binary');
    }

    var features = [], byFeature = new Map(), demand = new Int32Array(S), total = 0;
    for (var i = 0; i < F; i++) {
      var w = base.tokens(f.line('@what.feature'));
      if (w.length !== 4) f.fail('in.fields', { expected: 4, found: w.length, what: '@what.feature' });
      if (byFeature.has(w[0])) f.fail('in.twice', { name: w[0] });
      var feature = {
        name: name(w[0], '@what.feature'), difficulty: int(w[2], 1, 100, '@what.difficulty'),
        users: int(w[3], 1, 100000, '@what.users'), services: null
      };
      var M = int(w[1], 1, S, '@what.servicecount');
      total += M;
      if (total > 2000000) f.fail('in.big', {});
      var needed = base.tokens(f.line('@what.needed'));
      if (needed.length !== M) f.fail('in.fields', { expected: M, found: needed.length, what: '@what.needed' });
      var seen = new Set();
      feature.services = Int32Array.from(needed, function (n) {
        var id = byService.get(n);
        if (id === undefined) f.fail('in.unknown', { name: n.slice(0, 40) });
        if (seen.has(id)) f.fail('in.twice', { name: n });
        seen.add(id);
        demand[id]++;
        return id;
      });
      byFeature.set(feature.name, i);
      features.push(feature);
    }
    f.end();
    return {
      L: L, G: G, S: S, B: B, F: F, N: N, services: services, home: home, byService: byService,
      features: features, byFeature: byFeature, demand: demand
    };
  }

  /* Lignes non vides de la solution, avec leur numero. */
  function solutionLines(text, log) {
    var lines = base.splitLines(text), out = [], spacing = false, blank = 0;
    lines.forEach(function (line, i) {
      var v = base.tokens(line);
      if (!v.length) { blank = blank || i + 1; return; }
      if (blank) { log.report('warning', 'out.blank', {}, { line: blank }); blank = 0; }
      if (!spacing && line !== v.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: i + 1 });
      }
      out.push({ line: i + 1, v: v });
    });
    return out;
  }

  var ARGS = { impl: 2, move: 2, 'new': 0, wait: 1 };

  /* Taches de chaque ingenieur : { kind, line, feature, service, to, days }. Les fautives sont ecartees. */
  function read(problem, text, log) {
    var plans = [], lines = solutionLines(text, log), pos = 0;
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return plans; }

    /* Une ligne faite d'un seul nombre, ou null (signalee). */
    function number() {
      var l = lines[pos++];
      if (l.v.length === 1 && NUMBER.test(l.v[0])) return { line: l.line, value: Number(l.v[0]) };
      log.report('error', 'out.header', { value: l.v.join(' ').slice(0, 40) }, { line: l.line });
      return null;
    }

    var head = number();
    if (!head) return plans;
    if (head.value > problem.G) log.report('error', 'out.toomany', { found: head.value, max: problem.G }, { line: head.line });
    var count = Math.min(head.value, problem.G);
    for (var e = 0; e < count; e++) {
      if (pos >= lines.length) { log.report('error', 'out.short', { expected: head.value, found: e }, {}); return plans; }
      var T = number();
      if (!T) return plans;
      if (T.value < 1 || T.value > problem.L) log.report('error', 'out.taskcount', { found: T.value, max: problem.L }, { line: T.line });
      var tasks = [];
      plans.push(tasks);
      for (var i = 0; i < T.value; i++) {
        if (pos >= lines.length) { log.report('error', 'out.cut', { engineer: e, expected: T.value, found: i }, {}); return plans; }
        var l = lines[pos++], v = l.v, place = { line: l.line };
        var args = Object.prototype.hasOwnProperty.call(ARGS, v[0]) ? ARGS[v[0]] : -1;
        if (args < 0 || v.length !== args + 1) { log.report('error', 'sim.task', { value: v.join(' ').slice(0, 60) }, place); continue; }
        var task = { kind: v[0], line: l.line };
        if (task.kind === 'wait') {
          task.days = NUMBER.test(v[1]) ? Number(v[1]) : 0;
          if (task.days < 1 || task.days > problem.L) { log.report('error', 'sim.wait', { value: v[1].slice(0, 20), max: problem.L }, place); continue; }
        } else if (task.kind !== 'new') {
          var key = task.kind === 'impl' ? 'feature' : 'service';
          task[key] = (task.kind === 'impl' ? problem.byFeature : problem.byService).get(v[1]);
          if (task[key] === undefined) { log.report('error', 'sim.' + key, { name: v[1].slice(0, 40) }, place); continue; }
          if (!NUMBER.test(v[2])) { log.report('error', 'sim.task', { value: v.join(' ').slice(0, 60) }, place); continue; }
          task.to = Number(v[2]);
        }
        tasks.push(task);
      }
    }
    if (pos < lines.length) log.report('error', 'out.more', { expected: head.value }, { line: lines[pos].line });
    return plans;
  }

  /*
   * Joue les taches. Rend, pour chaque ingenieur, les taches faites : { start, end, kind, line, ... },
   * avec pour "impl" : feature, binary, services (codes a la fin), size et crowd (les R et C de
   * l'enonce) ; pour "move" : service, from, to.
   */
  function run(problem, plans, log) {
    var L = problem.L, S = problem.S;
    var binary = Int32Array.from(problem.home);
    var size = [], working = [], moving = [];
    for (var b = 0; b < problem.B; b++) { size.push(0); working.push(0); moving.push(false); }
    for (var s = 0; s < S; s++) size[binary[s]]++;

    var busy = new Set();                     // "fonction binaire" en cours
    var missing = problem.features.map(function (x) { return x.services.length; });
    var coded = problem.features.map(function () { return new Set(); });
    var launched = new Int32Array(problem.F).fill(-1);
    var timelines = plans.map(function () { return []; });
    var next = new Int32Array(plans.length);
    var due = [], moves = [], created = [], launches = [], doing = [];
    for (var d = 0; d <= L; d++) due.push([]);
    for (var e = 0; e < plans.length; e++) due[0].push(e);

    function finish(x) {
      if (x.kind === 'move') {
        moving[x.from] = moving[x.to] = false;
        size[x.from]--;
        size[x.to]++;
        binary[x.service] = x.to;
        moves.push({ time: x.end, service: x.service, from: x.from, to: x.to });
      } else if (x.kind === 'new') {
        created[x.binary - problem.B] = x.end;
        moving[x.binary] = false;
      } else if (x.kind === 'impl') {
        working[x.binary]--;
        busy.delete(x.feature + ' ' + x.binary);
        var done = coded[x.feature];
        x.services.forEach(function (service) {
          if (!done.has(service)) { done.add(service); missing[x.feature]--; }
        });
        if (!missing[x.feature] && launched[x.feature] < 0) {
          launched[x.feature] = x.end;
          launches.push({ time: x.end, feature: x.feature, points: problem.features[x.feature].users * (L - x.end) });
        }
      }
    }

    /* La tache peut-elle commencer au jour `day` ? Rend la tache faite, ou null (signalee). */
    function start(e, task, day) {
      var place = { line: task.line, time: day, focus: { kind: 'engineer', id: e } };
      function refuse(code, args) {
        log.report('error', code, Object.assign({ engineer: e }, args), place);
        return null;
      }
      function exists(b) { return b < size.length && !(b >= problem.B && created[b - problem.B] < 0); }

      var x = { start: day, kind: task.kind, line: task.line };
      if (task.kind === 'wait') x.end = day + task.days;
      else if (task.kind === 'new') {
        x.binary = size.length;
        size.push(0);
        working.push(0);
        moving.push(true); // indisponible tant qu'il n'est pas cree
        created.push(-1);
        x.end = day + problem.N;
      } else if (task.kind === 'move') {
        var from = binary[task.service], to = task.to;
        if (!exists(to)) return refuse('sim.binary', { binary: to });
        if (to === from) return refuse('sim.same', { service: problem.services[task.service], binary: to });
        var held = working[from] || moving[from] ? from : working[to] || moving[to] ? to : -1;
        if (held >= 0) return refuse('sim.busy', { service: problem.services[task.service], binary: held });
        moving[from] = moving[to] = true;
        x.service = task.service;
        x.from = from;
        x.to = to;
        x.end = day + Math.max(size[from], size[to]);
      } else {
        var b = task.to, feature = problem.features[task.feature];
        if (!exists(b)) return refuse('sim.binary', { binary: b });
        if (moving[b]) return refuse('sim.locked', { feature: feature.name, binary: b });
        var key = task.feature + ' ' + b;
        if (busy.has(key)) return refuse('sim.concurrent', { feature: feature.name, binary: b });
        busy.add(key);
        x.feature = task.feature;
        x.binary = b;
        x.services = [];
        feature.services.forEach(function (service) { if (binary[service] === b) x.services.push(service); });
        x.useless = x.services.every(function (service) { return coded[task.feature].has(service); });
        if (x.useless) log.report('warning', 'sim.useless', { engineer: e, feature: feature.name, binary: b }, place);
        x.size = size[b];
        x.crowd = working[b]++;
        x.end = day + feature.difficulty + x.size + x.crowd;
      }
      return x;
    }

    for (var day = 0; day <= L; day++) {
      var free = due[day].sort(function (a, b) { return a - b; });
      // D'abord tout ce qui finit aujourd'hui.
      free.forEach(function (e) { if (doing[e]) finish(doing[e]); doing[e] = null; });
      if (day === L) break; // ce qui commencerait plus tard est ignore
      free.forEach(function (e) {
        var tasks = plans[e];
        while (next[e] < tasks.length) {
          var x = start(e, tasks[next[e]++], day);
          if (!x) continue;
          timelines[e].push(x);
          if (x.end <= L) { doing[e] = x; due[x.end].push(e); }
          break;
        }
      });
    }
    return { timelines: timelines, moves: moves, launches: launches, launched: launched, binaries: size.length, created: created };
  }

  function simulate(problem, text) {
    var log = base.journal();
    var plans = text === null ? [] : read(problem, text, log);
    var out = run(problem, plans, log);

    var score = 0, sums = [0], times = [], duration = 0;
    out.launches.forEach(function (x) {
      times.push(x.time);
      sums.push(score += x.points);
    });
    var starts = new Int32Array(problem.L + 1);
    out.timelines.forEach(function (list) {
      list.forEach(function (x) {
        duration = Math.max(duration, Math.min(x.end, problem.L));
        if (x.kind === 'wait') return;
        starts[x.start]++;
        if (x.end <= problem.L) starts[x.end]--;
      });
    });
    for (var d = 1; d <= problem.L; d++) starts[d] += starts[d - 1];

    return Object.assign(out, {
      // Avec une solution, le temps va jusqu'au terme : une fonction rapporte par jour restant.
      duration: text === null || !duration ? 0 : problem.L,
      score: score, issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      times: times, sums: sums, atWork: starts
    });
  }

  /* Fonctions lancees et points acquis a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.times, time);
    return { launched: n, score: result.sums[n] };
  }

  /* Plafond : chaque fonction lancee au plus tot, apres sa difficulte et un service au moins. */
  function ceiling(problem) {
    return problem.features.reduce(function (sum, f) {
      return sum + f.users * Math.max(0, problem.L - f.difficulty - 1);
    }, 0);
  }

  return { parse: parse, simulate: simulate, progress: progress, ceiling: ceiling };
});
