/*
 * Lecture des fichiers et calcul du score de "City Plan" (finale 2018).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 * Une case [r, c] a l'indice r * W + c.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.CityPlanSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var MAX_TYPE = 1000;

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(4, '@what.header');
    var H = f.range(h[0], 1, 1000, '@what.rows');
    var W = f.range(h[1], 1, 1000, '@what.columns');
    var D = f.range(h[2], 1, 20, '@what.distance');
    var B = f.range(h[3], 1, 1000, '@what.projects');

    function integer(s, min, max, what) {
      if (!/^\d+$/.test(s)) f.fail('in.int', { value: s.slice(0, 20), what: what });
      return f.range(Number(s), min, max, what);
    }

    var projects = [];
    for (var b = 0; b < B; b++) {
      var t = base.tokens(f.line('@what.project'));
      if (t.length !== 4 || (t[0] !== 'R' && t[0] !== 'U')) f.fail('in.project', {});
      var home = t[0] === 'R';
      var hp = integer(t[1], 1, Math.min(H, 50), '@what.height');
      var wp = integer(t[2], 1, Math.min(W, 50), '@what.width');
      var value = integer(t[3], home ? 1 : 0, MAX_TYPE, home ? '@what.capacity' : '@what.service');
      var plan = new Uint8Array(hp * wp), cells = [];
      for (var r = 0; r < hp; r++) {
        var line = f.line('@what.plan');
        if (!/^[#.]*$/.test(line) || line.length !== wp) f.fail('in.plan', { width: wp });
        for (var c = 0; c < wp; c++) {
          if (line.charAt(c) !== '#') continue;
          plan[r * wp + c] = 1;
          cells.push(r, c);
        }
      }
      if (!cells.length) f.fail('in.empty', {});
      projects.push({ home: home, h: hp, w: wp, value: value, plan: plan, cells: cells, reach: null });
    }
    f.end();
    var services = new Set(projects.filter(function (p) { return !p.home; }).map(function (p) { return p.value; }));
    return { H: H, W: W, D: D, projects: projects, services: services.size };
  }

  /*
   * Cases a distance de Manhattan 1 a D du plan, hors des cases qu'il occupe : couples
   * [rangee, colonne] relatifs a son coin. Calcule une fois par projet.
   */
  function reach(problem, project) {
    if (project.reach) return project.reach;
    var D = problem.D, h = project.h + 2 * D, w = project.w + 2 * D;
    var seen = new Uint8Array(h * w), queue = [], out = [];
    for (var i = 0; i < project.cells.length; i += 2) {
      var start = (project.cells[i] + D) * w + project.cells[i + 1] + D;
      seen[start] = 1;
      queue.push(start);
    }
    var first = 0;
    for (var step = 0; step < D; step++) {
      for (var last = queue.length; first < last; first++) {
        var at = queue[first], r = Math.floor(at / w), c = at % w;
        [r > 0 ? at - w : -1, r < h - 1 ? at + w : -1, c > 0 ? at - 1 : -1, c < w - 1 ? at + 1 : -1].forEach(function (next) {
          if (next < 0 || seen[next]) return;
          seen[next] = 1;
          queue.push(next);
          out.push(Math.floor(next / w) - D, next % w - D);
        });
      }
    }
    project.reach = Int16Array.from(out);
    return project.reach;
  }

  /* Numeros (dans result.buildings) des batiments a distance au plus D du batiment k. */
  function neighbours(problem, result, k) {
    var b = result.buildings[k], cells = reach(problem, problem.projects[b.project]), found = new Set();
    for (var i = 0; i < cells.length; i += 2) {
      var r = b.r + cells[i], c = b.c + cells[i + 1];
      if (r < 0 || c < 0 || r >= problem.H || c >= problem.W) continue;
      var other = result.grid[r * problem.W + c];
      if (other >= 0 && other !== k) found.add(other);
    }
    return Array.from(found);
  }

  /* Batiments construits, dans l'ordre du fichier ; un batiment fautif n'est pas construit. */
  function build(problem, text, grid, log) {
    var H = problem.H, W = problem.W, buildings = [];
    var lines = base.splitLines(text);
    var announced = -1, count = 0, spacing = false;

    function integer(s) { return /^\d+$/.test(s) ? Number(s) : -1; }

    lines.forEach(function (line, i) {
      var number = i + 1;
      var words = base.tokens(line);
      if (!words.length) { log.report('warning', 'out.blank', {}, { line: number }); return; }
      if (!spacing && line !== words.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: number });
      }
      if (announced === -1) {
        if (words.length === 1 && integer(words[0]) >= 0) { announced = integer(words[0]); return; }
        log.report('error', 'out.header', {}, { line: number });
        announced = -2;
        if (words.length === 1) return;
      }
      var id = count++;
      if (words.length !== 3) return log.report('error', 'out.shape', {}, { line: number });
      var b = integer(words[0]), r = integer(words[1]), c = integer(words[2]);
      if (b < 0 || b >= problem.projects.length) {
        return log.report('error', 'out.project', { value: words[0].slice(0, 20), max: String(problem.projects.length - 1) }, { line: number });
      }
      if (r < 0 || r >= H || c < 0 || c >= W) {
        return log.report('error', 'out.cell', { r: words[1].slice(0, 20), c: words[2].slice(0, 20) }, { line: number });
      }
      var p = problem.projects[b], cells = p.cells, place = { line: number, focus: { project: b, r: r, c: c } };
      var args = { id: String(id), project: String(b), r: String(r), c: String(c) };
      if (r + p.h > H || c + p.w > W) return log.report('error', 'sim.outside', args, place);
      for (var k = 0; k < cells.length; k += 2) {
        var other = grid[(r + cells[k]) * W + c + cells[k + 1]];
        if (other >= 0) {
          args.other = String(buildings[other].id);
          return log.report('error', 'sim.overlap', args, place);
        }
      }
      for (k = 0; k < cells.length; k += 2) grid[(r + cells[k]) * W + c + cells[k + 1]] = buildings.length;
      buildings.push({ id: id, project: b, r: r, c: c, line: number, served: 0, points: 0 });
    });

    if (announced === -1) log.report('error', 'out.header', {}, { line: 1 });
    else if (announced >= 0 && announced !== count) log.report('error', 'out.total', { expected: announced, found: count }, { line: 1 });
    return buildings;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var H = problem.H, W = problem.W, D = problem.D, projects = problem.projects;
    var grid = new Int32Array(H * W).fill(-1); // case -> batiment construit
    var buildings = text === null ? [] : build(problem, text, grid, log);

    // Service present sur chaque case (-1 : aucun), pour une lecture rapide.
    var service = new Int16Array(H * W).fill(-1);
    var built = projects.map(function () { return { count: 0, points: 0 }; });
    var present = new Set(), occupied = 0, homes = 0, residents = 0;
    buildings.forEach(function (b) {
      var p = projects[b.project];
      built[b.project].count++;
      occupied += p.cells.length / 2;
      if (p.home) { homes++; residents += p.value; return; }
      present.add(p.value);
      for (var k = 0; k < p.cells.length; k += 2) service[(b.r + p.cells[k]) * W + b.c + p.cells[k + 1]] = p.value;
    });

    // Decalages d'indice de la portee d'un projet, pour les batiments loin des bords.
    var steps = projects.map(function () { return null; });
    var stamp = new Int32Array(MAX_TYPE + 1);
    var score = 0, round = 0, best = 0;

    buildings.forEach(function (b) {
      var p = projects[b.project];
      if (!p.home || !present.size) return;
      var cells = reach(problem, p), n = 0, i;
      round++;
      if (b.r >= D && b.c >= D && b.r + p.h + D <= H && b.c + p.w + D <= W) {
        var list = steps[b.project];
        if (!list) {
          list = steps[b.project] = new Int32Array(cells.length / 2);
          for (i = 0; i < list.length; i++) list[i] = cells[2 * i] * W + cells[2 * i + 1];
        }
        var at = b.r * W + b.c;
        for (i = 0; i < list.length && n < present.size; i++) {
          var type = service[at + list[i]];
          if (type >= 0 && stamp[type] !== round) { stamp[type] = round; n++; }
        }
      } else {
        for (i = 0; i < cells.length && n < present.size; i += 2) {
          var r = b.r + cells[i], c = b.c + cells[i + 1];
          if (r < 0 || c < 0 || r >= H || c >= W) continue;
          var t = service[r * W + c];
          if (t >= 0 && stamp[t] !== round) { stamp[t] = round; n++; }
        }
      }
      b.served = n;
      b.points = n * p.value;
      built[b.project].points += b.points;
      best = Math.max(best, n);
      score += b.points;
    });

    return {
      duration: 0, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      grid: grid, buildings: buildings, built: built,
      homes: homes, utilities: buildings.length - homes, residents: residents,
      occupied: occupied, present: present.size, best: best
    };
  }

  return { parse: parse, simulate: simulate, reach: reach, neighbours: neighbours };
});
