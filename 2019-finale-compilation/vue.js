/*
 * Vue du sujet Compiling Google : frise des serveurs, graphe des dependances, tableaux et detail.
 */
(function () {
  'use strict';

  var Sim = CompileSim, t = HC.i18n.t, n = HC.i18n.n;
  var BLUE = '#257de0', ORANGE = '#f47230', GREEN = '#00b894', RED = '#b3261e', INK = '#1c2330';
  var WAIT = '#d3d8e2', IDLE = '#aab3c5';
  var MAX_ROWS = 500;     // lignes des tableaux
  var MAX_LINKS = 40;     // dependances listees dans le detail
  var MAX_EDGES = 30000;  // au-dela, seuls les liens du fichier choisi sont dessines

  var table = HC.ui.table, row = HC.ui.row, add = HC.ui.add, clickable = HC.ui.clickable;

  function heading(parent, key) {
    var h = add(parent, 'h2', t(key));
    h.dataset.t = key;
  }

  function view(api) {
    var problem, result, plan, bounds, active = false;
    var time = 0, selected = null; // { kind: file | step | server, id }
    var dependents, edges, lines;  // fichiers qui dependent de chacun, nombre de liens, cases par rangee
    var bars = [];                 // par serveur
    var stepsOf = new Map();       // fichier -> etapes
    var cache = { key: '', canvas: document.createElement('canvas') }; // liens du graphe
    var lastTables = 0;

    var frise = HC.frise({
      label: function (r) { return String(r); },
      bars: function (r) { return bars[r]; },
      hover: hoverStep, pick: pickStep, overlay: overlay
    });
    var map = HC.carte({ draw: draw, pick: pick, hover: hover });

    var main = document.createElement('div');
    var gantt = add(main, 'section');
    heading(gantt, 'frise.title');
    gantt.appendChild(frise.el);
    gantt.appendChild(HC.ui.legend([
      { key: 'legend.step', color: BLUE }, { key: 'legend.ontime', color: GREEN },
      { key: 'legend.late', color: ORANGE }, { key: 'legend.wait', color: WAIT }
    ], 'frise.help').el);
    heading(main, 'graph.title');
    var note = add(main, 'p');
    note.className = 'muted';
    main.appendChild(map.el);
    var legend = HC.ui.legend([
      { key: 'legend.file', color: IDLE }, { key: 'legend.target', color: '#fff' },
      { key: 'legend.done', color: BLUE, solution: true }, { key: 'legend.targetok', color: GREEN, solution: true },
      { key: 'legend.targetko', color: ORANGE, solution: true }
    ]);
    main.appendChild(legend.el);

    var detail = document.createElement('div');
    var targets = table(['col.file', 'col.deadline', 'col.goal', 'col.done', 'col.points']);
    var servers = table(['col.server', 'col.steps', 'col.busy', 'col.waited', 'col.end']);
    var order = []; // cibles listees

    function fileName(id) { return problem.files[id].name; }
    function goal(id) { var i = problem.targetOf[id]; return i < 0 ? null : problem.targets[i]; }

    /* Arrivee sur le serveur de l'etape `s` du fichier compile par l'etape `from`. */
    function arrival(from, s) {
      var a = result.steps[from];
      return a.server === s.server ? a.end : a.end + problem.files[a.file].rep;
    }

    /* --- Frise --- */

    function hoverStep(r, at, bar) {
      if (!bar) return null;
      var s = result.steps[bar.step];
      if (bar.wait) {
        return [t('one.server', { id: String(r) }), t('wait.short', { from: s.idle, to: s.start, name: fileName(result.steps[s.cause].file), next: fileName(s.file) })];
      }
      var target = goal(s.file);
      var out = [t('one.file', { name: fileName(s.file) }), t('step.short', { server: String(r), from: s.start, to: s.end })];
      if (target) out.push(t('target.short', { deadline: target.deadline }));
      return out;
    }

    function pickStep(r, at, bar) {
      if (r < 0) api.goTo(Math.round(at));
      else select(bar ? { kind: 'step', id: bar.step } : { kind: 'server', id: r });
    }

    /* Barre d'une etape, encadree. */
    function frame(ctx, v, i) {
      var s = result.steps[i], h = v.rowHeight, x = v.x(s.start);
      ctx.strokeRect(x - 1, v.y(s.server), Math.max(3, v.x(s.end) - x + 1), Math.max(3, h));
    }

    function overlay(ctx, v) {
      if (!selected || !active) return;
      var h = v.rowHeight;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      if (selected.kind === 'server') {
        ctx.strokeRect(v.left, v.y(selected.id), v.width - v.left - 1, Math.max(3, h));
        return;
      }
      var id = selected.kind === 'step' ? result.steps[selected.id].file : selected.id;
      var target = goal(id);
      if (target) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = RED;
        ctx.beginPath();
        ctx.moveTo(v.x(target.deadline), v.top);
        ctx.lineTo(v.x(target.deadline), v.height);
        ctx.stroke();
        ctx.restore();
      }
      (stepsOf.get(id) || []).forEach(function (i) {
        if (selected.kind === 'file' || i === selected.id) frame(ctx, v, i);
      });
      if (selected.kind !== 'step') return;
      var s = result.steps[selected.id];
      if (s.cause < 0) return;
      // La dependance attendue en dernier : sa compilation, puis le chemin de sa copie.
      var from = result.steps[s.cause];
      frame(ctx, v, s.cause);
      ctx.beginPath();
      ctx.moveTo(v.x(from.end), v.y(from.server) + h / 2);
      ctx.lineTo(v.x(arrival(s.cause, s)), v.y(s.server) + h / 2);
      ctx.stroke();
    }

    /* --- Graphe --- */

    function centre(v, id) { return { x: v.x(plan.x[id] + 0.5), y: v.y(plan.y[id] + 0.5) }; }

    function link(ctx, v, a, b) {
      var p = centre(v, a), q = centre(v, b);
      if (Math.max(p.x, q.x) < 0 || Math.max(p.y, q.y) < 0 || Math.min(p.x, q.x) > v.width || Math.min(p.y, q.y) > v.height) return false;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      return true;
    }

    function drawEdges(target, v) {
      var ratio = target.canvas.width / v.width;
      var key = [v.s, v.x(0), v.y(0), v.width, v.height, ratio].join(' ');
      if (cache.key !== key) {
        cache.key = key;
        cache.canvas.width = target.canvas.width;
        cache.canvas.height = target.canvas.height;
        var ctx = cache.canvas.getContext('2d');
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.strokeStyle = '#7b8699';
        // Plus les liens sont nombreux, plus ils sont transparents.
        ctx.globalAlpha = Math.max(0.08, Math.min(0.8, 1500 / (edges + 1)));
        ctx.beginPath();
        var pending = 0;
        problem.files.forEach(function (f, id) {
          f.deps.forEach(function (d) {
            if (link(ctx, v, d, id) && ++pending % 500 === 0) { ctx.stroke(); ctx.beginPath(); }
          });
        });
        ctx.stroke();
      }
      target.drawImage(cache.canvas, 0, 0, v.width, v.height);
    }

    function compiled(id) { return active && result.done[id] >= 0 && result.done[id] <= time; }

    function color(id) {
      var target = goal(id);
      if (!target) return compiled(id) ? BLUE : IDLE;
      if (!active) return '#fff';
      if (compiled(id) && result.done[id] <= target.deadline) return GREEN;
      return time > target.deadline ? ORANGE : '#fff';
    }

    function node(ctx, v, id, r) {
      var p = centre(v, id);
      if (p.x < -r || p.y < -r || p.x > v.width + r || p.y > v.height + r) return;
      var target = problem.targetOf[id] >= 0;
      ctx.fillStyle = color(id);
      ctx.beginPath();
      if (target) {
        ctx.arc(p.x, p.y, Math.max(2.5, r * 1.3), 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
      } else if (r < 2) {
        ctx.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
      } else {
        ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
        ctx.fill();
      }
    }

    function draw(ctx, v) {
      if (!problem) return;
      var r = Math.max(0.6, Math.min(v.s * 0.32, 11));
      if (edges <= MAX_EDGES) drawEdges(ctx, v);
      var id = chosenFile();
      if (id >= 0) {
        [[problem.files[id].deps, INK, function (d) { return [d, id]; }], [dependents[id], BLUE, function (d) { return [id, d]; }]].forEach(function (group) {
          ctx.strokeStyle = group[1];
          ctx.lineWidth = 2;
          ctx.beginPath();
          group[0].slice(0, 2000).forEach(function (d) { var e = group[2](d); link(ctx, v, e[0], e[1]); });
          ctx.stroke();
        });
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1;
      // Les cibles par-dessus les autres.
      for (var i = 0; i < problem.C; i++) if (problem.targetOf[i] < 0) node(ctx, v, i, r);
      problem.targets.forEach(function (x) { node(ctx, v, x.file, r); });
      if (id >= 0) {
        var p = centre(v, id);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 5, 0, 2 * Math.PI);
        ctx.stroke();
      }
      if (v.s >= 40) {
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.lineWidth = 3;
        for (var k = 0; k < problem.C; k++) {
          var q = centre(v, k);
          if (q.x < 0 || q.y < 0 || q.x > v.width || q.y > v.height) continue;
          ctx.strokeStyle = '#fff';
          ctx.strokeText(fileName(k), q.x, q.y + r + 3);
          ctx.fillStyle = INK;
          ctx.fillText(fileName(k), q.x, q.y + r + 3);
        }
      }
    }

    function chosenFile() {
      if (!selected || selected.kind === 'server') return -1;
      return selected.kind === 'file' ? selected.id : result.steps[selected.id].file;
    }

    /* Fichier sous le point [x, y] de la grille, ou -1. */
    function at(x, y) {
      if (!problem) return -1;
      var found = -1, best = 0.6;
      (lines.get(Math.floor(y)) || []).forEach(function (id) {
        var d = Math.abs(plan.x[id] + 0.5 - x);
        if (d < best) { best = d; found = id; }
      });
      return found;
    }

    function hover(x, y) {
      var id = at(x, y);
      if (id < 0) return null;
      var f = problem.files[id], target = goal(id);
      var out = [t('one.file', { name: f.name }), t('file.short', { cost: f.cost, rep: f.rep })];
      if (target) out.push(t('target.short', { deadline: target.deadline }));
      if (active) out.push(result.done[id] < 0 ? t('file.never') : t('file.done', { time: result.done[id] }));
      return out;
    }

    function pick(x, y) {
      var id = at(x, y);
      select(id < 0 ? null : { kind: 'file', id: id });
    }

    /* --- Selection --- */

    function select(s, reveal) {
      selected = s;
      if (s && s.kind !== 'server') {
        var id = chosenFile();
        map.show(plan.y[id] + 0.5, plan.x[id] + 0.5);
      }
      if (s && reveal) show();
      api.refresh();
    }

    /* Amene la barre ou la ligne choisie dans la partie visible de la frise. */
    function show() {
      if (!active) return;
      if (selected.kind === 'server') return frise.show(selected.id);
      var i = selected.kind === 'step' ? selected.id : (stepsOf.get(selected.id) || [])[0];
      if (i === undefined) return;
      var s = result.steps[i];
      frise.show(s.server, s.start, s.end);
    }

    /* --- Detail --- */

    function button(parent, label, s) {
      var b = add(parent, 'button', label);
      b.type = 'button';
      b.addEventListener('click', function () { select(s, true); });
      parent.appendChild(document.createTextNode(' '));
    }

    function links(key, list) {
      add(detail, 'p', t(key, { n: list.length }));
      var p = add(detail, 'p');
      list.slice(0, MAX_LINKS).forEach(function (d) { button(p, fileName(d), { kind: 'file', id: d }); });
      if (list.length > MAX_LINKS) p.appendChild(document.createTextNode('...'));
    }

    function stepTable(list, first) {
      var tab = table(['col.' + first, 'col.start', 'col.end', 'col.waitfor']);
      list.forEach(function (i) {
        var s = result.steps[i];
        var tr = row(tab.body, [first === 'server' ? s.server : fileName(s.file), n(s.start), n(s.end),
          s.cause < 0 ? '-' : fileName(result.steps[s.cause].file)]);
        tr.className = s.start > time ? 'done' : '';
        clickable(tr, function () { select({ kind: 'step', id: i }, true); });
      });
      detail.appendChild(tab.wrap);
    }

    function describeFile(id) {
      var f = problem.files[id], target = goal(id);
      add(detail, 'p', t('detail.file', { cost: f.cost, rep: f.rep }));
      add(detail, 'p', t('detail.earliest', { time: bounds.earliest[id] }));
      if (target) add(detail, 'p', t('detail.target', { deadline: target.deadline, goal: target.goal }));
      if (active) {
        var done = result.done[id];
        if (done < 0) add(detail, 'p', t('file.never'));
        else if (!target) add(detail, 'p', t('file.done', { time: done }) + '.');
        else if (done <= target.deadline) add(detail, 'p', t('detail.ontime', { time: done, points: result.targets[problem.targetOf[id]].points }));
        else add(detail, 'p', t('detail.toolate', { time: done, late: done - target.deadline })).className = 'invalid';
        var list = stepsOf.get(id) || [];
        if (list.length) stepTable(list.slice(0, MAX_ROWS), 'server');
      }
      links('detail.deps', f.deps);
      links('detail.dependents', dependents[id]);
    }

    function describeStep(i) {
      var s = result.steps[i];
      add(detail, 'p', t('detail.step', { server: String(s.server), from: s.start, to: s.end, line: s.line }));
      if (s.cause >= 0) {
        var from = result.steps[s.cause];
        add(detail, 'p', t(from.server === s.server ? 'detail.waitlocal' : 'detail.waitfar',
          { name: fileName(from.file), server: String(from.server), end: from.end, arrival: arrival(s.cause, s), wait: s.start - s.idle }));
      } else add(detail, 'p', t('detail.nowait'));
      var p = add(detail, 'p');
      button(p, t('one.file', { name: fileName(s.file) }), { kind: 'file', id: s.file });
      button(p, t('one.server', { id: String(s.server) }), { kind: 'server', id: s.server });
      if (s.cause >= 0) button(p, t('detail.before', { name: fileName(result.steps[s.cause].file) }), { kind: 'step', id: s.cause });
    }

    function describeServer(id) {
      var server = result.servers[id];
      add(detail, 'p', t('detail.server', { steps: server.steps.length, busy: server.busy, wait: server.wait, end: server.end }));
      if (!server.steps.length) return;
      var next = 0;
      while (next < server.steps.length - 1 && result.steps[server.steps[next]].end <= time) next++;
      stepTable(HC.ui.around(server.steps, next, MAX_LINKS), 'file');
    }

    function describeInstance() {
      add(detail, 'p', t('detail.instance', { files: problem.C, targets: problem.T, servers: problem.S, edges: edges }));
      add(detail, 'p', t('detail.total', { total: problem.files.reduce(function (s, f) { return s + f.cost; }, 0) }));
      add(detail, 'p', t('detail.ceiling', { points: bounds.ceiling, reachable: bounds.reachable, targets: problem.T }));
      if (active) {
        var ok = result.scoringTimes.length;
        add(detail, 'p', t('detail.result', { ok: ok, late: result.late, never: problem.T - ok - result.late }));
        var busy = 0, wait = 0;
        result.servers.forEach(function (s) { busy += s.busy; wait += s.wait; });
        add(detail, 'p', t('detail.share', { busy: busy, wait: wait }));
      }
      add(detail, 'p', t('detail.none')).className = 'muted';
    }

    function describe() {
      detail.textContent = '';
      if (!selected) return describeInstance();
      add(detail, 'strong', selected.kind === 'server' ? t('one.server', { id: String(selected.id) })
        : selected.kind === 'file' ? t('one.file', { name: fileName(selected.id) })
          : t('one.step', { name: fileName(result.steps[selected.id].file) }));
      ({ file: describeFile, step: describeStep, server: describeServer })[selected.kind](selected.id);
    }

    function updateTables() {
      var id = chosenFile();
      Array.from(targets.body.rows).forEach(function (tr, r) {
        var x = problem.targets[order[r]], out = result.targets[order[r]];
        var finished = compiled(x.file), late = active && time > x.deadline && !(finished && out.points);
        tr.cells[3].textContent = finished ? n(out.done) : '-';
        tr.cells[4].textContent = finished ? n(out.points) : active ? '0' : '-';
        tr.className = x.file === id ? 'selected' : finished && out.points ? 'done' : late ? 'failed' : '';
      });
      Array.from(servers.body.rows).forEach(function (tr, i) {
        tr.className = selected && selected.kind === 'server' && selected.id === i ? 'selected' : '';
      });
    }

    function prepare() {
      plan = CompilePlan.plan(problem);
      bounds = Sim.bounds(problem);
      dependents = problem.files.map(function () { return []; });
      edges = 0;
      problem.files.forEach(function (f, id) {
        f.deps.forEach(function (d) { dependents[d].push(id); edges++; });
      });
      lines = new Map();
      for (var i = 0; i < problem.C; i++) {
        if (!lines.has(plan.y[i])) lines.set(plan.y[i], []);
        lines.get(plan.y[i]).push(i);
      }
      cache.key = '';
    }

    return {
      main: main,
      panels: [{ title: 'panel.detail', el: detail }, { title: 'panel.targets', el: targets.wrap }, { title: 'panel.servers', el: servers.wrap, solution: true }],

      load: function (p, r, hasSolution) {
        var changed = p !== problem;
        problem = p;
        result = r;
        active = hasSolution;
        time = 0;
        selected = null;
        if (changed) prepare();
        legend.show(active);

        stepsOf = new Map();
        r.steps.forEach(function (s, i) {
          if (!stepsOf.has(s.file)) stepsOf.set(s.file, []);
          stepsOf.get(s.file).push(i);
        });
        bars = r.servers.map(function (server) {
          var out = [];
          server.steps.forEach(function (i) {
            var s = r.steps[i], target = goal(s.file);
            if (s.start > s.idle) out.push({ start: s.idle, end: s.start, color: WAIT, step: i, wait: true });
            out.push({ start: s.start, end: s.end, step: i, color: !target ? BLUE : s.end <= target.deadline ? GREEN : ORANGE });
          });
          return out;
        });

        // Cibles : celles compilees, dans l'ordre ou elles le sont, puis les autres par echeance.
        order = Array.from({ length: p.T }, function (_, i) { return i; }).sort(function (a, b) {
          var x = r.targets[a].done, y = r.targets[b].done;
          return (x < 0 ? Infinity : x) - (y < 0 ? Infinity : y) || p.targets[a].deadline - p.targets[b].deadline || a - b;
        }).slice(0, MAX_ROWS);
        targets.body.textContent = '';
        order.forEach(function (i) {
          var x = p.targets[i];
          clickable(row(targets.body, [p.files[x.file].name, n(x.deadline), n(x.goal), '', '']), function () {
            select({ kind: 'file', id: x.file }, true);
          });
        });
        servers.body.textContent = '';
        r.servers.forEach(function (s, i) {
          clickable(row(servers.body, [i, n(s.steps.length), n(s.busy), n(s.wait), n(s.end)]), function () {
            select({ kind: 'server', id: i }, true);
          });
        });

        gantt.hidden = !active || !r.duration;
        frise.setData(gantt.hidden ? 0 : p.S, r.duration);
        if (changed) map.setWorld(plan.height, plan.width); else map.redraw();
      },

      render: function (now, playing) {
        time = now;
        note.textContent = t(edges > MAX_EDGES ? 'graph.hidden' : 'graph.help', { n: edges });
        map.redraw();
        if (active) frise.cursor(now);
        // Pendant la lecture, les tableaux ne suivent que quelques fois par seconde.
        var clock = performance.now();
        if (playing && clock - lastTables < 250) return;
        lastTables = clock;
        updateTables();
        describe();
      },

      stats: function (now) {
        if (!active) return [{ label: 'stat.targets', value: n(problem.T) }, { label: 'stat.files', value: n(problem.C) }];
        var p = Sim.progress(result, now), working = 0;
        bars.forEach(function (list) {
          var lo = 0, hi = list.length;
          while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (list[mid].end <= now) lo = mid + 1; else hi = mid;
          }
          if (lo < list.length && !list[lo].wait && list[lo].start <= now) working++;
        });
        return [
          { label: 'stat.ontime', value: n(p.targets) + ' / ' + n(problem.T) },
          { label: 'stat.compiled', value: n(p.files) + ' / ' + n(problem.C) },
          { label: 'stat.working', value: n(working) + ' / ' + n(problem.S) },
          { label: 'stat.score', value: n(p.score) }
        ];
      },

      focus: function (issue) {
        if (!issue.focus) return;
        selected = issue.focus;
        var id = chosenFile();
        map.show(plan.y[id] + 0.5, plan.x[id] + 0.5);
        show();
      }
    };
  }

  HC.page({
    id: '2019-finale-compilation',
    statement: { file: 'donnees/hashcode_2019_final_round.pdf', size: 171803 },
    instances: [
      { file: 'donnees/d_typical.in', size: 148613 },
      { file: 'donnees/a_example.in', size: 115 },
      { file: 'donnees/b_narrow.in', size: 124466 },
      { file: 'donnees/c_urgent.in', size: 202842 },
      { file: 'donnees/e_intriguing.in', size: 10308 },
      { file: 'donnees/f_big.in', size: 4521957 }
    ],
    demo: { input: 'exemples/exemple.in', output: 'exemples/exemple.out' },
    parse: Sim.parse,
    simulate: Sim.simulate,
    view: view
  });
})();
