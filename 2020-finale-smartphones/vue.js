/* Vue du sujet Assembling smartphones : plan de travail, bras, taches, detail de l'objet choisi. */
(function () {
  'use strict';

  var Sim = PhonesSim, t = HC.i18n.t, n = HC.i18n.n;
  var TODO = '#f47230', DONE = '#00b894', UNUSED = '#c3c9d5', MOUNT = '#8a93a5', INK = '#1c2330', ERROR = '#b3261e';
  // Teintes des bras, sans l'orange ni le vert des points.
  var ARMS = ['#257de0', '#7b4fd0', '#0b6b8a', '#c2418f', '#5b6478', '#1f3d99'];
  var MAX_ROWS = 200;

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function view(api) {
    var problem, result, active = false;
    var time = 0, selected = null; // { kind: arm | task | cell, id }
    var mark = -1;                 // case visee par la commande fautive
    var lastTables = 0;
    var spots = [];                // cases a points : { cell, tasks }
    var spotAt = new Map();
    var cache = null;              // bras a l'instant affiche

    var map = HC.carte({ draw: draw, pick: pick, hover: hover, max: 40 });
    var legend = HC.ui.legend([
      { key: 'legend.mount', color: MOUNT },
      { key: 'legend.todo', color: TODO },
      { key: 'legend.arm', color: ARMS[0], solution: true },
      { key: 'legend.done', color: DONE, solution: true },
      { key: 'legend.unused', color: UNUSED, solution: true }
    ]);
    var detail = document.createElement('div');
    var fleet = table(['col.arm', 'col.length', 'col.tasks', 'col.points']);
    var list = table(['col.task', 'col.count', 'col.score', 'col.arm', 'col.state']);

    function xy(cell) { return { x: cell % problem.W, y: (cell - cell % problem.W) / problem.W }; }
    function cellText(cell) { var p = xy(cell); return '[' + p.x + ', ' + p.y + ']'; }
    function color(id) { return ARMS[id % ARMS.length]; }

    /* Bras traces a l'instant courant, et bras qui occupe chaque case. */
    function arms() {
      if (cache && cache.time === time) return cache;
      var occupied = new Map(), paths = [];
      if (active) result.arms.forEach(function (arm, id) {
        var path = Sim.pathAt(result, id, time);
        path.forEach(function (cell) { occupied.set(cell, id); });
        paths.push(path);
      });
      cache = { time: time, paths: paths, occupied: occupied };
      return cache;
    }

    /* Les points d'une case : a faire, faits, ou d'aucune tache attribuee. */
    function spotState(spot) {
      if (!active) return 'todo';
      var made = false;
      for (var i = 0; i < spot.tasks.length; i++) {
        var id = spot.tasks[i];
        if (result.doneAt[id] !== null && result.doneAt[id] <= time) made = true;
        else if (result.owner[id] >= 0) return 'todo';
      }
      return made ? 'done' : 'unused';
    }

    /* --- Carte : y monte, comme dans l'enonce --- */

    function px(v, cell) { return v.x(cell % problem.W + 0.5); }
    function py(v, cell) { return v.y(problem.H - (cell - cell % problem.W) / problem.W - 0.5); }

    function square(ctx, v, cell, size) { ctx.rect(px(v, cell) - size / 2, py(v, cell) - size / 2, size, size); }

    function draw(ctx, v) {
      if (!problem) return;
      if (v.s >= 9) grid(ctx, v);
      var spotSize = Math.max(2, Math.min(v.s * 0.55, 18));
      var colors = { unused: UNUSED, done: DONE, todo: TODO };
      var states = spots.map(spotState);
      ['unused', 'done', 'todo'].forEach(function (state) {
        ctx.fillStyle = colors[state];
        ctx.beginPath();
        spots.forEach(function (spot, i) { if (states[i] === state) square(ctx, v, spot.cell, spotSize); });
        ctx.fill();
      });

      var mountSize = Math.max(2.5, Math.min(v.s * 0.8, 26));
      ctx.fillStyle = MOUNT;
      ctx.beginPath();
      problem.mounts.forEach(function (cell) { square(ctx, v, cell, mountSize); });
      ctx.fill();

      var chosen = selected && selected.kind === 'arm' ? selected.id : -1;
      if (selected && selected.kind === 'task') drawTask(ctx, v, selected.id, 0);
      arms().paths.forEach(function (path, id) { if (id !== chosen) drawArm(ctx, v, path, color(id), false); });
      if (chosen >= 0 && arms().paths[chosen]) {
        drawArm(ctx, v, arms().paths[chosen], INK, true);
        var state = Sim.armProgress(problem, result, chosen, time);
        if (state.task >= 0) drawTask(ctx, v, state.task, state.point);
      }

      if (selected && selected.kind === 'cell') ring(ctx, v, selected.id, INK);
      if (mark >= 0) cross(ctx, v, mark);
    }

    function drawArm(ctx, v, path, stroke, strong) {
      if (!path.length) return;
      var width = Math.max(strong ? 2.5 : 1.2, Math.min(v.s * (strong ? 0.45 : 0.32), strong ? 14 : 10));
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px(v, path[0]), py(v, path[0]));
      // Un seul segment par ligne droite.
      for (var i = 1; i < path.length; i++) {
        if (i === path.length - 1 || path[i + 1] - path[i] !== path[i] - path[i - 1]) ctx.lineTo(px(v, path[i]), py(v, path[i]));
      }
      ctx.stroke();
      var base = Math.max(4, Math.min(v.s * 0.8, 26));
      ctx.fillStyle = stroke;
      ctx.fillRect(px(v, path[0]) - base / 2, py(v, path[0]) - base / 2, base, base);
      var head = path[path.length - 1], radius = Math.max(strong ? 5 : 2.5, Math.min(v.s * 0.36, 11));
      ctx.beginPath();
      ctx.arc(px(v, head), py(v, head), radius, 0, 2 * Math.PI);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, radius * 0.35);
      ctx.stroke();
    }

    /* Points restants d'une tache, relies dans l'ordre et numerotes quand la place le permet. */
    function drawTask(ctx, v, id, from) {
      var points = problem.tasks[id].points;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      for (var i = from; i < points.length; i++) {
        if (i === from) ctx.moveTo(px(v, points[i]), py(v, points[i]));
        else ctx.lineTo(px(v, points[i]), py(v, points[i]));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      var shown = new Set(), size = Math.max(9, Math.min(v.s * 0.9, 24));
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      points.forEach(function (cell, i) {
        if (i < from) return;
        ctx.lineWidth = 2;
        ctx.strokeStyle = INK;
        ctx.strokeRect(px(v, cell) - size / 2, py(v, cell) - size / 2, size, size);
        if (shown.has(cell) || points.length > 60) return;
        shown.add(cell);
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#fff';
        ctx.strokeText(String(i + 1), px(v, cell) + size / 2, py(v, cell) - size / 2 + 2);
        ctx.fillStyle = INK;
        ctx.fillText(String(i + 1), px(v, cell) + size / 2, py(v, cell) - size / 2 + 2);
      });
    }

    function ring(ctx, v, cell, stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(v, cell), py(v, cell), Math.max(8, v.s * 0.7), 0, 2 * Math.PI);
      ctx.stroke();
    }

    function cross(ctx, v, cell) {
      var h = Math.max(6, v.s * 0.45), x = px(v, cell), y = py(v, cell);
      ctx.strokeStyle = ERROR;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - h, y - h); ctx.lineTo(x + h, y + h);
      ctx.moveTo(x + h, y - h); ctx.lineTo(x - h, y + h);
      ctx.stroke();
    }

    function grid(ctx, v) {
      var see = v.visible();
      ctx.strokeStyle = '#e3e7ee';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var r = see.r0; r <= see.r1; r++) {
        ctx.moveTo(v.x(see.c0), v.y(r));
        ctx.lineTo(v.x(see.c1), v.y(r));
      }
      for (var c = see.c0; c <= see.c1; c++) {
        ctx.moveTo(v.x(c), v.y(see.r0));
        ctx.lineTo(v.x(c), v.y(see.r1));
      }
      ctx.stroke();
    }

    /* Case sous un point de la carte, ou -1. */
    function cellAt(x, y) {
      var c = Math.floor(x), r = Math.floor(y);
      if (!problem || c < 0 || r < 0 || c >= problem.W || r >= problem.H) return -1;
      return (problem.H - 1 - r) * problem.W + c;
    }

    /* Case occupee ou utile la plus proche : quand la grille est fine, viser juste est difficile. */
    function near(x, y, v) {
      var exact = cellAt(x, y);
      if (!problem) return exact;
      var reach = Math.floor(5 / v.s), best = exact, far = Infinity;
      var occupied = arms().occupied;
      for (var dy = -reach; dy <= reach; dy++) {
        for (var dx = -reach; dx <= reach; dx++) {
          var cell = cellAt(x + dx, y + dy);
          if (cell < 0 || (!occupied.has(cell) && !spotAt.has(cell) && !problem.mountAt.has(cell))) continue;
          var d = dx * dx + dy * dy;
          if (d < far) { far = d; best = cell; }
        }
      }
      return best;
    }

    function hover(x, y, v) {
      var cell = near(x, y, v);
      if (cell < 0) return null;
      var lines = [t('cell', { x: String(xy(cell).x), y: String(xy(cell).y) })];
      if (problem.mountAt.has(cell)) lines.push(t('cell.mount'));
      var id = arms().occupied.get(cell);
      if (id !== undefined) {
        lines.push(t('cell.arm', { id: String(id), length: Sim.gripperAt(result, id, time).length }));
      }
      var spot = spotAt.get(cell);
      if (spot) {
        spot.tasks.slice(0, 5).forEach(function (task) {
          var name = t('one.task', { id: String(task) });
          lines.push(t('pair', { a: name, b: stateText(task) }));
        });
        if (spot.tasks.length > 5) lines.push('+ ' + (spot.tasks.length - 5));
      }
      return lines;
    }

    /* Des clics repetes au meme endroit passent du bras a la tache, puis a la case. */
    function pick(x, y, v) {
      var cell = near(x, y, v);
      if (cell < 0) return select(null);
      var found = [];
      var id = arms().occupied.get(cell);
      if (id !== undefined) found.push({ kind: 'arm', id: id });
      var spot = spotAt.get(cell);
      if (spot && spot.tasks.length === 1) found.push({ kind: 'task', id: spot.tasks[0] });
      else if (spot || problem.mountAt.has(cell)) found.push({ kind: 'cell', id: cell });
      var i = found.findIndex(function (f) { return selected && f.kind === selected.kind && f.id === selected.id; });
      select(found.length ? found[(i + 1) % found.length] : null);
    }

    function select(s) {
      selected = s ? { kind: s.kind, id: s.id } : null;
      mark = -1;
      detail.scrollTop = 0;
      api.refresh();
    }

    /* --- Panneaux --- */

    function stateText(task) {
      var state = active ? Sim.taskState(problem, result, task, time) : 'free';
      return t('task.' + state, { arm: String(result.owner[task]), t: result.doneAt[task] || 0 });
    }

    function button(parent, label, action) {
      var b = add(parent, 'button', label);
      b.type = 'button';
      b.addEventListener('click', action);
    }

    /* Tableau des taches d'une liste, cliquables. */
    function taskRows(ids, current) {
      var tab = table(['col.task', 'col.score', 'col.state']);
      var at = Math.max(0, ids.indexOf(current)), chosen = null;
      HC.ui.around(ids, at, MAX_ROWS).forEach(function (id) {
        var tr = row(tab.body, [id, n(problem.tasks[id].score), stateText(id)]);
        tr.className = result.doneAt[id] !== null && result.doneAt[id] <= time && active ? 'done' : '';
        if (id === current) { tr.className = 'selected'; chosen = tr; }
        clickable(tr, function () { select({ kind: 'task', id: id }); });
      });
      detail.appendChild(tab.wrap);
      if (chosen) tab.wrap.scrollTop = chosen.offsetTop - 100;
      if (ids.length > MAX_ROWS) add(detail, 'p', t('rows.cut', { n: MAX_ROWS }));
    }

    function describeArm(id) {
      var arm = result.arms[id];
      if (arm.mount < 0) return add(detail, 'p', t('arm.refused'));
      var at = Sim.gripperAt(result, id, time), work = Sim.armProgress(problem, result, id, time);
      add(detail, 'p', t('arm.place', { mount: cellText(arm.mount), grip: cellText(at.cell), length: at.length }));
      if (time >= arm.stop) add(detail, 'p', t(arm.stop < arm.moves.length ? 'arm.halted' : 'arm.idle', { n: arm.stop }));
      else add(detail, 'p', t('arm.next', { n: time + 1, move: '@move.' + arm.moves[time] }));
      if (work.task >= 0) {
        add(detail, 'p', t('arm.current', {
          task: String(work.task), point: work.point + 1, count: problem.tasks[work.task].points.length,
          cell: cellText(problem.tasks[work.task].points[work.point])
        }));
      }
      var points = arm.tasks.slice(0, work.done).reduce(function (sum, task) { return sum + problem.tasks[task].score; }, 0);
      add(detail, 'p', t('arm.total', { done: work.done, tasks: arm.tasks.length, points: points }));
      if (arm.tasks.length) taskRows(arm.tasks, work.task);
    }

    function describeTask(id) {
      var task = problem.tasks[id];
      add(detail, 'p', t('task.about', { score: task.score, count: task.points.length }));
      add(detail, 'p', t('task.points', {
        list: task.points.slice(0, 20).map(cellText).join(', ') + (task.points.length > 20 ? ', ...' : '')
      }));
      // La longueur minimale : d'un point au suivant, en ville.
      var span = 0;
      for (var i = 1; i < task.points.length; i++) {
        var a = xy(task.points[i - 1]), b = xy(task.points[i]);
        span += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
      }
      var start = xy(task.points[0]);
      var near = Math.min.apply(null, problem.mounts.map(function (cell) {
        var m = xy(cell);
        return Math.abs(m.x - start.x) + Math.abs(m.y - start.y);
      }));
      add(detail, 'p', t('task.reach', { mount: near, span: span, total: near + span }));
      if (!active) return;
      add(detail, 'p', t('pair', { a: t('col.state'), b: stateText(id) }));
      var owner = result.owner[id];
      if (owner >= 0) {
        button(detail, t('task.follow', { arm: String(owner) }), function () {
          selected = { kind: 'arm', id: owner };
          api.refresh();
        });
        if (result.doneAt[id] !== null) button(detail, t('task.goto'), function () { api.goTo(result.doneAt[id]); });
      }
    }

    function describeCell(cell) {
      if (problem.mountAt.has(cell)) {
        add(detail, 'p', t('cell.mount'));
        var user = active ? result.arms.findIndex(function (arm) { return arm.mount === cell; }) : -1;
        if (user >= 0) button(detail, t('task.follow', { arm: String(user) }), function () { select({ kind: 'arm', id: user }); });
      }
      var spot = spotAt.get(cell);
      if (spot) {
        add(detail, 'p', t('cell.tasks', { n: spot.tasks.length }));
        taskRows(spot.tasks, -1);
      }
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { width: problem.W, height: problem.H, arms: problem.R, mounts: problem.M, tasks: problem.T, steps: problem.L }));
      var total = 0, points = 0;
      problem.tasks.forEach(function (task) { total += task.score; points += task.points.length; });
      add(detail, 'p', t('detail.total', { points: points, cells: spots.length, score: total }));
      if (active) {
        var assigned = 0, placed = 0;
        result.owner.forEach(function (id) { if (id >= 0) assigned++; });
        result.arms.forEach(function (arm) { if (arm.mount >= 0) placed++; });
        add(detail, 'p', t('detail.solution', { arms: placed, assigned: assigned, done: result.doneTimes.length }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      // Sans choix, le texte ne depend pas du temps.
      detail.textContent = '';
      if (!selected) return describeInstance();
      if (selected.kind === 'cell') {
        add(detail, 'strong', t('one.cell', { cell: cellText(selected.id) }));
        return describeCell(selected.id);
      }
      add(detail, 'strong', t('one.' + selected.kind, { id: String(selected.id) }));
      (selected.kind === 'arm' ? describeArm : describeTask)(selected.id);
    }

    function set(cell, text) { if (cell.textContent !== text) cell.textContent = text; }

    function updateTables() {
      if (active) Array.from(fleet.body.rows).forEach(function (tr, id) {
        var arm = result.arms[id], work = Sim.armProgress(problem, result, id, time), points = 0;
        for (var i = 0; i < work.done; i++) points += problem.tasks[arm.tasks[i]].score;
        tr.className = selected && selected.kind === 'arm' && selected.id === id ? 'selected' : '';
        set(tr.cells[1], arm.mount < 0 ? '-' : n(Sim.gripperAt(result, id, time).length));
        set(tr.cells[2], n(work.done) + ' / ' + n(arm.tasks.length));
        set(tr.cells[3], n(points));
      });
      // La tache en cours de chaque bras, pour ne pas la recalculer a chaque ligne.
      var current = new Set();
      if (active) result.arms.forEach(function (arm, id) { current.add(Sim.armProgress(problem, result, id, time).task); });
      Array.from(list.body.rows).forEach(function (tr, id) {
        var owner = active ? result.owner[id] : -1;
        var made = active && result.doneAt[id] !== null && result.doneAt[id] <= time;
        var state = made ? 'done' : current.has(id) ? 'current' : owner >= 0 ? 'planned' : 'free';
        var chosen = selected && selected.kind === 'task' && selected.id === id;
        var cls = chosen ? 'selected' : made ? 'done' : '';
        if (tr.className !== cls) tr.className = cls;
        set(tr.cells[3], owner >= 0 ? String(owner) : '-');
        set(tr.cells[4], active ? t('task.' + state, { arm: String(owner), t: made ? result.doneAt[id] : 0 }) : '-');
      });
    }

    return {
      main: map.el,
      legend: legend.el,
      panels: [
        { title: 'panel.detail', el: detail },
        { title: 'panel.arms', el: fleet.wrap, solution: true },
        { title: 'panel.tasks', el: list.wrap }
      ],

      load: function (p, r, hasSolution) {
        if (p !== problem) {
          spotAt = new Map();
          spots = [];
          p.tasks.forEach(function (task, id) {
            task.points.forEach(function (cell) {
              var spot = spotAt.get(cell);
              if (!spot) {
                spot = { cell: cell, tasks: [] };
                spotAt.set(cell, spot);
                spots.push(spot);
              }
              if (spot.tasks[spot.tasks.length - 1] !== id) spot.tasks.push(id);
            });
          });
          map.setWorld(p.H, p.W);
          list.body.textContent = '';
          p.tasks.forEach(function (task, id) {
            var tr = row(list.body, [id, n(task.points.length), n(task.score), '-', '-']);
            clickable(tr, function () {
              select({ kind: 'task', id: id });
              map.show(problem.H - xy(task.points[0]).y - 0.5, xy(task.points[0]).x + 0.5);
            });
          });
        }
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        mark = -1;
        cache = null;
        legend.show(active);
        fleet.body.textContent = '';
        if (active) r.arms.forEach(function (arm, id) {
          var tr = row(fleet.body, [id, '', '', '']);
          tr.cells[0].prepend(HC.ui.swatch(color(id)));
          clickable(tr, function () { select({ kind: 'arm', id: id }); });
        });
      },

      render: function (now, playing) {
        var whole = Math.floor(now);
        if (whole !== time) mark = -1;
        time = whole;
        map.redraw();
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateTables();
        describe();
      },

      stats: function (now) {
        var p = Sim.progress(result, now), length = 0, placed = 0;
        if (active) result.arms.forEach(function (arm, id) {
          if (arm.mount < 0) return;
          placed++;
          length += Sim.gripperAt(result, id, now).length;
        });
        return [
          { label: 'stat.tasks', value: (active ? n(p.tasks) + ' / ' : '') + n(problem.T) },
          { label: 'stat.arms', value: n(placed) + ' / ' + n(problem.R), solution: true },
          { label: 'stat.cells', value: n(length + placed), solution: true },
          { label: 'stat.score', value: n(p.score), solution: true }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = { kind: issue.focus.kind, id: issue.focus.id };
        // page.js va ensuite a l'instant de l'erreur : la croix doit survivre a ce deplacement.
        time = issue.time || 0;
        mark = issue.focus.cell === undefined ? -1 : issue.focus.cell;
        cache = null;
        var arm = result.arms[selected.id];
        if (!arm || arm.mount < 0) return;
        var cell = mark >= 0 ? mark : Sim.gripperAt(result, selected.id, time).cell;
        map.show(problem.H - xy(cell).y - 0.5, xy(cell).x + 0.5);
      }
    };
  }

  HC.page({
    id: '2020-finale-smartphones',
    statement: { file: 'donnees/hashcode_2020_final_round.pdf', size: 285831 },
    instances: [
      { file: 'donnees/d_tight_schedule.txt', size: 27120 },
      { file: 'donnees/a_example.txt', size: 52 },
      { file: 'donnees/b_single_arm.txt', size: 12365 },
      { file: 'donnees/c_few_arms.txt', size: 26743 },
      { file: 'donnees/e_dense_workspace.txt', size: 44108 },
      { file: 'donnees/f_decentralized.txt', size: 113087 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
