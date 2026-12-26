/*
 * Lecture des fichiers et simulation de "Assembling smartphones" (finale 2020).
 * Aucun acces au DOM : ce fichier sert a la page et aux tests (Node).
 *
 * Case : numero y * W + x ; y monte (U augmente y). Temps : l'instant k (0..L) est l'etat
 * apres k pas. A chaque pas, les retraits se font d'abord, puis les extensions : un bras peut
 * entrer dans la case qu'une pince quitte au meme pas. Un bras fautif s'arrete la.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../commun/base.js'));
  else root.PhonesSim = factory(root.HC.base);
})(typeof self !== 'undefined' ? self : this, function (base) {
  'use strict';

  var MOVES = { R: [1, 0], L: [-1, 0], U: [0, 1], D: [0, -1], W: [0, 0] };

  function parse(text) {
    var f = base.reader(text);
    var h = f.ints(6, '@what.header');
    var W = f.range(h[0], 1, 1000, '@what.width');
    var H = f.range(h[1], 1, 1000, '@what.height');
    var R = f.range(h[2], 1, 100, '@what.arms');
    var M = f.range(h[3], R, 1000, '@what.mounts');
    var T = f.range(h[4], 1, 1000, '@what.tasks');
    var L = f.range(h[5], 1, 10000, '@what.steps');

    function cell(x, y) {
      return f.range(y, 0, H - 1, '@what.y') * W + f.range(x, 0, W - 1, '@what.x');
    }

    var mounts = [], mountAt = new Map();
    for (var i = 0; i < M; i++) {
      var m = f.ints(2, '@what.mount');
      var at = cell(m[0], m[1]);
      if (mountAt.has(at)) f.fail('in.mount', {});
      mountAt.set(at, i);
      mounts.push(at);
    }

    var tasks = [];
    for (i = 0; i < T; i++) {
      var s = f.ints(2, '@what.task');
      var score = f.range(s[0], 1, 1000000, '@what.score');
      var count = f.range(s[1], 1, 1000, '@what.points');
      var v = f.ints(2 * count, '@what.coords');
      var points = [];
      for (var k = 0; k < count; k++) points.push(cell(v[2 * k], v[2 * k + 1]));
      tasks.push({ score: score, points: points });
    }
    f.end();
    return { W: W, H: H, R: R, M: M, T: T, L: L, mounts: mounts, mountAt: mountAt, tasks: tasks };
  }

  function isInt(s) { return /^\d+$/.test(s); }

  /* Les bras decrits par la solution : { mount, tasks, moves (lettres), line, owner... }. */
  function readArms(problem, text, log) {
    var spacing = false, blank = 0;
    var lines = [];
    base.splitLines(text).forEach(function (line, index) {
      var t = base.tokens(line);
      if (!t.length) { if (!blank) blank = index + 1; return; }
      // Des lignes vides apres la derniere ne derangent pas.
      if (blank > 0) { log.report('warning', 'out.blank', {}, { line: blank }); blank = -1; }
      if (!spacing && line !== t.join(' ')) {
        spacing = true;
        log.report('warning', 'out.spacing', {}, { line: index + 1 });
      }
      lines.push({ t: t, line: index + 1 });
    });

    if (!lines.length) {
      log.report('error', 'out.empty', {}, {});
      return [];
    }
    var first = lines[0].t;
    var announced = first.length === 1 && isInt(first[0]) ? Number(first[0]) : NaN;
    if (!(announced >= 1 && announced <= problem.R)) {
      log.report('error', 'out.arms', { value: first.join(' ').slice(0, 20), max: problem.R }, { line: lines[0].line });
    }
    var blocks = Math.ceil((lines.length - 1) / 3);
    var count = isNaN(announced) ? blocks : Math.min(announced, blocks);
    if (!isNaN(announced)) {
      if (lines.length - 1 < 3 * announced) {
        log.report('error', 'out.end', { expected: announced, found: Math.floor((lines.length - 1) / 3) }, {});
      } else if (lines.length - 1 > 3 * announced) {
        log.report('error', 'out.extra', {}, { line: lines[1 + 3 * announced].line });
      }
    }

    var arms = [], used = new Map(), owner = new Map();
    for (var id = 0; id < Math.min(count, problem.R); id++) {
      var head = lines[1 + 3 * id], second = lines[2 + 3 * id], third = lines[3 + 3 * id];
      if (!third) break;
      var arm = { mount: -1, tasks: [], moves: [], line: third.line };
      arms.push(arm);
      var focus = { kind: 'arm', id: id };
      var place = { line: head.line, time: 0, focus: focus };

      if (head.t.length !== 4 || !head.t.every(isInt)) {
        log.report('error', 'out.header', { arm: String(id) }, place);
        continue;
      }
      var x = Number(head.t[0]), y = Number(head.t[1]), Z = Number(head.t[2]), K = Number(head.t[3]);
      var at = x < problem.W && y < problem.H ? y * problem.W + x : -1;
      var where = { arm: String(id), x: head.t[0].slice(0, 9), y: head.t[1].slice(0, 9) };
      if (!problem.mountAt.has(at)) {
        log.report('error', 'sim.nomount', where, place);
        continue;
      }
      if (used.has(at)) {
        log.report('error', 'sim.mounttaken', Object.assign({ other: String(used.get(at)) }, where), place);
        continue;
      }
      used.set(at, id);
      arm.mount = at;

      // Les taches, dans l'ordre. Une tache inconnue ou deja prise est retiree.
      var listed = { line: second.line, time: 0, focus: focus };
      if (Z < 1 || Z !== second.t.length) {
        log.report('error', 'out.tasks', { arm: String(id), expected: head.t[2].slice(0, 9), found: second.t.length }, listed);
      }
      second.t.forEach(function (s) {
        var task = Number(s);
        if (!isInt(s) || task >= problem.T) {
          log.report('error', 'sim.unknown', { arm: String(id), value: s.slice(0, 20), max: String(problem.T - 1) }, listed);
        } else if (owner.has(task)) {
          log.report('error', 'sim.twice', { arm: String(id), task: String(task), other: String(owner.get(task)) }, listed);
        } else {
          owner.set(task, id);
          arm.tasks.push(task);
        }
      });

      var moved = { line: third.line, time: 0, focus: focus };
      if (K < 1 || K !== third.t.length) {
        log.report('error', 'out.moves', { arm: String(id), expected: head.t[3].slice(0, 9), found: third.t.length }, moved);
      }
      if (third.t.length > problem.L) log.report('error', 'out.long', { arm: String(id), found: third.t.length, max: problem.L }, moved);
      var n = Math.min(third.t.length, problem.L);
      for (var i = 0; i < n; i++) {
        var letter = third.t[i];
        if (!Object.prototype.hasOwnProperty.call(MOVES, letter)) {
          log.report('error', 'out.letter', { arm: String(id), n: i + 1, value: letter.slice(0, 20) },
            { line: third.line, time: i, focus: focus });
          break;
        }
        arm.moves.push(letter);
      }
    }
    return arms;
  }

  function simulate(problem, text) {
    var log = base.journal();
    var arms = text === null ? [] : readArms(problem, text, log);
    var W = problem.W, H = problem.H;
    var busy = new Int32Array(W * H); // bras qui occupe la case, plus 1
    var owner = new Int32Array(problem.T).fill(-1);
    var doneAt = new Array(problem.T).fill(null);
    var done = []; // { task, time }, dans l'ordre du temps

    /* La pince est arrivee : les points attendus a cette case sont faits, tache apres tache. */
    function visit(arm, time) {
      var cell = arm.cells[arm.top];
      while (arm.current < arm.tasks.length) {
        var id = arm.tasks[arm.current], points = problem.tasks[id].points;
        if (points[arm.point] !== cell) return;
        arm.point++;
        arm.reached.push(time);
        if (arm.point === points.length) {
          doneAt[id] = time;
          done.push({ task: id, time: time });
          arm.current++;
          arm.point = 0;
        }
      }
    }

    var longest = 0;
    arms.forEach(function (arm, id) {
      arm.tasks.forEach(function (task) { owner[task] = id; });
      // Chaque case entree est un noeud ; la suite des parents donne le bras entier.
      var n = arm.mount < 0 ? 0 : arm.moves.length;
      arm.cells = [arm.mount];
      arm.parents = [-1];
      arm.depths = [0];
      arm.heads = new Int32Array(n + 1);
      arm.top = 0;
      arm.stop = n;
      arm.current = 0;
      arm.point = 0;
      arm.reached = [];
      longest = Math.max(longest, n);
      if (arm.mount >= 0) {
        busy[arm.mount] = id + 1;
        visit(arm, 0);
      }
    });

    var targets = new Int32Array(arms.length);
    var moved = [];

    function halt(arm, id, k, code, args, cell) {
      arm.stop = k;
      log.report('error', code, Object.assign({ arm: String(id), n: k + 1, move: arm.moves[k] }, args),
        { line: arm.line, time: k, focus: { kind: 'arm', id: id, cell: cell } });
    }

    for (var k = 0; k < longest; k++) {
      moved.length = 0;
      // Retraits, et cibles des extensions.
      for (var id = 0; id < arms.length; id++) {
        var arm = arms[id];
        targets[id] = -1;
        if (k >= arm.stop || arm.moves[k] === 'W') continue;
        var d = MOVES[arm.moves[k]], head = arm.cells[arm.top];
        var x = head % W + d[0], y = (head - head % W) / W + d[1];
        if (x < 0 || y < 0 || x >= W || y >= H) {
          halt(arm, id, k, 'sim.outside', {});
          continue;
        }
        var to = y * W + x, back = arm.parents[arm.top];
        if (back >= 0 && arm.cells[back] === to) {
          busy[head] = 0;
          arm.top = back;
          moved.push(arm);
        } else targets[id] = to;
      }
      // Extensions, une fois les cases quittees liberees.
      for (id = 0; id < arms.length; id++) {
        var cell = targets[id];
        if (cell < 0) continue;
        arm = arms[id];
        var at = { x: String(cell % W), y: String((cell - cell % W) / W) };
        if (problem.mountAt.has(cell)) halt(arm, id, k, 'sim.mount', at, cell);
        else if (busy[cell] === id + 1) halt(arm, id, k, 'sim.self', at, cell);
        else if (busy[cell]) halt(arm, id, k, 'sim.collision', Object.assign({ other: String(busy[cell] - 1) }, at), cell);
        else {
          busy[cell] = id + 1;
          arm.cells.push(cell);
          arm.parents.push(arm.top);
          arm.depths.push(arm.depths[arm.top] + 1);
          arm.top = arm.cells.length - 1;
          moved.push(arm);
        }
      }
      for (id = 0; id < arms.length; id++) {
        if (k + 1 < arms[id].heads.length) arms[id].heads[k + 1] = arms[id].top;
      }
      for (var i = 0; i < moved.length; i++) visit(moved[i], k + 1);
    }

    arms.forEach(function (arm, id) {
      var left = arm.tasks.length - arm.current;
      if (arm.mount >= 0 && left) {
        log.report('error', 'sim.unfinished', { arm: String(id), count: left, task: String(arm.tasks[arm.current]) },
          { line: arm.line, time: problem.L, focus: { kind: 'arm', id: id } });
      }
    });

    var score = 0, totals = [0];
    done.forEach(function (d) { totals.push(score += problem.tasks[d.task].score); });

    return {
      duration: problem.L, score: score,
      issues: log.issues, errorCount: log.errorCount, warningCount: log.warningCount,
      arms: arms, owner: owner, doneAt: doneAt,
      doneTimes: done.map(function (d) { return d.time; }), totals: totals
    };
  }

  /* Taches terminees et score, a l'instant `time`. */
  function progress(result, time) {
    var n = base.countUpTo(result.doneTimes, time);
    return { tasks: n, score: result.totals[n] };
  }

  /* Pince du bras a l'instant `time` : case, longueur du bras (cases hors fixation). */
  function gripperAt(result, id, time) {
    var arm = result.arms[id];
    var node = arm.heads[Math.min(time, arm.heads.length - 1)];
    return { cell: arm.cells[node], length: arm.depths[node], node: node };
  }

  /* Cases du bras a l'instant `time`, de la fixation a la pince. Vide si le bras est refuse. */
  function pathAt(result, id, time) {
    var arm = result.arms[id];
    if (arm.mount < 0) return [];
    var at = gripperAt(result, id, time), path = new Array(at.length + 1);
    for (var node = at.node; node >= 0; node = arm.parents[node]) path[arm.depths[node]] = arm.cells[node];
    return path;
  }

  /* Travail du bras a l'instant `time` : taches finies, tache en cours (-1), points deja faits. */
  function armProgress(problem, result, id, time) {
    var arm = result.arms[id];
    var points = base.countUpTo(arm.reached, time), i = 0;
    for (; i < arm.tasks.length; i++) {
      var need = problem.tasks[arm.tasks[i]].points.length;
      if (points < need) break;
      points -= need;
    }
    return { done: i, task: i < arm.tasks.length ? arm.tasks[i] : -1, point: points };
  }

  /* free (aucun bras), planned (attribuee), current (le bras y travaille), done. */
  function taskState(problem, result, id, time) {
    if (result.doneAt[id] !== null && result.doneAt[id] <= time) return 'done';
    var owner = result.owner[id];
    if (owner < 0) return 'free';
    if (result.arms[owner].mount < 0) return 'planned';
    return armProgress(problem, result, owner, time).task === id ? 'current' : 'planned';
  }

  return {
    parse: parse, simulate: simulate, progress: progress, gripperAt: gripperAt,
    pathAt: pathAt, armProgress: armProgress, taskState: taskState
  };
});
