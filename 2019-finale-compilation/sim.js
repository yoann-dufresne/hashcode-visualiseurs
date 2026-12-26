/*
 * Lecture des fichiers et simulation de "Compiling Google" (finale 2019).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Temps en secondes. Les etapes sont lues dans l'ordre du fichier : un serveur les execute dans cet
 * ordre, et une etape ne compte que sur les compilations placees avant elle.
 * Une dependance est disponible sur un serveur quand il l'a compilee lui-meme, ou quand la premiere
 * copie repliquee d'un autre serveur est arrivee.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.CompileSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(3, '@what.header');
    var C = f.range(h[0], 1, 100000, '@what.files');
    var T = f.range(h[1], 1, C, '@what.targets');
    var S = f.range(h[2], 1, 100, '@what.servers');

    function int(value, min, max, what) {
      if (!/^-?\d+$/.test(value)) f.fail('in.int', { value: value.slice(0, 20), what: what });
      return f.range(Number(value), min, max, what);
    }

    var files = [], byName = new Map();
    for (var i = 0; i < C; i++) {
      var v = base.tokens(f.line('@what.file'));
      if (v.length !== 3) f.fail('in.fields', { expected: 3, found: v.length, what: '@what.file' });
      var name = v[0];
      if (!/^[A-Za-z0-9]{1,10}$/.test(name)) f.fail('in.name', { name: name.slice(0, 40) });
      if (byName.has(name)) f.fail('in.twice', { name: name });
      var file = { name: name, cost: int(v[1], 1, 1000000, '@what.cost'), rep: int(v[2], 1, 1000000, '@what.rep'), deps: [] };
      var d = base.tokens(f.line('@what.deps'));
      var count = int(d[0] || '', 0, 100, '@what.depcount');
      if (d.length !== count + 1) f.fail('in.fields', { expected: count + 1, found: d.length, what: '@what.deps' });
      for (var k = 1; k <= count; k++) {
        var dep = byName.get(d[k]);
        if (dep === undefined) f.fail('in.unknown', { name: d[k].slice(0, 40) });
        file.deps.push(dep);
      }
      byName.set(name, i); // apres les dependances : un fichier ne depend pas de lui-meme
      files.push(file);
    }

    var targets = [], targetOf = new Int32Array(C).fill(-1);
    for (var n = 0; n < T; n++) {
      var w = base.tokens(f.line('@what.target'));
      if (w.length !== 3) f.fail('in.fields', { expected: 3, found: w.length, what: '@what.target' });
      var id = byName.get(w[0]);
      if (id === undefined) f.fail('in.unknown', { name: w[0].slice(0, 40) });
      if (targetOf[id] >= 0) f.fail('in.twice', { name: w[0] });
      targetOf[id] = n;
      targets.push({ file: id, deadline: int(w[1], 1, 1000000, '@what.deadline'), goal: int(w[2], 1, 1000000, '@what.goal') });
    }
    f.end();
    return { C: C, T: T, S: S, files: files, byName: byName, targets: targets, targetOf: targetOf };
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

  /*
   * Etapes executees : { line, file, server, start, end, idle (debut de l'attente), cause }.
   * cause : numero de l'etape qui a fourni la derniere dependance attendue, ou -1.
   * Une etape fautive est signalee et n'est pas executee.
   */
  function run(problem, text, log) {
    var steps = [], files = problem.files, S = problem.S;
    var free = new Array(S).fill(0);
    var local = new Map();                       // fichier * S + serveur -> etape la plus tot sur ce serveur
    var copy = new Int32Array(problem.C).fill(-1); // etape dont la copie repliquee arrive la premiere
    var lines = solutionLines(text, log);
    if (!lines.length) { log.report('error', 'out.empty', {}, {}); return steps; }

    var head = lines[0], max = problem.C * S;
    if (head.v.length !== 1 || !/^\d+$/.test(head.v[0])) {
      log.report('error', 'out.header', { value: head.v.join(' ').slice(0, 40) }, { line: head.line });
      return steps;
    }
    var announced = Number(head.v[0]);
    if (announced < 1 || announced > max) log.report('error', 'out.range', { found: announced, max: max }, { line: head.line });
    if (lines.length - 1 < announced) log.report('error', 'out.short', { expected: announced, found: lines.length - 1 }, {});
    if (lines.length - 1 > announced) log.report('error', 'out.more', { expected: announced }, { line: lines[announced + 1].line });

    var last = Math.min(announced, lines.length - 1, max);
    for (var i = 1; i <= last; i++) {
      var line = lines[i].line, v = lines[i].v;
      if (v.length !== 2) { log.report('error', 'out.step', { value: v.join(' ').slice(0, 40) }, { line: line }); continue; }
      var id = problem.byName.get(v[0]);
      if (id === undefined) { log.report('error', 'sim.file', { name: v[0].slice(0, 40) }, { line: line }); continue; }
      var server = Number(v[1]);
      if (!/^\d+$/.test(v[1]) || server >= S) {
        log.report('error', 'sim.server', { value: v[1].slice(0, 20), max: String(S - 1) }, { line: line, focus: { kind: 'file', id: id } });
        continue;
      }

      var start = free[server], cause = -1, missing = -1;
      var deps = files[id].deps;
      for (var k = 0; k < deps.length; k++) {
        var d = deps[k], here = local.get(d * S + server), far = copy[d];
        if (far < 0) { missing = d; break; }
        var at = steps[far].end + files[d].rep, from = far;
        if (here !== undefined && steps[here].end <= at) { at = steps[here].end; from = here; }
        if (at > start) { start = at; cause = from; }
      }
      if (missing >= 0) {
        log.report('error', 'sim.missing', { name: files[id].name, dep: files[missing].name }, { line: line, focus: { kind: 'file', id: id } });
        continue;
      }

      var step = steps.length, end = start + files[id].cost, key = id * S + server;
      steps.push({ line: line, file: id, server: server, start: start, end: end, idle: free[server], cause: cause });
      free[server] = end;
      if (local.has(key)) {
        log.report('warning', 'sim.again', { name: files[id].name, server: String(server) }, { line: line, time: start, focus: { kind: 'step', id: step } });
      } else local.set(key, step);
      if (copy[id] < 0 || end < steps[copy[id]].end) copy[id] = step;
    }
    return steps;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var steps = text === null ? [] : run(problem, text, log);

    var servers = Array.from({ length: problem.S }, function () { return { steps: [], busy: 0, wait: 0, end: 0 }; });
    var done = new Array(problem.C).fill(-1); // premiere fin de compilation
    var duration = 0;
    steps.forEach(function (s, i) {
      var server = servers[s.server];
      server.steps.push(i);
      server.busy += s.end - s.start;
      server.wait += s.start - s.idle;
      server.end = s.end;
      if (done[s.file] < 0 || s.end < done[s.file]) done[s.file] = s.end;
      duration = Math.max(duration, s.end);
    });

    var targets = problem.targets.map(function (t) {
      var at = done[t.file], ok = at >= 0 && at <= t.deadline;
      return { done: at, points: ok ? t.deadline - at + t.goal : 0 };
    });
    var scoring = targets.filter(function (t) { return t.points > 0; }).sort(function (a, b) { return a.done - b.done; });
    var score = 0, totals = [0];
    scoring.forEach(function (t) { totals.push(score += t.points); });
    var compiled = done.filter(function (x) { return x >= 0; }).sort(function (a, b) { return a - b; });

    return {
      duration: duration, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      steps: steps, servers: servers, done: done, targets: targets,
      scoringTimes: scoring.map(function (t) { return t.done; }), totals: totals, compiledTimes: compiled,
      late: targets.filter(function (t) { return t.done >= 0 && !t.points; }).length
    };
  }

  /* Cibles reussies, score et fichiers compiles a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.scoringTimes, time);
    return { targets: n, score: result.totals[n], files: base.countUpTo(result.compiledTimes, time) };
  }

  /*
   * Fin au plus tot de chaque fichier, avec autant de serveurs que voulu et des copies instantanees ;
   * et le total des cibles si chacune finissait a cet instant : un plafond du score.
   */
  function bounds(problem) {
    var earliest = [];
    problem.files.forEach(function (f, i) {
      var from = 0;
      f.deps.forEach(function (d) { if (earliest[d] > from) from = earliest[d]; });
      earliest[i] = from + f.cost;
    });
    var ceiling = 0, reachable = 0;
    problem.targets.forEach(function (t) {
      if (earliest[t.file] > t.deadline) return;
      reachable++;
      ceiling += t.deadline - earliest[t.file] + t.goal;
    });
    return { earliest: earliest, ceiling: ceiling, reachable: reachable };
  }

  return { parse: parse, simulate: simulate, progress: progress, bounds: bounds };
});
