/*
 * Lecture des fichiers et calcul du score de "Router placement" (finale 2017).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 * Une case [r, c] a l'indice r * W + c.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.RouterSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var VOID = 0, TARGET = 1, WALL = 2;
  var START = 1, LINKED = 2, APART = 3; // etats d'une case cablee ; 0 : pas de cable

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(3, '@what.header');
    var H = f.range(h[0], 1, 1000, '@what.rows');
    var W = f.range(h[1], 1, 1000, '@what.columns');
    var R = f.range(h[2], 1, 10, '@what.radius');
    var p = f.ints(3, '@what.prices');
    var Pb = f.range(p[0], 1, 5, '@what.cable');
    var Pr = f.range(p[1], 5, 100, '@what.router');
    var B = f.range(p[2], 1, 1000000000, '@what.budget');
    var s = f.ints(2, '@what.start');
    var start = { r: f.range(s[0], 0, H - 1, '@what.start'), c: f.range(s[1], 0, W - 1, '@what.start') };

    var grid = new Uint8Array(H * W), targets = 0;
    var walls = new Int32Array((H + 1) * (W + 1)); // murs du rectangle [0, r[ x [0, c[
    for (var r = 0; r < H; r++) {
      var line = f.line('@what.row');
      if (line.length !== W) f.fail('in.row', { expected: W, found: line.length });
      var row = 0;
      for (var c = 0; c < W; c++) {
        var ch = line.charAt(c);
        if (ch === '.') { grid[r * W + c] = TARGET; targets++; }
        else if (ch === '#') { grid[r * W + c] = WALL; row++; }
        else if (ch !== '-') f.fail('in.char', { value: ch });
        walls[(r + 1) * (W + 1) + c + 1] = walls[r * (W + 1) + c + 1] + row;
      }
    }
    f.end();
    return { H: H, W: W, R: R, Pb: Pb, Pr: Pr, B: B, start: start, grid: grid, targets: targets, walls: walls };
  }

  /* Appelle visit(indice) pour chaque case couverte par un routeur place en [a, b]. */
  function covered(problem, a, b, visit) {
    var W = problem.W, R = problem.R, walls = problem.walls, n = W + 1;
    if (problem.grid[a * W + b] === WALL) return;
    var x1 = Math.min(problem.H - 1, a + R), y1 = Math.min(W - 1, b + R);
    for (var x = Math.max(0, a - R); x <= x1; x++) {
      var top = Math.min(a, x) * n, bottom = (Math.max(a, x) + 1) * n;
      for (var y = Math.max(0, b - R); y <= y1; y++) {
        var left = y < b ? y : b, right = (y > b ? y : b) + 1;
        // Aucun mur dans le plus petit rectangle qui contient le routeur et la case.
        if (walls[bottom + right] - walls[top + right] - walls[bottom + left] + walls[top + left] === 0) visit(x * W + y);
      }
    }
  }

  /* Lignes non vides de la solution, avec leur numero. */
  function readLines(text, log) {
    var spacing = false, out = [];
    base.splitLines(text).forEach(function (line, i) {
      var words = base.tokens(line);
      if (!words.length) { log.report('warning', 'out.blank', {}, { line: i + 1 }); return; }
      if (!spacing && line !== words.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: i + 1 });
      }
      out.push({ words: words, line: i + 1 });
    });
    return out;
  }

  function isCount(l) { return l !== undefined && l.words.length === 1 && /^\d+$/.test(l.words[0]); }

  /* Separe la solution en deux listes : cases cablees, puis routeurs. */
  function split(lines, log) {
    var cables = [], routers = [];
    if (!isCount(lines[0])) {
      log.report('error', 'out.header', {}, { line: lines[0] ? lines[0].line : 1 });
      return { cables: cables, routers: routers };
    }
    var N = Number(lines[0].words[0]), at = N + 1;
    if (!isCount(lines[at])) {
      // Le nombre annonce ne tombe pas juste : la liste s'arrete au prochain nombre seul.
      for (at = 1; at < lines.length && !isCount(lines[at]); at++);
      if (at < lines.length) log.report('error', 'out.cables', { expected: N, found: at - 1 }, { line: lines[0].line });
    }
    cables = lines.slice(1, at);
    if (at >= lines.length) {
      if (cables.length !== N) log.report('error', 'out.cables', { expected: N, found: cables.length }, { line: lines[0].line });
      log.report('error', 'out.norouters', {}, {});
      return { cables: cables, routers: routers };
    }
    var M = Number(lines[at].words[0]);
    routers = lines.slice(at + 1);
    if (routers.length !== M) log.report('error', 'out.routers', { expected: M, found: routers.length }, { line: lines[at].line });
    return { cables: cables, routers: routers };
  }

  function cell(problem, l, log) {
    var ok = l.words.length === 2 && /^\d+$/.test(l.words[0]) && /^\d+$/.test(l.words[1]);
    if (!ok) { log.report('error', 'out.shape', {}, { line: l.line }); return null; }
    var r = Number(l.words[0]), c = Number(l.words[1]);
    if (r >= problem.H || c >= problem.W) {
      log.report('error', 'out.cell', { r: l.words[0].slice(0, 20), c: l.words[1].slice(0, 20) }, { line: l.line });
      return null;
    }
    return { r: r, c: c, index: r * problem.W + c };
  }

  function simulate(problem, text) {
    var log = base.journal();
    var H = problem.H, W = problem.W;
    var cable = new Uint8Array(H * W);
    var cover = new Uint16Array(H * W); // nombre de routeurs qui couvrent la case
    var routerAt = new Int32Array(H * W).fill(-1);
    var routers = [];
    var nCable = 0;
    cable[problem.start.r * W + problem.start.c] = START;

    function refuse(code, at, line) {
      log.report('error', code, { r: String(at.r), c: String(at.c) }, { line: line, focus: { r: at.r, c: at.c } });
    }

    var lists = text === null ? { cables: [], routers: [] } : split(readLines(text, log), log);

    lists.cables.forEach(function (l) {
      var at = cell(problem, l, log);
      if (!at) return;
      if (cable[at.index] === START) return refuse('sim.start', at, l.line);
      if (cable[at.index]) return refuse('sim.twice', at, l.line);
      var linked = false;
      for (var r = Math.max(0, at.r - 1); r <= Math.min(H - 1, at.r + 1); r++) {
        for (var c = Math.max(0, at.c - 1); c <= Math.min(W - 1, at.c + 1); c++) if (cable[r * W + c]) linked = true;
      }
      // Une case sans voisine cablee est gardee : seule la coupure est signalee, pas toute la suite.
      cable[at.index] = linked ? LINKED : APART;
      nCable++;
      if (!linked) refuse('sim.apart', at, l.line);
    });

    lists.routers.forEach(function (l) {
      var at = cell(problem, l, log);
      if (!at) return;
      if (routerAt[at.index] >= 0) return refuse('sim.routertwice', at, l.line);
      if (problem.grid[at.index] === WALL) return refuse('sim.wall', at, l.line);
      if (!cable[at.index]) return refuse('sim.off', at, l.line);
      routerAt[at.index] = routers.length;
      routers.push({ r: at.r, c: at.c, line: l.line, targets: 0, only: 0 });
    });

    var reached = 0;
    routers.forEach(function (router) {
      covered(problem, router.r, router.c, function (i) {
        if (problem.grid[i] !== TARGET) return;
        router.targets++;
        if (!cover[i]++) reached++;
      });
    });
    // Cases que seul ce routeur couvre : ce qui serait perdu en le retirant.
    routers.forEach(function (router) {
      covered(problem, router.r, router.c, function (i) {
        if (problem.grid[i] === TARGET && cover[i] === 1) router.only++;
      });
    });

    var cost = nCable * problem.Pb + routers.length * problem.Pr;
    if (cost > problem.B) log.report('error', 'sim.budget', { cost: cost, budget: problem.B }, {});

    return {
      duration: 0, score: text === null ? 0 : 1000 * reached + (problem.B - cost),
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      cable: cable, cover: cover, routers: routers, routerAt: routerAt,
      cables: nCable, reached: reached, cost: cost
    };
  }

  return {
    VOID: VOID, TARGET: TARGET, WALL: WALL, START: START, LINKED: LINKED, APART: APART,
    parse: parse, simulate: simulate, covered: covered
  };
});
